#!/usr/bin/env python3
"""Search poly.pizza and download CC0/CC-BY GLB models into public/models/.

Usage:
  python3 scripts/fetch_models.py search <term> [count]   # list candidates
  python3 scripts/fetch_models.py get <modelId> <outName> # download + record license
"""
import re
import sys
import json
import pathlib
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'models'
MANIFEST = OUT / 'MODELS.json'
UA = {'User-Agent': 'Mozilla/5.0 (Homestead asset fetch; CC0 assets)'}


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode('utf-8', 'replace')


def model_info(mid: str) -> dict:
    html = fetch(f'https://poly.pizza/m/{mid}')
    title = re.findall(r'<title[^>]*>(.*?)</title>', html)
    name, author = 'unknown', 'unknown'
    if title:
        m = re.match(r'(.*?) - Free 3D Model By (.*?) - Poly Pizza', title[0])
        if m:
            name, author = m.group(1), m.group(2)
    glb = re.findall(r'https://static\.poly\.pizza/([0-9a-f-]+)\.glb', html)
    lic = 'CC0' if 'publicdomain/zero' in html else ('CC-BY' if 'licenses/by/' in html else 'unknown')
    return {'id': mid, 'name': name, 'author': author, 'license': lic,
            'url': f'https://static.poly.pizza/{glb[0]}.glb' if glb else None,
            'page': f'https://poly.pizza/m/{mid}'}


def search(term: str, count: int = 8) -> None:
    html = fetch(f'https://poly.pizza/search/{urllib.request.quote(term)}')
    ids = list(dict.fromkeys(re.findall(r'/m/([A-Za-z0-9]{6,})', html)))[:count]
    for mid in ids:
        try:
            info = model_info(mid)
            print(f"{info['id']:>14}  {info['license']:<6} {info['author']:<22} {info['name']}")
        except Exception as e:  # noqa: BLE001 — report and continue the listing
            print(f"{mid:>14}  ERROR {e}")


def get(mid: str, out_name: str) -> None:
    info = model_info(mid)
    if not info['url']:
        sys.exit(f'no glb url found for {mid}')
    if info['license'] not in ('CC0', 'CC-BY'):
        sys.exit(f"license {info['license']} not acceptable for {mid}")
    OUT.mkdir(parents=True, exist_ok=True)
    dest = OUT / f'{out_name}.glb'
    req = urllib.request.Request(info['url'], headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        dest.write_bytes(r.read())
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    manifest[out_name] = {k: info[k] for k in ('name', 'author', 'license', 'page', 'url')}
    MANIFEST.write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'saved {dest.name} ({dest.stat().st_size // 1024} KB) — {info["license"]} by {info["author"]}')


if __name__ == '__main__':
    if len(sys.argv) >= 3 and sys.argv[1] == 'search':
        search(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 8)
    elif len(sys.argv) == 4 and sys.argv[1] == 'get':
        get(sys.argv[2], sys.argv[3])
    else:
        sys.exit(__doc__)
