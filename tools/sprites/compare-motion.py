"""Compare two full verify-motion.cjs runs and index the HD drawing behind each transition."""
import argparse
import base64
import hashlib
import csv
import json
from pathlib import Path

from motion_masters import PAGES


def read(path):
    report = json.loads(path.read_bytes())
    indexed = {}
    for match in report['matches']:
        for actor in match['traces']:
            for name, result in actor['motions'].items():
                key = actor['fighter'], actor['port'], name
                if key in indexed:
                    raise ValueError(f'Expected the full roster without mixed fixtures: {key}')
                indexed[key] = result
    return indexed


def sources(workshop, html):
    # The workshop maps families of actions. Override only known changes in
    # actual display IDs, including the native pilot and movement-2 revisions.
    with (workshop / 'poses.csv').open(newline='') as source:
        rows = list(csv.DictReader(source))
    drawings = {}
    for row in rows:
        key = row['fighter'], int(row['code'])
        pilot = row['pilotOverride']
        drawing = 'pilot/' + pilot if pilot else row['master'] + '#' + row['position']
        if key in drawings and drawings[key] != drawing:
            raise ValueError(f'Ambiguous source {key}')
        drawings[key] = drawing
    files, _ = json.JSONDecoder().raw_decode(html.partition('const files = ')[2])
    coverage = json.loads(base64.b64decode(files['assets/hd-combat.json'][1]))
    for fighter in coverage['fighters']:
        slug = fighter['slug']
        for key, entry in coverage['slots'].items():
            if int(key.split(':')[0]) != fighter['id']:
                continue
            for variant in entry.get('visualVariants', []):
                for code in variant['codes']:
                    drawings[slug, code] = f"variant/{slug}/{variant['key']}"
    for slug in PAGES:
        for code in (1, 2):
            drawings[slug, code] = drawings[slug, 0]
        for position, codes in enumerate(PAGES[slug]['codes']):
            for code in codes:
                drawings[slug, code] = f'masters-motion-3/{slug}.png#{position}'
    drawings['ui', 121] = drawings['ui', 74]
    return drawings


def compare(before, after, workshop, game, output):
    old, new = read(before), read(after)
    if old.keys() != new.keys() or len(new) != 16 * 2 * 24:
        raise ValueError('Use both complete 24-input replays')
    html = game.read_bytes()
    if hashlib.sha256(html).hexdigest() != json.loads(after.read_bytes())['htmlSha256']:
        raise ValueError('The replay must match the game supplying the variants')
    drawings = sources(workshop, html.decode())
    changed = []
    transitions = []
    for key, sample in new.items():
        slug, port, name = key
        if sample['state'] != old[key]['state']:
            raise ValueError(f'Physical state changed during {key}')
        different = sample['video'] != old[key]['video']
        if different:
            # Hash covers the entire image. In hit and block the other player walks.
            allowed = {'ui': {'backJump', 'hit', 'block'},
                       'beerus': {'walk', 'retreat', 'jump', 'forwardJump', 'backJump',
                                  'airPunch', 'airKick', 'airKi', 'flight', 'block'}}
            if name not in allowed.get(slug, ()):
                raise ValueError(f'Unrelated replay changed during {key}')
            changed.append(key)
        for frame, action, physical, display in sample['changes']:
            transitions.append((*key, frame, action, physical, display, drawings[slug, display], different))
    with output.open('w', newline='') as target:
        writer = csv.writer(target)
        writer.writerow(['fighter', 'port', 'input', 'frame', 'action', 'physical', 'display',
                         'source_cell_zero_based', 'video_changed_in_sequence'])
        writer.writerows(transitions)
    print(f'{len(new)} matching gameplay traces, {len(changed)} changed video sequences, '
          f'{len(transitions)} transitions indexed')
    print('Shared drawing for both lateral rise directions:')
    for slug in sorted({key[0] for key in new}):
        def rise(name):
            code = next(c[3] for c in new[slug, 1, name]['changes'] if c[2] in (9, 10))
            return drawings[slug, code]
        if rise('forwardJump') == rise('backJump'):
            print(slug, rise('forwardJump'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('before', 'after', 'workshop', 'game', 'output'):
        parser.add_argument(name, type=Path)
    compare(**vars(parser.parse_args()))
