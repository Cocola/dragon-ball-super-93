# Dragon Ball Super 93

[Play online](https://dragon-ball-super-93.vercel.app/) · [SNES mod](https://dragon-ball-super-93.vercel.app/player/) · [Cocola on GitHub](https://github.com/Cocola)

## Play

The website runs the complete SNES V23 with its game data, native voices and reviewed artwork integrated. It powers on at page load: no cartridge file selection is required. Press Start at the native title screen, then choose Story, Versus or World Tournament.

The standalone JavaScript duel remains available in the source tree for development; it is not deployed on the public website. The cartridge-picker tools also remain available for contributors working with their own cartridge.

## Build the complete V23 website

The monorepo contains deployment code in `website/`, game/runtime sources in `game/`, contributor tools in `tools/`, and documentation in `docs/`. The complete compiled archive is kept outside Git and verified by SHA-256 at every build.

```sh
FULL_GAME_ARCHIVE=/path/to/DBS-SNES-V23-motion-7-static.zip python3 website/build.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory website/dist
```

Without an explicit local archive, the build uses `private/v23/DBS-SNES-V23-motion-7-static.zip` if present, or downloads the pinned archive carried by the current production deployment. See [deployment and archive recovery](docs/deployment.md), [full roster and face review](docs/motion-7.md), [Ultra Ego pose review](docs/motion-6.md) and [V23 verification history](docs/v23-complete-recovery.md). Keep a local backup of the original ZIP for a fresh deployment or disaster recovery.

## Work on quick matches

The gameplay rules live in `game/match.js`, rendering in `game/display.js`, input and menus in `game/player.js`, and synthesized effects in `game/audio.js`. Run the simulation tests with Node.js. The Python 3.9+ helper builds a local version from the source and verified public assets. You can also use `--from-directory path/to/built/site` to read media offline.

```sh
node tools/arcade/test.js
python tools/arcade/prepare_dev.py --output dist/arcade-dev
python -m http.server 8000 --bind 127.0.0.1 --directory dist/arcade-dev
```

Open `http://127.0.0.1:8000/`. To rebuild, choose a fresh output directory. The SNES mod and source download links in this development build point to the public site.

## Try the art tools

You can run the sprite example and its tests with Python and Pillow. The example uses an original wind-up toy so contributors can follow the whole process with freely reproducible inputs.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install Pillow
python tools/sprites/test_reduce.py
```

The [sprite tool guide](tools/sprites/README.md) shows how to reduce HD poses with a shared scale, preserve the pivot and check that the painted contact point survives in the sprite.

## Work on the browser player

[The player guide](tools/player/README.md) explains the cartridge gate, the public runtime sources and the optional build with an existing V23 development package. A fresh clone can exercise the contributor tools using only the supplied synthetic example.

## Get involved

A useful combat report names the two fighters, their facing directions, the input sequence and the platform. For an art fix, include the guard and action at the same scale. See [Contributing](CONTRIBUTING.md).

This repository contains the community code and tools. The game-specific art, voices, patches, commercial cartridge and emulator binaries have separate rights. See the [licensing scope](LICENSING.md). The project is unaffiliated with the original publishers and rights holders.
