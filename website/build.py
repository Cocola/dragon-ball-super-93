"""Build the static website from source and checksum-verified public assets."""
import hashlib
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
from tools.arcade import prepare_dev as arcade
from tools.player import prepare_dev as player


def build():
    mirror = Path(os.environ['ASSET_DIR']).resolve() if os.getenv('ASSET_DIR') else None
    source = os.getenv('ASSET_BASE_URL', arcade.SITE).rstrip('/') + '/'
    if not source.startswith('https://'):
        raise ValueError('Asset host must use HTTPS')
    domain = os.getenv('VERCEL_PROJECT_PRODUCTION_URL') or os.getenv('VERCEL_URL')
    public = os.getenv('SITE_URL') or ('https://' + domain if domain else arcade.SITE)
    public = public.rstrip('/') + '/'
    if not public.startswith('https://') or any(c.isspace() or c in '\"<>' for c in public):
        raise ValueError('Invalid SITE_URL')

    with tempfile.TemporaryDirectory(dir=HERE, prefix='.build-') as tmp:
        stage = Path(tmp) / 'out'
        arcade.build(stage, mirror, source)
        shutil.rmtree(stage / 'player')
        player.build(stage / 'player', mirror / 'player' if mirror else None, source + 'player/')
        for name in ('index.html', 'press/index.html', 'launch.js', 'styles/launch.css'):
            target = stage / name
            target.parent.mkdir(exist_ok=True, parents=True)
            target.write_text((HERE / name).read_text().replace(arcade.SITE, public))
        shutil.copyfile(ROOT / 'docs/campaign/launch.en.md', stage / 'press/launch.en.md')
        for name, digest in json.loads((HERE / 'press-assets.json').read_text()).items():
            if Path(name).parent != Path('media'):
                raise ValueError('Unexpected media path: ' + name)
            if mirror:
                data = (mirror / name).read_bytes()
            else:
                with urlopen(source + name, timeout=45) as response:
                    data = response.read()
            if hashlib.sha256(data).hexdigest() != digest:
                raise ValueError('Wrong media revision: ' + name)
            (stage / name).write_bytes(data)
        output = HERE / 'dist'
        if output.exists():
            if output.is_symlink() or not (output / 'player/player-manifest.json').is_file():
                raise ValueError('Move the existing dist directory first')
            output.rename(Path(tmp) / 'previous')
        stage.rename(output)
    print('Ready:', output)


if __name__ == '__main__':
    build()
