# Complete V23 recovery

## Current status

The requested outcome is the complete SNES V23 opening directly on the personal Vercel site, without asking the visitor to select a cartridge. The standalone JavaScript duel and its synthesized sound effects are a separate implementation and do not satisfy that request. Press materials are no longer part of the published site.

The complete V23 was reconstructed in the original **DBS SNES** development environment and has now been supplied to the local session as `DBS-SNES-V23-static.zip`. Its size and SHA-256 match the recorded artifact. A backup is stored in the ignored `private/v23/` directory.

Local browser validation reached a native SNES fight (Gohan Beast versus Vegeta Blue), the Story chapter flow and the World Tournament fighter selector, with no cartridge picker and no JavaScript errors observed. Audio capture was unavailable in the local browser tools; the original session's native audio-buffer tests remain the available audio evidence.

The deployment build consumes the verified complete ZIP and adds automatic power-on. The complete game is deployed publicly on the personal Hobby project, and the normal Git build path has succeeded without a local archive. The native title screen was observed in the public browser with “Press Start” and no cartridge picker.

## Source and recovered artifacts

The original build environment contains `/workspace/duel/local-v23/`. Its `portable.py` assembles the actual SNES runtime, game data, native fighter patches, voices and assets into a self-contained HTML page. These additional binary inputs are not present in the public source repository.

The original assembly command, to run in that environment, is:

```sh
python3 /workspace/duel/local-v23/portable.py \
  --output /workspace/Dragon-Ball-Super-SNES-v23.zip
```

The reconstruction produced these attachments under `/workspace/attachments/V23/` in that environment:

| Artifact | Purpose | Size (bytes) | SHA-256 |
| --- | --- | ---: | --- |
| `DBS-SNES-V23-offline.zip` | Original portable edition with `Play.html` | 5,676,878 | `66fcb8f73206e31413ec7ba4654fae6bed86d5e2e91d8a78b844a52254d9c0ea` |
| `DBS-SNES-V23-static.zip` | Static hosting edition with `index.html` | 5,676,880 | `94aa0b676a1db624cf8119c30a98476db33ca062562c821aae0e247e4d6435cd` |
| `DBS-SNES-V23-inventory.json` | Detailed resource inventory, archive hashes and recorded checks | — | Recorded in the original attachment |

The static archive renames the portable entry point from `Play.html` to `index.html`. The package also contains `moves.pdf`, `Credits.txt` and `Readme.txt`. The game resources are embedded in the HTML, so this edition does not need the public cartridge picker or the build-time asset mirror to run.

The complete archive includes the original commercial game in Classic mode. Keep its licensing scope distinct from the original project tools; retain all third-party notices. See [licensing scope](../LICENSING.md). The archive and its embedded cartridge data have not been added to this public source repository.

## Verification reported by the original session

- The rebuilt offline archive matches the latest original archive byte for byte.
- The package contains 16 fighters, 27 native patches and 90 embedded resources.
- Eight native match pairs covering the 16 fighters were launched with the SNES engine and voices. Each produced a 256 × 224 image and an audio buffer.
- ZIP integrity and local HTTP serving of the static entry point and companion documents passed.
- A pre-existing `round-aura.cjs` check reported a slot 5 mismatch: 35 stored versus 34 calculated. The original build was preserved without changing that behavior.
- The complete browser interface was not retested during reconstruction. The local browser check is recorded above; the original reconstruction did not test that interface.

These checks were reported by the original environment. The local transfer and browser results are recorded separately above.

## Reproduce the transfer and verify a release

1. Download `DBS-SNES-V23-static.zip` and its inventory from the original session. Store them outside tracked sources, for example in the ignored `private/v23/` directory. Do not substitute `DBS93-local.zip`, `DBS93-Vercel.zip` or `community-tools.zip`: those are source/cartridge-picker exports.
2. Verify the archive before extraction:

   ```sh
   shasum -a 256 private/v23/DBS-SNES-V23-static.zip
   python3 -m zipfile -t private/v23/DBS-SNES-V23-static.zip
   ```

   The digest must equal the static archive SHA-256 in the table above.
3. Extract into an isolated directory and serve that directory over local HTTP. Check the original title/start flow, a real SNES fight, voices, Story, local Versus, Tournament and touch controls. There must be no cartridge selection step and no substitution with the JavaScript duel.
4. Update the deployment build to serve this verified static edition, preserve `/player/` compatibility, and remove the current homepage-to-cartridge-picker routing. Ensure subsequent Git deployments reproduce the complete build rather than silently restoring the picker.
5. Deploy through the existing personal Hobby project `nfiascaro-1128s-projects/dragon-ball-super-93`. Do not use the professional Méthode Aristote workspace. Keep the existing ChatGPT Site available as a fallback.
6. Verify the public domain serves the expected game and record the source commit, archive checksum, Vercel deployment ID and browser results here. Mark recovery and deployment complete only after those checks succeed.

## Verified deployment evidence

| Check | Result |
| --- | --- |
| Personal project | `nfiascaro-1128s-projects/dragon-ball-super-93` |
| Production URL | https://dragon-ball-super-93.vercel.app/ |
| Seed deployment | `dpl_376savCuDpeGEcqQLn9txzbTFv3N` — tested prebuilt output, then promoted |
| Git preview | `dpl_7vTbd32bKRe6e3dNdGGhbXcU1T6A`, source `ff82b1672217edba7947cc53aa3f03693100166a` |
| First verified Git production | `dpl_2fgF7rok4bJk1fjvRkwouA9FiiCP`, source `ba0f0acd44c6cfcb5e975e712e56ac6fdc2dd866` |
| Migration PR | https://github.com/Cocola/dragon-ball-super-93/pull/4 — merged |
| Public build metadata | `edition: complete-snes-v23`, `cartridge_picker: false`, matching Git production SHA |
| Hosted source archive | `/releases/dbs-snes-v23-static-94aa0b676a1db624.zip`, matching the original SHA-256 |
| Public pages | Game, move list, notices and startup script: HTTP 200; press route: HTTP 404 |
| Browser | Public native title with “Press Start”; local SNES fight, Story chapter flow and Tournament selector verified |

These IDs record the successful rollout; later documentation-only deployments may have a newer source SHA. `build-info.json` on the live domain identifies the currently served source commit and archive hash.
