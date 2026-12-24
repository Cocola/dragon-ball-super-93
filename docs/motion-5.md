# Motion 5 — retreats, Ultra Ego and Moro

The build starts with the published Motion 4 ZIP. The private workshop compiles 127 selected drawings from 26 HD sheets into the existing 27 banks. The public source tree contains the compiler, the reviewed cell positions and the SHA-256 digests in [retreat-masters.json](../tools/sprites/retreat-masters.json). Keep the HD supplement and both game archives outside Git.

## Visual review

Three agents reviewed the retreats, Ultra Ego and Moro independently. They compared the supplied models to the HD sheets and checked the indexed results and emulator captures. The following decisions apply to the released frames.

| Subject | Decision |
| --- | --- |
| Ground retreat | All 16 fighters shift their weight toward the rear foot. Check frames 4, 12, 22 and 25 on each pad. Blue uses the existing takeoff frame 7 before display 20. |
| Air retreat | The rising diagonal returns on descent. Check frames 9 and 24, then 45 for the shorter jumps and 54 for the longer ones. Keep Beerus upright, Hit’s hands in his pockets, Trunks’ sword visible and Jiren’s arms crossed. Keep the existing rise of Blue, Rosé and SSB. |
| Vegeta Ultra Ego | Use the bare brow ridge, torn one-shoulder outfit and purple hair. Four small eye highlights and iris marks are registered to their HD sources in retreat-ink.json. |
| Moro | Keep the ivory horns, blue muzzle and chest, brown fur and purple trousers. Use the four alternating walk frames, an open-handed energy preparation, and the raised palm at the apex. A common 83-pixel standing calibration avoids a one-frame delay in the Broly matchup. |
| Selection and victory | Both redesigned fighters use the new indexed idle on the selector and a separate winner drawing. The original empty speech layers remain empty. |

For a future change, assign separate reviewers for character likeness and motion. Compare the HD master, reduced sprite and both pad captures. Record the sheet, row, column, display ID and frame. Reject incorrect poses, keep good frames and send any unresolved alternatives to Nicolas with side-by-side captures before publishing. Four atlas warnings in this build refer to the same unused top-edge drawing on sky3, position 3. No flagged drawing is selected.

## Reconstruction

Use the original workshop, Motion 4 archive, composed base cartridges and the private DBS-SNES-V23-motion-5-HD.zip extracted into private/v23. The verified build used Python 3.12, NumPy 2.5.5, SciPy 1.18.1, Pillow 13.0.0, FFmpeg 8.1.2 and Node 24. Recreate the unpatched inputs with the [Motion 4 procedure](motion-4.md) if needed. Use a fresh output directory.

```sh
v=private/v23
w="$v/workshop/Atelier-V23"
out="$v/review-5"
python tools/sprites/retreat_motion.py "$v/DBS-SNES-V23-motion-4-static.zip" "$w" \
  "$v/masters-motion-5" "$v/recovered/roms" "$out/work" "$out/rebuilt.zip"
unzip -p "$v/DBS-SNES-V23-motion-4-static.zip" index.html > "$out/old.html"
unzip -p "$out/rebuilt.zip" index.html > "$out/new.html"
testfile=tools/sprites/verify-motion.cjs
ROSTER=1 node "$testfile" "$out/old.html" > "$out/before.json"
ROSTER=1 node "$testfile" "$out/new.html" --frames="$out/frames" > "$out/full.json"
EXTENDED=1 node "$testfile" "$out/new.html" --frames="$out/frames" > "$out/extra.json"
FINISH=1 node "$testfile" "$out/new.html" --frames="$out/frames" > "$out/finish.json"
COMPOSE_ALL=1 MIXED=1 node "$testfile" "$out/new.html" > "$out/mixed.json"
CROSS=1 RETREAT=1 node "$testfile" "$out/new.html" > "$out/cross.json"
python tools/sprites/audit-roster.py "$w" "$out/work" --before "$out/before.json" \
  --full "$out/full.json" --extra "$out/extra.json" --finish "$out/finish.json"
```

## Verification

A clean rebuild matched the release byte for byte. The compiler decodes 3,456 display entries and checks that 2,843 outside the edit list keep their exact pixels, dimensions, origins and transfer data. The two complete reskins reuse their own descriptors to prevent conflicts with other fighters. The landing selector keeps the physical jump code. Beast reserves display 94 for descent so the dive remains independent. Blue uses 125 to preserve his two shot aliases.

The audit resolves 625 catalog actions on both pads. The emulator ran 1,120 standard, 352 extended and 96 finishing sequences including 32 knockouts. All 256 ordered compositions loaded. Twelve mixed matches and sixteen targeted match runs exercised shared slots, repeated fighters and the Moro–Jiren combination. These are separate checks. Catalog coverage alone does not demonstrate that every combo connected.

All 1,056 standard sequences outside the two cinematic attacks retained their Motion 4 physical state hashes. The 64 cinematic tests dealt the same damage. The first light special impact moved one frame later for Beerus on pad 1 and Moro on pad 2, and one frame earlier for Beast on pad 2. No damage tables were changed.
