"""Build the static website from source and checksum-verified public assets."""
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
from tools.player import prepare_dev as player

ASSET_SITE = 'https://dragon-ball-super-93.n-fiascaro.chatgpt.site/'


def build():
    mirror = Path(os.environ['ASSET_DIR']).resolve() if os.getenv('ASSET_DIR') else None
    source = os.getenv('ASSET_BASE_URL', ASSET_SITE).rstrip('/') + '/'
    if not source.startswith('https://'):
        raise ValueError('Asset host must use HTTPS')
    domain = os.getenv('VERCEL_PROJECT_PRODUCTION_URL') or os.getenv('VERCEL_URL')
    public = os.getenv('SITE_URL') or ('https://' + domain if domain else ASSET_SITE)
    public = public.rstrip('/') + '/'
    if not public.startswith('https://') or any(c.isspace() or c in '\"<>' for c in public):
        raise ValueError('Invalid SITE_URL')

    with tempfile.TemporaryDirectory(dir=HERE, prefix='.build-') as tmp:
        stage = Path(tmp) / 'out'
        stage.mkdir()
        player.build(stage / 'player', mirror / 'player' if mirror else None, source + 'player/')
        (stage / 'index.html').write_text((HERE / 'index.html').read_text().replace(ASSET_SITE, public))
        output = HERE / 'dist'
        if output.exists():
            if output.is_symlink() or not (output / 'player/player-manifest.json').is_file():
                raise ValueError('Move the existing dist directory first')
            output.rename(Path(tmp) / 'previous')
        stage.rename(output)
    print('Ready:', output)


if __name__ == '__main__':
    build()
