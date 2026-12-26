"""Cross-check every workshop action, both pads and the decoded release."""
import argparse
import csv
import json
import sys
from pathlib import Path


def load(path):
    return json.loads(path.read_bytes())


def runs(paths):
    result = {}
    for path in paths:
        for match in load(path)['matches']:
            for actor in match['traces']:
                key = (actor['fighter'], actor['port'])
                if key in result:
                    raise ValueError(f'Duplicate replay {key}')
                result[key] = actor
    if len(result) != 32:
        raise ValueError('Replay must cover both pads for 16 fighters')
    return result


def audit(workshop, work, before, full, extra, finish):
    changes = load(work / 'changes.json')
    roster = {entry['slug'] for entry in changes.values()}
    modern = len(changes) == 27
    overlay = modern and all('revised' in entry for entry in changes.values())
    if len(changes) not in (20, 27) or len(roster) != (16 if modern else 11):
        raise ValueError('Missing fighters')
    edits = {entry['slug']: set(entry['codes']) for entry in changes.values()}
    sys.path.insert(0, str(workshop / 'snes-v23'))
    import hd_roster as r
    tables = {}
    for key, entry in changes.items():
        slug = entry['slug']
        fighter, slot = map(int, key.split(':'))
        rom = (work / 'composed' / f'{fighter}-{slot}.sfc').read_bytes()
        table = {}
        for code in range(128):
            _, pixels, left, bottom, dma, count, scan, palette = r.audit.decode(rom, slot, code)
            if dma > 0xb00 or scan > 17 or not pixels.any() or pixels.max() > 15:
                raise ValueError(f'{key}/{code}: invalid native drawing')
            table[code] = (pixels.shape, pixels.tobytes())
        if table[9] == table[10]:
            raise ValueError(f'{key}: identical lateral jumps')
        # The grounded shot of each Frieza form uses 125 in bank 5 and 126 in 7.
        if slug.endswith('frieza') and slot == 7:
            table[125], table[126] = table[126], table[125]
        if slug in tables and table != tables[slug]:
            raise ValueError(f'{slug}: alternate slot differs')
        tables[slug] = table

    if overlay:
        # These actions formerly shared the same silhouette. Check the
        # composed ROM, including inherited slots outside the overlay.
        for slug, groups in {
            'moro': [(7, 9, 11, 16, 17, 122), (120, 3, 4, 5), (35, 36)],
            'beerus': [(6, 14), (9, 16, 26, 35, 36, 118, 119)],
            'jiren': [(7, 11, 17, 122)], 'hit': [(7, 11, 17, 122)],
            'golden-frieza': [(11, 64)], 'black-frieza': [(11, 64)]
        }.items():
            for group in groups:
                if len({tables[slug][code] for code in group}) != len(group):
                    raise ValueError(f'{slug}: duplicate drawings in {group}')

    summary = []
    for slug in sorted(roster):
        moves = load(workshop / 'assets' / f'fighter-showcase-motions-{slug}.json')['moves']
        if len(moves) != 39 + (slug == 'beast'):
            raise ValueError(f'{slug}: incomplete move catalog')
        for port in (1, 2):
            key = slug, port
            actor = full[key]
            test = {**actor['motions'], **extra[key]['motions'], **finish[key]['motions']}
            if not test['finish'].get('knockout'):
                raise ValueError(f'{key}: no knockout')
            if slug in ('god', 'ego', 'trunks') and not any(
                    physical == 75 and display == 121 for _, _, physical, display in actor['opening']):
                raise ValueError(f'{key}: missing opening charge')
            if slug == 'beast' and not {121, 127, 126} <= {x[3] for x in test['dive']['changes']}:
                raise ValueError(f'{key}: dive poses missing')
            for name, run in before[key]['motions'].items():
                current = test[name]
                if name not in ('special', 'light') and run['state'] != current['state']:
                    raise ValueError(f'{key}/{name}: changed game state')
                if name in ('special', 'light'):
                    prior = sum(amount for _, amount in run['damage'])
                    damage = sum(amount for _, amount in current['damage'])
                    if prior != damage or not prior:
                        raise ValueError(f'{key}/{name}: special damage')
                    if abs(run['damage'][0][0] - current['damage'][0][0]) > 1:
                        raise ValueError(f'{key}/{name}: first hit timing')
            for name, code in [('pointBlankKick', 36), ('pointBlankPunch', 30), ('airborne', 16),
                               ('exhaustion', 71), ('upnormal', 78), ('upheavy', 78),
                               ('downnormal', 79), ('downheavy', 79), ('light', 77), ('special', 77)]:
                if slug == 'blue':
                    code = {'pointBlankKick': 40, 'upnormal': 79, 'upheavy': 85,
                            'downnormal': 81, 'downheavy': 88, 'special': 83}.get(name, code)
                if not any(row[3] == code for row in test[name]['changes']):
                    raise ValueError(f'{key}/{name}: missing display {code}')
            for name, code in [('forwardJump', 9), ('backJump', 10)]:
                sequence = [d for _, _, p, d in test[name]['changes'] if p in (9, 10, 11)]
                if slug == 'beerus':
                    code = {9: 125, 10: 127}[code]
                elif slug == 'ui' and name == 'backJump':
                    code = 122
                if sequence[0] != code:
                    raise ValueError(f'{key}/{name}: wrong rise')
                apices = (11,) if slug in ('blue', 'ssb', 'rose', 'beast', 'beerus') else (123, 126, 127)
                if name == 'backJump' and sequence[1] not in apices:
                    raise ValueError(f'{key}/{name}: wrong retreat apex')
                if modern and name == 'backJump':
                    landings = {'blue': (125,), 'beast': (94,), 'beerus': (125,),
                                'ui': (124,), 'ssb': (124,), 'rose': (124,),
                                'ego': (124,), 'god': (124,), 'trunks': (124,)}
                    if sequence[-1] not in landings.get(slug, (123, 125, 126)):
                        raise ValueError(f'{key}: wrong landing {sequence}')
            if modern:
                dash = [s[3] for s in test['backdash']['changes'] if s[3] > 5 and s[3] != 120]
                if dash[:2] != [7 if slug == 'blue' else 19, 20] or (not overlay and 20 not in edits[slug]):
                    raise ValueError(f'{key}: missing retreat')
                if tables[slug][18] == tables[slug][20]:
                    raise ValueError(f'{key}: identical dashes')
            for name, pair in moves.items():
                reference = pair[port-1]
                codes = {step[1] for step in reference['steps']} | {shot[1] for shot in reference['shots']}
                # The catalog also records cinematic indicators beyond actor index 127.
                actor_codes = sorted(c for c in codes if 0 <= c < 128)
                if not actor_codes or any(c not in tables[slug] for c in actor_codes):
                    raise ValueError(f'{key}/{name}: unresolved source cel')
                edited = sorted(set(actor_codes) & edits[slug])
                summary.append([slug, port, name, ' '.join(map(str, actor_codes)), ' '.join(map(str, edited))])
    with (work / 'catalog.csv').open('w', newline='') as stream:
        writer = csv.writer(stream)
        writer.writerow(['fighter', 'pad', 'action', 'workshop_display_codes', 'edited_source_codes'])
        writer.writerows(summary)
    print(len(summary), 'action / pad rows verified across', len(changes), 'banks')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('workshop', type=Path)
    parser.add_argument('work', type=Path)
    for name in ('before', 'full', 'extra', 'finish'):
        parser.add_argument('--' + name, type=Path, nargs='+', required=True)
    args = parser.parse_args()
    audit(args.workshop, args.work, runs(args.before), runs(args.full), runs(args.extra), runs(args.finish))
