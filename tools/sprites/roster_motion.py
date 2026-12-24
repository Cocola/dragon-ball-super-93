"""Incrementally install reviewed V23 master cells without regenerating the base roster."""
import base64
import hashlib
import json
import struct
import subprocess
import sys
import zipfile
from pathlib import Path

SOURCE = '87adeda02b6dc0498d5424a8d8faff117c8553ab36641aa85bb48bed6ee18c44'
MANIFEST = 'assets/hd-combat.json'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_archive(path, expected=SOURCE):
    if sha(path.read_bytes()) != expected:
        raise ValueError('Unexpected source ZIP')
    with zipfile.ZipFile(path) as z:
        page = z.read('index.html').decode()
    prefix, sep, rest = page.partition('const files = ')
    files, end = json.JSONDecoder().raw_decode(rest)
    return prefix + sep, files, rest[end:], json.loads(base64.b64decode(files[MANIFEST][1]))


def unpack(base, data):
    if data[:4] != b'DHD\x01':
        raise ValueError('Invalid HD patch')
    chunks = {}
    cursor = 4
    while cursor < len(data):
        offset, size, guard = struct.unpack_from('<IHB', data, cursor)
        cursor += 7
        expected = data[cursor:cursor + size] if guard else bytes(size)
        if expected != base[offset:offset + size]:
            raise ValueError(f'Unexpected cartridge at {offset:x}')
        cursor += size if guard else 0
        chunks[offset] = data[cursor:cursor + size]
        cursor += size
    if cursor != len(data):
        raise ValueError('Truncated patch')
    return chunks


# Each row has one scale based on its upright reference. Keep bent knees,
# perspective and tails out of the calibration for individual frames.
ROWS = [
    [('beast', 408, 88), ('trunks', 381, 78)],
    [('god', 401, 83), ('ego', 400, 82)],
    [('golden-frieza', 365, 69), ('black-frieza', 365, 69)],
    [('jiren', 397, 91), ('broly', 417, 97)],
    [('hit', 391, 89), ('granolah', 388, 78)],
    [('moro', 389, 85)],
    [('god', 392, 82), ('ego', 392, 81)],
    [('jiren', 393, 90), ('granolah', 390, 77)],
    [('beast', 395, 87), ('trunks', 390, 77)],
    [('golden-frieza', 380, 66), ('black-frieza', 380, 66)],
    [('jiren', 391, 91), ('broly', 410, 97)],
    [('hit', 390, 89), ('granolah', 390, 78)],
    [('golden-frieza', 373, 67), ('black-frieza', 373, 67)],
    [('moro', 390, 85), ('trunks', 390, 78)],
    [('beast', 403, 88), ('trunks', 385, 78)],
    [('broly', 406, 97), ('moro', 390, 85)],
    [('hit', 390, 89), ('granolah', 390, 78)],
]


def reduce_art(masters, workshop, work, roms):
    raw = work / 'raw'
    raw.mkdir(exist_ok=True, parents=True)
    jobs, calibration = [], {}
    approved = json.loads(Path(__file__).with_name('roster-masters.json').read_bytes())
    for number, rows in enumerate(ROWS):
        source = masters / f'pair{number}.png'
        if sha(source.read_bytes()) != approved['masters'][source.name]:
            raise ValueError(f'Unexpected master: {source}')
        for row, (slug, measure, target) in enumerate(rows):
            key = f'{slug}-m{number}'
            dest = raw / (key + '.png')
            if dest.exists() and dest.resolve() != source.resolve():
                raise ValueError(f'Use a fresh work directory for {source}')
            if not dest.exists():
                dest.symlink_to(source.resolve())
            cells = [dict(id=2*i, codes=[], size=[65, 78]) for i in range(8)]
            calibration[key] = {str(c['id']): dict(landmarkScale=dict(
                sourceLength=measure, targetLength=target, sourcePageWidth=1774,
                label='standing height on reference row')) for c in cells}
            jobs.append(dict(key=key, slug=slug, cols=4, rows=2, page=number+1, cells=cells))
    (work / 'jobs.json').write_text(json.dumps(jobs))
    (work / 'calibration.json').write_text(json.dumps(calibration))
    output = work / 'atlas'
    subprocess.run([sys.executable, workshop / 'tools/hd_repertoire/build_atlases.py',
                    '--work', work, '--input', raw, '--output', output, '--game-assets', raw,
                    '--roms', roms, '--workers', '3'], check=True)
    for name, digest in approved['exports'].items():
        if sha((output / name).read_bytes()) != digest:
            raise ValueError(f'Unreviewed SNES sheet: {name}')
    return output, json.loads((output / 'hd-repertoire-manifest.json').read_bytes())


