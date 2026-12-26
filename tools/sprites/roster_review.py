"""Rebuild Motion 7 from the sealed Motion 6 release and reviewed HD sheets."""
import argparse
import base64
import csv
import json
from pathlib import Path
import subprocess
import sys
import zipfile

from retreat_motion import MORO
import roster_motion as prior
from roster_motion import sha

SOURCE = '007b2ea8c00dd24f1612acbcd7ac1a3c4b3e67d72064e2464c293873fef74ebe'
REVIEW = Path(__file__).with_name('pose-review.json')


def check_review(review, rows):
    marks = {(row['fighter'], row['sheet'], row['position']): row for row in rows}
    if len(marks) != len(rows) or len(marks) != 43:
        raise ValueError('Missing or duplicated measurements')
    for item in review:
        if item['fighter'] == 'ego':
            continue
        for pos, codes in item['cells'].items():
            key = item['fighter'], item['sheet'], pos
            mark = marks.get(key)
            source, target = item['scale']
            source = item.get('sourceLengths', {}).get(pos, source)
            if (not mark or mark['source_sha'] != item['source']
                    or [int(c, 16) for c in mark['codes_hex'].split()] != codes
                    or (source, target) != (int(mark['source']), int(mark['target']))):
                raise ValueError(f'Scale or pose review required for {key}')
    selected = {(i['fighter'], i['sheet'], pos) for i in review
                if i['fighter'] != 'ego' for pos in i['cells']}
    if selected != marks.keys():
        raise ValueError('Unused measurements')
    return marks


def prepare(masters, workshop, work, review):
    raw = work / 'raw'
    raw.mkdir(exist_ok=True, parents=True)
    jobs, calibration, mapping = [], {}, {}
    for n, item in enumerate(review):
        slug = item['fighter']
        key = slug + '-' + item['sheet']
        sheet = (masters / (item['sheet'] + '.png')).resolve()
        if sha(sheet.read_bytes()) != item['source']:
            raise ValueError(f'Unreviewed source {key}')
        target = raw / (key + '.png')
        if not target.is_symlink():
            target.symlink_to(sheet)
        if target.resolve() != sheet or key in calibration:
            raise ValueError(f'Unexpected master for {key}')
        jobs.append(dict(key=key, slug=slug, page=n+1, rows=2, cols=4,
                         cells=[dict(id=i*2, codes=[], size=[65, 78]) for i in range(8)]))
        src, dst = item['scale']
        calibration[key] = {str(i*2): dict(landmarkScale=dict(
            sourcePageWidth=1774, sourceLength=item.get("sourceLengths", {}).get(str(i), src), targetLength=dst,
            label='reviewed anatomical scale')) for i in range(8)}
        for pos, accent in item.get('ink', {}).items():
            calibration[key][str(int(pos)*2)]['inkAccents'] = accent
        edits = mapping.setdefault(slug, {})
        for pos, codes in item['cells'].items():
            for code in codes:
                if int(pos) not in range(8) or code not in range(128) or code in edits:
                    raise ValueError(f'Invalid or repeated assignment {key}/{pos}/{code}')
                edits[code] = n, int(pos)
    tools = workshop / 'tools/hd_repertoire'
    colors = json.loads((tools / 'palettes.json').read_bytes())
    colors['moro'] = MORO
    # Match the Motion 5 reduction pipeline. Old hand-registered material
    # passes target different outlines and would corrupt these masters.
    for hook in ('rose-material.py', 'material-ramps.py', 'granolah-material.py'):
        (work / hook).write_text('def refine(slug, rgb, mask, size, indices, palette):\n    return indices\n')
    for name, obj in [('jobs', jobs), ('calibration', calibration), ('palettes', colors)]:
        (work / (name + '.json')).write_text(json.dumps(obj))
    output = work / 'atlas'
    subprocess.run([sys.executable, tools / 'build_atlases.py', '--work', work,
                    '--input', raw, '--output', output, '--game-assets', raw,
                    '--roms', raw, '--workers', '3'], check=True)
    data = json.loads((output / 'hd-repertoire-manifest.json').read_bytes())
    return output, data, mapping


def origin(slug, code, pixels, before):
    # Register the point of support, keeping the hitbox and the SNES pivot.
    if slug == 'ui' and code not in (11, 16):
        return before[code][2:4]
    bottom = before[1][3]
    if code in (9, 11, 16, 122, 127):
        bottom = 9
    if code == 18:
        bottom = before[18][3]
    center = {9: .59, 17: .56, 18: .58, 35: .38, 36: .31, 40: .32}.get(code, .5)
    if slug.endswith('frieza'):
        center = .68
    if slug == 'beerus':
        center = {35: .42, 36: .32, 118: .5, 119: .57}.get(code, .62)
    return -round(pixels.shape[1] * center), bottom


UI_REST = '01ade5b57c6c26d6578a90c7fab741f0d00d59fe647e0706179971ba05228cf2'


def register_ui_rest(r, before, slot, art):
    # The existing idle is shared by the two breathing frames and several
    # fallback displays. Match by indexed body hash, preserving each pivot.
    for code in range(128):
        _, old, *_, addr = r.audit.decode(before, slot, code)
        if sha(old.tobytes()) != UI_REST:
            continue
        pixels = old.copy()
        # Silver brow above a narrow ivory/dark eye. Retain the hair lock.
        pixels[15, 19:21] = [14, 14]
        pixels[16, 19:21] = [4, 5]
        pixels[17, 19:22] = [15, 1, 4]
        raw, objects = r.pack_checked(pixels)
        art[code] = (dict(pixelSHA=sha(pixels.tobytes())), pixels,
                     r.audit.rgb(before, addr), raw, objects)
    if not {0, 1, 2} <= art.keys():
        raise ValueError('Unrecognized Ultra Instinct idle')


