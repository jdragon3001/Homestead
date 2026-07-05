#!/usr/bin/env python3
"""Print glTF JSON summary for each GLB: meshes, tris, materials, animations, textures."""
import json
import struct
import sys
import pathlib


def summarize(path: pathlib.Path) -> None:
    data = path.read_bytes()
    if data[:4] != b'glTF':
        print(f'{path.name}: not glb')
        return
    ln = struct.unpack('<I', data[12:16])[0]
    doc = json.loads(data[20:20 + ln])
    tris = 0
    for mesh in doc.get('meshes', []):
        for prim in mesh.get('primitives', []):
            idx = prim.get('indices')
            if idx is not None:
                tris += doc['accessors'][idx]['count'] // 3
            else:
                tris += doc['accessors'][prim['attributes']['POSITION']]['count'] // 3
    mats = [m.get('name', '?') for m in doc.get('materials', [])]
    anims = [a.get('name', '?') for a in doc.get('animations', [])]
    meshes = [m.get('name', '?') for m in doc.get('meshes', [])]
    nodes = [n.get('name', '?') for n in doc.get('nodes', [])]
    skins = len(doc.get('skins', []))
    texs = len(doc.get('images', []))
    hascol = any('COLOR_0' in p.get('attributes', {}) for m in doc.get('meshes', []) for p in m.get('primitives', []))
    print(f'== {path.name}: {tris} tris, {len(meshes)} meshes, {texs} textures, {skins} skins, vertColors={hascol}')
    print(f'   meshes: {meshes[:14]}')
    print(f'   mats:   {mats[:14]}')
    if anims:
        print(f'   anims:  {anims[:20]}')
    if len(nodes) < 30:
        print(f'   nodes:  {nodes}')


for arg in sys.argv[1:]:
    summarize(pathlib.Path(arg))