def selected_cells(slug):
    # Display codes only. Several native actions can share the same CHR.
    result = {}
    for page, rows in enumerate(ROWS):
        for row, (name, _, _) in enumerate(rows):
            if name != slug:
                continue

            def use(column, *codes):
                for code in codes:
                    if code in result:
                        raise ValueError(f'Duplicate display edit: {slug} {code}')
                    result[code] = (page, 4*row + column)

            if page < 6:
                if slug in ('beast', 'trunks', 'moro', 'hit', 'broly', 'granolah'):
                    use(0, 3)
                    use(1, 120)
                if page == 2:
                    use(0, 16)
                if slug not in ('god', 'beast', 'trunks'):
                    use(2, 9)
                use(3, 10)
            elif page < 10:
                if slug in ('god', 'ego', 'jiren', 'beast', 'golden-frieza', 'black-frieza'):
                    use(0, 118)
                    use(1, 119)
                if slug in ('granolah', 'trunks'):
                    use(2, 12, 13)
                if slug in ('trunks', 'ego', 'golden-frieza', 'black-frieza'):
                    use(3, 74)
            elif page < 14:
                if slug != 'trunks':
                    use(0, 35)
                    use(1, 36)
                if slug in ('jiren', 'golden-frieza', 'black-frieza', 'trunks'):
                    use(2, 14, 15)
                if slug in ('hit', 'granolah', 'moro', 'trunks', 'jiren'):
                    use(3, 16)
            else:
                use(0, 5)
                use(3 if slug == 'moro' else 1, 4)
    return result


def read_art(r, output, data, slug, selected=None):
    if selected is None:
        selected = selected_cells(slug)
    result = {}
    for page in data['fighters'][slug]['pages']:
        n = page['page'] - 1
        ids = {2*i for number, i in selected.values() if number == n}
        if not ids:
            continue
        subset = dict(page, cells=[cell for cell in page['cells'] if cell['id'] in ids])
        index = {'fighters': {slug: {'pages': [subset]}}}
        approvals = {page['key']: {str(i): 'approved' for i in ids}}
        drawings, issues = r.read_source(output, index, approvals, slug, False)
        if issues or ids != drawings.keys():
            raise ValueError(f'{slug} page {n} failed native checks: {issues}')
        for code, (number, i) in selected.items():
            if number == n:
                result[code] = drawings[2*i]
    if result.keys() != selected.keys():
        raise ValueError(f'{slug}: missing HD page')
    return result


def reserve(r, slot, before, chunks):
    # Victory data can be placed near the end of the bank. Choose the largest
    # empty interval within this character's allocation, including in Beast.
    low, high = r.STORAGE[slot]
    spans = sorted((i, i+len(b)) for i, b in chunks.items() if low <= i < high)
    gaps = zip([low] + [e for _, e in spans], [s for s, _ in spans] + [high])
    w = r.br.Writes(slot)
    w.cursor, w.limit = max(gaps, key=lambda gap: gap[1]-gap[0])
    if any(before[w.cursor:w.limit]):
        raise ValueError('Occupied storage')
    return w


def combined(r, slot, base, original, overlay):
    # Rebuild guards against the unpatched cartridge. Never apply the patch
    # against itself or omit a byte from the existing victory/voice setup.
    merged = r.br.Writes(slot)
    merged.chunks = dict(original)
    for at, payload in overlay.chunks.items():
        end = at + len(payload)
        for start, old in list(merged.chunks.items()):
            stop = start + len(old)
            if start >= end or stop <= at:
                continue
            del merged.chunks[start]
            if start < at:
                merged.write(start, old[:at-start])
            if stop > end:
                merged.write(end, old[end-start:])
        merged.write(at, payload)
    return r.patch_bytes(base, merged)


def route_motion(r, writes, rom, slot, descent=None):
    """Select a separate retreat apex without changing the action or hitboxes."""
    from forms.frieza_reach import assemble, rom_addr
    routes, operands, landing = [], [], []
    hero = slot in (0, 1)
    for page, base in ((5, 0x137ee9), (6, 0x14063b)):
        pg = f'{page:02x}'
        if rom[base:base+7] != bytes.fromhex(f'ad 0a {pg} c9 02 d0 1a'):
            raise ValueError('Unexpected cache comparison')
        test = [f'ad 00 {pg} c9 {slot:02x}', 'bne old', f'ad 41 {pg}']
        if hero:
            test += ['beq jump', 'c9 01', 'bne old',
                     f'ad 40 {pg} c9 {0x7b+slot:02x}', 'bne old',
                     f'ad 0a {pg} c9 4b', 'bne old', 'a9 79', 'bra handoff', 'jump:']
        else:
            test += ['bne old']
        test += [f'ad 40 {pg} c9 ' + ('06' if hero else '1b'), 'bne old',
                 f'ad 0a {pg} c9 0b']
        if descent is not None:
            test += ['beq apex', 'c9 09', 'bne old', f'a9 {descent:02x}', 'bra handoff', 'apex:']
        else:
            test += ['bne old']
        selector = assemble(test + ['a9 7b' if hero else 'a9 7f',
            'handoff:', f'cd 0b {pg} 6b', 'old:', '5c ' + rom_addr(base + 33).hex()])
        walk = writes.store(rom[base+12:base+40])
        address = writes.store(selector)
        routes.append([base, list(address), len(selector) - 3, list(walk)])
        if not hero:
            operand = r.audit.address(int.from_bytes(address, 'little')) + len(selector) - 9
            operands.append(operand)
            if descent is not None:
                landing.append(operand - 4)
    if hero:
        return dict(routes=routes, hero=True)
    gfx, mapping = r.fighter_slots(rom, slot)[0]
    retreat = dict(slot=slot, graphics=gfx, mapping=mapping, operands=operands)
    if descent is not None:
        retreat.update(landing=landing, source=descent)
    return dict(routes=routes, retreat=retreat)


