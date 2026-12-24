"""Install reviewed Motion 5 cells into an unmodified Motion 4 archive."""
import argparse
import base64
import json
from pathlib import Path
import struct
import subprocess
import sys
import zipfile

import roster_motion as previous
from roster_motion import sha

SOURCE = '538879b17b6ab947cbc4ef6fceaa8c61ec40c1e1d8da8e0631e6dc6e05aab063'
PAIRS = [
    [('ui', 83), ('god', 83)], [('ssb', 87), ('rose', 87)],
    [('blue', 82), ('trunks', 78)], [('beerus', 94), ('jiren', 91)],
    [('golden-frieza', 67), ('black-frieza', 67)],
    [('broly', 97), ('beast', 88)], [('granolah', 78), ('hit', 89)],
]
# Master, position, and the length of an upright body on this master.
AIR = {
    'ui': ('sky3', 0, 420), 'god': ('sky3', 2, 420),
    'ego': ('sky3', 4, 420), 'moro': ('sky3', 6, 420),
    'trunks': ('air0', 2, 410), 'broly': ('sky0', 4, 424),
    'beast': ('sky0', 6, 420), 'granolah': ('sky1', 0, 410),
    'hit': ('air1', 2, 410), 'golden-frieza': ('sky1', 4, 392),
    'black-frieza': ('sky1', 6, 392), 'beerus': ('sky2', 4, 413),
    'jiren': ('air2', 6, 410),
}
# Three blues for skin, warm browns for fur, ivory for the horns, plum trousers.
MORO = [[0, 0, 255], [239, 222, 165], [189, 181, 156], [107, 156, 189],
        [66, 107, 148], [173, 107, 57], [132, 123, 115], [99, 57, 33],
        [148, 82, 140], [33, 66, 90], [99, 49, 90], [66, 33, 66],
        [66, 41, 33], [24, 41, 57], [41, 24, 41], [16, 8, 24]]


def pages():
    for slug, height in [('moro', 83), ('ego', 82)]:
        for i in range(6):
            prefix = 'brow' if slug == 'ego' and i in (0, 2, 3, 5) else slug
            name = 'walkm' if slug == 'moro' and i == 5 else f'{prefix}{i}'
            yield slug, name, i, 414, height
    for i, pair in enumerate(PAIRS):
        for slug, height in pair:
            yield slug, f'shift{i}', 0, 408, height
    heights = {name: h for row in PAIRS for name, h in row}
    heights.update(moro=83, ego=82)
    for slug, (name, _, measure) in AIR.items():
        yield slug, name, 6, measure, heights[slug]


def reduce_art(masters, workshop, work, revision=None):
    raw = work / 'raw'
    raw.mkdir(exist_ok=True, parents=True)
    jobs, calibration = [], {}
    reviewed = json.loads(Path(__file__).with_name('retreat-masters.json').read_bytes())
    for slug, name, page, measure, height in pages():
        source = masters / (name + '.png')
        if sha(source.read_bytes()) != reviewed['masters'][source.name]:
            raise ValueError(f'Unreviewed HD source: {name}')
        positions = {i for n, i in selected_cells(slug).values() if n == page}
        if page == 4:
            positions.add(5)  # winner
        if sorted(positions) != reviewed['selected'][name][slug]:
            raise ValueError(f'Unreviewed selection: {name} {slug}')
        key = f'{slug}-r{page}'
        dest = raw / (key + '.png')
        if not dest.is_symlink():
            dest.symlink_to(source.resolve())
        if dest.resolve() != source.resolve():
            raise ValueError(f'Use a fresh work directory for {source}')
        cells = [dict(id=2*i, codes=[], size=[65, 78]) for i in range(8)]
        if page == 4:
            cells[2]['size'] = [82, 23]  # lying down
        calibration[key] = {str(c['id']): dict(landmarkScale=dict(
            sourceLength=measure, targetLength=height, sourcePageWidth=1774,
            label='standing height on reference row')) for c in cells}
        jobs.append(dict(key=key, slug=slug, cols=4, rows=2, page=page+1, cells=cells))
    # Register highlight and iris indices against the exact HD face.
    ink = json.loads(Path(__file__).with_name('retreat-ink.json').read_bytes())
    for key, entries in ink.items():
        for cell, accents in entries.items():
            calibration[key][cell]['inkAccents'] = accents
    if revision:
        revision.add_jobs(raw, jobs, calibration)
    tools = workshop / 'tools/hd_repertoire'
    # Original material corrections contain registered marks for other cels
    # (including Moro's old black shirt). Use direct palette matching here.
    for hook in ('rose-material.py', 'material-ramps.py', 'granolah-material.py'):
        (work / hook).write_text('def refine(slug, rgb, mask, size, indices, palette):\n    return indices\n')
    colors = json.loads((tools / 'palettes.json').read_bytes())
    colors['moro'] = MORO
    for filename, obj in [('jobs', jobs), ('calibration', calibration), ('palettes', colors)]:
        (work / f'{filename}.json').write_text(json.dumps(obj))
    output = work / 'atlas'
    subprocess.run([sys.executable, tools / 'build_atlases.py', '--work', work,
                    '--input', raw, '--output', output, '--game-assets', raw,
                    '--roms', raw, '--workers', '3'], check=True)
    for file, digest in reviewed['exports'].items():
        if sha((output / file).read_bytes()) != digest:
            raise ValueError(f'Palette or drawing differs from review: {file}')
    return output, json.loads((output / 'hd-repertoire-manifest.json').read_bytes())


