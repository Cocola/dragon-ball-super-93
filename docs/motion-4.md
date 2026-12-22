# Motion 4 — roster review

This release applies 86 selected HD drawings from 17 new sheets to 11 fighters. It uses 20 native banks because nine fighters can occupy two different slots. Motion 3 remains the source for every drawing outside the edit list, including the complete Goku UI, Beerus, Goku Blue, Vegeta Blue and Goku Black patches. The original standalone compiler can produce different bytes for Broly and Beast, so the incremental build starts from the published patch for each matchup.

| Fighter | Selected HD drawings | Review decisions |
| --- | ---: | --- |
| Goku God | 3 | Keep the forward launch. Separate the retreat and the two hit reactions. |
| Vegeta Ultra Ego | 5 | Separate both launches, charge and impacts. Keep the existing stride. |
| Gohan Beast | 7 | Four walk frames, retreat launch and impacts. Leave the shared apex and dive slots intact. |
| Future Trunks | 9 | Walk, retreat, both guards, charge and hover. Keep sword strikes. |
| Jiren | 8 | Keep folded arms while walking. Separate the launches, crouching block, knee, close kick, hover and impacts. |
| Broly | 8 | Walk, launches, knee and close kick. Preserve sustained flight. |
| Hit | 9 | Walk with hands in pockets, separate launches, knee, close kick and hover. |
| Moro | 9 | Walk, launches, knee, close kick and hover. Reject the passing frame that picked up Broly’s green pelt. |
| Granolah | 10 | Walk, standing guard, launches, knee, close kick and hover. Preserve finger shots. |
| Golden Frieza and Black Frieza | 9 each | Separate launches, crouching guard, knee, close kick, hover, charge and impacts. Keep the curled forward apex and both grounded shot banks. |

The workshop scales each row from its upright reference to the fighter’s standing height. A bent leg shortens the visible silhouette. Each export uses that fighter’s live 4bpp palette. The compiler checks the approved master and indexed sheet hashes, connected silhouettes, transfer budgets and all 128 display codes in each bank. 204 display entries are on the edit list including repeated slots and aliases. The remaining 2,356 entries in those banks must decode identically, including origins. The seven untouched banks retain their entire original patches.

## Motion routing

Goku God, Ultra Ego and Trunks use display 121 for physical 75 only in their introductions. They retain the actual special in combat. The retreat apex uses 123 for those three. Beast uses all seven upper display slots for the dive, so his launch differs by direction while his apex stays neutral. The other seven fighters hold their apex for 32 frames. They select a separate retreat cel after the opponent is known. The shared lookup can use 127, 126 or 123 depending on Beerus, Broly and Frieza. In a forward jump, Jiren, Broly, Hit, Granolah and Moro use their existing vertical drawing at the apex instead of recoil. The original SNES animation still reverses the order of the diagonal frames during landing.

## Private reconstruction

Use the original workshop, the verified motion-3 ZIP, and the private supplement `DBS-SNES-V23-motion-4-HD.zip` extracted inside `private/v23`. Keep both archives backed up separately. Use the same Node 24, Python 3.12 and image dependencies as the workshop. The build reads the original unpatched ROMs from the composition audit. If absent, regenerate them from the restored original local-v23 files with the first command below. Supply a fresh destination ZIP.

```sh
v=private/v23
w="$v/workshop/Atelier-V23"
out="$v/review-4"
node "$w/snes-v23/qa/compose-audit.cjs" "$v/recovered/local-v23" "$v/recovered/roms"
python tools/sprites/roster_motion.py "$v/DBS-SNES-V23-motion-3-static.zip" "$w" \
  "$v/masters-motion-4" "$v/recovered/roms" "$out/work" "$out/rebuilt.zip"
```

## Verification

```sh
unzip -p "$v/DBS-SNES-V23-motion-3-static.zip" index.html > "$out/old.html"
unzip -p "$out/rebuilt.zip" index.html > "$out/new.html"
testfile=tools/sprites/verify-motion.cjs
ROSTER=1 node "$testfile" "$out/old.html" > "$out/before.json"
ROSTER=1 node "$testfile" "$out/new.html" --frames="$out/frames" > "$out/full.json"
EXTENDED=1 node "$testfile" "$out/new.html" --frames="$out/frames" > "$out/extra.json"
FINISH=1 node "$testfile" "$out/new.html" --frames="$out/frames" > "$out/finish.json"
COMPOSE_ALL=1 MIXED=1 node "$testfile" "$out/new.html" > "$out/mixed.json"
python tools/sprites/audit-roster.py "$w" "$out/work" --before "$out/before.json" \
  --full "$out/full.json" --extra "$out/extra.json" --finish "$out/finish.json"
```

The audit writes `catalog.csv` with 430 character/action pairs on both controllers. It resolves the workshop’s reference codes separately from the live input traces. Some inputs lead to another move depending on range and timing. A row in the catalog alone cannot establish that a specific combo connected. The emulator checks both sides, close strikes, directional specials, flight, low power and knockouts. The release ran 256 ordered compositions and 12 extra mixed matchups. In the 35-input comparison across all 16 characters, 1,056 non-cinematic sequences matched the prior state hashes. The 64 level specials did identical damage. Five first contacts shifted by one emulated frame. Return to idle varied by up to nine frames. No physics or damage tables were edited.
