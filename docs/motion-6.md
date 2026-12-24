# Motion 6 — Ultra Ego

The four HD sheets replace 24 of the 39 active combat drawings for Ultra Ego. The other 15 drawings and the victory pose keep their Motion 5 sources. This includes the backward hit reaction, where the proposed replacement had an ambiguous iris. The selector and portrait use the new idle. The compiler compares the other 25 slot patches byte for byte with Motion 5 and checks the pixels, positions and transfer data for all retained displays in both Ultra Ego banks.

## Review process

Assign three independent reviewers for each new batch.

1. The reference reviewer finds published drawings and records which gestures are visible and which poses are inferred. For this batch, compare the [transformation against Gas](https://dragon-ball-official.com/news/01_1173.html), [stance against Granolah](https://en.dragon-ball-official.com/news/01_1331.html) and [beam attack and impact](https://en.dragon-ball-official.com/news/01_1574.html). The supplied model sets the idle. The hover and retreat are interpretations. The drawings used in the workshop come from the supplied project.
2. The scale reviewer measures the exposed forehead to chin, ear to nose, neck to waist and boot cuff to ankle. Keep the 82/414 standing scale on a 1774-pixel sheet. Measure the actual pose before and after palette reduction. Leave bent legs bent. For pose 28 the arm obscures the chin, so check the width of the face and the torso instead. Record uncertainty, HD coordinates, native coordinates and digests in [ego-scale.tsv](../tools/sprites/ego-scale.tsv).
3. The face reviewer examines the HD eyes and each indexed face. Keep the forehead bare, the upper lid thin and the iris visible. Compare emulator captures from both pads. Present unresolved cases side by side to Nicolas before replacing a working pose. Exclude rejected cells from [ego-review.json](../tools/sprites/ego-review.json).

Each sheet has four columns and two rows. The index is eight times the original page plus the zero-based position. Only the positions listed in the review are installed. Plotting every figure on a source sheet would include unused alternatives.

| Source | Replaced indices | Check |
| --- | --- | --- |
| base2 | 0–7 | Idle, walk, crouch and guard |
| air2 | 8, 9, 11, 12, 13, 15 | Takeoff, lateral jump, hover, dashes and backward apex |
| ki2 | 24, 26–31 | Charge, shots and follow-up strikes |
| support2 | 40, 41, 46 | Retreat start, preparation and transition |

## Rebuild and replay

Use the [Motion 5 workshop](motion-5.md) and its private inputs. Extract DBS-SNES-V23-motion-6-HD.zip into private/v23. Use a fresh working directory. The Motion 4 archive supplies the original layout. Motion 5 is the comparison baseline.

```sh
v=private/v23
w="$v/workshop/Atelier-V23"
out="$v/review-6"
python tools/sprites/retreat_motion.py "$v/DBS-SNES-V23-motion-4-static.zip" "$w" \
  "$v/masters-motion-5" "$v/recovered/roms" "$out/work" "$out/rebuilt.zip" \
  --ego-masters "$v/masters-motion-6" --motion-five "$v/DBS-SNES-V23-motion-5-static.zip"
unzip -p "$v/DBS-SNES-V23-motion-5-static.zip" index.html > "$out/old.html"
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
python -m unittest discover -s tools/sprites -p 'test_*.py'
```

A clean rebuild matched the release. All 24 revised drawings appeared on both pads. The reviewer matched 110 face crops in the emulator captures, including the inverted follow-up at frame 485. Frames 471 and 473 can clip the head at the screen edge. The resting, hovering and backward apex faces measure about 11 × 8 pixels. The two crouch faces measure 12 pixels high, down from 15 and 13.

The audit covered 1,250 catalog entries across 27 banks. Replays ran 1,120 standard, 352 extended and 96 finishing sequences with 32 knockouts. All 256 ordered compositions loaded. All 1,056 standard sequences outside cinematic attacks kept identical physical state hashes. Five of the 64 cinematic replays had different state hashes in the Black Frieza and Ultra Ego pairing. Damage amounts and impact frames matched for all 64.
