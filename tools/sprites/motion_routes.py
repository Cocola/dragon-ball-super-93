"""Route display IDs independently of physical animation and hit detection."""
import struct

# Each alternate display maps back to one physical cel. The same physical
# cel also occurs in other actions (flight, special moves, forward jumps).
ALIASES = {
    'ui': {121: 75, 122: 10, 123: 11, 124: 9},
    'beerus': {125: 9, 127: 10},
}


def route_patch(writes, rom, slug, slot):
    from forms.frieza_reach import assemble, rom_addr
    aliases = ALIASES[slug]
    inverse_table = 0x14ed40 if slug == 'ui' else 0x14f140
    pivots = 0x28000 + slot * 256
    for alias, physical in aliases.items():
        if rom[inverse_table + alias]:
            raise ValueError(f'Occupied movement alias {alias}')
        writes.write(inverse_table + alias, bytes([physical]))
        writes.write(pivots + 2*alias, rom[pivots + 2*physical:pivots + 2*physical + 2])

    # The shared cache fallback already holds the physical pose in A.
    # Preserve the $02 walk path. BIT #$08 excludes neutral, knockback
    # and recovery. Skipping the redundant LDA saves exactly the four
    # cycles spent checking that bit and branching on the common path.
    routes = []
    for page, base in ((5, 0x137ee9), (6, 0x14063b)):
        pg = f'{page:02x}'
        if rom[base:base+7] != bytes.fromhex(f'ad 0a {pg} c9 02 d0 1a'):
            raise ValueError('Unexpected cache comparison')
        if rom[base+33:base+40] != bytes.fromhex(f'ad 0a {pg} cd 0b {pg} 6b'):
            raise ValueError('Unexpected display handoff')
        if slug == 'ui':
            conditions = [
                f'ad 00 {pg}', 'bne old', f'ad 41 {pg}', 'beq jump',
                'c9 01', 'bne old', f'ad 40 {pg} c9 7b', 'bne old',
                f'ad 0a {pg} c9 4b', 'bne old', 'a9 79', 'bra handoff',
                'jump:', f'ad 40 {pg} c9 06', 'bne old',
                f'ad 0a {pg} c9 0a', 'beq rising', 'c9 0b', 'beq apex',
                'c9 09', 'bne old', 'a9 7c', 'bra handoff',
                'rising:', 'a9 7a', 'bra handoff', 'apex:', 'a9 7b',
            ]
        else:
            conditions = [
                f'ad 00 {pg} c9 05', 'bne old', f'ad 41 {pg}', 'bne old',
                f'ad 40 {pg} c9 1a', 'beq lateral', 'c9 1b', 'bne old',
                'lateral:', f'ad 0a {pg} c9 09', 'beq first', 'c9 0a', 'bne old',
                'a9 7f', 'bra handoff', 'first:', 'a9 7d',
            ]
        selector = assemble(conditions + ['handoff:', f'cd 0b {pg} 6b',
                                          'old:', '5c ' + rom_addr(base + 33).hex()])
        # The existing walk helper returns to two different offsets in
        # this body. Relocate them together, preserving relative branches.
        walk = writes.store(rom[base+12:base+40])
        routes.append([base, list(writes.store(selector)), len(selector) - 3, list(walk)])
    return dict(aliases=aliases, routes=routes)


def install_drawings(roster, rom, slot, writes, slug, masters):
    audit = roster.audit
    slots = roster.fighter_slots(rom, slot)
    before = roster.apply_writes(rom, writes)
    expected = {}
    # Horizontal distance from the left edge to the torso. Position the body
    # consistently even as the tail swings or the leading leg extends.
    offsets = {'beerus': [36, 29, 34, 30, 29, 29], 'ui': [23, 24]}
    aliases = ALIASES[slug]
    used = {roster.read(before, g, 2) for family in range(10)
            for g, _ in roster.fighter_slots(before, family)}
    first = 0x17f if slot == 0 else 0x3ff
    available = (i for i in range(first, first-128, -1) if i not in used and
                 before[roster.descriptor(i):roster.descriptor(i)+5] == roster.BLANK_RECORD)
    for i, (cell, pixels, palette, raw, objects) in masters.items():
        index = next(available)
        code = cell['codes'][0]
        record = roster.descriptor(audit.decode(before, slot, code)[0])
        colors = audit.rgb(before, audit.address_at(before, record + 5))
        if not roster.np.array_equal(colors[1:], palette[1:]):
            raise ValueError('Movement palette differs from native palette')
        writes.write(roster.descriptor(index), writes.store(raw) + struct.pack('<H', len(raw))
                     + before[record+5:record+19])
        for code in cell['codes']:
            physical = aliases.get(code, audit.physical_pose(rom, slot, code))
            left = -offsets[slug][i//2]
            if slug == 'beerus':
                bottom = 14 if physical in (2, 3, 4, 5) else 12
            else:
                bottom = audit.decode(before, slot, physical)[3]
            expected[code] = (index, pixels, objects, physical, left, bottom)

    if slug == 'ui':
        # Start the opening charge with the regular charge drawing. Keep
        # physical $4b and its real special-move artwork available in combat.
        index, pixels, left, bottom, *_ = audit.decode(before, slot, 74)
        _, objects = roster.pack_checked(pixels)
        expected[121] = (index, pixels, objects, 75, left, bottom)

    for code, (index, pixels, objects, physical, left, bottom) in expected.items():
        dx, dy = struct.unpack_from('bb', rom, 0x28000 + slot*256 + physical*2)
        top = bottom - pixels.shape[0]
        layout = b''.join(struct.pack('bbBB', left-dx+x, top-dy+y, tile, size)
                          for x, y, tile, size in objects) + b'\x80'
        graphics, mapping = slots[code]
        writes.chunks[graphics] = struct.pack('<H', index)
        writes.chunks[mapping] = writes.store(layout)

    routes = route_patch(writes, rom, slug, slot)
    after = roster.apply_writes(rom, writes)
    for code in range(128):
        decoded = audit.decode(after, slot, code)
        if code in expected:
            index, pixels, _, _, left, bottom = expected[code]
            if (decoded[0] != index or not roster.np.array_equal(decoded[1], pixels)
                    or decoded[2:4] != (left, bottom) or decoded[6] > 17):
                raise ValueError(f'{slug}: invalid export {code}')
        else:
            prior = audit.decode(before, slot, code)
            if decoded[0] != prior[0] or not roster.np.array_equal(decoded[1], prior[1]) or decoded[2:] != prior[2:]:
                raise ValueError(f'{slug}: unrelated cel {code} changed')
    return routes