def register_faces(r, before, writes, slot, art):
    # Reuse the exact tile records for the facial contrast pass. Changes are
    # limited to a small patch of opaque skin adjacent to each existing eye.
    original = [r.audit.decode(before, slot, code) for code in range(128)]
    expected, records = {}, {}
    low, high = r.STORAGE[slot]
    for code, (cell, pixels, palette, raw, objects) in art.items():
        record, old, left, bottom, size, _, _, addr = original[code]
        if old.shape != pixels.shape or not r.np.array_equal(old != 0, pixels != 0):
            raise ValueError(f'Changed Ultra Ego silhouette {code}')
        y, x = r.np.where(old != pixels)
        if (not 1 <= len(x) <= 6 or max(x)-min(x) > 3 or max(y)-min(y) > 2
                or not set(pixels[y, x]) <= {8, 9, 10}
                or not r.np.array_equal(palette[1:], r.audit.rgb(before, addr)[1:])):
            raise ValueError(f'Unregistered Ultra Ego contrast change {code}')
        start = r.audit.address_at(before, r.descriptor(record))
        if not low <= start < start+size <= high or len(raw) != size:
            raise ValueError(f'Changed Ultra Ego tile layout {code}')
        if start not in records:
            writes.write(start, raw)
            records[start] = raw
        if records[start] != raw:
            raise ValueError(f'Conflicting Ultra Ego aliases {code}')
        expected[code] = (record, pixels, objects, left, bottom)
    return original, expected


def install(r, base, old, slug, slot, art):
    initial = r.br.Writes(slot)
    initial.chunks = prior.unpack(base, old)
    before = r.apply_writes(base, initial)
    if slug == 'ui':
        register_ui_rest(r, before, slot, art)
    writes = prior.reserve(r, slot, before, initial.chunks)
    if slug == 'ego':
        original, expected = register_faces(r, before, writes, slot, art)
    else:
        original, expected = prior.allocate(r, before, writes, slot, slug, art, origin)
        prior.layouts(r, before, writes, slot, expected, {})
    patch, result = prior.verify(r, base, initial.chunks, before, writes, slot, slug, original, expected)
    for code in art:
        if r.np.array_equal(original[code][1], r.audit.decode(result, slot, code)[1]):
            raise ValueError(f'Redundant replacement {slug}/{code}')
    return patch, result


def build(archive, workshop, masters, roms, work, destination):
    sys.path.insert(0, str(workshop / 'snes-v23'))
    import hd_roster as r
    prefix, files, tail, manifest = prior.read_archive(archive, SOURCE)
    review = json.loads(REVIEW.read_bytes())
    with REVIEW.with_name('pose-scale.tsv').open() as stream:
        marks = check_review(review, list(csv.DictReader(stream, delimiter='\t')))
    output, data, mapping = prepare(masters, workshop, work, review)
    for item in review:
        name = f"hd-repertoire-{item['fighter']}-{item['sheet']}-pixel.png"
        if sha((output / name).read_bytes()) != item['indexed']:
            raise ValueError(f'Changed indexed export {name}')
        if item['fighter'] != 'ego':
            page = next(p for p in data['fighters'][item['fighter']]['pages'] if p['pixel'] == name)
            for pos in item['cells']:
                mark = marks[item['fighter'], item['sheet'], pos]
                cell = page['cells'][int(pos)]
                if (cell['pixelSHA'] != mark['pixel_sha']
                        or cell['box'][2:] != [int(mark['width']), int(mark['height'])]):
                    raise ValueError(f'Native cell has changed {name}/{pos}')
    drawings = {slug: prior.read_art(r, output, data, slug, cells) for slug, cells in mapping.items()}
    check = work / 'composed'
    check.mkdir(exist_ok=True)
    index = (roms / 'manifest.json').read_bytes()
    (check / 'manifest.json').write_bytes(index)
    entries = json.loads(index)
    if set(mapping) != {e['slug'] for e in entries}:
        raise ValueError('Expected the complete roster')
    report = {}
    for entry in entries:
        slug, slot = entry['slug'], entry['slot']
        key = f"{entry['id']}:{slot}"
        info = manifest['slots'][key]
        base = (roms / entry['file']).read_bytes()
        old = base64.b64decode(files[info['url']][1])
        if sha(old) != info['sha256']:
            raise ValueError(f'Corrupt input bank {key}')
        art = drawings.get(slug, {})
        patch, after = install(r, base, old, slug, slot, art)
        (check / entry['file']).write_bytes(after)
        report[key] = dict(slug=slug, codes=sorted(art), revised=sorted(art),
                           sources=mapping.get(slug, {}))
        files.pop(info['url'])
        url = f"cartridges/hd-combat-{entry['id']}-{slot}-{sha(patch)[:16]}.bin"
        files[url] = ['application/octet-stream', base64.b64encode(patch).decode()]
        info.update(url=url, sha256=sha(patch), bytes=len(patch))
    if len(report) != 27 or set(report) != set(manifest['slots']):
        raise ValueError('Unexpected roster')
    (work / 'changes.json').write_text(json.dumps(report, indent=2))
    document = json.dumps(manifest, ensure_ascii=False, separators=(',', ':')) + '\n'
    files[prior.MANIFEST][1] = base64.b64encode(document.encode()).decode()
    page = prefix + json.dumps(files, sort_keys=True, separators=(',', ':')) + tail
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
    build(**vars(parser.parse_args()))
