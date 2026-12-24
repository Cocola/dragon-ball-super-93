"""Motion 6 overlay. Only reviewed Ultra Ego poses can replace Motion 5 cells."""
import base64
import csv
import json
from pathlib import Path

import roster_motion as previous
from roster_motion import sha

SOURCE = '1171ddde23a7108a828e6ce3d365e94d156df756809a7804bd8c19f307f5ba86'


class EgoRevision:
    def __init__(self, masters, archive, original):
        if not masters or not archive:
            raise ValueError('Provide both --ego-masters and --motion-five')
        self.masters = masters
        _, self.files, _, self.manifest = previous.read_archive(archive, SOURCE)
        self.review = json.loads(Path(__file__).with_name('ego-review.json').read_bytes())
        self.overrides = {}
        for page, sheet in enumerate(self.review, start=7):
            for position in sheet['positions']:
                if position not in range(8):
                    raise ValueError('Invalid sheet position')
                target = (sheet['replaces'], position)
                codes = {code for code, old in original.items() if old == target}
                if not codes or codes.intersection(self.overrides):
                    raise ValueError(f'Unused or duplicate replacement {target}')
                self.overrides.update(dict.fromkeys(codes, (page, position)))

    def add_jobs(self, raw, jobs, calibration):
        for page, sheet in enumerate(self.review, start=7):
            source = (self.masters / sheet['source']).resolve()
            if sha(source.read_bytes()) != sheet['sha256']:
                raise ValueError(f'Changed HD sheet {source}')
            key = f'ego-r{page}'
            dest = raw / (key + '.png')
            if not dest.is_symlink():
                dest.symlink_to(source)
            if dest.resolve() != source:
                raise ValueError('Use a fresh work directory')
            cells = [dict(id=2*i, codes=[], size=[65, 78]) for i in range(8)]
            jobs.append(dict(key=key, slug='ego', cols=4, rows=2, page=page+1, cells=cells))
            calibration[key] = {}
            for i, cell in enumerate(cells):
                rule = dict(landmarkScale=dict(sourceLength=414, targetLength=82,
                            sourcePageWidth=1774, label='Ultra Ego standing model'))
                if str(i) in sheet.get('eyes', {}):
                    rule['inkAccents'] = sheet['eyes'][str(i)]
                calibration[key][str(cell['id'])] = rule

    def check_exports(self, output, data):
        pages = {p['page']-1: p for p in data['fighters']['ego']['pages']}
        with Path(__file__).with_name('ego-scale.tsv').open() as stream:
            rows = list(csv.DictReader(stream, delimiter='\t'))
        marks = {(row['master'], int(row['index'])): row for row in rows}
        if len(marks) != len(rows) or len(marks) != sum(len(s['positions']) for s in self.review):
            raise ValueError('Missing or duplicated scale review')
        for page, sheet in enumerate(self.review, start=7):
            path = output / f'hd-repertoire-ego-r{page}-pixel.png'
            if sha(path.read_bytes()) != sheet['pixelSHA']:
                raise ValueError(f'Changed native export {path}')
            for position in sheet['positions']:
                index = 8 * sheet['replaces'] + position
                row = marks.get((sheet['source'], index))
                cel = pages[page]['cells'][position]
                if (not row or row['verdict'] != 'ACCEPT' or row['source_sha256'] != sheet['sha256']
                        or row['native_cell_sha256'] != cel['pixelSHA'] or cel['status'] != 'ready'):
                    raise ValueError(f'Scale or eye review required for Ultra Ego {index}')
                if abs(cel['sourceScale'] - 82/414) > 1e-6:
                    raise ValueError(f'Unexpected scale at Ultra Ego {index}')

    def check_bank(self, r, key, slot, slug, base, patch, after):
        info = self.manifest['slots'][key]
        if slug != 'ego':
            if sha(patch) != info['sha256']:
                raise ValueError(f'Unexpected edit in bank {key}')
            return
        old = r.br.Writes(slot)
        old.chunks = previous.unpack(base, base64.b64decode(self.files[info['url']][1]))
        before = r.apply_writes(base, old)
        for code in range(128):
            a = r.audit.decode(before, slot, code)
            b = r.audit.decode(after, slot, code)
            same = r.np.array_equal(a[1], b[1]) and a[2:] == b[2:]
            # Display 124 is a landing alias of 10 in both Ultra Ego banks.
            if same == ((10 if code == 124 else code) in self.overrides):
                raise ValueError(f'Unexpected display change set at {key}/{code}')
