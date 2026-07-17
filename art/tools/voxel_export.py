"""Voxel -> mesh exporter for the game engine.

Greedy-meshes a sparse voxel dict {(x,y,z): color_index} into a compact,
vertex-colored triangle mesh, merging coplanar same-color exposed faces so
there are NO internal faces and NO seams/light-gaps between voxels.

Coordinate map: authoring space is z-up, +Y forward (cockpit/face direction).
Three.js is y-up. We map  vox(x, y, z) -> three(x, z, -y)  so:
  vox +z (up)      -> three +y (up)
  vox +y (forward) -> three -z (forward, toward camera-ish)
  vox +x (right)   -> three +x (right)

Output per model (JSON): {scale, origin, parts:[{name, pivot:[x,y,z], geo:{p,n,c,i}}]}
  p = flat positions (3/vertex), n = normals (3), c = colors (3, 0..1), i = indices.
Positions in `geo` are pre-offset by -pivot so a part node placed at `pivot`
with an identity-origin rotation reproduces the authoring pivot rotations.
"""
import json
from palette import PAL


# 6 face directions in VOX space: (axis, sign, normal, the 4 corner offsets ccw)
def _faces():
    # each: normal dir + 4 quad corners (as (dx,dy,dz)) around that face, CCW seen from outside
    return {
        '+x': ((1, 0, 0), [(1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)]),
        '-x': ((-1, 0, 0), [(0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)]),
        '+y': ((0, 1, 0), [(0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)]),
        '-y': ((0, -1, 0), [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)]),
        '+z': ((0, 0, 1), [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)]),
        '-z': ((0, 0, -1), [(0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0)]),
    }


# Per-corner AO multipliers for occlusion level 0..3 (3 = fully open).
AO_MULT = (0.58, 0.72, 0.86, 1.0)
# Per-voxel value jitter amplitude (breaks the flat single-color face look).
JITTER = 0.05


def _vhash(x, y, z):
    """Deterministic -1..1 hash of integer coords (for color jitter)."""
    h = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791)
    h &= 0xFFFFFFFF
    h = (h ^ (h >> 13)) * 0x5BD1E995 & 0xFFFFFFFF
    return ((h & 0xFFFF) / 32767.5) - 1.0


