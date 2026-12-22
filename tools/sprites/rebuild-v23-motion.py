"""Rebuild the Goku UI and Beerus cels from the private V23 workshop."""
import argparse
import base64
import hashlib
import importlib
import json
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

BASE_SHA = '94aa0b676a1db624cf8119c30a98476db33ca062562c821aae0e247e4d6435cd'
MANIFEST = 'assets/hd-combat.json'
SLOTS = {'0:0', '5:5'}
REUSED_CELS = {'ui': {-1: 0}, 'beerus': {2: 0, 4: 0, 60: 10}}
BEERUS_JUMP = (0x07, 0x08, 0x0B)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def restore_composition_inputs(files, page, workshop, game):
    expected = dict(line.split('  ', 1)[::-1]
                    for line in (workshop / 'PRIVATE.sha256').read_text().splitlines())
    inline = {sha(script.encode()): script.encode()
              for script in re.findall(r'<script[^>]*>(.*?)</script>', page, re.S)}
    cartridge_inputs = [name for name in files if name.startswith('cartridges/')]
    for name in ('release.js', 'roster.js', 'assets/fighters.pack', *cartridge_inputs):
        data = inline[expected[name]] if name.endswith('.js') else base64.b64decode(files[name][1])
        if sha(data) != expected[name]:
            raise ValueError(f'Unexpected composition input: {name}')
        target = game / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)


def keep_beerus_upright(roster, rom, slot, writes, artworks):
    """Reuse the upright drawing for only the display entries sampled in a jump."""
    audit = roster.audit
    before = roster.apply_writes(rom, writes)
    slots = roster.fighter_slots(rom, slot)
    upright_graphics, _ = slots[0]
    drawing = before[upright_graphics:upright_graphics + 2]
    _, pixels, palette, _, objects = artworks[0]
    descriptor = roster.descriptor(int.from_bytes(drawing, 'little'))
    colors = audit.rgb(before, audit.address_at(before, descriptor + 5))
    if not roster.np.array_equal(colors[1:], palette[1:]):
        raise ValueError('The upright Beerus drawing uses a different palette')
    height, width = pixels.shape
    expected = {}
    for code in BEERUS_JUMP:
        graphics, mapping = slots[code]
        _, native, left, bottom, *_ = audit.decode(rom, slot, code)
        left += (native.shape[1] - width) // 2
        top = bottom - height
        physical = audit.physical_pose(rom, slot, code)
        dx, dy = struct.unpack_from('bb', rom, 0x28000 + slot * 256 + physical * 2)
        layout = b''.join(struct.pack('bbBB', left - dx + x, top - dy + y, tile, size)
                          for x, y, tile, size in objects) + b'\x80'
        writes.chunks[graphics] = drawing
        writes.chunks[mapping] = writes.store(layout)
        expected[code] = left, bottom
    after = roster.apply_writes(rom, writes)
    for code in range(128):
        decoded = audit.decode(after, slot, code)
        if code in expected:
            if (not roster.np.array_equal(decoded[1], pixels) or decoded[2:4] != expected[code]
                    or decoded[6] > 17):
                raise ValueError(f'Could not verify upright Beerus cel {code:02x}')
        else:
            prior = audit.decode(before, slot, code)
            if decoded[0] != prior[0] or not roster.np.array_equal(decoded[1], prior[1]) or decoded[2:] != prior[2:]:
                raise ValueError(f'Unrelated Beerus cel {code:02x} changed')


