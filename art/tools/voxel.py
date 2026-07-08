"""Voxel authoring + isometric renderer for Homestead assets.

Pure-Python (Pillow only). A model is a sparse dict {(x,y,z): color_index}
plus a palette (list of (r,g,b)). Author with box/sphere/cyl helpers, render
to clean isometric PNGs with 3-tone directional shading, ambient occlusion,
and a bold cel-shaded silhouette outline (Homestead's art direction).

Also exports MagicaVoxel .vox so finished assets drop into three.js VOXLoader.

Self-check: `python3 voxel.py` renders a test cube + a torso block to
art/renders/_selfcheck.png and asserts the pipeline runs.
"""
from __future__ import annotations
import struct, math, os
from PIL import Image, ImageDraw, ImageFilter

# ---------------------------------------------------------------- model

class Vox:
    def __init__(self):
        self.v: dict[tuple[int,int,int], int] = {}

    def set(self, x, y, z, c):
        if c is None:
            self.v.pop((int(x), int(y), int(z)), None)
        else:
            self.v[(int(x), int(y), int(z))] = c

    def get(self, x, y, z):
        return self.v.get((x, y, z))

    def box(self, x, y, z, sx, sy, sz, c):
        for dx in range(sx):
            for dy in range(sy):
                for dz in range(sz):
                    self.v[(x+dx, y+dy, z+dz)] = c
        return self

    def plate(self, x, y, z, sx, sy, c):  # 1-thick slab in Z
        return self.box(x, y, z, sx, sy, 1, c)

    def cyl(self, cx, cy, z0, r, h, c, axis='z'):
        """Solid cylinder. axis z=vertical, x/y=horizontal."""
        rr = r + 0.5
        for dz in range(h):
            for a in range(-r-1, r+2):
                for b in range(-r-1, r+2):
                    if a*a + b*b <= rr*rr:
                        if axis == 'z':
                            self.v[(cx+a, cy+b, z0+dz)] = c
                        elif axis == 'x':
                            self.v[(z0+dz, cx+a, cy+b)] = c
                        else:  # y
                            self.v[(cx+a, z0+dz, cy+b)] = c
        return self

    def sphere(self, cx, cy, cz, r, c, squash=1.0):
        rr = (r + 0.4) ** 2
        for dx in range(-r-1, r+2):
            for dy in range(-r-1, r+2):
                for dz in range(-r-1, r+2):
                    if dx*dx + dy*dy + (dz/squash)**2 <= rr:
                        self.v[(cx+dx, cy+dy, cz+dz)] = c
        return self

    def line(self, x0, y0, z0, x1, y1, z1, c, r=0):
        n = max(abs(x1-x0), abs(y1-y0), abs(z1-z0), 1)
        for i in range(n+1):
            t = i / n
            x = round(x0 + (x1-x0)*t); y = round(y0 + (y1-y0)*t); z = round(z0 + (z1-z0)*t)
            if r == 0:
                self.v[(x, y, z)] = c
            else:
                self.sphere(x, y, z, r, c)
        return self

    def mirror_x(self, axis_x2=None):
        """Mirror across a plane. axis_x2 = 2*plane_x (so plane can be half-integer)."""
        xs = [k[0] for k in self.v]
        if axis_x2 is None:
            axis_x2 = min(xs) + max(xs)
        add = {}
        for (x, y, z), c in self.v.items():
            add[(axis_x2 - x, y, z)] = c
        self.v.update(add)
        return self

    def translate(self, dx, dy, dz):
        self.v = {(x+dx, y+dy, z+dz): c for (x, y, z), c in self.v.items()}
        return self

    def merge(self, other, dx=0, dy=0, dz=0):
        for (x, y, z), c in other.v.items():
            self.v[(x+dx, y+dy, z+dz)] = c
        return self

    def rotate_z(self, times=1):
        for _ in range(times % 4):
            self.v = {(-y, x, z): c for (x, y, z), c in self.v.items()}
        self._reground()
        return self

    def _reground(self):
        if not self.v:
            return
        mnx = min(k[0] for k in self.v); mny = min(k[1] for k in self.v); mnz = min(k[2] for k in self.v)
        self.translate(-mnx, -mny, -mnz)

    def bounds(self):
        xs = [k[0] for k in self.v]; ys = [k[1] for k in self.v]; zs = [k[2] for k in self.v]
        return (min(xs), min(ys), min(zs), max(xs), max(ys), max(zs))

    def count(self):
        return len(self.v)


# ---------------------------------------------------------------- shading helpers

def _mul(rgb, f):
    return (max(0, min(255, int(rgb[0]*f))),
            max(0, min(255, int(rgb[1]*f))),
            max(0, min(255, int(rgb[2]*f))))

