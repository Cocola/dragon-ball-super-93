#!/usr/bin/env python3
"""Verify a public player export, optionally replaying its patches in memory."""
import argparse
import json
from pathlib import Path

from build_public_player import FR_BYTES, FR_SHA, MANIFEST, apply_ips, sha


def verify(player, base=None):
    report = json.loads((player / MANIFEST).read_bytes())
    registered = report['files']
    actual = {item.relative_to(player).as_posix() for item in player.rglob('*') if item.is_file()}
    if actual != set(registered) | {MANIFEST}:
        raise ValueError(f'Unexpected file inventory: {actual ^ (set(registered) | {MANIFEST})}')
    for name in sorted(registered):
        path = player / name
        if path.is_symlink() or not path.resolve().is_relative_to(player.resolve()):
            raise ValueError(f'Unexpected path {name}')
        if path.suffix.lower() in {'.sfc', '.smc', '.nes', '.zip', '.state', '.7z'} or name.startswith(('cartridges/menu-', 'cartridges/classic-')):
            raise ValueError(f'Excluded cartridge or state: {name}')
        data = path.read_bytes()
        if (len(data),sha(data)) != (registered[name]['bytes'],registered[name]['sha256']):
            raise ValueError(f'File changed: {name}')
    release = json.loads((player / 'release.js').read_text().removeprefix('window.DuelRelease = ').strip().removesuffix(';'))
    carts = release['cartridges']
    if release['menus'] or carts['classic'] != {'size':FR_BYTES,'crc':2401564806,'sha':FR_SHA,'local':True}:
        raise ValueError('The original cartridge must come entirely from the player')
    if base:
        source = base.read_bytes()
        if len(source) == FR_BYTES + 512:
            source = source[512:]
        if sha(source) != FR_SHA:
            raise ValueError('Use the unmodified French SNES cartridge image')
        bank = carts['super']
        if bank['base'] != 'classic':
            raise ValueError('The forward patch must start from the locally supplied source')
        template = apply_ips(source, (player / 'cartridges' / bank['file']).read_bytes())
        if sha(template) != bank['sha']:
            raise ValueError('Patched base cartridge mismatch')
        for name, spec in carts.items():
            if name in ('classic', 'super'):
                continue
            if spec['base'] != 'super' or sha(apply_ips(template,(player/'cartridges'/spec['file']).read_bytes())) != spec['sha']:
                raise ValueError(f'Failed to reconstruct arena {name}')
    print(f'{len(registered)} registered resources; {report["nativeFighters"]} fighters; {len(carts) - 1} modded arenas')
    if base:
        print('The local cartridge and every derived arena match the release checksums.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('player', type=Path)
    parser.add_argument('--base',type=Path,help='Optional French user-supplied SNES image')
    args = parser.parse_args()
    verify(args.player, args.base)
