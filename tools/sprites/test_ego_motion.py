"""Public checks for the reviewed landmarks and native eye coordinates."""
import csv
import json
import math
from pathlib import Path
import unittest

from retreat_motion import selected_cells

HERE = Path(__file__).parent


class UltraEgoReview(unittest.TestCase):
    def setUp(self):
        with (HERE / 'ego-scale.tsv').open() as stream:
            rows = list(csv.DictReader(stream, delimiter='\t'))
        self.assertEqual(len(rows), 24)
        self.rows = {int(row['index']): row for row in rows}
        self.assertEqual(len(self.rows), len(rows))

    def test_selected_poses_and_eyes(self):
        sheets = json.loads((HERE / 'ego-review.json').read_bytes())
        cells = set(selected_cells('ego').values())
        for s in sheets:
            self.assertEqual(set(map(str, s['positions'])), set(s['eyes']))
            for i in s['positions']:
                self.assertIn((s['replaces'], i), cells)
                row = self.rows.pop(8*s['replaces'] + i)
                self.assertEqual(row['verdict'], 'ACCEPT')
                self.assertEqual(row['source_sha256'], s['sha256'])
                self.assertEqual(row['master'], s['source'])
                eye = s['eyes'][str(i)]
                width, height = eye['nativeSize']
                (x, y, white), (u, v, iris) = eye['pixels']
                self.assertEqual((white, iris), (14, 1))
                self.assertEqual((x+1, y), (u, v))
                self.assertTrue(0 <= x < u < width and 0 <= y < height)
        self.assertFalse(self.rows)

    def test_landmarks(self):
        for i, row in self.rows.items():
            for pair in ('forehead_chin', 'ear_nose', 'neck_waist', 'boot_ankle'):
                a, b = pair.split('_')
                size = math.hypot(*(int(row[a+'_'+axis])-int(row[b+'_'+axis]) for axis in 'xy'))
                self.assertAlmostEqual(size, float(row[pair+'_hd']), delta=.06)
            if i in (0, 1, 5, 6, 11, 15):
                self.assertAlmostEqual(float(row['forehead_chin_px']), 11.5, delta=1)
                self.assertAlmostEqual(float(row['ear_nose_px']), 8, delta=1)
