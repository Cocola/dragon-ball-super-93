"""Reduce one transparent HD cel to an indexed sprite and print its placement."""

import argparse
import hashlib
import json
import re
from pathlib import Path

from PIL import Image


MIN_COVERAGE = 113


def read_palette(path):
    colors = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(colors, list) or not 1 <= len(colors) <= 15:
        raise ValueError("Supply a JSON array with 1 to 15 visible colours.")
    if not all(isinstance(s, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", s) for s in colors):
        raise ValueError("Write each palette entry as a quoted #RRGGBB colour.")
    palette = [tuple(bytes.fromhex(s[1:])) for s in colors]
    if len(set(palette)) != len(palette):
        raise ValueError("Give each visible colour one unique palette index.")
    return palette


def oklab(rgb):
    """Convert sRGB values on the 0–255 scale for perceptual palette matching."""
    channels = [v / 255 for v in rgb]
    r, g, b = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in channels]
    cone_l = (.41222147*r + .53633254*g + .05144599*b) ** (1 / 3)
    cone_m = (.21190350*r + .68069955*g + .10739696*b) ** (1 / 3)
    cone_s = (.08830246*r + .28171884*g + .62997870*b) ** (1 / 3)
    return (.21045426*cone_l + .79361779*cone_m - .00407205*cone_s,
            1.9779985*cone_l - 2.42859221*cone_m + .45059371*cone_s,
            .02590404*cone_l + .78277177*cone_m - .80867577*cone_s)


def check_silhouette(mask):
    """Check eight-neighbour connectivity. Transparent holes are left untouched."""
    points = {(i % mask.width, i // mask.width)
              for i, value in enumerate(mask.tobytes()) if value}
    if not points:
        raise ValueError("No visible pixel survived reduction.")
    count = len(points)
    seed = min(points)
    points.remove(seed)
    pending = [seed]
    while pending:
        x, y = pending.pop()
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                neighbour = (x + dx, y + dy)
                if neighbour in points:
                    points.remove(neighbour)
                    pending.append(neighbour)
    if points:
        raise ValueError(f"Disconnected silhouette near {seed} and {min(points)} on the native canvas.")
    return count


def reduce_cel(source, palette, scale, pivot, contact=None):
    if scale < 1 or source.width % scale or source.height % scale:
        raise ValueError("Use a positive integer scale that divides both HD canvas dimensions.")
    if "A" not in source.getbands() and "transparency" not in source.info:
        raise ValueError("Supply a cutout with a transparency channel.")
    size = (source.width // scale, source.height // scale)
    # Premultiplication prevents matte RGB from leaking out of transparent pixels.
    premultiplied = source.convert("RGBA").convert("RGBa")
    native = premultiplied.resize(size, Image.Resampling.LANCZOS).convert("RGBA")
    mask = native.getchannel("A").point(lambda a: 255 if a >= MIN_COVERAGE else 0)
    count = check_silhouette(mask)
    if contact is not None:
        x, y = pivot[0] + contact[0], pivot[1] + contact[1]
        if not (0 <= x < size[0] and 0 <= y < size[1] and mask.getpixel((x, y))):
            raise ValueError(f"Contact {tuple(contact)} is transparent or outside the canvas.")

    reference = [oklab(color) for color in palette]
    weights = (.95, 1.30, 1.22)
    lookup = {}
    indices = bytearray(mask.width * mask.height)
    # Match the centre of each 5-bit sRGB bin. Index zero is always transparent.
    rgba = native.tobytes()
    for offset in range(0, len(rgba), 4):
        red, green, blue, alpha = rgba[offset:offset + 4]
        if alpha < MIN_COVERAGE:
            continue
        bin_rgb = (red >> 3, green >> 3, blue >> 3)
        if bin_rgb not in lookup:
            sample = oklab([c * 8 + 3.5 for c in bin_rgb])
            def distance(index):
                return sum(((v - ref) * w) ** 2
                           for v, ref, w in zip(sample, reference[index], weights))
            lookup[bin_rgb] = 1 + min(range(len(reference)), key=distance)
        indices[offset // 4] = lookup[bin_rgb]

    bounds = mask.getbbox()
    sprite = Image.frombytes("P", size, bytes(indices)).crop(bounds)
    sprite.putpalette(bytes(c for rgb in [(0, 0, 0), *palette] for c in rgb))
    sprite.info["transparency"] = 0
    left, top = bounds[0] - pivot[0], bounds[1] - pivot[1]
    report = {
        "canvas": list(size),
        "size": list(sprite.size),
        "origin": [left, top],
        "mirroredOrigin": [1 - left - sprite.width, top],
        "opaquePixels": count,
        "contact": list(contact) if contact is not None else None,
        "indexSHA256": hashlib.sha256(sprite.tobytes()).hexdigest(),
    }
    return sprite, report


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path, help="transparent HD master")
    cli.add_argument("palette", type=Path, help="visible colours as a JSON array")
    cli.add_argument("output", type=Path, help="destination indexed PNG")
    cli.add_argument("--scale", required=True, type=int, help="HD pixels per native pixel")
    cli.add_argument("--pivot", required=True, nargs=2, type=int, metavar=("X", "Y"),
                     help="game anchor in native, uncropped canvas coordinates")
    cli.add_argument("--contact", nargs=2, type=int, metavar=("X", "Y"),
                     help="painted contact pixel relative to the pivot")
    args = cli.parse_args()
    if args.output.resolve() in (args.source.resolve(), args.palette.resolve()):
        cli.error("Use a different output path to preserve your reference sources.")
    try:
        with Image.open(args.source) as source:
            sprite, report = reduce_cel(source, read_palette(args.palette), args.scale,
                                        args.pivot, args.contact)
        sprite.save(args.output, format="PNG", bits=4, transparency=0)
    except (OSError, ValueError) as error:
        cli.exit(1, f"{error}\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
