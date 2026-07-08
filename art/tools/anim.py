"""Voxel animation system: rotate/translate parts about pivots, compose per
frame, export an autoplaying GIF on a fixed canvas. Rigid-part animation
(Teardown/Crossy-Road style) — no mesh deformation.
"""
import math
from voxel import Vox, render_iso
from PIL import Image


def rot(vox, pivot, axis, deg):
    """Rotate a part's voxels about a pivot around an axis (x/y/z), in degrees."""
    if abs(deg) < 0.01:
        out = Vox(); out.v = dict(vox.v); return out
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    px, py, pz = pivot
    out = Vox()
    for (x, y, z), col in vox.v.items():
        dx, dy, dz = x-px, y-py, z-pz
        if axis == 'x':   nx, ny, nz = dx, dy*c-dz*s, dy*s+dz*c
        elif axis == 'y': nx, ny, nz = dx*c+dz*s, dy, -dx*s+dz*c
        else:             nx, ny, nz = dx*c-dy*s, dx*s+dy*c, dz
        out.v[(round(px+nx), round(py+ny), round(pz+nz))] = col
    return _fill(out)


def trans(vox, dx=0, dy=0, dz=0):
    out = Vox(); out.v = {(x+dx, y+dy, z+dz): c for (x, y, z), c in vox.v.items()}
    return out


def merge(*parts):
    out = Vox()
    for p in parts:
        if p:
            out.v.update(p.v)
    return out


_N6 = [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)]

def _fill(vox):
    """Repair nearest-neighbour rotation gaps: fill an empty cell if >=5 of its
    6 face-neighbours are solid."""
    add = {}
    for (x, y, z), c in vox.v.items():
        for dx, dy, dz in _N6:
            k = (x+dx, y+dy, z+dz)
            if k not in vox.v and k not in add:
                n = sum(1 for ex, ey, ez in _N6 if (k[0]+ex, k[1]+ey, k[2]+ez) in vox.v)
                if n >= 5:
                    add[k] = c
    vox.v.update(add)
    return vox


def union_bounds(frames, margin=1):
    xs = []; ys = []; zs = []
    for f in frames:
        b = f.bounds(); xs += [b[0], b[3]]; ys += [b[1], b[4]]; zs += [b[2], b[5]]
    return (min(xs)-margin, min(ys)-margin, min(zs)-margin,
            max(xs)+margin, max(ys)+margin, max(zs)+margin)


def render_gif(frames, palette, path, s=8, fps=12, world_bounds=None,
               bg=(22, 24, 29), colors=128):
    """Render a list of Vox frames to an autoplaying GIF on a shared canvas +
    shared colour palette (no flicker)."""
    if world_bounds is None:
        world_bounds = union_bounds(frames)
    rgba = []
    for f in frames:
        im = render_iso(f, palette, path, s=s, world_bounds=world_bounds,
                        return_img=True)
        canvas = Image.new('RGBA', im.size, bg + (255,))
        canvas.alpha_composite(im)
        rgba.append(canvas.convert('RGB'))
    base = rgba[0].quantize(colors=colors, method=Image.FASTOCTREE)
    imgs = [base] + [im.quantize(palette=base, dither=Image.NONE) for im in rgba[1:]]
    import os
    os.makedirs(os.path.dirname(path), exist_ok=True)
    imgs[0].save(path, save_all=True, append_images=imgs[1:],
                 duration=int(1000/fps), loop=0, optimize=True)
    return path


# ---- easing / phase helpers for authoring ----
def wave(t, phase=0.0):       # -1..1 sine
    return math.sin((t + phase) * 2 * math.pi)

def bounce(t, phase=0.0):     # 0..1 abs-sine (2x freq feel for bob)
    return abs(math.sin((t + phase) * math.pi))

def ease(t):                  # smoothstep 0..1
    return t*t*(3 - 2*t)