def selected_cells(slug):
    if slug not in ('moro', 'ego'):
        for pair in PAIRS:
            for row, (name, _) in enumerate(pair):
                if slug == name:
                    result = {20: (0, row*4+1)}
                    if slug != 'blue':  # Blue uses jump 7 during takeoff
                        result[19] = (0, row*4)
                    if slug not in AIR:
                        return result
                    pos = AIR[slug][1]
                    result[10] = (6, pos)
                    if slug == 'ui':
                        result.update({122: (6, pos), 123: (6, pos+1), 124: (6, pos)})
                    elif slug in ('god', 'trunks'):
                        result[123] = (0, 7)
                    elif slug not in ('beerus', 'beast'):
                        result[127] = (6, pos+1) if slug == 'broly' else (0, row*4+3)
                    return result
        raise ValueError(slug)

    # All unused fallback records have the old costume too. Explicitly map them
    # to the new idle instead of guessing that any unobserved action is a hit.
    cells = dict.fromkeys(range(128), 0)
    common = {
        1: [2], 2: [3], 3: [4], 4: [5], 5: [6, 41, 43, 61, 62, 68, 69],
        6: [14, 15], 7: [12, 13, 51], 8: [7, 8, 11, 45, 47],
        9: [9], 10: [10], 11: [16], 12: [18], 13: [20], 40: [19],
        16: [26, 27, 29, 31], 17: [30, 32], 18: [35], 19: [36, 40],
        20: [42], 21: [44], 23: [48], 24: [74], 41: [75, 76],
        26: [52], 27: [77], 28: [78], 29: [79], 30: [112],
        32: [119], 33: [118], 34: [67], 35: [71], 36: [72], 46: [120],
        42: [65, 66],
    }
    if slug == 'ego':
        unique = {
            2: [23], 4: [22], 5: [70], 7: [53, 83], 8: [17, 80, 81, 82],
            15: [123], 16: [33], 17: [34, 84], 18: [28, 37, 39, 113, 116, 117],
            19: [38], 22: [46], 23: [115], 24: [121], 31: [114], 33: [64],
        }
    else:
        unique = {
            7: [22, 23, 63, 70], 8: [17, 39, 122], 15: [127],
            16: [113, 114], 17: [28, 56, 115], 19: [46],
            22: [121], 30: [117], 31: [116], 32: [64],
        }
        common.update({44: common.pop(2), 47: common.pop(3), 45: common.pop(46), 46: common.pop(4)})
    seen = set()
    for group in (common, unique):
        for cell, codes in group.items():
            if seen.intersection(codes):
                raise ValueError(f'{slug}: duplicate display')
            seen.update(codes)
            cells.update(dict.fromkeys(codes, cell))
    cells[10] = 48 + AIR[slug][1]
    return {code: divmod(i, 8) for code, i in cells.items()}