# face directions we might draw and their base brightness (sun high, front-right)
TOP, PX, PY = 'top', 'px', 'py'
FACE_SHADE = {TOP: 1.00, PX: 0.74, PY: 0.55}


def _ao(v, x, y, z, face):
    """Cheap ambient occlusion: darken a face by how many voxels crowd the
    two edges/corner adjacent to it on the exposed side. Returns 0..1 mult."""
    occ = 0
    if face == TOP:
        nb = [(1,0,1),(-1,0,1),(0,1,1),(0,-1,1),(1,1,1),(-1,1,1),(1,-1,1),(-1,-1,1)]
    elif face == PX:
        nb = [(1,1,0),(1,-1,0),(1,0,1),(1,0,-1),(1,1,1),(1,-1,1),(1,1,-1),(1,-1,-1)]
    else:  # PY
        nb = [(1,1,0),(-1,1,0),(0,1,1),(0,1,-1),(1,1,1),(-1,1,1),(1,1,-1),(-1,1,-1)]
    for dx, dy, dz in nb:
        if (x+dx, y+dy, z+dz) in v:
            occ += 1
    return 1.0 - min(occ, 5) * 0.055


def render_iso(vox: Vox, palette, path, s=14, outline=(28, 22, 30), outline_w=None,
               bg=None, pad=None, sun=(1, 1), world_bounds=None, return_img=False, ss=3):
    """Render model to isometric PNG. s = voxel edge px (final ~*1). Supersamples `ss`x
    (ss=1 = crisp flat-color voxel sprites: no anti-aliasing, tiny PNGs, sharper at
    thumbnail size). world_bounds=(x0,y0,z0,x1,y1,z1) forces a FIXED framing extent (for
    animation frames that must share one canvas). return_img returns the PIL image."""
    if not vox.v:
        raise ValueError("empty model")
    SS = ss
    s2 = s * SS
    v = vox.v
    # iso basis (screen px per unit), y-down
    ax = (0.866 * s2, 0.5 * s2)   # +x -> right/down
    ay = (-0.866 * s2, 0.5 * s2)  # +y -> left/down
    az = (0.0, -1.0 * s2)         # +z -> up

    def proj(x, y, z):
        return (x*ax[0] + y*ay[0] + z*az[0], x*ax[1] + y*ay[1] + z*az[1])

    # compute extents over all cube corners
    mnx = mny = 1e9; mxx = mxy = -1e9
    bx0, by0, bz0, bx1, by1, bz1 = world_bounds if world_bounds else vox.bounds()
    for cx, cy, cz in [(bx0,by0,bz0),(bx1+1,by0,bz0),(bx0,by1+1,bz0),(bx0,by0,bz1+1),
                       (bx1+1,by1+1,bz0),(bx1+1,by0,bz1+1),(bx0,by1+1,bz1+1),(bx1+1,by1+1,bz1+1)]:
        px, py = proj(cx, cy, cz)
        mnx = min(mnx, px); mxx = max(mxx, px); mny = min(mny, py); mxy = max(mxy, py)
    P = (pad if pad is not None else 3) * s2
    W = int(mxx - mnx + 2*P); H = int(mxy - mny + 2*P)
    ox = -mnx + P; oy = -mny + P

    img = Image.new('RGBA', (W, H), (0, 0, 0, 0) if bg is None else bg)
    dr = ImageDraw.Draw(img)

    def sp(x, y, z):
        px, py = proj(x, y, z)
        return (px + ox, py + oy)

    # painter's order: far/low first
    order = sorted(v.keys(), key=lambda k: (k[0] + k[1] + k[2], k[2], k[0], k[1]))
    for (x, y, z) in order:
        c = v[(x, y, z)]
        base = palette[c]
        # TOP face (+z)
        if (x, y, z+1) not in v:
            f = FACE_SHADE[TOP] * _ao(v, x, y, z, TOP)
            quad = [sp(x,y,z+1), sp(x+1,y,z+1), sp(x+1,y+1,z+1), sp(x,y+1,z+1)]
            dr.polygon(quad, fill=_mul(base, f))
        # +X face (right)
        if (x+1, y, z) not in v:
            f = FACE_SHADE[PX] * _ao(v, x, y, z, PX)
            quad = [sp(x+1,y,z), sp(x+1,y+1,z), sp(x+1,y+1,z+1), sp(x+1,y,z+1)]
            dr.polygon(quad, fill=_mul(base, f))
        # +Y face (left)
        if (x, y+1, z) not in v:
            f = FACE_SHADE[PY] * _ao(v, x, y, z, PY)
            quad = [sp(x,y+1,z), sp(x+1,y+1,z), sp(x+1,y+1,z+1), sp(x,y+1,z+1)]
            dr.polygon(quad, fill=_mul(base, f))

    # image-space silhouette outline (bold cel look)
    if outline:
        ow = outline_w if outline_w else max(2, SS)
        alpha = img.split()[3]
        dil = alpha.filter(ImageFilter.MaxFilter(ow*2+1))
        edge = Image.eval(dil, lambda a: 255 if a > 20 else 0)
        inner = Image.eval(alpha, lambda a: 255 if a > 20 else 0)
        ring = Image.new('L', img.size, 0)
        ring.paste(edge)
        ring = Image.composite(Image.new('L', img.size, 0), ring, inner)  # ring = dil AND not inner
        ol = Image.new('RGBA', img.size, outline + (255,) if len(outline) == 3 else outline)
        out = Image.new('RGBA', img.size, (0, 0, 0, 0))
        out.paste(ol, (0, 0), ring)
        out = Image.alpha_composite(out, img)
        img = out

    # downscale (anti-alias); ss=1 keeps crisp flat-color voxels
    if SS > 1:
        fw, fh = max(1, W//SS), max(1, H//SS)
        img = img.resize((fw, fh), Image.LANCZOS)
    if return_img:
        return img
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    return path


def contact_sheet(paths, out, cols=4, cell=340, bg=(38, 40, 46), labels=None):
    n = len(paths)
    rows = (n + cols - 1) // cols
    lab_h = 26 if labels else 0
    sheet = Image.new('RGBA', (cols*cell, rows*(cell+lab_h)), bg + (255,))
    dr = ImageDraw.Draw(sheet)
    for i, p in enumerate(paths):
        im = Image.open(p).convert('RGBA')
        im.thumbnail((cell-24, cell-24), Image.LANCZOS)
        cx = (i % cols)*cell; cy = (i // cols)*(cell+lab_h)
        sheet.alpha_composite(im, (cx + (cell-im.width)//2, cy + (cell-im.height)//2))
        if labels:
            dr.text((cx+8, cy+cell+4), labels[i], fill=(220, 220, 225, 255))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sheet.convert('RGB').save(out)
    return out


# ---------------------------------------------------------------- .vox export

def save_vox(vox: Vox, palette, path):
    """Write MagicaVoxel .vox (single model). Coords: game-ready (z up)."""
    v = vox.v
    if not v:
        raise ValueError("empty")
    mnx = min(k[0] for k in v); mny = min(k[1] for k in v); mnz = min(k[2] for k in v)
    sx = max(k[0] for k in v)-mnx+1; sy = max(k[1] for k in v)-mny+1; sz = max(k[2] for k in v)-mnz+1
    assert sx <= 256 and sy <= 256 and sz <= 256, f"model too big {sx}x{sy}x{sz}"
    voxels = bytearray()
    for (x, y, z), c in v.items():
        voxels += struct.pack('<BBBB', x-mnx, y-mny, z-mnz, c+1)  # palette idx 1-based
    n = len(v)

    def chunk(cid, content, children=b''):
        return cid + struct.pack('<ii', len(content), len(children)) + content + children

    size = chunk(b'SIZE', struct.pack('<iii', sx, sy, sz))
    xyzi = chunk(b'XYZI', struct.pack('<i', n) + bytes(voxels))
    # palette: 256 entries RGBA, index 1..255 used
    pal = bytearray()
    for i in range(256):
        if i < len(palette):
            r, g, b = palette[i]
        else:
            r, g, b = 0, 0, 0
        pal += struct.pack('<BBBB', r, g, b, 255)
    rgba = chunk(b'RGBA', bytes(pal))
    main_children = size + xyzi + rgba
    main = chunk(b'MAIN', b'', main_children)
    data = b'VOX ' + struct.pack('<i', 150) + main
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)
    return path


# ---------------------------------------------------------------- self-check

if __name__ == '__main__':
    pal = [(200, 70, 50), (90, 100, 120), (60, 60, 66), (230, 220, 180)]
    m = Vox()
    m.box(0, 0, 0, 6, 6, 6, 0)          # cube
    m.box(2, 2, 6, 2, 2, 3, 1)          # nub on top -> AO/occlusion check
    p = render_iso(m, pal, 'art/renders/_selfcheck.png', s=16)
    save_vox(m, pal, 'art/vox/_selfcheck.vox')
    im = Image.open(p)
    assert im.width > 20 and im.height > 20, "render too small"
    assert os.path.getsize('art/vox/_selfcheck.vox') > 100, "vox export failed"
    print(f"OK selfcheck -> {p} ({im.width}x{im.height}), voxels={m.count()}")
