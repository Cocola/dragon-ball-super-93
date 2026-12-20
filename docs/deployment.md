# Static deployment

Use Node.js 22 or 24 and Python 3.9+ with standard libraries. From the repository root:

```sh
node tools/arcade/test.js
python3 website/build.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory website/dist
```

The homepage redirects directly to the SNES cartridge picker at `/player/`. The public build contains only the SNES player, its notices and a redirect fallback; it does not deploy the standalone duel or press materials. The public build contains no commercial cartridge. Generated files stay out of Git.

Production: [dragon-ball-super-93.vercel.app](https://dragon-ball-super-93.vercel.app/). The original ChatGPT Site remains the build-time asset mirror and fallback.

The requested migration to the complete V23 without a cartridge picker is tracked in [complete V23 recovery](v23-complete-recovery.md). It has not been deployed. The commands in this document currently build the cartridge-picker edition.

## Vercel

- Connect `Cocola/dragon-ball-super-93`, production branch `main`, to the personal Hobby workspace `nfiascaro-1128s-projects`.
- Root Directory: `website`. Include source files outside the root directory so the build can read `game/` and `tools/`.
- Framework: Other. Node.js: 22 or 24. Use `website/vercel.json` for the build command and output directory; no dependency installation is needed.
- Keep Git deployments enabled for production and pull request previews. Disable affected-project skipping so changes to game code and tools also build.
- Serve only `website/dist`, never the repository root. Check the preview before merging, and verify that the merge triggers a production deployment for the matching SHA.
- `SITE_URL` overrides canonical and sharing URLs. The default uses the production Vercel hostname, or the original site for local builds.
- Assets are downloaded and verified during the build. `ASSET_BASE_URL` can select an HTTPS mirror with the same paths. Keep the existing ChatGPT Site online until a replacement mirror has been tested. Do not use the initial Vercel deployment as its own asset source.
- For offline builds, set `ASSET_DIR` to the local mirror directory. Do not set it on Vercel or commit the mirror, credentials, generated files or commercial cartridges.
- Preserve third-party notices and keep the original site available as a fallback.
