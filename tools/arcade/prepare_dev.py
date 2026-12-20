"""Rebuild the public quick match with its pinned media and local player source."""
from argparse import ArgumentParser
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
SITE = 'https://dragon-ball-super-93.n-fiascaro.chatgpt.site/'


def build(destination, mirror, site_url=SITE):
    destination = destination.resolve()
    if destination.exists() and (not destination.is_dir() or any(destination.iterdir())):
        raise ValueError(f'Choose a new or empty destination: {destination}')
    destination.parent.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=destination.parent) as temp:
        stage = Path(temp) / 'site'
        stage.mkdir()
        sources = ['index.html', 'player/pads.js', 'player/controller.js', 'player/controller.css',
                    'arcade/game.css', 'arcade/match.js',
                   'arcade/display.js', 'arcade/player.js', 'arcade/audio.js']
        for name in sources:
            (stage / name).parent.mkdir(exist_ok=True)
            if name == 'index.html':
                source = ROOT / 'game/arcade.html'
            elif name == 'arcade/game.css':
                source = ROOT / 'game/arcade.css'
            else:
                source = ROOT / 'game' / (name[7:] if name.startswith('arcade/') else name)
            copyfile(source, stage / name)
        # Only the quick game is built here. The other links use the published site.
        html = (stage / 'index.html').read_text()
        for path in ('player/', 'tools/community-tools.zip'):
            html = html.replace(f'href="{path}"', f'href="{SITE}{path}"')
        (stage / 'index.html').write_text(html)
        lock = json.loads((ROOT / 'tools/arcade/assets-lock.json').read_text())

        def fetch(item):
            name, expected = item
            rel = Path(name)
            if rel.is_absolute() or '..' in rel.parts or rel.suffix not in {'.png', '.webp', '.json', '.woff', '.txt'}:
                raise ValueError(f'Unexpected asset name: {name}')
            if mirror:
                data = (mirror / rel).read_bytes()
            else:
                with urlopen(site_url + name, timeout=30) as response:
                    data = response.read(expected['bytes'] + 1)
            if len(data) != expected['bytes'] or sha256(data).hexdigest() != expected['sha256']:
                raise ValueError(f'Unexpected asset revision: {name}')
            target = stage / rel
            target.parent.mkdir(exist_ok=True, parents=True)
            target.write_bytes(data)

        with ThreadPoolExecutor(max_workers=5) as pool:
            list(pool.map(fetch, lock.items()))
        stage.replace(destination)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--from-directory', type=Path, help='Use an existing built website as the media source')
    args = parser.parse_args()
    build(args.output, args.from_directory)
