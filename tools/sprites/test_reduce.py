"""Reproduce the two example cels and check their native placement."""

import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

import example
from reduce import read_palette, reduce_cel


HERE = Path(__file__).resolve().parent
EXPECTED = {
    "guard": ("0dff0acd8dcc2de762b3e8fb2dd58308fe924d7ff151417cc69a5a920865a6f1", 435),
    "step": ("1bfbc18f09b1bb2e96c8176a9cc86bbe562226f96fbc9c0982fed416f8e49a5f", 454),
}


class SpriteReduction(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.folder = Path(work.name)
        self.palette_path = self.folder / "palette.json"
        self.palette_path.write_text(json.dumps(example.COLORS))
        self.palette = read_palette(self.palette_path)

    def test_native_cels(self):
        for pose, contact in example.CONTACT.items():
            with self.subTest(pose=pose):
                source = self.folder / f"{pose}-hd.png"
                output = self.folder / f"{pose}.png"
                example.master(pose).save(source)
                args = [sys.executable, str(HERE / "reduce.py"), str(source), str(self.palette_path),
                        str(output), "--scale", "6", "--pivot", "19", "35",
                        "--contact", *map(str, contact)]
                report = json.loads(subprocess.check_output(args))
                first_export = output.read_bytes()
                self.assertEqual(report, json.loads(subprocess.check_output(args)))
                self.assertEqual(first_export, output.read_bytes())
                with Image.open(output) as sprite:
                    self.assertEqual(sprite.mode, "P")
                    self.assertEqual(sprite.info["transparency"], 0)
                    self.assertEqual(report["indexSHA256"], hashlib.sha256(sprite.tobytes()).hexdigest())
                    self.assertEqual((report["indexSHA256"], report["opaquePixels"]), EXPECTED[pose])
                    self.assertEqual(sum(v != 0 for v in sprite.tobytes()), report["opaquePixels"])
                    self.assertEqual(bytes(sprite.getpalette())[3:3 + 3*len(self.palette)],
                                     bytes(v for color in self.palette for v in color))
                    left, top = report["origin"]
                    tip_x, tip_y = contact
                    ink = sprite.getpixel((tip_x - left, tip_y - top))
                    self.assertNotEqual(ink, 0)
                    # The HD winding-key aperture at (8,16) stays open at native size.
                    self.assertEqual(sprite.getpixel((8 - 19 - left, 16 - 35 - top)), 0)
                    mirror = sprite.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
                    mx, my = report["mirroredOrigin"]
                    self.assertEqual(mirror.getpixel((-tip_x - mx, tip_y - my)), ink)

    def test_detached_island_and_missing_contact(self):
        art = example.master("guard")
        # A detached two-by-two native block must be traced back to the master.
        bad = art.copy()
        ImageDraw.Draw(bad).rectangle((245, 214, 257, 226), fill="white")
        with self.assertRaisesRegex(ValueError, "Disconnected"):
            reduce_cel(bad, self.palette, 6, example.PIVOT)
        with self.assertRaisesRegex(ValueError, "Contact"):
            reduce_cel(art, self.palette, 6, example.PIVOT, (-11, -19))

    def test_transparent_matte(self):
        art = example.master("guard")
        white_matte = Image.new("RGBA", art.size, (255, 255, 255, 0))
        white_matte.paste(art, mask=art.getchannel("A"))
        first = reduce_cel(art, self.palette, 6, example.PIVOT)
        second = reduce_cel(white_matte, self.palette, 6, example.PIVOT)
        self.assertEqual(first[1], second[1])
        self.assertEqual(first[0].tobytes(), second[0].tobytes())


if __name__ == "__main__":
    unittest.main()
