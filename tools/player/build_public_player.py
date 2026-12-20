#!/usr/bin/env python3
"""Build the browser mod from a V23 player and a locally supplied French cartridge.

Usage: python build_public_player.py --player PATH --base PATH --output PATH
The output is static. Serve it over HTTPS or loopback HTTP. Only allow-listed
runtime assets and forward patches are exported. No cartridge file is written.
"""
import argparse
import hashlib
import io
import itertools
import json
from pathlib import Path
import re
import tempfile


FR_SHA = 'dd920a8f29dde8712a246a56d28ac0825d15c041d7f77f97dbeb37680751ce68'
FR_BYTES = 2 * 1024 * 1024
TEMPLATES = Path(__file__).resolve().parent / 'player-source'
MANIFEST = 'player-manifest.json'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def packed(obj):
    return (json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n').encode()


def replace_once(body, old, new):
    if body.count(old) != 1:
        raise ValueError(f'Unsupported player layout near {old[:80]!r}')
    return body.replace(old, new, 1)


def replace_between(body, start, end, new):
    """Replace one known block, preserving its terminating marker."""
    first = body.index(start)
    last = body.index(end, first)
    return replace_once(body, body[first:last], new)


def apply_ips(source, patch):
    if not (patch.startswith(b'PATCH') and patch.endswith(b'EOF')):
        raise ValueError('Malformed IPS patch')
    result = bytearray(source)
    cursor, end = 5, len(patch) - 3
    while cursor < end:
        address = int.from_bytes(patch[cursor:cursor + 3], 'big')
        length = int.from_bytes(patch[cursor + 3:cursor + 5], 'big')
        cursor += 5
        if not length or address + length > len(result) or cursor + length > end:
            raise ValueError('Invalid IPS extent')
        result[address:address + length] = patch[cursor:cursor + length]
        cursor += length
    return bytes(result)


def forward_ips(source, target):
    if len(source) != len(target) or len(target) >= 0x454F46:
        raise ValueError('Only equal-size French SNES cartridge revisions are supported')
    out = bytearray(b'PATCH')
    for different, positions in itertools.groupby(range(len(target)), lambda i: target[i] != source[i]):
        if different:
            first = last = next(positions)
            for last in positions:
                pass
            for at in range(first, last + 1, 65535):
                run = target[at:min(at + 65535, last + 1)]
                out.extend(at.to_bytes(3, 'big') + len(run).to_bytes(2, 'big') + run)
    return bytes(out) + b'EOF'


def runtime_html(source):
    page = source.replace('/v23/', '')
    # Each public deployment publishes one immutable file tree. Keep the
    # navigation query (fighters/arena) on the document alone.
    page = re.sub(r'((?:src|href)="[^"?#]+\.(?:js|css|png))\?[^"#]+(")', r'\1\2', page)
    page = replace_once(page, '<title>Dragon Ball Super · Super Butōden</title>', '<title>Dragon Ball Super 93 · Play</title>')
    page = replace_once(page, 'Dragon Ball Super main menu', 'Dragon Ball Super 93 main menu')
    page = replace_once(page, 'DRAGON BALL <em>SUPER</em>', 'DRAGON BALL <em>SUPER 93</em>')
    page = replace_once(page, '>SUPER BUTŌDEN</h1>', '>DRAGON BALL SUPER 93</h1>')
    page = replace_once(page, '<body data-view="boot">', '<body data-view="boot" data-cartridge="required">\n' + (TEMPLATES/'cartridge.html').read_text())
    page = replace_once(page, '</head>', '<link rel="stylesheet" href="cartridge.css"><link rel="stylesheet" href="controller.css"></head>')
    page = replace_once(page, 'initial-scale=1"', 'initial-scale=1,viewport-fit=cover"')
    page = re.sub(r'<a\b[^>]*\bdata-online-only\b[^>]*>[^<]*</a>', '', page)
    page = replace_once(page, '<a href="hd.html">HD sprite edition</a> · Reviewed artwork in DBS battles', 'HD sprite edition')
    page = replace_once(page, "location.protocol !== 'file:' && new URLSearchParams(location.search).get('sprites') === 'hd'", "new URLSearchParams(location.search).get('sprites') !== 'base'")
    page = replace_between(page, 'window.duelAsset = path => {', '</script>',
                           'window.duelAsset = path => new URL(path, document.baseURI).href;')
    page = replace_once(page, '</main>', '</main>\n<footer id="cartridge-tools"><div><p id="storage-note" role="status"></p><button id="eject-rom" type="button" class="cartridge-link">Eject cartridge</button></div><p><a href="../">Project home</a> · <a href="CREDITS.txt">Credits and licenses</a></p></footer>')
    pattern = r'<script src="([^\"]+)"></script>'
    scripts = [s for s in re.findall(pattern, page) if s != 'release.js' and not s.startswith('proof-cache.js')]
    page = re.sub(pattern, '', page)
    startup = '<script src="release.js"></script><script type="application/json" id="player-scripts">' + json.dumps(scripts) + '</script><script src="cartridge.js"></script>'
    page = replace_once(page, '</body>', startup + '</body>')
    page = replace_between(page, '<div id="touch-pad"', '<div class="deck">',
                           '<div id="touch-pad" role="group" data-controller="cartridge" aria-label="Player 1 touch controls" hidden></div>\n ')
    page = replace_once(page, '<script src="release.js">', '<script src="controller.js"></script><script src="release.js">')
    return page, scripts


def runtime_stylesheet(source):
    # The extra SNES-derived webfonts were built from retail glyphs. Use the
    # bundled OFL font for the surrounding HTML. Native emulated text is intact.
    source = re.sub(r'@font-face\s*\{[^}]*url\(assets/(?:console|title-menu)\.woff\)[^}]*\}\s*', '', source)
    source = re.sub(r'@font-palette-values --title-selected\s*\{[^}]*\}', '', source)
    source = source.replace('font-palette:--title-selected;', '')
    source = source.replace('"Butoden Console",monospace', '"Barlow Condensed",monospace')
    source = source.replace('"Butoden Title Menu",var(--console-font)', 'var(--console-font)')
    return replace_between(source, '#touch-pad { display:none }', '.win-count{', '')


def runtime_audio(source):
    # The original game audio still plays through Snes9x. The HTML menu has
    # two short synthesized notes rather than separate recorded sound files.
    begin = source.index('  const uiSamples = new Map();')
    end = source.index('  function flushAudio()', begin)
    return source[:begin] + (TEMPLATES/'menu-audio.js').read_text() + '\n' + source[end:]


def move_guide(data):
    """Keep the verified controls and illustrations; update the two page mastheads."""
    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject
    pdf = PdfWriter(clone_from=io.BytesIO(data))
    for page in pdf.pages:
        old = page.get_contents().get_data()
        header = rb'(DRAGON BALL SUPER   /   SUPER BUT\001DEN) Tj'
        if old.count(header) != 1:
            raise ValueError('The companion move list has changed')
        stream = DecodedStreamObject()
        stream.set_data(old.replace(header, b'(DRAGON BALL SUPER 93) Tj'))
        page.replace_contents(stream.flate_encode())
    pdf.add_metadata({'/Title':'Dragon Ball Super 93 – Controls and Move List','/Author':'Dragon Ball Super 93'})
    buffer = io.BytesIO()
    pdf.write(buffer)
    return buffer.getvalue()


def build(player, base):
    retail = base.read_bytes()
    if len(retail) == FR_BYTES + 512:
        retail = retail[512:]
    if len(retail) != FR_BYTES or sha(retail) != FR_SHA:
        raise ValueError('Expected the unmodified French SNES cartridge La Légende Saien')
    def read(rel):
        path = (player / rel).resolve(strict=True)
        if not path.is_relative_to(player):
            raise ValueError(f'Asset outside the source player: {rel}')
        return path.read_bytes()
    def source(rel):
        return read(rel).decode()
    release = json.loads(source('release.js').removeprefix('window.DuelRelease = ').strip().removesuffix(';'))
    carts = release['cartridges']
    if release['revision'] != 23 or carts['classic']['sha'] != FR_SHA:
        raise ValueError('The selected source player or base belongs to a different edition')
    original_super = read('cartridges/' + carts['super']['file'])
    if sha(original_super) != carts['super']['sha']:
        raise ValueError('Source master hash mismatch')
    patch = forward_ips(retail, original_super)
    if apply_ips(retail, patch) != original_super:
        raise ValueError('Forward cartridge patch did not reproduce V23')
    public_base = 'dbs93-from-fr-' + sha(patch)[:16] + '.ips'
    manifest = json.loads(read('assets/hd-combat.json'))
    if len(manifest['fighters']) != 16:
        raise ValueError('Expected the V23 fighter catalogue')
    output = {'cartridges/' + public_base: patch}
    for bank, spec in carts.items():
        if bank in ('super', 'classic'):
            continue
        name = spec['file']
        if spec.get('base') != 'super' or not re.fullmatch(r'[a-z0-9-]+\.ips', name):
            raise ValueError(f'Unsupported arena {bank}')
        data = read('cartridges/' + name)
        if sha(apply_ips(original_super, data)) != spec['sha']:
            raise ValueError(f'Arena patch did not match {bank}')
        output['cartridges/' + name] = data
    carts['super'].update(base='classic', file=public_base)
    carts['classic'] = {k:v for k,v in carts['classic'].items() if k in ('size','sha','crc')}
    carts['classic']['local'] = True
    release['menus'] = {}
    output['release.js'] = b'window.DuelRelease = ' + packed(release).strip() + b';\n'
    page, scripts = runtime_html(source('index.html'))
    output['index.html'] = page.encode()
    for asset in ('controller.js', 'controller.css'):
        output[asset] = (Path(__file__).resolve().parents[2] / 'game/player' / asset).read_bytes()
    for name in scripts:
        if not re.fullmatch(r'[a-z0-9-]+\.js', name):
            raise ValueError(f'Unexpected script {name}')
        data = source(name)
        if name == 'cart.js':
            data = replace_between(data, '  const asset = window.duelAsset;', '  const crcTable', '')
            data = replace_once(data, '  async function get(spec) {', '  async function get(spec) {\n    if (spec.local) return window.Dbs93Source.read();')
        elif name == 'roster.js':
            data = replace_once(data, '  const source = document.currentScript?.src || location.href;\n', '')
            data = replace_between(data, '        let url = window.duelAsset?.(path)', '        const response = await fetch(url);',
                                   '        const url = window.duelAsset(path);\n')
        elif name == 'runtime.js':
            data = runtime_audio(data)
        elif name == 'game.js':
            data = data.replace("'SUPER BUTŌDEN'", "'DRAGON BALL SUPER 93'")
            data = replace_once(data, "event.target?.closest?.('#controls')", "event.target?.closest?.('#controls,#cartridge-tools')")
        elif name == 'console.js':
            data = replace_once(data, "event.target?.closest?.('#controls')", "event.target?.closest?.('#controls,#cartridge-tools')")
        output[name] = data.encode()
    output['style.css'] = runtime_stylesheet(source('style.css')).encode()
    copies = {
        'tournament.css', 'pad-setup.css',
        'assets/hd-combat.json', 'assets/fighters.pack', 'assets/opening.png', 'assets/vs-mark.png',
        'engine/snes9x.wasm', 'engine/snes9x.js', 'engine/duel-core.js', 'engine/quick-start.js', 'engine/NOTICE.txt',
        'assets/barlowcondensed-license.txt', 'assets/dmsans-license.txt',
    }
    hd = replace_between(source('hd-roster-art.js'), '    const url = window.duelAsset?.(file)', '  }\n\n  async function response',
                         '    return window.duelAsset(file);\n')
    output['hd-roster-art.js'] = replace_once(hd, '  const script = document.currentScript?.src || location.href;\n', '').encode()
    for css in [output['style.css'].decode(), source('tournament.css'), source('pad-setup.css')]:
        copies.update(re.findall(r'url\([\'"]?(assets/[^)\'\"]+)[\'"]?\)', css))
    for slug in [fighter['slug'] for fighter in manifest['fighters']]:
        if not re.fullmatch(r'[a-z0-9-]+', slug):
            raise ValueError('Unsupported fighter identifier')
        copies.update({f'assets/{slug}.png', f'assets/{slug}-portrait.png'})
    for slot in manifest['slots'].values():
        path = slot['url']
        if not re.fullmatch(r'cartridges/hd-combat-[a-f0-9-]+\.bin', path):
            raise ValueError(f'Unexpected HD fighter file {path}')
        data = read(path)
        if (len(data),sha(data)) != (slot['bytes'],slot['sha256']) or not data.startswith(b'DHD\x01'):
            raise ValueError(f'HD fighter mismatch for {path}')
        output[path] = data
    roster = json.loads(re.search(r'^  const data = (\{[^\n]*\});$', source('roster.js'), re.M)[1])
    if sha(read('assets/fighters.pack')) != roster['sha'] or not roster['sha'].startswith(release['fighterArt']):
        raise ValueError('Standard fighter pack did not match the live catalogue')
    stages = re.search(r'const stages = \{(.*?)\n\};', source('game.js'), re.S)[1]
    copies.update('assets/' + name + '.png' for name in re.findall(r"file:\s*'([^']+)'", stages))
    voice_script = next(path for path in scripts if path.startswith('native-voices-'))
    voice_meta = re.search(r"bytes\('(native-voices-[a-f0-9]+\.json)'\)", source(voice_script))[1]
    voice = json.loads(read('assets/' + voice_meta))
    if not re.fullmatch(r'voices-[a-f0-9]+\.pack', voice['file']):
        raise ValueError('Unexpected voice file')
    voice_pack = read('assets/' + voice['file'])
    if (len(voice_pack), sha(voice_pack)) != (voice['bytes'], voice['sha256']):
        raise ValueError('Voice pack did not match the live edition')
    copies.update({'assets/' + voice_meta, 'assets/' + voice['file']})
    for name in copies:
        output[name] = read(name)
    output['moves.pdf'] = move_guide(read('moves.pdf'))
    for name in ['cartridge.js','cartridge.css']:
        output[name] = (TEMPLATES/name).read_bytes()
    credits = ['Dragon Ball Super 93\nUnofficial fan-made SNES modification for Dragon Ball Z: La Légende Saien.\n\nOriginal Dragon Ball manga and characters: Akira Toriyama. Original Super Butōden 2 game: Tose and Bandai (1993).\nProject code and tools, third-party components, and game-related artwork, audio and patches have separate terms. The following notices apply to their respective components.\n']
    for name in ['engine/NOTICE.txt','assets/barlowcondensed-license.txt','assets/dmsans-license.txt']:
        credits.append(output[name].decode())
    credits.append((TEMPLATES/'DejaVu-notice.txt').read_text())
    output['CREDITS.txt'] = '\n\n'.join(credits).encode()
    for name, data in output.items():
        if name.endswith(('.sfc','.smc','.nes','.zip','.state')) or name.startswith(('cartridges/menu-', 'cartridges/classic-')):
            raise ValueError(f'Unexpected cartridge or state in export: {name}')
        if retail in data or original_super in data:
            raise ValueError(f'Full cartridge found in {name}')
    receipt = {'game':'Dragon Ball Super 93','playerRevision':23, 'inputSHA256':FR_SHA,
               'artRevision':roster['sha'], 'basePatch':{'file':'cartridges/' + public_base,'bytes':len(patch)},
               'cartridgeSHA256':{k:v['sha'] for k,v in carts.items()}, 'nativeFighters':len(manifest['fighters']),
               'files':{k:{'bytes':len(v),'sha256':sha(v)} for k,v in sorted(output.items())}}
    output[MANIFEST] = packed(receipt)
    return output


def install(output, destination):
    destination.mkdir(parents=True, exist_ok=True)
    existing = {p.relative_to(destination).as_posix() for p in destination.rglob('*') if p.is_file() or p.is_symlink()}
    if existing:
        if MANIFEST not in existing:
            raise ValueError('Choose an empty output directory or an earlier managed public-player build')
        previous = json.loads((destination / MANIFEST).read_bytes())['files']
        if existing != set(previous) | {MANIFEST}:
            raise ValueError('The output directory contains other files; choose a fresh destination')
        for name, entry in previous.items():
            path = destination / name
            if path.is_symlink() or sha(path.read_bytes()) != entry['sha256']:
                raise ValueError(f'The managed file {name} has been edited; choose a fresh destination')
    for name, data in output.items():
        path = destination / name
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists() and path.read_bytes() == data:
            continue
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
            handle.write(data)
            temp = Path(handle.name)
        temp.chmod(0o644)
        temp.replace(path)
    for old in existing - output.keys():
        (destination / old).unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['player','base','output']:
        parser.add_argument('--' + name, type=Path, required=True)
    args = parser.parse_args()
    player, destination = args.player.resolve(), args.output.resolve()
    if destination == player or destination.is_relative_to(player) or player.is_relative_to(destination):
        parser.error('Choose an output directory separate from the source player')
    result = build(player, args.base)
    install(result, destination)
    print(f'{len(result)} files, {sum(map(len, result.values())):,} bytes in {destination}')


if __name__ == '__main__':
    main()