def allocate(r, before, changes, slot, slug, art, origin, reuse=False):
    audit = r.audit
    occupied = {r.read(before, g, 2) for family in range(10)
                for g, _ in r.fighter_slots(before, family)}
    first = 0x17f + 128*slot
    free = iter(i for i in range(first, first-128, -1) if i not in occupied and
                before[r.descriptor(i):r.descriptor(i)+5] == r.BLANK_RECORD)
    prior = [audit.decode(before, slot, code) for code in range(128)]
    if reuse:
        # Only a full replacement may reuse its actor's original descriptors.
        # A record blank in a solo ROM may be occupied by an opponent.
        if set(art) != set(range(128)):
            raise ValueError('Incomplete descriptor replacement')
        other = {r.read(before, g, 2) for family in range(10) if family != slot
                 for g, _ in r.fighter_slots(before, family)}
        free = iter(sorted({entry[0] for entry in prior} - other))
    expected = {}
    descriptors = {}
    for code, (cell, pixels, palette, raw, objects) in art.items():
        record = r.descriptor(prior[code][0])
        if not r.np.array_equal(audit.rgb(before, prior[code][7])[1:], palette[1:]):
            raise ValueError('Palette mismatch')
        if cell['pixelSHA'] not in descriptors:
            index = next(free)
            changes.write(r.descriptor(index), changes.store(raw) + struct.pack('<H', len(raw))
                          + before[record+5:record+19])
            descriptors[cell['pixelSHA']] = index
        index = descriptors[cell['pixelSHA']]
        left, bottom = origin(slug, code, pixels, prior)
        expected[code] = (index, pixels, objects, left, bottom)

    return prior, expected