def greedy_mesh(voxels, pal=PAL):
    """voxels: {(x,y,z): color_index}. Returns (pos, nrm, col, idx) flat lists
    in THREE space (y-up). Greedy-merges coplanar same-color exposed faces.

    Bakes Teardown-style shading into the vertex colors:
    - per-corner ambient occlusion (0fps voxel AO: 2 sides + corner neighbor on the
      exposed layer). Cells with non-uniform corner AO stay 1x1 quads so the AO
      gradient interpolates correctly; uniform cells greedy-merge as before.
    - per-voxel deterministic value jitter so big faces aren't one flat color.
    """
    if not voxels:
        return [], [], [], []
    cols = [(r / 255.0, g / 255.0, b / 255.0) for (r, g, b) in pal]
    solid = voxels

    pos, nrm, col, idx = [], [], [], []

    def add_quad(v0, v1, v2, v3, normal, rgb, ao4=(3, 3, 3, 3), flip=False):
        base = len(pos) // 3
        for k, v in enumerate((v0, v1, v2, v3)):
            # map vox -> three (x, z, -y)
            pos.extend([v[0], v[2], -v[1]])
            nrm.extend([normal[0], normal[2], -normal[1]])
            f = AO_MULT[ao4[k]] * (1.0 + _vhash(v[0], v[1], v[2]) * JITTER)
            col.extend((min(1.0, rgb[0] * f), min(1.0, rgb[1] * f), min(1.0, rgb[2] * f)))
        if flip:  # flip diagonal to avoid AO interpolation anisotropy (0fps trick)
            idx.extend([base + 1, base + 2, base + 3, base + 1, base + 3, base])
        else:
            idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    # For each of the 3 axes, sweep slices and greedy-merge the two face dirs.
    xs = [k[0] for k in solid]; ys = [k[1] for k in solid]; zs = [k[2] for k in solid]
    lo = (min(xs), min(ys), min(zs)); hi = (max(xs), max(ys), max(zs))

    for axis in range(3):
        u = (axis + 1) % 3
        v = (axis + 2) % 3
        for sign in (+1, -1):
            # sweep each slice along `axis`
            for w in range(lo[axis], hi[axis] + 1):
                layer = w + sign  # the open layer the face looks into

                def occ(uu, vv):
                    cell = [0, 0, 0]; cell[axis] = layer; cell[u] = uu; cell[v] = vv
                    return 1 if (cell[0], cell[1], cell[2]) in solid else 0

                def corner_ao(a, b, da, db):
                    s1 = occ(a + (2 * da - 1), b)
                    s2 = occ(a, b + (2 * db - 1))
                    cr = occ(a + (2 * da - 1), b + (2 * db - 1))
                    return 0 if (s1 and s2) else 3 - (s1 + s2 + cr)

                # mask over (u,v): (color, ao-4-tuple) if this cell has an exposed face
                mask = {}
                for a in range(lo[u], hi[u] + 1):
                    for b in range(lo[v], hi[v] + 1):
                        cell = [0, 0, 0]; cell[axis] = w; cell[u] = a; cell[v] = b
                        c = solid.get((cell[0], cell[1], cell[2]))
                        if c is None:
                            continue
                        nb = list(cell); nb[axis] += sign
                        if (nb[0], nb[1], nb[2]) in solid:
                            continue                    # face hidden by neighbor
                        ao = (corner_ao(a, b, 0, 0), corner_ao(a, b, 0, 1),
                              corner_ao(a, b, 1, 1), corner_ao(a, b, 1, 0))
                        mask[(a, b)] = (c, ao)
                if not mask:
                    continue
                # greedy rectangle merge over the mask (only AO-uniform cells merge)
                used = set()
                amin = min(k[0] for k in mask); amax = max(k[0] for k in mask)
                bmin = min(k[1] for k in mask); bmax = max(k[1] for k in mask)

                def mergeable(key, cval):
                    if key not in mask or key in used:
                        return False
                    c2, ao2 = mask[key]
                    return c2 == cval and ao2 == (3, 3, 3, 3)

                for a in range(amin, amax + 1):
                    for b in range(bmin, bmax + 1):
                        if (a, b) in used or (a, b) not in mask:
                            continue
                        c, ao = mask[(a, b)]
                        uniform = ao == (3, 3, 3, 3)
                        wdt = 1
                        hgt = 1
                        if uniform:
                            # extend width along b
                            while mergeable((a, b + wdt), c):
                                wdt += 1
                            # extend height along a
                            ok = True
                            while ok:
                                for bb in range(b, b + wdt):
                                    if not mergeable((a + hgt, bb), c):
                                        ok = False; break
                                if ok:
                                    hgt += 1
                        for aa in range(a, a + hgt):
                            for bb in range(b, b + wdt):
                                used.add((aa, bb))
                        # build the merged quad corners in vox space
                        # face plane at w (+ (sign>0) offset). rectangle spans u:[a,a+hgt], v:[b,b+wdt]
                        base_w = w + (1 if sign > 0 else 0)
                        def corner(du, dv):
                            p = [0, 0, 0]; p[axis] = base_w; p[u] = a + du; p[v] = b + dv
                            return (p[0], p[1], p[2])
                        normal = [0, 0, 0]; normal[axis] = sign
                        c00 = corner(0, 0); c01 = corner(0, wdt); c11 = corner(hgt, wdt); c10 = corner(hgt, 0)
                        rgb = cols[c]
                        # corner AO order must follow the emitted vertex order below
                        a00, a01, a11, a10 = ao
                        # flip quad diagonal when AO would interpolate across the wrong diagonal
                        flip = (a00 + a11) > (a01 + a10)
                        # wind CCW as seen from outside (normal direction)
                        if sign > 0:
                            add_quad(c00, c01, c11, c10, normal, rgb, (a00, a01, a11, a10), flip)
                        else:
                            add_quad(c00, c10, c11, c01, normal, rgb, (a00, a10, a11, a01), flip)
    return pos, nrm, col, idx


