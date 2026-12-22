# V23 motion review

A physical pose can appear in several actions. The repertoire lists actions by drawing family, so it cannot tell which frame a player sees when an action changes direction. Compare the pad input, action, physical code, displayed code and HD source cell together. Frame counts below use the native two-player replay. Codes and cell numbers are decimal, starting at zero.

| Situation | Display decision | Preserve |
| --- | --- | --- |
| Beerus walking either way | Display 120, 3, 4, 5 uses HD cells 1, 0, 1, 2. Open hands hang below the waist. The engine reverses the order on retreat. | Neutral, guard and recoil |
| Beerus vertical jump | 7, 8, 11 use cells 3, 5, 4. Legs extend, toes point down and the arms remain folded. | Planted feet at rest |
| Beerus diagonal jumps | Only in actions 26 and 27, map physical 9 and 10 to displays 125 and 127. Reverse the order when retreating. | Other uses of 9 and 10 |
| Goku UI backward jump | Only in action 6, use displays 122, 123, 124 for physical 10, 11, 9. Two paintings show the body leaning away from the opponent. | Forward and vertical jumps, landing and aerial strikes |
| Goku UI intro | For the 18 frames of physical 75 during action 379, display 121 uses the regular charge art. | In combat, charge stays on 74 and the real Kamehameha keeps 75 and 76 |

The HD exporter uses one anatomical scale per sheet. Beerus measures 42 native pixels from the ear tip to the waistband. Goku UI's hair spans 27 pixels. A raised leg or tail can change the bounding box without changing the scale. Check the indexed export, body position and both orientations in the game before approving another drawing. Keep the standing pivot for the walk. The native cache uses different display IDs for jump direction and the intro. The composer links both selectors after the opponent's bank is known.

## Replay the release

Use the original workshop and the two local portable archives. Run the following from the repository root with Node 24 and Python 3.12. All captures and data stay in the ignored private directory.

```sh
out=private/v23/review-3
mkdir -p "$out"
for version in 2 3; do
  unzip -p "private/v23/DBS-SNES-V23-motion-$version-static.zip" index.html > "$out/$version.html"
  node tools/sprites/verify-motion.cjs "$out/$version.html" > "$out/$version.json"
done
python tools/sprites/compare-motion.py "$out/2.json" "$out/3.json" \
  private/v23/workshop/Atelier-V23 "$out/3.html" "$out/movement.csv"
SPECIAL=1 node tools/sprites/verify-motion.cjs "$out/3.html" --pair --frames="$out/frames" > "$out/special.json"
COMPOSE_ALL=1 MIXED=1 node tools/sprites/verify-motion.cjs "$out/3.html" > "$out/mixed.json"
```

The standard run covers 24 input sequences per fighter on each controller (768 traces). Names describe inputs. Some attempts, such as a ki shot mid-jump, can leave the actor in the same action. Use the actual codes in the CSV to establish coverage. The video hash covers the full screen, so the opponent walking into range also changes it. The comparison rejects unexpected state changes or video changes outside the selected sequences.

On this release all 768 physical traces matched motion-2. The 26 changed video sequences were limited to the Goku UI and Beerus pairing. The separate long special test preserved hit timing, positions and damage. Return to idle after the cinematic differed by 1–4 emulated frames in the four port and attacker combinations. Those longer inputs are separate from the 768. All 256 ordered lineups composed. Mixed replays include Beerus against Vegeta Ultra Ego in both orders.

## Remaining visual review

The HD source mapping identified eleven other fighters with a shared drawing during the rise of both diagonal jumps. Identical artwork can be intentional. Check the silhouettes in context before replacing any of them.

- Goku God, Gohan Beast and Trunks lean into the forward direction even during retreat.
- Vegeta Ultra Ego, Broly, Granolah, Hit, Jiren and Moro need a review of their torso angle and open arms against their damage reactions.
- Golden Frieza and Black Frieza share a curled silhouette. Check the direction of rotation before deciding whether separate drawings help.

The other three fighters (Vegeta Blue, Goku Blue and Goku Black) already select different rise drawings. This comparison checks source reuse and the sampled frames. It does not certify every move or transition.