def roster_origin(slug, code, pixels, prior):
    width = pixels.shape[1]
    left = -(width // 2)
    bottom = prior[1][3]
    if code in (9, 10, 16):
        bottom = 10
        left = -round(width * ({9: .61, 10: .36, 16: .5}[code]))
    if slug.endswith('frieza'):
        left = -round(width * {9: .63, 10: .47, 16: .68, 118: .69}.get(code, .60))
    if code in (35, 36):
        # Align the planted ankle with the stance, allowing the kick to extend.
        left = -round(width * (.54 if slug.endswith('frieza') else .32))
    return left, bottom


def layouts(r, before, changes, slot, expected, aliases):
    audit = r.audit
    slots = r.fighter_slots(before, slot)
    for code, (index, pixels, objects, left, bottom) in expected.items():
        physical = aliases.get(code, audit.physical_pose(before, slot, code))
        dx, dy = struct.unpack_from('bb', before, 0x28000 + slot*256 + physical*2)
        top = bottom - pixels.shape[0]
        layout = b''.join(struct.pack('bbBB', left-dx+x, top-dy+y, tile, size)
                          for x, y, tile, size in objects) + b'\x80'
        graphics, mapping = slots[code]
        changes.write(graphics, struct.pack('<H', index))
        changes.write(mapping, changes.store(layout))


def verify(r, base, original, before, changes, slot, slug, prior, expected):
    audit = r.audit
    patch = combined(r, slot, base, original, changes)
    final = r.br.Writes(slot)
    final.chunks = unpack(base, patch)
    after = r.apply_writes(base, final)
    if after != r.apply_writes(before, changes):
        raise ValueError('Invalid incremental patch')
    for code, old in enumerate(prior):
        actual = audit.decode(after, slot, code)
        if code in expected:
            idx, pixels, _, left, bottom = expected[code]
            valid = (actual[0] == idx and r.np.array_equal(actual[1], pixels)
                     and actual[2:4] == (left, bottom) and actual[6] <= 17)
        else:
            valid = (actual[0] == old[0] and r.np.array_equal(actual[1], old[1])
                     and actual[2:] == old[2:])
        if not valid:
            raise ValueError(f'{slug}/{slot}: invalid display {code}')
    return patch, after


def install(r, base, original, slot, slug, art):
    initial = r.br.Writes(slot)
    initial.chunks = original
    before = r.apply_writes(base, initial)
    changes = reserve(r, slot, before, original)
    prior, expected = allocate(r, before, changes, slot, slug, art, roster_origin)
    if slug in ('jiren', 'broly', 'granolah', 'hit', 'moro'):
        # The old lateral apex was a damage drawing. Retain the actual hit
        # codes and use the previously approved vertical jump at the apex.
        index, pixels, _, _, *_ = prior[122]
        _, objects = r.pack_checked(pixels)
        expected[11] = (index, pixels, objects, -(pixels.shape[1]//2), 8)
    aliases = {}
    if slug != 'beast':
        aliases = {123: 11, 121: 75} if slot in (0, 1) else {127: 11}
        for alias, physical in aliases.items():
            source = 10 if physical == 11 else 74
            if source in expected:
                expected[alias] = expected[source]
            else:
                index, pixels, left, bottom, *_ = prior[source]
                _, objects = r.pack_checked(pixels)
                expected[alias] = (index, pixels, objects, left, bottom)
            pivots = 0x28000 + slot*256
            changes.write(pivots + alias*2, before[pivots+physical*2:pivots+physical*2+2])
    layouts(r, before, changes, slot, expected, aliases)
    route = route_motion(r, changes, before, slot) if aliases else None
    patch, after = verify(r, base, original, before, changes, slot, slug, prior, expected)
    return patch, after, sorted(expected), route


def build(archive, workshop, masters, roms, work, destination):
    import hd_roster as r
    prefix, files, tail, manifest = read_archive(archive)
    output, data = reduce_art(masters, workshop, work, roms)
    report = {}
    check = work / 'composed'
    check.mkdir(exist_ok=True)
    index = (roms / 'manifest.json').read_bytes()
    (check / 'manifest.json').write_bytes(index)
    targets = {slug for rows in ROWS for slug, *_ in rows}
    for entry in json.loads(index):
        slug, slot = entry['slug'], entry['slot']
        key = f"{entry['id']}:{slot}"
        info = manifest['slots'][key]
        base = (roms / entry['file']).read_bytes()
        original = base64.b64decode(files[info['url']][1])
        if sha(original) != info['sha256']:
            raise ValueError(f'Corrupt patch {key}')
        chunks = unpack(base, original)
        if slug not in targets:
            w = r.br.Writes(slot)
            w.chunks = chunks
            after = r.apply_writes(base, w)
        else:
            art = read_art(r, output, data, slug)
            patch, after, codes, route = install(r, base, chunks, slot, slug, art)
            if route:
                info['motion'] = route
            report[key] = dict(slug=slug, codes=codes)
            files.pop(info['url'])
            url = f"cartridges/hd-combat-{entry['id']}-{slot}-{sha(patch)[:16]}.bin"
            files[url] = ['application/octet-stream', base64.b64encode(patch).decode()]
            info.update(url=url, sha256=sha(patch), bytes=len(patch))
        (check / entry['file']).write_bytes(after)
    if len(report) != 20 or len(manifest['slots']) != 27:
        raise ValueError('Unexpected roster')
    (work / 'changes.json').write_text(json.dumps(report, indent=2))
    document = json.dumps(manifest, ensure_ascii=False, separators=(',', ':')) + '\n'
    files[MANIFEST][1] = base64.b64encode(document.encode()).decode()
    page = prefix + json.dumps(files, sort_keys=True, separators=(',', ':')) + tail
    anchor = '    // Retain the native walk helper and relocate both of its returns.'
    if page.count(anchor) != 1:
        raise ValueError('Missing motion-3 dispatcher')
    page = page.replace(anchor, Path(__file__).with_name('link-roster.js').read_text() + anchor)
    with zipfile.ZipFile(archive) as source, zipfile.ZipFile(destination, 'x') as out:
        for entry in source.infolist():
            content = page.encode() if entry.filename == 'index.html' else source.read(entry.filename)
            out.writestr(entry, content, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(destination) as out:
        if out.testzip() or out.read('index.html') != page.encode():
            raise ValueError('Archive verification failed')
    print(destination, destination.stat().st_size, sha(destination.read_bytes()), sha(page.encode()))


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('archive', 'workshop', 'masters', 'roms', 'work', 'destination'):
        parser.add_argument(name, type=lambda s: Path(s).resolve())
    args = parser.parse_args()
    sys.path.insert(0, str(args.workshop / 'snes-v23'))
    build(**vars(args))