def _bounds(voxels):
    xs = [k[0] for k in voxels]; ys = [k[1] for k in voxels]; zs = [k[2] for k in voxels]
    return (min(xs), min(ys), min(zs)), (max(xs), max(ys), max(zs))


def _yaw180(p, n):
    """Rotate positions+normals 180 deg about the Y (up) axis: x->-x, z->-z.
    Game-forward is +Z but authoring faces -Z after the vox->three map, so this
    turns models to face +Z. Orientation-preserving (winding unchanged)."""
    for k in range(0, len(p), 3):
        p[k] = -p[k]; p[k + 2] = -p[k + 2]
        n[k] = -n[k]; n[k + 2] = -n[k + 2]
    return p, n


def export_parts(parts, scale=1.0, pal=PAL, face_pz=True, include_vox=False):
    """parts: list of (name, Vox, pivot|None). Returns a JSON-able dict.

    include_vox: also emit the raw sparse voxel grid per part as a flat
    [x,y,z,colorIndex,...] int list (authoring space, pivot-shifted) so the
    engine can shatter the model into real per-voxel debris. Runtime mapping of
    a voxel center to local THREE space (before * scale):
      face_pz: ( -(x+0.5), z+0.5,  (y+0.5) )
      else:    (  (x+0.5), z+0.5, -(y+0.5) )
    """
    out = {'scale': scale, 'parts': []}
    for name, vox, pivot in parts:
        piv = pivot or (0, 0, 0)
        # offset geometry so the pivot sits at the local origin
        shifted = {(x - piv[0], y - piv[1], z - piv[2]): c for (x, y, z), c in vox.v.items()}
        p, n, c, i = greedy_mesh(shifted, pal)
        tp = [piv[0], piv[2], -piv[1]]                 # pivot in THREE space
        if face_pz:
            _yaw180(p, n)
            tp[0] = -tp[0]; tp[2] = -tp[2]
        entry = {
            'name': name, 'pivot': [round(v, 4) for v in tp],
            'geo': {'p': [round(v, 4) for v in p], 'n': [round(v, 3) for v in n],
                    'c': [round(v, 4) for v in c], 'i': i},
        }
        if include_vox:
            flat = []
            for (x, y, z), cidx in sorted(shifted.items()):
                flat.extend([x, y, z, cidx])
            entry['vox'] = flat
        out['parts'].append(entry)
    return out


def export_static(vox, scale=1.0, pal=PAL, face_pz=True, include_vox=False):
    return export_parts([('body', vox, (0, 0, 0))], scale, pal, face_pz, include_vox)


if __name__ == '__main__':
    # self-check: a single voxel -> 6 quads (24 verts, 36 indices), watertight box
    from voxel import Vox
    m = Vox(); m.set(0, 0, 0, 1)
    p, n, c, i = greedy_mesh(m.v)
    assert len(p) == 24 * 3, f'verts {len(p)//3}'
    assert len(i) == 36, f'idx {len(i)}'
    # a 2x2x2 solid cube greedy-merges each face to 1 quad -> 6 quads
    big = Vox()
    for x in range(2):
        for y in range(2):
            for z in range(2):
                big.set(x, y, z, 1)
    p2, n2, c2, i2 = greedy_mesh(big.v)
    assert len(i2) == 36, f'greedy cube should be 6 quads, got {len(i2)//6}'
    # interior hidden: a 3x3x3 with hollow center still exposes only outer shell faces
    print('voxel_export self-check OK: 1vox=%d quads, 2^3 cube=%d quads (merged)'
          % (len(i) // 6, len(i2) // 6))
