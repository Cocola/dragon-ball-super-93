"""Public checks for the Motion 7 pose list, scale and facial landmarks."""
import csv
import json
import math
import unittest

from roster_review import REVIEW, check_review


class RosterReview(unittest.TestCase):
    def setUp(self):
        self.items = json.loads(REVIEW.read_bytes())
        with REVIEW.with_name('pose-scale.tsv').open() as stream:
            self.rows = list(csv.DictReader(stream, delimiter='\t'))

    def test_measures_and_dispatch(self):
        marks = check_review(self.items, self.rows)
        self.assertEqual(len({key[0] for key in marks}), 15)
        self.assertEqual(len(marks), 43)
        targets = set()
        for row in self.rows:
            for code in row['codes_hex'].split():
                targets.add((row['fighter'], int(code, 16)))
            for key, start, end in [('head', 'top', 'chin'), ('torso', 'neck', 'waist')]:
                length = math.hypot(*(int(row[start+'_'+axis])-int(row[end+'_'+axis])
                                      for axis in 'xy'))
                self.assertAlmostEqual(length, float(row[key+'_hd']), delta=.06)
            for name, pair in zip(('head_px', 'torso_px'), json.loads(row['atlas_coordinates'])):
                self.assertAlmostEqual(math.dist(*pair), float(row[name]), delta=.06)
        self.assertEqual(len(targets), 46)
        self.assertNotIn(('beerus', 120), targets)
        self.assertNotIn(('granolah', 11), targets)

    def test_missing_or_changed_scale(self):
        with self.assertRaises(ValueError):
            check_review(self.items, self.rows[:-1])
        self.items[0]['scale'][0] += 1
        with self.assertRaises(ValueError):
            check_review(self.items, self.rows)

    def test_ego_keeps_eyes_and_skin_tones(self):
        old = json.loads(REVIEW.with_name('ego-review.json').read_bytes())
        eyes = {(s['sha256'], pos): v for s in old for pos, v in s['eyes'].items()}
        for sheet in self.items:
            if sheet['fighter'] != 'ego':
                continue
            self.assertEqual(set(sheet['cells']), set(sheet['ink']))
            for pos, mark in sheet['ink'].items():
                prior = eyes.pop((sheet['source'], pos))
                self.assertEqual(mark['bodySHA'], prior['bodySHA'])
                self.assertEqual(mark['nativeSize'], prior['nativeSize'])
                self.assertEqual(mark['pixels'][-2:], prior['pixels'])
                x, y, _ = mark['pixels'][-1]
                for u, v, color in mark['pixels'][:-2]:
                    self.assertIn(color, {8, 9, 10})
                    self.assertTrue(x-3 <= u <= x and y-3 <= v < y)
        self.assertFalse(eyes)
