"""Find decoded SNES fighter drawings in native PPM replays from both pads.

Run verify-pose-captures.py WORKSHOP WORK FRAMES [--json REPORT].
Use --field codes for older builds without a revised list. The report groups
identical drawings across banks and display aliases. A screenshot can prove a
drawing appeared, but only a replay trace can establish which alias ran.

Each match requires at least 70% of the opaque pixels inside the frame and
at least 98% of those pixels within three RGB levels per channel. The report
lists on-screen and matched pixel counts separately for clipping review.
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image


# Consecutive expanded 5-bit values differ by at least 8. This makes their
# +/-3 intervals disjoint. Reserve zero for transparency and invalid colors.
CHANNEL = np.zeros(256, dtype=np.uint16)
for value in range(32):
    center = (value << 3) | (value >> 2)
    CHANNEL[max(0, center-3):center+4] = value + 1


def colors(rgb):
    r, g, b = (CHANNEL[c] for c in np.moveaxis(rgb, -1, 0))
    return np.where((r > 0) & (g > 0) & (b > 0), ((r-1) << 10) + ((g-1) << 5) + b, 0)


def drawings(audit, work, field):
    """Deduplicate by color and opacity, preserving slot-specific code lists."""
    folder = work / 'composed'
    changes = json.loads((work / 'changes.json').read_bytes())
    grouped = defaultdict(dict)
    seen = set()
    for entry in json.loads((folder / 'manifest.json').read_bytes()):
        slot, slug = entry['slot'], entry['slug']
        key = f"{entry['id']}:{slot}"
        if key not in changes:
            continue
        if key in seen or changes[key]['slug'] != slug:
            raise ValueError(f'Inconsistent manifest for {key}')
        seen.add(key)
        codes = changes[key][field]
        if not isinstance(codes, list) or not all(type(c) is int and 0 <= c < 128 for c in codes):
            raise ValueError(f'{key}: expected decimal display codes in {field}')
        if not codes:
            continue
        rom = (folder / entry['file']).read_bytes()
        for code in sorted(set(codes)):
            _, pixels, *_, addr = audit.decode(rom, slot, code)
            palette = colors(audit.rgb(rom, addr))
            palette[0] = 0
            sprite = palette[pixels]
            if not sprite.any():
                raise ValueError(f'{key}/{code}: empty drawing')
            signature = sprite.shape, sprite.tobytes()
            _, banks = grouped[slug].setdefault(signature, (sprite, defaultdict(list)))
            banks[slot].append(code)
    if changes.keys() - seen:
        raise ValueError(f'Missing composed banks: {sorted(changes.keys() - seen)}')
    if not grouped:
        raise ValueError(f'No drawings selected by {field}')
    return grouped


def prepare(sprite):
    """Use dispersed, uncommon colors to find candidate translations quickly."""
    y, x = np.nonzero(sprite)
    rgb = sprite[y, x]
    _, ids, counts = np.unique(rgb, return_inverse=True, return_counts=True)
    frequency = counts[ids]
    anchors = [int(band[frequency[band].argmin()])
               for band in np.array_split(np.arange(len(y)), min(12, len(y)))]
    for flip_y in (False, True):
        for flip_x in (False, True):
            yy = sprite.shape[0]-1-y if flip_y else y
            xx = sprite.shape[1]-1-x if flip_x else x
            yield xx, yy, rgb, [(int(xx[i]), int(yy[i]), int(rgb[i])) for i in anchors], flip_x, flip_y


def locate(frame, templates):
    """Vote on origins, then compare every visible, opaque pixel in each candidate."""
    h, w = frame.shape
    # The stride covers the frame plus the largest sprite. Origins can be
    # negative on either axis when an attack crosses a split-screen edge.
    margin = max(max(s) for s in templates)
    stride = w + margin
    locations = {}

    def positions(color):
        if color not in locations:
            ys, xs = np.nonzero(frame == color)
            locations[color] = ((ys+margin)*stride + xs+margin).astype(np.int32)
        return locations[color]

    for poses in templates.values():
        for index, variants in poses:
            total = len(variants[0][0])
            best = None
            for xx, yy, expected, anchors, flip_x, flip_y in variants:
                votes = np.concatenate([positions(c) - (y*stride+x) for x, y, c in anchors])
                votes.sort()
                # Three independent anchors suffice to propose a location.
                gap = min(3, len(anchors)) - 1
                origins = np.unique(votes[gap:][votes[gap:] == votes[:len(votes)-gap]])
                for origin in origins:
                    y, x = divmod(int(origin), stride)
                    x, y = x-margin, y-margin
                    sx, sy = xx+x, yy+y
                    visible = (sx >= 0) & (sy >= 0) & (sx < w) & (sy < h)
                    amount = int(visible.sum())
                    if amount < .70 * total:
                        continue
                    matches = int(np.count_nonzero(frame[sy[visible], sx[visible]] == expected[visible]))
                    if matches < .98 * amount:
                        continue
                    if best is None or matches > best['matches']:
                        best = dict(matches=matches, visible=amount, opaque=total, x=x, y=y,
                                    mirror=flip_x, inverted=flip_y)
            if best:
                yield index, best


def verify(slug, group, frames):
    templates = defaultdict(list)
    records = []
    for index, (sprite, banks) in enumerate(group.values()):
        templates[sprite.shape].append((index, list(prepare(sprite))))
        records.append(dict(slug=slug, banks=banks, p1=[], p2=[]))
    for pad in ('p1', 'p2'):
        for path in sorted(frames.glob(f'{slug}-{pad}-*.ppm')):
            with Image.open(path) as image:
                if image.format != 'PPM' or image.mode != 'RGB':
                    raise ValueError(f'Expected native RGB PPM: {path}')
                frame = colors(np.asarray(image))
            hits = list(locate(frame, templates))
            if not hits:
                continue
            # One actor per slug in the roster fixtures. Never credit two
            # near-identical drawings with the same frame.
            hits.sort(key=lambda hit: hit[1]['matches'] / hit[1]['visible'], reverse=True)
            index, best = hits[0]
            if len(hits) > 1:
                other = hits[1][1]
                if best['matches'] * other['visible'] == other['matches'] * best['visible']:
                    continue
            records[index][pad].append(dict(file=path.name, **best))
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('workshop', 'work', 'frames'):
        parser.add_argument(name, type=Path)
    parser.add_argument('--field', choices=['revised', 'codes'], default='revised')
    parser.add_argument('--complete', action='store_true',
                        help='Require one unclipped match of all opaque pixels per pad')
    parser.add_argument('--json', type=Path, help='Write all matches and missing drawings')
    args = parser.parse_args()
    if not args.frames.is_dir():
        parser.error('Capture directory does not exist')
    sys.path.insert(0, str(args.workshop / 'snes-v23'))
    import hd_roster
    groups = drawings(hd_roster.audit, args.work, args.field)
    rows = []
    for slug, group in sorted(groups.items()):
        results = verify(slug, group, args.frames)
        if args.complete:
            for row in results:
                for pad in ('p1', 'p2'):
                    row[pad] = [hit for hit in row[pad] if hit['matches'] == hit['opaque']]
        rows.extend(results)
        missing = [row for row in results if not row['p1'] or not row['p2']]
        print(f'{slug}: {len(results)-len(missing)}/{len(results)} drawings on both pads', flush=True)
        for row in missing:
            pads = ','.join(p for p in ('p1', 'p2') if not row[p])
            print(f"  missing {pads}  slot -> codes {dict(row['banks'])}")
    found = sum(bool(row['p1'] and row['p2']) for row in rows)
    print(f'{found}/{len(rows)} distinct drawings confirmed on both pads')
    if args.json:
        args.json.write_text(json.dumps(dict(field=args.field, confirmed=found,
                                             expected=len(rows), drawings=rows), indent=2) + '\n')
    return int(found != len(rows))


if __name__ == '__main__':
    sys.exit(main())
