# Motion 7 — Moro and the roster

The [reference guide](motion-7-references.md) separates published drawings from suggested game gestures. The team reviewed 726 distinct baseline drawings for the 15 fighters outside Ultra Ego on native contact sheets. The baseline replay fixtures reached 618 per pad. The sheets include aliases and reserve states that a match might never call.

## Selected changes

The [pose review](../tools/sprites/pose-review.json) selects 43 HD drawings for 46 display codes. Cell positions are zero-based, left to right on two rows of four. Display codes in JSON are decimal. The [scale measurements](../tools/sprites/pose-scale.tsv) use hexadecimal codes. Each HD sheet and indexed export has a SHA-256 lock.

| Fighter | HD cells | Changes |
| --- | ---: | --- |
| Moro | 11 | Four alternating steps, vertical and forward apex, diagonal rise, hover, dash push, knee lift and kick extension. Preserve the stance, both reactions and rear apex. |
| Beerus | 8 | Two hit reactions, low guard, upright hover, close kick preparation and contact, dash push and forward flight. Keep the existing walk and upright jumps. |
| Jiren and Hit | 3 each | Separate the two apexes and the grounded push. |
| Granolah and Broly | 2 each | Vertical suspension and grounded push. Retain the existing forward jumps. |
| Beast | 2 | Shared jump apex and low guard. Preserve the dive sequence. |
| Goku UI and God | 2 and 3 | Apex and hover for both, plus forward travel for God. |
| Trunks | 2 | Apex and dash. Retain the drawn sword attacks. |
| Vegeta Blue, Goku Blue and Rosé | 1 each | Neutral flight. |
| Golden and Black Frieza | 1 each | Open the curled jump apex, preserving the spin reaction. |

There are also 25 facial contrast adjustments. The 24 [Ultra Ego sources](motion-6.md) keep their scale, outlines, eye whites and irises. The compiler checks the shape, tile sizes and registration of the changes in both banks. Up to six skin pixels define the temple and brow ridge without a dark eyebrow. The existing Goku UI idle keeps its body and gets a silver brow and a distinct eye. Two of the new UI poses have the same treatment. Check at native size as well as magnified.

## Review and preservation

1. A reference reviewer identifies the form and compares the supplied drawings with publication references. Record inferred movement separately. Keep the supplied workshop as the source for compilation.
2. A pose reviewer checks the stance, support foot, direction, anticipation, contact, reaction and recovery against actual controller traces. If a candidate is ambiguous, keep the current drawing and show the alternatives before replacing it. The proposed Beerus walk repeated an arm and leg. Granolah's proposed forward jump looked like a shot.
3. A scale reviewer measures the exposed head and the neck-to-waist span in HD and on the atlas. Use the same anatomical scale across poses, accounting for foreshortening. Check the projected points on the native outline. Six cells were recalibrated after the first pass, covering Jiren, Beerus, Broly and Trunks. Jiren's vertical head span measures about 12 pixels against 15 at rest. The upright torso measures about 28 against 27. Recheck that head on the next art pass.
4. The compiler decodes every native display after composition. It compares retained pixels, descriptors, pivots, transfer and scanline data with Motion 6. The capture check groups identical images across aliases. It proves visibility on both sides. Use the action traces to determine which display triggered the image.

## Rebuild

Use the [private V23 workshop](deployment.md), its Python environment and recovered ROMs. Keep the Motion 6 static archive. Extract the private DBS-SNES-V23-motion-7-HD.zip into private/v23. Use a fresh output directory. The private archive includes the four previously reviewed Ultra Ego sheets. No external reference images are needed at build time.

```sh
v=private/v23
w="$v/workshop/Atelier-V23"
out="$v/review-7"
base="$v/DBS-SNES-V23-motion-6-static.zip"
python tools/sprites/roster_review.py "$base" "$w" "$v/masters-motion-7" \
  "$v/recovered/roms" "$out/work" "$out/rebuilt.zip"
unzip -p "$base" index.html > "$out/old.html"
unzip -p "$out/rebuilt.zip" index.html > "$out/new.html"
testfile=tools/sprites/verify-motion.cjs
ROSTER=1 node "$testfile" "$out/old.html" > "$out/before.json"
ROSTER=1 node "$testfile" "$out/new.html" --frames="$out/frames" > "$out/full.json"
EXTENDED=1 node "$testfile" "$out/new.html" --frames="$out/frames" > "$out/extra.json"
FINISH=1 node "$testfile" "$out/new.html" --frames="$out/frames" > "$out/finish.json"
ROUND=4 CENTERED_DASH=1 node "$testfile" "$out/new.html" --frames="$out/frames" > "$out/center.json"
COMPOSE_ALL=1 MIXED=1 node "$testfile" "$out/new.html" > "$out/mixed.json"
CROSS=1 RETREAT=1 node "$testfile" "$out/new.html" > "$out/cross.json"
python tools/sprites/audit-roster.py "$w" "$out/work" --before "$out/before.json" \
  --full "$out/full.json" --extra "$out/extra.json" --finish "$out/finish.json"
python tools/sprites/verify-pose-captures.py "$w" "$out/work" "$out/frames" \
  --complete --json "$out/captures.json"
python -m unittest discover -s tools/sprites -p 'test_*.py'
```

The clean rebuild matched the [release ZIP](deployment.md) byte for byte. All 256 ordered compositions loaded. The audit covered 1,250 catalog entries on 27 banks. The 1,120 standard replay state hashes matched Motion 6, including the cinematic attacks. Other checks covered 352 extended sequences, 96 finishing sequences with 32 knockouts, 12 mixed matches and 16 retreat matches.

Both pads displayed all 68 revised drawings. A wide Broly dash at the starting edge clips five pixels. The extra centered replay shows all 3,104 opaque pixels on both sides. The capture comparison quantizes RGB channels to SNES levels with a tolerance of three per channel. The complete check requires every opaque pixel in at least one frame per pad.
