# Work on the local-cartridge player

The browser reads a French SNES cartridge supplied through the file picker. It checks the SHA-256 digest on the device, handles the common 512-byte copier header, then derives the arenas and the requested fighters. After verification, the game powers on automatically. Optional storage uses IndexedDB on that device; a remembered cartridge starts automatically on future visits. The player provides a control to eject or forget the cartridge.

## Run a development copy

From the repository root, run these commands with Python 3.9 or later.

```sh
python tools/player/prepare_dev.py --output dist/player
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open `http://127.0.0.1:8000/player/` and choose your own cartridge file. The build obtains game-specific media, forward patches and runtime dependencies from the corresponding public player version and verifies their checksums. Editable browser sources come from this checkout. Use a fresh output directory for each build. If you already have the matching built mod directory, supply `--from-directory /path/to/player` for an offline build.

The supported headerless cartridge is 2,097,152 bytes. Its SHA-256 is `dd920a8f29dde8712a246a56d28ac0825d15c041d7f77f97dbeb37680751ce68`. Other regional revisions can contain different addresses, even if the opening screen looks similar.

## Source layout

- `game/player/` contains the browser runtime, controls and web interface. Files for the cartridge picker also live in `tools/player/player-source/`.
- `assets-lock.json` records the size and SHA-256 of every file in the corresponding distributed player. It contains no cartridge data.
- `build_public_player.py` is the release builder. Maintainers with an existing V23 development player and a matching local cartridge can install the PDF dependency with `python -m pip install -r tools/player/requirements-public-player.txt`, then build with `python tools/player/build_public_player.py --player /path/to/local-v23 --base /path/to/my-french.sfc --output /path/to/new/player`. The output contains forward patches. The [maintainer notes](PLAYER-BUILD.md) list the inputs and credits.

Check a wrong revision, a valid local file, refreshing after opting into storage, forgetting the saved file, and starting a fight. For a touch-input change, also test diagonals with a second finger held on an action button. If a browser blocks persistent storage, the current session can still use the selected cartridge.

Run the cartridge startup checks without a commercial ROM:

```sh
node tools/player/test_cartridge.js
```
