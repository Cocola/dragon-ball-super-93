"""Calibrated HD source pages for the private V23 movement workshop."""
import hashlib
import json
import subprocess
import sys

# Relative to the HD neutral pose. Register an anatomical length, never the
# full silhouette of a bent leg, the tail, or the reach of an outstretched arm.
PAGES = {
    'beerus': dict(cols=3, rows=2, width=1536, measure='ear tip to waistband',
                   source=180, target=42, codes=[[3], [4, 120], [5], [7, 125], [11], [8, 127]],
                   sha='e20df222f9f7285ed1d61883265cfc8fb47b63e9390aaf59a3229abc63592b90'),
    'ui': dict(cols=2, rows=1, width=1774, measure='hair span',
               source=252, target=27, codes=[[122, 124], [123]],
               sha='110638d8bbed112e67fe5120a2002ec40492a1116cc0dc96f8dcaf01a369369d'),
}


def reduce_pages(masters, tools, work, roms):
    jobs, calibration = [], {}
    work.mkdir(parents=True, exist_ok=True)
    for slug, spec in PAGES.items():
        path = masters / (slug + '.png')
        if hashlib.sha256(path.read_bytes()).hexdigest() != spec['sha']:
            raise ValueError(f'Unexpected HD master {path}')
        cells = []
        calibration[slug] = {}
        for i, codes in enumerate(spec['codes']):
            cells.append(dict(id=2*i, codes=codes, size=[60, 92] if slug == 'beerus' else [60, 80]))
            calibration[slug][str(2*i)] = dict(landmarkScale=dict(
                sourceLength=spec['source'], targetLength=spec['target'],
                sourcePageWidth=spec['width'], label=spec['measure']))
        jobs.append(dict(key=slug, slug=slug, cols=spec['cols'], rows=spec['rows'], page=1, cells=cells))
    (work / 'jobs.json').write_text(json.dumps(jobs))
    (work / 'calibration.json').write_text(json.dumps(calibration))
    output = work / 'atlas'
    subprocess.run([sys.executable, tools / 'build_atlases.py', '--work', work, '--input', masters,
                    '--output', output, '--game-assets', tools.parents[1] / 'assets',
                    '--roms', roms, '--workers', '1'], check=True)
    return output, json.loads((output / 'hd-repertoire-manifest.json').read_bytes())

# Reviewed indexed exports. The compiler also checks palette, connected
# silhouette, transfer budget and the actual decoded pixels in the final ROM.
PIXELS = {
    'beerus': 'aa88fe4250a9857b9f47302b610e87a1603dbd3d8ef2a8b627c8ae3eed0a553a',
    'ui': '81dc54d1308e137c9424ba80bae5373a4652ea5eec2ab578fd28bbcd81cd060d',
}


def load_masters(roster, masters, tools, work, roms):
    output, data = reduce_pages(masters, tools, work, roms)
    result = {}
    for slug, spec in PAGES.items():
        page, = data['fighters'][slug]['pages']
        if hashlib.sha256((output / page['pixel']).read_bytes()).hexdigest() != PIXELS[slug]:
            raise ValueError(f'Unreviewed reduced sheet: {slug}')
        approvals = {str(2*i): 'approved' for i in range(len(spec['codes']))}
        art, issues = roster.read_source(output, data, {slug: approvals}, slug, False)
        if issues or len(art) != len(approvals):
            raise ValueError(f'{slug}: incomplete movement export {issues}')
        result[slug] = art
    return result
