# Complete SNES V23 deployment

Production: [dragon-ball-super-93.vercel.app](https://dragon-ball-super-93.vercel.app/).

The website serves the complete portable V23 supplied by the maintainer. The SNES engine, native voices and game data are integrated into its HTML. The homepage powers on the native game automatically. `/player/` redirects to the homepage for existing bookmarks. Press materials and the separate JavaScript duel are not deployed.

## Build inputs

Use Node.js 22 or 24 and Python 3.9+ with standard libraries. `website/build.py` requires the exact `DBS-SNES-V23-static.zip` recorded in [the recovery report](v23-complete-recovery.md). It checks both the archive size and SHA-256, accepts only the four expected files, and fails if it receives another edition. It never falls back to the cartridge-picker build.

Archive selection, in order:

1. `FULL_GAME_ARCHIVE`, an explicit local file path.
2. The ignored local backup `private/v23/DBS-SNES-V23-static.zip`.
3. `FULL_GAME_ARCHIVE_URL`, or the default checksum-pinned archive URL under the current production site's `/releases/` directory.

```sh
node tools/arcade/test.js
node tools/player/test_cartridge.js
FULL_GAME_ARCHIVE=/path/to/DBS-SNES-V23-static.zip python3 website/build.py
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

The deployed gameplay comes from the compiled archive. Editing the contributor files in `game/player/` does not replace the embedded copies in that archive; rebuild the complete edition from the original V23 assembly environment before releasing gameplay changes.

A different compiled game version requires an explicit archive size/hash update and a new seed. Do not silently replace the existing checksum-named archive with different bytes.
