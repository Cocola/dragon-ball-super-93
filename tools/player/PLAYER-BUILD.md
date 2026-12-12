# Dragon Ball Super 93 browser player

The static player runs the V23 mod against the player’s own French SNES cartridge image. It supports the game’s sixteen fighters, ten arenas, English ten-chapter Story mode with a bonus battle, local Versus, World Tournament, keyboard, touch and gamepads. The original game’s native French text and Japanese battle voices are heard or shown where the game uses them.

## Run and contribute

Serve the public player directory over HTTPS or loopback HTTP. It can sit at `/player/` or under a longer path. All game assets resolve relative to the player page using canonical URLs without query strings. Publish the release as a complete directory so its scripts, artwork and patches stay together. In a release checkout, run `python -m http.server 8000` from the directory above `player` and open `http://localhost:8000/player/`.

Choose an unmodified French copy of *Dragon Ball Z: La Légende Saien*. Both `.sfc` and `.smc` are accepted. A 512-byte copier header is removed before verification. The normalized 2,097,152-byte image has SHA-256 `dd920a8f29dde8712a246a56d28ac0825d15c041d7f77f97dbeb37680751ce68`.

The file picker reads the local file into browser memory and verifies its hash. The optional **Remember this cartridge on this device** box stores that normalized image in IndexedDB. A later visit offers **Play with saved cartridge**. **Forget saved cartridge** in the launcher or **Forget cartridge and exit** during a session removes this item. Story checkpoints are separate. The original-cartridge option in the console runs from those same local bytes.

The player entry point, `cart.js`, `game.js`, `runtime.js`, `story.js` and the controller scripts are inspectable as ordinary HTML, JavaScript and CSS. To reproduce a match directly, visit `player/?p1=beast&p2=blue&arena=super`. The default combat artwork uses the approved HD-to-pixel sprites. Append `&sprites=base` to inspect the standard set.

## Verify an existing release

`player-manifest.json` records every export file’s name, size and SHA-256. With Python 3.10 or later, from the tooling directory run:

```sh
python verify_public_player.py path/to/player
python verify_public_player.py path/to/player --base path/to/your-french-cartridge.sfc
```

The second command reconstructs every arena in memory and verifies the hashes. Both commands keep the user’s file local. The runtime verifies the selected source, game data, HD patches and voice bank when loading.

## Rebuild from the maintainer’s V23 source

The exporter requires a local V23 development player as input, a compatible French cartridge supplied by the builder, Python 3.10+ and `pypdf==6.21.4` for the branded printable move guide. Its templates live beside it in `player-source/`. A published take of the mod can be played, inspected and locally verified with the previous instructions.

```sh
python -m pip install pypdf==6.21.4
python build_public_player.py --player path/to/local-v23 --base path/to/your-french-cartridge.sfc --output path/to/new/player
```

The builder accepts an empty directory or a previously generated export whose files still match its manifest. It generates an IPS forward patch that writes only bytes which differ at the same address in the French source; it verifies that the patched base and each of the nine further arena variants exactly match V23. The public manifest refers to the original cartridge by its local checksum. Runtime menus come from a cold emulator boot. The export contains the runtime, active mod deltas, game presentation, move list, and required components. The retail image, modified full images, reverse recovery patch, ROM save states, private offline ZIP and historical art archive are excluded.

## Components and attribution

- `engine/NOTICE.txt` supplies the exact Snes9x sources, port version and redistribution terms. The WebAssembly port’s own code uses its stated MIT terms; the Snes9x core has non-commercial conditions. Both notices travel with the player.
- The surrounding interface uses Barlow Condensed and DM Sans under their accompanying SIL Open Font Licenses. The printable guide embeds DejaVu Sans; its license is included in `CREDITS.txt`. The HTML navigation tones are synthesized on the device. Native text and music are rendered by the emulator using the local match cartridge.
- The original game and *Dragon Ball* names, characters, illustrations and performances retain their respective copyrights. The browser source license applies to the source files named by that license. Art, screenshots, sound adaptations and game patches have separate status. The native voice code reads historical samples from the player’s verified image. Its additional 88,731-byte BRR pack holds transformed audio for five character profiles.