def origin(slug, code, pixels, prior):
    width = pixels.shape[1]
    bottom = prior[1][3]
    center = .5
    if slug in ('moro', 'ego'):
        cell = selected_cells(slug)[code]
        pose = 8*cell[0] + cell[1]
        if pose in (8, 9, 10, 11, 15, 22, 23) or code == 10:
            bottom = 9
        if pose in (32, 33, 34, 42):
            bottom = prior[code][3]
        center = {9: .59, 12: .61, 13: .4, 17: .34, 19: .31, 20: .35,
                  21: .33, 22: .39, 23: .38, 26: .36, 27: .39, 31: .43}.get(pose, .5)
    elif code not in (19, 20):
        bottom = 9
    if slug.endswith('frieza') or slug == 'beerus':
        center = .62
    return -round(width * center), bottom


def reuse_tiles(r, before, changes, slot, art):
    """Reuse only retired tile payloads inside a fully replaced combat bank."""
    if set(art) != set(range(128)):
        raise ValueError('Partial reskin')
    low, high = r.STORAGE[slot]
    spans = {}
    for graphics, _ in r.fighter_slots(before, slot):
        record = r.descriptor(r.read(before, graphics, 2))
        at = r.audit.address_at(before, record)
        size = r.read(before, record+3, 2)
        if low <= at < at + size <= high:
            spans[at] = size
    for _, _, _, raw, _ in art.values():
        if raw in changes.shared:
            continue
        fit = min(((size, at) for at, size in spans.items() if size >= len(raw)), default=None)
        if fit:
            _, at = fit
            del spans[at]
            changes.shared[raw] = r.br.ptr(at)
            changes.write(at, raw)


