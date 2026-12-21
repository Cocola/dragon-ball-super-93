# Reduce a painted pose to indexed pixels

Start with a transparent HD drawing, an approved guard pose on the same camera grid, and the character’s palette. This Python tool makes a cropped 4-bit indexed PNG and prints the placement needed to put it back on the grid. It expects Python 3.9 or later and Pillow 9.1 or later.

The [V23 motion audit](../../docs/v23-motion-audit.md) shows how to replay the shipped SNES build and export native frames for comparison.

## Try it with an original drawing

Run these commands from the repository root. The example creates two poses of a clockwork toy from geometric primitives. Both use a 288 × 240 master, six HD pixels per native pixel and a shared pivot at (19, 35) on the 48 × 40 native canvas.

```sh
python -m pip install Pillow
python tools/sprites/example.py sprite-example
python tools/sprites/reduce.py sprite-example/guard-hd.png sprite-example/palette.json sprite-example/guard.png --scale 6 --pivot 19 35 --contact 6 -1
python tools/sprites/reduce.py sprite-example/step-hd.png sprite-example/palette.json sprite-example/step.png --scale 6 --pivot 19 35 --contact 20 -16
python tools/sprites/test_reduce.py
```

In the reference export, the guard measures 27 × 30 with 435 painted pixels. The raised leg widens the second pose to 38 × 30 with 454 painted pixels. The winding key retains its open centre. The tests reproduce the indexed rasters, read the saved PNGs, compare repeated exports, and check the toe in both orientations. They also exercise a white matte, a missing contact and a detached fleck.

## Use your own artwork

1. Paint the guard, jump and attack on equally scaled grids. Check the head, torso and hip–knee–ankle length against the guard and an existing attack. An extension can take more space on the canvas. A difference in opaque area can prompt a second look at the drawing.
2. Save a transparent PNG. Supply the visible palette in a JSON array, such as `["#212139", "#399C94", "#FFF7CE"]`. Up to fifteen visible colours share the bank with transparent index zero. For SNES colours, use the 8-bit RGB representation of the approved 5-bit swatches.
3. Use a single integer `--scale` for the whole sequence. Each canvas dimension must divide evenly by the scale. Add transparent padding to a master when necessary and adjust its anchor accordingly. The reducer filters premultiplied colours and selects native pixels with alpha of at least 113/255. It checks that the remaining body forms one eight-connected silhouette. Inspect a detached part in the master. A deliberately separate effect can have its own cel.
4. Give `--pivot X Y` in native pixels measured on the **uncropped** canvas, with right and down positive. An optional `--contact X Y` is a painted pixel **relative to that pivot**. For the sample step, the contact (+20, −16) falls at native canvas pixel (39, 19). A transparent contact fails validation. Check thin edges and intended holes in the reduction on a dark and a light background.
5. Place the cropped PNG at the game pivot plus the reported `origin`. For the other facing, flip the crop horizontally, use `mirroredOrigin`, and reverse the contact’s horizontal sign. Preview at native resolution or an integer nearest-neighbour zoom. For a gameplay change, also compare the strike on the same combat frame, camera and opponent in both directions. Keep the HD master and its approved pixel result for the next revision.

## Production origins

The public implementation adapts the V23 pipeline’s premultiplied Lanczos reduction, 113/255 coverage threshold, 5-bit colour bins and weighted Oklab palette distance from `qa/hd_repertoire/build_atlases.py`. Index zero transparency follows `qa/beast_dive_art/compile.py`. Cropped origins and horizontal reflection follow `qa/beast_dive_art/paint.py`. The point-of-contact check follows the painted-boot and native registration checks in `qa/beast_dive_art/paint_horizontal.py`.

The CLI accepts the artist’s own master, palette and anchor. The production pipeline additionally applies costume-specific colour adjustments, fine-ink passes and hand-reviewed detail corrections. The example toy and its colours were written for this guide.
