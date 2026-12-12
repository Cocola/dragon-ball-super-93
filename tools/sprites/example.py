"""Draw two original clockwork toy poses to use as transparent HD masters."""

import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw


SCALE = 6
PIVOT = (19, 35)
CONTACT = {"guard": (6, -1), "step": (20, -16)}
COLORS = ["#212139", "#315A63", "#399C94", "#73D6BD", "#BD7339", "#FFCE73", "#FFF7CE"]
INK, SHADE, TEAL, MINT, OCHRE, GOLD, CREAM = COLORS


def master(pose):
    # Keep one camera and move the forward leg at its joints.
    image = Image.new("RGBA", (48 * SCALE, 40 * SCALE))
    pen = ImageDraw.Draw(image)

    def coords(values):
        return tuple(round(v * SCALE) for v in values)

    def outline(points, width, colour):
        xy = [coords(p) for p in points]
        pen.line(xy, fill=INK, width=round((width + 1.4) * SCALE), joint="curve")
        pen.line(xy, fill=colour, width=round(width * SCALE), joint="curve")

    def disc(box, colour):
        pen.ellipse(coords(box), fill=colour, outline=INK, width=SCALE)

    def plate(box, radius, colour):
        pen.rounded_rectangle(coords(box), radius=round(radius * SCALE), fill=colour,
                              outline=INK, width=SCALE)

    # The winding key contains a deliberate hole between its handle and axle.
    disc((3, 11, 14, 21), GOLD)
    pen.ellipse(coords((6.2, 14.1, 10.7, 17.9)), fill=(0, 0, 0, 0))
    outline([(12.3, 16), (16, 16)], 2, OCHRE)

    outline([(17.5, 23), (15.8, 28.7), (14.5, 32.2)], 3.2, SHADE)
    plate((12.3, 30.7, 18.1, 34.7), 1.1, TEAL)
    if pose == "guard":
        outline([(21, 23), (24.2, 27.8), (23, 32.8)], 3.4, MINT)
        disc((22.2, 25.8, 26.4, 30), GOLD)
        plate((21.1, 31.2, 27.6, 34.9), 1, TEAL)
    elif pose == "step":
        outline([(21, 23), (28.2, 23.8), (35.4, 19.7)], 3.4, MINT)
        disc((26.2, 21.8, 30.3, 25.9), GOLD)
        plate((34.1, 17.7, 40.9, 21.3), 1, TEAL)
    else:
        raise ValueError(f"Unknown pose {pose!r}.")

    plate((14, 12, 24.9, 25.1), 2.8, TEAL)
    plate((15.2, 4.7, 26.5, 14.4), 2.7, MINT)
    plate((17.4, 7.5, 25.4, 11.6), 1.5, SHADE)
    pen.ellipse(coords((22.1, 8.6, 23.9, 10.4)), fill=CREAM)
    disc((16.6, 15.4, 21.8, 20.6), GOLD)
    outline([(22, 16), (24, 19.5), (27, 16.8)], 2, MINT)
    disc((25.4, 14.2, 29.5, 18.1), OCHRE)
    return image


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    dest = cli.parse_args().directory
    dest.mkdir(parents=True, exist_ok=True)
    for pose in CONTACT:
        master(pose).save(dest / f"{pose}-hd.png")
    (dest / "palette.json").write_text(json.dumps(COLORS, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
