"""Publish the verified complete SNES V23, including its embedded game data."""
import hashlib
import io
import json
import os
import shutil
import tempfile
import zipfile
from pathlib import Path
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
ARCHIVE_SHA256 = '1171ddde23a7108a828e6ce3d365e94d156df756809a7804bd8c19f307f5ba86'
ARCHIVE_BYTES = 6093790
ARCHIVE_NAME = 'dbs-snes-v23-motion-5-static-' + ARCHIVE_SHA256[:16] + '.zip'
ARCHIVE_URL = 'https://dragon-ball-super-93.vercel.app/releases/' + ARCHIVE_NAME
EXPECTED_FILES = {'index.html', 'moves.pdf', 'Credits.txt', 'Readme.txt'}


def read_archive():
    configured = os.getenv('FULL_GAME_ARCHIVE')
    local = Path(configured).expanduser() if configured else ROOT / 'private/v23/DBS-SNES-V23-motion-5-static.zip'
    if configured or local.is_file():
        data = local.read_bytes()
    else:
        url = os.getenv('FULL_GAME_ARCHIVE_URL', ARCHIVE_URL)
        if not url.startswith('https://'):
            raise ValueError('The complete game archive must use HTTPS')
        with urlopen(url, timeout=60) as response:
            data = response.read(ARCHIVE_BYTES + 1)
    if len(data) != ARCHIVE_BYTES or hashlib.sha256(data).hexdigest() != ARCHIVE_SHA256:
        raise ValueError('Wrong complete V23 archive: size or SHA-256 mismatch')
    return data


def build():
    data = read_archive()
    with tempfile.TemporaryDirectory(dir=HERE, prefix='.build-') as tmp:
        stage = Path(tmp) / 'out'
        stage.mkdir()
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if len(archive.namelist()) != len(EXPECTED_FILES) or set(archive.namelist()) != EXPECTED_FILES:
                raise ValueError('Unexpected complete V23 file inventory')
            for name in sorted(EXPECTED_FILES):
                (stage / name).write_bytes(archive.read(name))
        html = (stage / 'index.html').read_text()
        if 'id="choose-rom"' in html or 'id="power-on"' not in html:
            raise ValueError('The archive must contain the complete SNES player, without a cartridge picker')
        # Keep the original cartridge, engine and voices intact; power on at page load.
        html = html.replace('</body>', '<script src="/start-game.js"></script></body>')
        (stage / 'index.html').write_text(html)
        shutil.copyfile(HERE / 'start-game.js', stage / 'start-game.js')
        # Retain the exact source archive in each release so future Git builds can
        # reproduce it without putting commercial cartridge data in the source repo.
        (stage / 'releases').mkdir()
        (stage / 'releases' / ARCHIVE_NAME).write_bytes(data)
        (stage / 'player').mkdir()
        (stage / 'player/index.html').write_text(
            '<!doctype html><html lang="en"><meta charset="utf-8">'
            '<meta http-equiv="refresh" content="0; url=../">'
            '<title>Dragon Ball Super 93</title><a href="../">Play Dragon Ball Super 93</a></html>')
        (stage / 'build-info.json').write_text(json.dumps({
            'edition': 'complete-snes-v23-motion-5', 'archive_sha256': ARCHIVE_SHA256,
            'source_commit': os.getenv('VERCEL_GIT_COMMIT_SHA'),
            'cartridge_picker': False,
        }, indent=2) + '\n')
        output = HERE / 'dist'
        if output.exists():
            generated = (output / 'build-info.json').is_file() or (output / 'player/player-manifest.json').is_file()
            if output.is_symlink() or not generated:
                raise ValueError('Move the existing dist directory first')
            output.rename(Path(tmp) / 'previous')
        stage.rename(output)
    print('Complete SNES V23 ready:', output)


if __name__ == '__main__':
    build()