def selection(files, out, page, slug):
    # The static selector uses the very same indexed cel as the idle display.
    x, y, w, h = page['cells'][0]['box']
    for suffix, crop in [('', (x, y, w, h)), ('-portrait', (x+(w-48)//2, y, 48, 48))]:
        a, b, width, height = crop
        png = subprocess.check_output([
            'ffmpeg', '-loglevel', 'error', '-i', out / page['pixel'], '-vf',
            f'format=rgba,crop={width}:{height}:{a}:{b}', '-frames:v', '1',
            '-f', 'image2pipe', '-vcodec', 'png', '-'])
        files[f'assets/{slug}{suffix}.png'][1] = base64.b64encode(png).decode()


def victory(r, changes, before, slot, slug, page, out):
    # Both original result cards have two empty speech overlay lists.
    for phase in (1, 2):
        at = r.audit.address_at(before, 0x1f1ed6+9*slot+3*phase)
        if before[at] != 128:
            raise ValueError('Unexpected speech overlay')
    cell = page['cells'][5]
    x, y, w, h = cell['box']
    winner = dict(id=cell['id'], pixelOrigin=[x, y], nativeSize=[w, h], expressions=[0, 1, 2])
    meta = dict(pages=[dict(pixel=page['pixel'], cells=[winner])])
    (out / 'hd-victory.json').write_text(json.dumps(dict(fighters={slug: meta})))
    colors = r.audit.rgb(before, r.audit.decode(before, slot, 1)[7])
    changes.write(r.audit.address_at(before, r.descriptor(64+slot)+5)+2, r.br.palette_bytes(colors)[2:])
    if not r.install_victory(changes, r.apply_writes(before, changes), slot, None, slug, out):
        raise ValueError('Missing result card')


def route_landing(r, writes, rom, slot, alias):
    """Reuse the original diagonal during the return of a backward jump."""
    from forms.frieza_reach import assemble, rom_addr
    routes = []
    for page, base in ((5, 0x137ee9), (6, 0x14063b)):
        pg = f'{page:02x}'
        action = '0c' if slot == 2 else '06'
        selector = assemble([
            f'ad 00 {pg} c9 {slot:02x}', 'bne old', f'ad 41 {pg}', 'bne old',
            f'ad 40 {pg} c9 {action}', 'bne old', f'ad 0a {pg} c9 09', 'bne old',
            f'a9 {alias:02x} cd 0b {pg} 6b', 'old:', '5c ' + rom_addr(base+33).hex()])
        walk = writes.store(rom[base+12:base+40])
        routes.append([base, list(writes.store(selector)), len(selector)-3, list(walk)])
    return dict(routes=routes, landingOnly=alias)


def blue_landing(r, writes, rom):
    """Keep Blue's two shot aliases intact on all three graphics paths."""
    from forms.frieza_reach import assemble
    for page, site in ((5, 0x3836d), (6, 0x382c0)):
        pg = f'{page:02x}'
        if rom[site] != 0x22:
            raise ValueError('Blue OAM dispatcher')
        wrapper = assemble([
            rom[site:site+4].hex(), '08 48', f'ad 00 {pg} c9 02', 'bne old',
            f'ad 0a {pg} c9 09', 'bne old', f'ad 0b {pg} c9 7d', 'bne old',
            f'68 28 ad 0b {pg} 6b', 'old:', '68 28 6b'])
        writes.write(site, b'\x22'+writes.store(wrapper))
    for site, check, result in [(0x14f426, '1c', '28 a9 09 95 0a b5 1c 95 0b 6b'),
                                (0x14f466, '0b', '28 a9 09 6b')]:
        if rom[site] != 0x5c:
            raise ValueError('Blue alias dispatch')
        wrapper = assemble(['08 b5 00 c9 02', 'bne old', f'b5 {check} c9 7d', 'bne old',
                            result, 'old:', '28', rom[site:site+4].hex()])
        writes.write(site, b'\x5c'+writes.store(wrapper))


def beast_landing(writes, rom):
    """Extend Beast's existing private lookup. 121..127 belong to his dive."""
    # The four dispatchers share a last comparison against $7D. Branch
    # through their own unused padding on a miss, then resume the old path.
    for site, new, resume in [(0x3fea60, 'a9 09', 'cd 0a 05'),
                              (0x3feb00, 'a9 09', 'cd 0a 06'),
                              (0x3feba0, 'a9 09', '95 0a'),
                              (0x3fec40, '68 28 a9 09 6b', None)]:
        branch = rom.index(bytes.fromhex('c9 7d d0'), site, site+0x50) + 2
        old = branch+2+rom[branch+1]
        free = site+0x70
        extra = bytes.fromhex('c9 5e d0') + struct.pack('b', old-(free+4)) + bytes.fromhex(new)
        if resume:
            dest = rom.index(bytes.fromhex(resume), branch, old)
            extra += bytes([0x80]) + struct.pack('b', dest-(free+len(extra)+2))
        if any(rom[free:free+len(extra)]):
            raise ValueError('Beast alias padding occupied')
        writes.write(branch+1, struct.pack('b', free-(branch+2)))
        writes.write(free, extra)


def install(r, base, original, slot, slug, art, out, pages):
    initial = r.br.Writes(slot)
    initial.chunks = original
    before = r.apply_writes(base, initial)
    changes = previous.reserve(r, slot, before, original)
    palette_rom = before
    if slug == 'moro':
        reuse_tiles(r, before, changes, slot, art)
        palette = r.audit.decode(before, slot, 1)[7]
        for i, ramp in enumerate(r.br.profile_palettes(slug, r.np.uint8(MORO))):
            changes.write(palette + 32*i + 2, ramp[2:])
        palette_rom = r.apply_writes(before, changes)
    prior, expected = previous.allocate(r, palette_rom, changes, slot, slug, art, origin, reuse=slug in ('moro', 'ego'))
    # On a retreat the game reverses its physical jump animation. Give the
    # last four to ten frames their own display without changing forward 9.
    route = None
    if slug in ('blue', 'rose', 'ssb', 'beast'):
        alias = {'blue': 125, 'beast': 94}.get(slug, 124)
        if 10 in expected:
            expected[alias] = expected[10]
        else:
            index, pixels, left, bottom, *_ = prior[10]
            _, objects = r.pack_checked(pixels)
            expected[alias] = (index, pixels, objects, left, bottom)
        route = route_landing(r, changes, before, slot, alias)
        if slug == 'blue':
            blue_landing(r, changes, before)
        if slug == 'beast':
            beast_landing(changes, before)
    elif slug not in ('ui', 'beerus'):
        alias = 124 if slot in (0, 1) else 126 if slug.endswith('frieza') and slot == 5 else 125
        expected[alias] = expected[10]
        route = previous.route_motion(r, changes, before, slot, alias)
    if route:
        pivots = 0x28000 + slot*256
        changes.write(pivots + alias*2, before[pivots+18:pivots+20])
    previous.layouts(r, before, changes, slot, expected, {alias: 9} if route else {})
    if slug in ('moro', 'ego'):
        victory(r, changes, palette_rom, slot, slug, pages[4], out)
    patch, after = previous.verify(r, base, original, before, changes, slot, slug, prior, expected)
    return patch, after, route, sorted(expected), alias if route else None


def build(archive, workshop, masters, roms, work, destination, ego_masters=None, motion_five=None):
    import hd_roster as r
    prefix, files, tail, manifest = previous.read_archive(archive, SOURCE)
    revision = None
    if ego_masters or motion_five:
        from ego_motion import EgoRevision
        revision = EgoRevision(ego_masters, motion_five, selected_cells('ego'))
    output, data = reduce_art(masters, workshop, work, revision)
    if revision:
        revision.check_exports(output, data)
    report = {}
    check = work / 'composed'
    check.mkdir(exist_ok=True)
    index = (roms / 'manifest.json').read_bytes()
    (check / 'manifest.json').write_bytes(index)
    for entry in json.loads(index):
        slug, slot = entry['slug'], entry['slot']
        key = f"{entry['id']}:{slot}"
        info = manifest['slots'][key]
        base = (roms / entry['file']).read_bytes()
        original = base64.b64decode(files[info['url']][1])
        if sha(original) != info['sha256']:
            raise ValueError(f'Corrupt patch {key}')
        chunks = previous.unpack(base, original)
        selected = selected_cells(slug)
        if revision and slug == 'ego':
            selected.update(revision.overrides)
        art = previous.read_art(r, output, data, slug, selected)
        sheets = data['fighters'][slug]['pages']
        patch, after, route, codes, alias = install(r, base, chunks, slot, slug, art, output, sheets)
        if slug in ('moro', 'ego'):
            selection(files, output, sheets[selected[1][0]], slug)
        if revision:
            revision.check_bank(r, key, slot, slug, base, patch, after)
        if route:
            info['motion'] = route
            selected[alias] = selected.get(10, 'motion-4/display-10')
        report[key] = dict(slug=slug, codes=codes, sources=selected)
        files.pop(info['url'])
        url = f"cartridges/hd-combat-{entry['id']}-{slot}-{sha(patch)[:16]}.bin"
        files[url] = ['application/octet-stream', base64.b64encode(patch).decode()]
        info.update(url=url, sha256=sha(patch), bytes=len(patch))
        (check / entry['file']).write_bytes(after)
    if len(report) != 27 or set(report) != set(manifest['slots']):
        raise ValueError('Unexpected roster')
    (work / 'changes.json').write_text(json.dumps(report, indent=2))
    document = json.dumps(manifest, ensure_ascii=False, separators=(',', ':')) + '\n'
    files[previous.MANIFEST][1] = base64.b64encode(document.encode()).decode()
    page = prefix + json.dumps(files, sort_keys=True, separators=(',', ':')) + tail
    linker = Path(__file__).with_name('link-roster.js').read_text()
    if page.count(linker) != 1:
        raise ValueError('Missing motion-4 linker')
    page = page.replace(linker, Path(__file__).with_name('link-retreat.js').read_text())
    with zipfile.ZipFile(archive) as source, zipfile.ZipFile(destination, 'x') as out:
        for entry in source.infolist():
            content = page.encode() if entry.filename == 'index.html' else source.read(entry.filename)
            out.writestr(entry, content, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(destination) as out:
        if out.testzip() or out.read('index.html') != page.encode():
            raise ValueError('Archive verification failed')
    print(destination, destination.stat().st_size, sha(destination.read_bytes()), sha(page.encode()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('archive', 'workshop', 'masters', 'roms', 'work', 'destination'):
        parser.add_argument(name, type=lambda s: Path(s).resolve())
    parser.add_argument('--ego-masters', type=Path)
    parser.add_argument('--motion-five', type=Path)
    args = parser.parse_args()
    sys.path.insert(0, str(args.workshop / 'snes-v23'))
    build(**vars(args))
