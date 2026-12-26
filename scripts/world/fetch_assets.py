"""Downloads CC0 models and textures from Poly Haven and checks every file against its published md5.

python3 -I scripts/world/fetch_assets.py <folder> model:<id>:2k tex:<id>:2k hdri:<id>:2k ...
"""
import concurrent.futures as cf
import hashlib
import json
import os
import sys
import urllib.request

MAPS = {
    'Diffuse': 'jpg', 'diff': 'jpg', 'col1': 'jpg', 'col_1': 'jpg', 'col_01': 'jpg', 'coll1': 'jpg',
    'Rough': 'jpg', 'rough': 'jpg', 'nor_gl': 'jpg', 'AO': 'jpg', 'ao': 'jpg', 'Metal': 'jpg', 'metal': 'jpg',
    'Displacement': 'png', 'disp': 'png', 'translucent': 'png',
}


def get(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
            return urllib.request.urlopen(req, timeout=120).read()
        except Exception:
            if i == tries - 1:
                raise


def plan(out, item):
    kind, name, res = item.split(':')
    d = json.loads(get('https://api.polyhaven.com/files/' + name))
    if kind == 'model':
        b = (d['blend'].get(res) or d['blend'].get('2k') or d['blend'][sorted(d['blend'])[0]])['blend']
        base = f'{out}/models/{name}'
        return [(b['url'], f'{base}/{name}.blend', b.get('md5'))] + [
            (v['url'], f'{base}/{p}', v.get('md5')) for p, v in b.get('include', {}).items()]
    if kind == 'tex':
        r = []
        for m, ext in MAPS.items():
            sizes = d.get(m)
            size = sizes and (sizes.get(res) or sizes.get('2k') or sizes.get('4k') or sizes.get('1k'))
            v = size and (size.get(ext) or size.get('jpg') or size.get('png'))
            if v:
                r.append((v['url'], f'{out}/tex/{name}/{m.lower()}.{v["url"].split(".")[-1]}', v.get('md5')))
        return r
    v = d['hdri'][res]['hdr']
    return [(v['url'], f'{out}/hdri/{name}_{res}.hdr', v.get('md5'))]


def run(job):
    url, path, md5 = job
    if os.path.exists(path) and os.path.getsize(path):
        return None
    data = get(url)
    if md5 and hashlib.md5(data).hexdigest() != md5:
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)
    return None


def main():
    out, items = sys.argv[1], sys.argv[2:]
    with cf.ThreadPoolExecutor(8) as ex:
        jobs = [j for r in ex.map(lambda i: plan(out, i), items) for j in r]
        bad = [b for b in ex.map(run, jobs) if b]
    print('files', len(jobs), 'bad', bad)
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