def compile_patches(workshop, scratch, files, page, original):
    tools = workshop / 'tools/hd_repertoire'
    game = scratch / 'local-v23'
    roms = scratch / 'roms'
    atlas = workshop / 'assets'
    guides = tools / 'jobs.json'
    review = tools / 'art-review.json'
    restore_composition_inputs(files, page, workshop, game)
    subprocess.run(['node', workshop / 'snes-v23/qa/compose-audit.cjs', game, roms], check=True)
    index = roms / 'manifest.json'
    entries = json.loads(index.read_bytes())
    index.write_text(json.dumps([entry for entry in entries if f"{entry['id']}:{entry['slot']}" in SLOTS]))

    baseline = scratch / 'baseline-atlas'
    baseline.mkdir()
    repertoire = json.loads((atlas / 'hd-repertoire.json').read_bytes())
    (baseline / 'hd-repertoire-manifest.json').write_text(json.dumps(repertoire))
    for slug in REUSED_CELS:
        for sheet in repertoire['fighters'][slug]['pages']:
            (baseline / sheet['pixel']).symlink_to(atlas / sheet['pixel'])

    sys.path.insert(0, str(workshop / 'snes-v23'))
    roster = importlib.import_module('hd_roster')

    def build(destination):
        roster.build(baseline, guides, roms, [review], destination,
                     workshop / 'goku-ui-native-pilot.zip', victory_assets=atlas,
                     require_complete=True)
        data = json.loads((destination / MANIFEST).read_bytes())['slots']
        if data.keys() != SLOTS:
            raise ValueError('This revision must build exactly the two intended slots')
        return data

    control = build(scratch / 'control')
    if control != {key: original['slots'][key] for key in SLOTS}:
        raise ValueError('The unmodified workshop must reproduce the published patches')

    # Export the airborne cel again from its existing HD master at the neutral scale.
    page_data = repertoire['fighters']['ui']['pages'][0]
    cells = {cel['id']: cel for cel in page_data['cells']}
    calibration = json.loads((tools / 'calibration.json').read_bytes())
    calibration[page_data['key']]['14'] = {'scaleMultiplier': cells[0]['sourceScale'] / cells[14]['sourceScale']}
    work = scratch / 'art-work'
    work.mkdir()
    (work / 'calibration.json').write_text(json.dumps(calibration))
    scaled = scratch / 'scaled-atlas'
    subprocess.run([sys.executable, tools / 'build_atlases.py', '--work', work,
                    '--input', workshop / 'masters/combat', '--output', scaled,
                    '--game-assets', atlas, '--roms', roms, '--workers', '1', page_data['key']], check=True)
    scaled_repertoire = json.loads((scaled / 'hd-repertoire-manifest.json').read_bytes())
    scaled_page = scaled_repertoire['fighters']['ui']['pages'][0]
    scaled_page['cells'] = [cel for cel in scaled_page['cells'] if cel['id'] == 14]
    cel = scaled_page['cells'][0]
    approved_scale = {'status': 'approved',
                      'pixelSHA': 'd0919525fe1346317c659fc2b58f7eea0d757d532b6940270dfcfc8c48c7a73e',
                      'hdBodySHA': 'eb8a6fb7ca63e0fe2f8de532106edd293d99c8f6a1ee5a9602c3b0b97b6c880b'}
    new_art, issues = roster.read_source(scaled, scaled_repertoire,
                                         {scaled_page['key']: {str(cel['id']): approved_scale}}, 'ui', False)
    if issues or new_art.keys() != {14}:
        raise ValueError(f'The scaled airborne cel did not match visual approval: {issues}')

    original_compile = roster.compile_slot

    def compile_slot(rom, slot, artworks, slug, *variants):
        selected = dict(artworks)
        for destination, source in REUSED_CELS[slug].items():
            codes = selected[destination][0]['codes']
            _, pixels, palette, raster, objects = artworks[source]
            # Keep each destination's physical pose and planted pivot.
            selected[destination] = ({'codes': codes}, pixels, palette, raster, objects)
        if slug == 'ui':
            selected.update(new_art)
        writes, art_ids, codes = original_compile(rom, slot, selected, slug, *variants)
        if slug == 'beerus':
            keep_beerus_upright(roster, rom, slot, writes, artworks)
        return writes, art_ids, codes

    roster.compile_slot = compile_slot
    patched = scratch / 'patched'
    entries = build(patched)
    for key, entry in entries.items():
        old = original['slots'][key]
        if entry['sha256'] == old['sha256'] or entry['codeList'] != old['codeList']:
            raise ValueError(f'Unexpected native patch result for {key}')
        del files[old['url']]
        payload = (patched / entry['url']).read_bytes()
        if sha(payload) != entry['sha256'] or len(payload) != entry['bytes']:
            raise ValueError(f'Invalid compiled patch for {key}')
        files[entry['url']] = ['application/octet-stream', base64.b64encode(payload).decode()]
        original['slots'][key] = entry


def rebuild(archive, workshop, output):
    if output.exists():
        raise FileExistsError(output)
    if sha(archive.read_bytes()) != BASE_SHA:
        raise ValueError('Supply the original published V23 ZIP')
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(archive) as source:
        page = source.read('index.html').decode()
        prefix, separator, after = page.partition('const files = ')
        if not separator:
            raise ValueError('No portable asset table')
        files, end = json.JSONDecoder().raw_decode(after)
        original = json.loads(base64.b64decode(files[MANIFEST][1]))
        compile_patches(workshop, Path(tmp), files, page, original)
        manifest = json.dumps(original, ensure_ascii=False, separators=(',', ':')) + '\n'
        files[MANIFEST][1] = base64.b64encode(manifest.encode()).decode()
        updated = prefix + separator + json.dumps(files, sort_keys=True, separators=(',', ':')) + after[end:]
        candidate = Path(tmp) / 'candidate.zip'
        with zipfile.ZipFile(candidate, 'w') as bundle:
            for entry in source.infolist():
                data = updated.encode() if entry.filename == 'index.html' else source.read(entry.filename)
                bundle.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        with zipfile.ZipFile(candidate) as bundle:
            if bundle.testzip() is not None or bundle.read('index.html').decode() != updated:
                raise ValueError('The portable archive failed verification')
        shutil.copyfile(candidate, output)
    print(output, output.stat().st_size, sha(output.read_bytes()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('original_zip', 'workshop', 'output'):
        parser.add_argument(name, type=lambda path: Path(path).resolve())
    args = parser.parse_args()
    rebuild(args.original_zip, args.workshop, args.output)
