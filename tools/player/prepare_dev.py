#!/usr/bin/env python3
"""Assemble an editable player from the checked-in source and the pinned mod payload."""
from argparse import ArgumentParser
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from urllib.parse import quote
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
SITE = 'https://dragon-ball-super-93.n-fiascaro.chatgpt.site/player/'
GATE = ROOT / 'tools' / 'player' / 'player-source'


def build(output, mirror, site_url):
    baseline = json.loads((ROOT / 'tools/player/assets-lock.json').read_text())
    destination = output.resolve()
    if destination.exists() and (not destination.is_dir() or any(destination.iterdir())):
        raise ValueError(f'Choose a new or empty output directory: {destination}')
    destination.parent.mkdir(parents=True, exist_ok=True)
    if not site_url.startswith('https://') and mirror is None:
        raise ValueError('The remote asset source must use HTTPS.')
    with TemporaryDirectory(dir=destination.parent) as temp:
        stage = Path(temp) / 'player'
        stage.mkdir()

        def copy_entry(item):
            name, expected = item
            relative = PurePosixPath(name)
            if relative.is_absolute() or '..' in relative.parts or relative.suffix.lower() in {'.sfc', '.smc', '.nes', '.zip', '.state', '.srm'}:
                raise ValueError(f'Unexpected path in player manifest: {name}')
            checked_in = ROOT / 'game/player' / name
            if name in {'cartridge.js', 'cartridge.css'}:
                checked_in = GATE / name
            if checked_in.is_file():
                data = checked_in.read_bytes()
            else:
                if mirror is not None:
                    data = (mirror / name).read_bytes()
                else:
                    with urlopen(site_url.rstrip('/') + '/' + quote(name), timeout=30) as reply:
                        data = reply.read(expected['bytes'] + 1)
                if len(data) != expected['bytes'] or sha256(data).hexdigest() != expected['sha256']:
                    raise ValueError(f'Wrong asset revision: {name}')
            to = stage / name
            to.parent.mkdir(parents=True, exist_ok=True)
            to.write_bytes(data)
            return name, {'sha256': sha256(data).hexdigest(), 'bytes': len(data)}

        with ThreadPoolExecutor(max_workers=6) as pool:
            baseline['files'] = dict(pool.map(copy_entry, baseline['files'].items()))
        (stage / 'player-manifest.json').write_text(json.dumps(baseline, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n')
        stage.replace(destination)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True, help='New or empty destination directory')
    parser.add_argument('--from-directory', type=Path, help='Read the pinned mod files from an existing built player instead')
    parser.add_argument('--site-url', default=SITE, help='HTTPS URL for the player directory of this revision')
    args = parser.parse_args()
    build(args.output, args.from_directory, args.site_url)
