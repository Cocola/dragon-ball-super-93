# Complete SNES V23 deployment

Production: [dragon-ball-super-93.vercel.app](https://dragon-ball-super-93.vercel.app/).

The website serves the complete portable V23 supplied by the maintainer. The SNES engine, native voices and game data are integrated into its HTML. The homepage powers on the native game automatically. `/player/` redirects to the homepage for existing bookmarks. Press materials and the separate JavaScript duel are not deployed.

## Build inputs

Use Node.js 22 or 24 and Python 3.9+ with standard libraries. `website/build.py` requires the revised `DBS-SNES-V23-motion-2-static.zip`. Its size is 5,673,269 bytes and its SHA-256 is `39acacbf17f92179cb60c2d765af93e8049cad15f9387afce6076746ff9a2135`. The build verifies both values and accepts only the four expected files.

Archive selection, in order:

1. `FULL_GAME_ARCHIVE`, an explicit local file path.
2. The ignored local backup `private/v23/DBS-SNES-V23-motion-2-static.zip`.
3. `FULL_GAME_ARCHIVE_URL`, or the default checksum-pinned archive URL under the current production site's `/releases/` directory.

```sh
node tools/arcade/test.js
node tools/player/test_cartridge.js
FULL_GAME_ARCHIVE=/path/to/DBS-SNES-V23-motion-2-static.zip python3 website/build.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory website/dist
```

The build preserves the original compiled game and companion documents, adds automatic power-on, includes the exact source ZIP under its checksum-based release name, and writes `build-info.json` with the edition, archive hash and Git deployment SHA. Source changes do not need to commit the compiled cartridge data to GitHub.

## Vercel project

- Personal Hobby workspace: `nfiascaro-1128s-projects`; project: `dragon-ball-super-93`. Do not deploy to Méthode Aristote.
- Root Directory: `website`; include source files outside that directory. Framework: Other; Node.js: 22 or 24.
- Use `website/vercel.json` for tests, build, output and the `/player/` compatibility redirect. Serve only generated `dist`.
- Keep Git deployments enabled for production branch `main` and pull request previews. Changes outside `website/` must also trigger builds.
- Browser checks must reach the native title and a real SNES fight without a file chooser. Check Story, Versus, Tournament and touch controls before releasing changes to those flows.
- Preserve `Credits.txt` and the existing ChatGPT Site as a separate fallback. The complete V23 does not use that site's asset mirror at runtime.

## Initial seed and recovery

Git builds download the pinned ZIP from the current production deployment, and every new build republishes that exact ZIP. This requires a first seed deployment and assumes a working production archive remains available. Keep the downloaded original ZIP backed up outside Git; losing both the production archive and the local backup prevents a fresh build.

For the first seed, or recovery after loss of the hosted archive, place the verified ZIP in `private/v23/`, then run from the linked repository root:

```sh
vercel pull --yes --environment=production --scope nfiascaro-1128s-projects
vercel build --prod --scope nfiascaro-1128s-projects
vercel deploy --prebuilt --prod --skip-domain --scope nfiascaro-1128s-projects
```

Verify the returned staged production URL, then promote that same deployment. Confirm the production archive's SHA-256 matches the pinned value. After seeding, test a Git preview without any local archive to verify the normal remote build path. A manual upload alone does not establish that later Git builds will work.

The deployed gameplay comes from the compiled archive. Rebuild that archive to release changes to the SNES game.

## Rebuild the Goku UI and Beerus revision

Keep the original V23 ZIP from the [recovery report](v23-complete-recovery.md) and the private `Atelier-V23-Mac.zip` outside tracked Git files. Extract the workshop into `private/v23/workshop/`, then install its Python dependencies and verify its `SHA256SUMS` as described in its `REPRISE.md`. The revision was built with Python 3.12 and Node.js 24.

```sh
python tools/sprites/rebuild-v23-motion.py \
  private/v23/DBS-SNES-V23-static.zip \
  private/v23/workshop/Atelier-V23 \
  private/v23/DBS-SNES-V23-motion-2-static.zip
```

The script extracts the cartridge composition inputs already present in the original ZIP and verifies their original checksums. It builds both target slots with reference artwork first and requires an exact match to the original patches. It then compiles the revised poses and replaces those two patches and their manifest entries in the portable player. Goku UI uses the existing relaxed drawing at neutral and his airborne cel is exported at the neutral scale. Beerus reuses the folded-arm drawing for neutral and the three cels of the ordinary jump. Each cel retains its native lower anchor. The first step of the walk uses the longer, relaxed stride. The new archive keeps the original title, audio, game logic and other 25 slot patches.

After rebuilding another revision, update the pinned size and hash, seed the new checksum-named archive and verify the site at the pushed Git commit.
