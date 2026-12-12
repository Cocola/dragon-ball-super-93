# Dragon Ball Super 93

What if Dragon Ball Super had come out on the Super Nintendo in 1993?

Dragon Ball Super 93 is an unofficial fan-made modification of the French SNES game *Dragon Ball Z: La Légende Saien*. It has 16 fighters, ten English Story chapters plus a bonus, local Versus and a tournament. Desktop players can use a keyboard or a compatible controller. The web player also has multi-touch controls.

[Project site and browser player](https://dragon-ball-super-93.n-fiascaro.chatgpt.site/) · [Cocola on GitHub](https://github.com/Cocola)

## Play

Open the site, choose **Play the mod**, then select a file from your own compatible French SNES cartridge. The player verifies the revision and applies the patches on your device. It can remember the file on that device if you choose. To clear it, use the cartridge control in the player.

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

A useful combat report names the two fighters, their facing directions, the input sequence and the platform. For an art fix, include the guard and action at the same scale. See [Contributing](CONTRIBUTING.md) and the [English launch copy](campaign/launch.en.md).

This repository contains the community code and tools. The game-specific art, voices, patches, commercial cartridge and emulator binaries have separate rights. See the [licensing scope](LICENSING.md). The project is unaffiliated with the original publishers and rights holders.
