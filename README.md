# Dragon Ball Super 93

[Play online](https://dragon-ball-super-93.n-fiascaro.chatgpt.site/) · [SNES mod](https://dragon-ball-super-93.n-fiascaro.chatgpt.site/player/) · [Cocola on GitHub](https://github.com/Cocola)

## Play

Press **Play game** for a quick browser match. Choose from 16 fighters and ten stages, fight the CPU or play someone on the same device. The home page runs a standalone JavaScript duel with the approved pixel artwork. Its rules and synthesized effects are specific to this mode. It needs no cartridge.

The separate SNES mod includes ten English Story chapters plus a bonus, local Versus and a tournament. Select a file from your own compatible French *Dragon Ball Z: La Légende Saien* cartridge. The player verifies it and applies the patches on your device. It can remember the file on that device if you choose.

## Build the complete website

The monorepo contains the website in `website/`, the duel and browser player in `game/`, build and art tools in `tools/`, and documentation in `docs/`. See [deployment and asset setup](docs/deployment.md) for Vercel and offline builds.

```sh
node tools/arcade/test.js
python3 website/build.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory website/dist
```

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

A useful combat report names the two fighters, their facing directions, the input sequence and the platform. For an art fix, include the guard and action at the same scale. See [Contributing](CONTRIBUTING.md) and the [English launch copy](docs/campaign/launch.en.md).

This repository contains the community code and tools. The game-specific art, voices, patches, commercial cartridge and emulator binaries have separate rights. See the [licensing scope](LICENSING.md). The project is unaffiliated with the original publishers and rights holders.
