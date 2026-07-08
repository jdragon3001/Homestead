"""Homestead mech chassis — LDR 'Suits' agricultural style.
Front = +Y (cockpit glass faces +Y). z up. Chunky, welded, weathered.
"""
from voxel import Vox
from palette import C

def _chamfer(m, x0, y0, z0, x1, y1, z1):
    """Remove the 4 vertical top-edge corner columns of a box for a rounded look."""
    for (x, z) in [(x0, z1), (x1, z1)]:
        for y in range(y0, y1+1):
            m.set(x, y, z, None)

def _weather(m, spots):
    for (x, y, z, sx, sy, sz, cname) in spots:
        # only paint where a voxel already exists (patch, don't add mass)
        c = C(cname)
        for dx in range(sx):
            for dy in range(sy):
                for dz in range(sz):
                    if (x+dx, y+dy, z+dz) in m.v:
                        m.v[(x+dx, y+dy, z+dz)] = c

def _bolts(m, pts, col='iron_dk'):
    c = C(col)
    for (x, y, z) in pts:
        if (x, y, z) in m.v:
            m.v[(x, y, z)] = c

def _hazard(m, x, y, z, n, axis='x', c1='cat_yellow', c2='iron_dk'):
    """Alternating warning stripe of n voxels along an axis."""
    a, b = C(c1), C(c2)
    for i in range(n):
        col = a if (i // 2) % 2 == 0 else b
        if axis == 'x': m.set(x+i, y, z, col)
        elif axis == 'y': m.set(x, y+i, z, col)
        else: m.set(x, y, z+i, col)

def _piston(m, x, y, z0, z1, sleeve='steel_lt', rod='chrome'):
    """Vertical hydraulic: bright sleeve lower half, chrome rod upper."""
    sv, rd = C(sleeve), C(rod)
    mid = (z0 + z1) // 2
    for z in range(z0, z1+1):
        m.set(x, y, z, rd if z > mid else sv)

def _leg(m, xc, paint, pdk):
    st, sd, ir, rb, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('rubber'), C('steel_lt')
    P, PD = C(paint), C(pdk)
    # heavy planted foot: broad pad, 3 toe claws, heel spur, tread
    m.box(xc-1, 0, 0, 7, 9, 2, rb)
    m.box(xc, 8, 0, 5, 2, 1, ir)                    # toe cap
    for tx in (xc, xc+2, xc+4):
        m.set(tx, 10, 0, lt)                        # 3 toe claws
    m.box(xc-1, 0, 0, 7, 1, 1, ir)                  # heel spur
    for tr in range(1, 9, 2):
        m.set(xc-1, tr, 0, ir); m.set(xc+5, tr, 0, ir)  # tread grip
    # ankle actuator + twin pistons up the front
    m.box(xc+1, 3, 2, 3, 3, 1, sd)
    _piston(m, xc, 2, 2, 9); _piston(m, xc+4, 2, 2, 9)
    # shin: core + layered side armor + vent slots
    m.box(xc, 3, 2, 5, 5, 8, sd)
    m.box(xc, 3, 3, 5, 1, 6, P)                     # shin front plate
    m.box(xc-1, 4, 3, 1, 4, 6, PD)                  # outer shin guard (layer)
    m.box(xc+5, 4, 3, 1, 4, 6, PD)
    for vz in (4, 6, 8):
        m.set(xc, 3, vz, ir); m.set(xc+4, 3, vz, ir)   # vent slots
    _bolts(m, [(xc,3,3),(xc+4,3,3),(xc,3,8),(xc+4,3,8)])
    # knee: armored cap + exposed hydraulic behind
    m.box(xc, 3, 10, 5, 5, 2, ir)
    m.box(xc+1, 2, 10, 3, 1, 2, lt)                 # kneecap
    _piston(m, xc+2, 7, 9, 15)                      # rear knee ram
    # thigh: double-layer armor + hip guard + hazard flash
    m.box(xc, 3, 12, 5, 6, 6, st)
    m.box(xc, 2, 13, 5, 1, 5, P)                    # thigh front plate
    m.box(xc, 2, 13, 1, 1, 5, PD); m.box(xc+4, 2, 13, 1, 1, 5, PD)  # edge trim
    m.box(xc-1, 3, 13, 1, 5, 6, PD)                 # outer hip guard
    _hazard(m, xc, 1, 16, 4, axis='x')             # warning flash on thigh
    _bolts(m, [(xc,2,13),(xc+4,2,13),(xc,2,17),(xc+4,2,17)])
    return m

def _pauldron(m, xc, side, paint, pdk, number=None):
    """Big layered armored shoulder. side=+1 right (x grows out), -1 left."""
    P, PD, st, ir = C(paint), C(pdk), C('steel'), C('iron_dk')
    x0 = xc
    m.box(x0, 2, 22, 6, 7, 8, P)          # main mass
    m.box(x0, 2, 22, 6, 7, 1, PD)         # bottom rim
    m.box(x0, 2, 29, 6, 7, 1, PD)         # top rim
    # layered armor ridge over the top (heavier)
    m.box(x0, 3, 30, 6, 5, 1, PD)
    m.box(x0+1, 4, 31, 4, 3, 1, ir)       # bolt-down plate
    # round the outer-top corners
    ox = x0+5 if side > 0 else x0
    for y in range(2, 9):
        m.set(ox, y, 29, None); m.set(ox, y, 22, None); m.set(ox, y, 30, None)
    m.box(x0, 3, 25, 6, 1, 3, PD)         # front detail stripe
    # rivets around the rim + a rolled outer lip
    inx = x0 if side > 0 else x0+5
    m.box(inx, 3, 23, 1, 5, 6, ir)        # inner armor seam
    _bolts(m, [(x0+1,2,23),(x0+4,2,23),(x0+1,2,28),(x0+4,2,28),(x0+2,2,25)])
    # painted family number decal on the front
    if number is not None:
        _stencil_digit(m, x0+2, 1, 24, number)
    return m

# tiny 3x3 stencil digits (front face, +Y-facing) for family numbers
_DIGITS = {
 1:["010","110","010","010","111"], 2:["111","001","111","100","111"],
 3:["111","001","111","001","111"], 4:["101","101","111","001","001"],
}
def _stencil_digit(m, x, y, z, d, col='white'):
    c = C(col)
    pat = _DIGITS.get(d)
    if not pat: return
    for row, line in enumerate(pat):
        for cx, ch in enumerate(line):
            if ch == '1':
                m.set(x+cx, y, z+ (4-row), c)

def _arm_claw(m, paint, pdk):
    st, sd, ir, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('steel_lt')
    P, PD = C(paint), C(pdk)
    xc = 13
    m.box(xc, 4, 18, 4, 5, 6, st)         # upper arm (hangs from pauldron)
    m.box(xc, 4, 23, 4, 5, 1, PD)         # shoulder cap
    m.box(xc, 3, 19, 4, 1, 4, P)          # front plate
    m.box(xc, 4, 15, 4, 5, 3, ir)         # elbow
    m.box(xc, 5, 9, 4, 5, 6, sd)          # forearm
    m.box(xc, 4, 10, 4, 1, 5, P)
    m.box(xc-1, 6, 10, 1, 4, 4, PD)
    m.box(xc, 9, 9, 4, 3, 4, ir)          # wrist block
    # chunky pincer opening forward +Y
    m.box(xc, 12, 7, 2, 5, 2, lt)         # lower finger
    m.box(xc+2, 12, 11, 2, 5, 2, lt)      # upper finger
    m.box(xc, 12, 9, 4, 1, 2, sd)         # palm
    m.box(xc, 16, 7, 2, 1, 1, ir); m.box(xc+2, 16, 11, 2, 1, 1, ir)  # tips
    return m

def _arm_gun(m, paint, pdk):
    st, sd, ir, rb, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('rubber'), C('steel_lt')
    P, PD = C(paint), C(pdk)
    xc = -16
    m.box(xc+1, 4, 18, 4, 5, 6, st)       # upper arm
    m.box(xc+1, 4, 23, 4, 5, 1, PD)       # shoulder cap
    m.box(xc+1, 3, 19, 4, 1, 4, P)
    m.box(xc+1, 4, 15, 4, 5, 3, ir)       # elbow
    # gatling housing (mid-body height)
    m.box(xc, 4, 9, 6, 6, 6, sd)
    m.box(xc+1, 3, 10, 4, 1, 4, P)
    m.box(xc, 3, 9, 6, 1, 6, PD)
    m.box(xc, 10, 10, 6, 1, 5, ir)        # barrel back-plate
    # 6 barrels in a ring, pointing +Y, length 8, spaced with dark gaps
    ring = [(1, 10), (4, 10), (5, 12), (4, 14), (1, 14), (0, 12)]
    for bx, bz in ring:
        m.box(xc+bx, 10, bz, 1, 8, 1, lt)   # bright barrel
    m.box(xc+2, 11, 12, 2, 6, 1, ir)      # dark hub between barrels
    m.box(xc, 18, 10, 6, 1, 5, sd)        # muzzle ring
    m.box(xc+2, 19, 11, 2, 1, 3, ir)      # muzzle bore
    return m

def workhorse(paint='rust_red'):
    pdk = paint + '_dk'
    m = Vox()
    P, PD = C(paint), C(pdk)
    st, sd, ir = C('steel'), C('steel_dk'), C('iron_dk')
    gl, gd = C('glass'), C('glass_dk')
    lamp, scr = C('lamp'), C('screen')
    # legs + wide stance
    _leg(m, 3, paint, pdk)
    _leg(m, -8, paint, pdk)
    # pelvis
    m.box(-7, 3, 17, 14, 6, 3, PD)
    m.box(-7, 2, 17, 14, 1, 3, ir)
    # ---- torso / cab (chest) z=19..32
    m.box(-8, 1, 19, 16, 8, 13, st)
    m.box(-8, 1, 19, 1, 8, 13, P)          # left side
    m.box(7, 1, 19, 1, 8, 13, P)           # right side
    m.box(-8, 1, 19, 16, 1, 13, P)         # back panel
    m.box(-8, 1, 31, 16, 8, 1, P)          # roof
    m.box(-7, 8, 28, 14, 1, 4, P)          # front header
    m.box(-8, 1, 19, 16, 8, 1, PD)         # belt line bottom
    _chamfer(m, -8, 1, 19, 7, 8, 31)       # round torso top corners
    # cockpit glass (front +Y, upper) + roll cage
    m.box(-6, 8, 22, 12, 1, 6, gl)
    m.box(-6, 7, 23, 12, 1, 5, scr)
    for bx in (-6, -2, 2, 5):
        m.box(bx, 9, 22, 1, 1, 6, ir)
    m.box(-6, 9, 22, 12, 1, 1, ir)
    m.box(-6, 9, 27, 12, 1, 1, ir)
    # lower grille
    m.box(-6, 8, 19, 12, 1, 3, sd)
    for gx in range(-6, 7, 2):
        m.box(gx, 8, 19, 1, 1, 3, ir)
    # roof light bar
    m.box(-6, 7, 32, 13, 1, 1, sd)
    for lx in (-5, -1, 3, 6):
        m.box(lx, 8, 32, 1, 1, 1, lamp)
    # exhaust stacks (twin, back-right) with heat caps
    m.cyl(6, 3, 30, 1, 6, C('rubber')); m.box(5, 2, 35, 3, 3, 1, ir)
    m.cyl(3, 2, 31, 0, 5, C('rubber')); m.set(3, 2, 36, C('rust'))
    m.set(6, 3, 36, C('rust'))                         # soot on stacks
    # ---- heavy greebles / detailing ----
    lt = C('steel_lt')
    # belly armor skirt hanging over the pelvis (adds mass/weight)
    m.box(-7, 8, 15, 14, 1, 5, PD)
    m.box(-7, 8, 15, 14, 1, 1, ir)
    for cx in range(-6, 7, 2):
        m.set(cx, 8, 15, ir)                           # skirt bolts
    # hazard chevrons across the lower front
    _hazard(m, -6, 8, 16, 12, axis='x')
    # side heat vents (louvres) on both flanks
    for vz in (22, 24, 26):
        m.box(-8, 2, vz, 1, 4, 1, ir); m.box(7, 2, vz, 1, 4, 1, ir)
    # tow hooks on the hips
    m.box(-9, 4, 17, 1, 1, 2, lt); m.box(8, 4, 17, 1, 1, 2, lt)
    m.set(-9, 5, 17, ir); m.set(8, 5, 17, ir)
    # rivet lines up the front corner seams
    _bolts(m, [(-7,7,21),(-7,7,25),(-7,7,29),(6,7,21),(6,7,25),(6,7,29)])
    # whip antenna + a red beacon on the roof
    m.cyl(-6, 3, 32, 0, 6, ir); m.set(-6, 3, 38, C('lamp_red'))
    m.set(0, 2, 33, C('lamp_red'))                     # roof beacon
    # shoulders (with painted family number on the right)
    _pauldron(m, 8, +1, paint, pdk, number=1)
    _pauldron(m, -14, -1, paint, pdk)
    # arms
    _arm_claw(m, paint, pdk)
    _arm_gun(m, paint, pdk)
    # weathering: rust patches + exposed steel + dirt on feet
    _weather(m, [
        (-8, 1, 20, 1, 4, 3, 'rust'), (7, 1, 25, 1, 3, 4, 'rust_dk'),
        (-8, 1, 28, 5, 1, 2, 'rust'), (2, 1, 21, 4, 1, 2, 'rust_dk'),
        (10, 2, 23, 3, 2, 2, 'rust'), (-13, 2, 24, 3, 2, 2, 'rust_dk'),
        (3, 0, 0, 5, 3, 1, 'dirt_dk'), (-8, 0, 0, 5, 3, 1, 'dirt_dk'),
        (-6, 2, 13, 4, 1, 2, 'rust'),
    ])
    return m


# ============================================================ LONGSTRIDE
def _leg_tall(m, xc, paint, pdk, foot_y=1):
    st, sd, ir, rb, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('rubber'), C('steel_lt')
    P, PD = C(paint), C(pdk)
    m.box(xc-1, foot_y, 0, 6, 7, 2, rb)           # broader foot
    m.box(xc, foot_y+6, 0, 4, 2, 1, ir)           # toe cap
    for tx in (xc, xc+2): m.set(tx, foot_y+8, 0, lt)  # claws
    m.box(xc+1, 3, 2, 2, 3, 2, sd)                # ankle
    _piston(m, xc, 2, 2, 12); _piston(m, xc+3, 2, 2, 12)  # long shin pistons
    m.box(xc, 3, 3, 4, 4, 10, sd)                 # long shin
    m.box(xc, 3, 4, 4, 1, 8, P)                   # shin plate
    m.box(xc-1, 4, 4, 1, 3, 8, PD)                # outer armor strip
    for vz in (5, 8, 11): m.set(xc, 3, vz, ir)    # vents
    m.box(xc, 3, 13, 4, 4, 2, ir)                 # knee
    m.box(xc+1, 2, 13, 2, 1, 2, lt)               # kneecap
    _piston(m, xc+2, 7, 12, 18)                   # rear knee ram
    m.box(xc, 3, 15, 4, 5, 7, st)                 # long thigh
    m.box(xc, 2, 16, 4, 1, 5, P)
    m.box(xc-1, 3, 16, 1, 5, 6, PD)               # hip guard
    _bolts(m, [(xc,2,16),(xc+3,2,16),(xc,2,20),(xc+3,2,20)])
    return m

def longstride(paint='farm_blue'):
    pdk = paint + '_dk'
    m = Vox(); P, PD = C(paint), C(pdk)
    st, sd, ir = C('steel'), C('steel_dk'), C('iron_dk')
    gl, scr, lamp = C('glass'), C('screen'), C('lamp')
    lt, rb = C('steel_lt'), C('rubber')
    _leg_tall(m, 3, paint, pdk)                   # wider stance
    _leg_tall(m, -8, paint, pdk)
    # beefy pelvis + hip armor
    m.box(-8, 2, 21, 16, 7, 4, PD)
    m.box(-8, 1, 21, 16, 1, 4, ir)
    m.box(-9, 3, 21, 1, 5, 4, PD); m.box(8, 3, 21, 1, 5, 4, PD)   # hip guards
    # ---- wider tall torso z=25..37 (lean but substantial)
    m.box(-8, 2, 25, 16, 8, 12, st)
    m.box(-8, 2, 25, 1, 8, 12, P); m.box(7, 2, 25, 1, 8, 12, P)
    m.box(-8, 2, 25, 16, 1, 12, P); m.box(-8, 2, 36, 16, 8, 1, P)
    _chamfer(m, -8, 2, 25, 7, 9, 36)
    # layered chest plate + intake vents + number
    m.box(-6, 9, 28, 12, 1, 7, P); m.box(-6, 9, 28, 12, 1, 1, ir)
    for vz in (29, 31, 33): m.box(-6, 9, vz, 12, 1, 1, ir)
    _hazard(m, -6, 9, 26, 8, axis='x')
    _stencil_digit(m, -3, 8, 30, 2)
    # angled cockpit canopy up top (scout head)
    m.box(-4, 9, 31, 8, 2, 5, gl)
    m.box(-4, 8, 32, 8, 1, 4, scr)
    for bx in (-4, 0, 3): m.box(bx, 10, 31, 1, 1, 5, ir)
    # dorsal booster / sensor pack on the back (identity: fast responder)
    m.box(-6, 0, 27, 12, 3, 8, PD)
    m.box(-6, 0, 27, 12, 1, 8, ir)
    for tx in (-4, 3):                            # thruster nozzles (rear)
        m.cyl(tx, 1, 25, 1, 2, rb); m.set(tx, 1, 24, C('fire'))
    m.cyl(-5, 1, 35, 0, 5, ir); m.set(-5, 1, 40, lamp)   # tall antenna
    # sensor mast + light strip
    m.cyl(0, 4, 37, 0, 4, ir); m.box(-1, 3, 40, 3, 2, 1, lamp)
    m.box(-4, 9, 37, 9, 1, 1, sd)
    for lx in (-3, 0, 3): m.box(lx, 9, 37, 1, 1, 1, lamp)
    # bigger shoulder pods
    m.box(7, 3, 31, 5, 7, 7, P); m.box(7, 3, 31, 5, 7, 1, PD); m.box(7, 3, 37, 5, 7, 1, PD)
    m.box(-12, 3, 31, 5, 7, 7, P); m.box(-12, 3, 31, 5, 7, 1, PD); m.box(-12, 3, 37, 5, 7, 1, PD)
    _bolts(m, [(11,3,32),(11,3,36),(-12,3,32),(-12,3,36)])
    # right arm: long marksman rifle (reads clearly)
    xc = 11
    m.box(xc, 4, 22, 5, 6, 9, st); m.box(xc, 3, 24, 5, 1, 6, P)
    m.box(xc, 4, 18, 5, 6, 4, sd)                 # forearm
    m.box(xc, 8, 18, 5, 10, 4, ir)               # rifle receiver fwd
    m.box(xc+1, 18, 19, 3, 8, 2, rb)             # long barrel
    m.box(xc+1, 26, 19, 3, 1, 2, lt)             # muzzle
    m.box(xc+1, 7, 22, 3, 1, 1, lt)              # scope
    # left arm: claw
    xc = -16
    m.box(xc, 4, 22, 5, 6, 9, st); m.box(xc, 3, 24, 5, 1, 6, P)
    m.box(xc, 4, 16, 5, 6, 4, sd)
    m.box(xc, 10, 15, 2, 6, 2, lt); m.box(xc+3, 10, 17, 2, 6, 2, lt)
    m.box(xc, 10, 15, 5, 1, 4, ir)
    _weather(m, [(-8,2,26,1,5,3,'rust'),(7,2,30,1,4,3,'rust_dk'),
                 (-6,9,32,4,1,1,'rust'),(3,1,0,4,3,1,'dirt_dk'),(-8,1,0,4,3,1,'dirt_dk')])
    return m


# ============================================================ WIDOW (long weapons-walker)
def _tank_leg(m, hx, hy, sx, sy, paint, pdk):
    """Thick armored leg, mostly vertical (modest x splay). sx side, sy fwd/back."""
    st, sd, ir, rb, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('rubber'), C('steel_lt')
    P, PD = C(paint), C(pdk)
    # hip actuator housing
    m.box(hx-2, hy-2, 11, 5, 5, 5, PD)
    m.box(hx-2, hy-2, 11, 5, 5, 1, ir)
    _bolts(m, [(hx-2, hy-2, 13), (hx+2, hy-2, 13)])
    # thigh (slight out)
    m.box(hx+sx*1-2, hy+sy*1-2, 7, 5, 5, 7, st)
    m.box(hx+sx*1-2, hy+sy*1-3, 8, 5, 1, 5, P)
    _piston(m, hx+sx*1, hy+sy*1-2, 8, 13)
    # knee
    m.box(hx+sx*2-2, hy+sy*2-2, 6, 5, 5, 3, ir)
    m.box(hx+sx*2-1, hy+sy*2-3, 6, 3, 1, 3, lt)
    # shin down to a planted foot (little further out+fwd/back)
    m.box(hx+sx*2-2, hy+sy*3-2, 0, 5, 5, 7, sd)
    m.box(hx+sx*2-2, hy+sy*3-3, 1, 5, 1, 6, P)
    _piston(m, hx+sx*2, hy+sy*3-2, 1, 6)
    # big planted foot + claws + tread
    fx, fy = hx+sx*2-2, hy+sy*3-2
    m.box(fx-1, fy-1, 0, 7, 7, 2, rb)
    for cx in range(fx, fx+5, 2):
        m.set(cx, fy+6 if sy > 0 else fy-1, 0, lt)      # claws point in travel dir
    for tr in range(fy-1, fy+6, 2):
        m.set(fx-1, tr, 0, ir); m.set(fx+5, tr, 0, ir)
    _bolts(m, [(fx, fy, 4)])
    return m

def _widow_side_arm(m, side, weapon, paint, pdk):
    """Arm mounted on the SIDE (mid-body) that HANGS STRAIGHT DOWN, like the
    biped mechs' arms; the gun sits at the bottom pointing forward +Y."""
    st, sd, ir, rb, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('rubber'), C('steel_lt')
    P, PD = C(paint), C(pdk)
    sx = side
    hx = sx*13                                   # well outboard, OUTSIDE the legs
    by = 6                                        # shoulder in the mid-length gap
    # shoulder bridge from the body edge (±8) out to the arm
    bx0 = 8 if sx > 0 else -13
    m.box(bx0, by+1, 20, 6, 6, 5, P)
    m.box(bx0, by+1, 20, 6, 6, 1, PD)
    # big rounded pauldron over the arm
    m.box(hx-2, by, 19, 5, 8, 7, P)
    m.box(hx-2, by, 19, 5, 8, 1, PD); m.box(hx-2, by, 25, 5, 8, 1, PD)
    ox = hx+2 if sx > 0 else hx-2
    for yy in range(by, by+8): m.set(ox, yy, 25, None)   # round outer-top
    _bolts(m, [(hx-2, by, 22), (hx+2, by, 22)])
    # short upper arm out to the side, holding the gun UP at shoulder height
    m.box(hx-1, by+1, 18, 4, 6, 6, st)       # shoulder->elbow, z18..24
    m.box(hx-1, by, 19, 4, 1, 5, P)
    _piston(m, hx+sx*1, by, 19, 23)
    m.box(hx-1, by+4, 18, 4, 5, 4, ir)       # wrist forward
    # GUN held out at shoulder height, pointing forward +Y (above the legs)
    gx = hx
    if weapon == 'gatling':
        m.box(gx-3, by+5, 17, 6, 6, 6, sd)   # housing z17..23
        m.box(gx-3, by+5, 17, 6, 1, 6, P)
        for bx, bz in [(-2,0),(1,0),(2,2),(1,4),(-2,4),(-3,2)]:
            m.box(gx+bx, by+11, 18+bz, 1, 9, 1, lt)  # 6 barrels forward
        m.box(gx-1, by+12, 20, 2, 7, 1, ir)  # hub
        m.box(gx-3, by+20, 17, 6, 1, 6, ir)  # muzzle plate
    else:  # heavy cannon
        m.box(gx-3, by+5, 16, 7, 6, 7, sd)   # breech z16..23
        m.box(gx-3, by+5, 16, 7, 1, 7, P)
        m.box(gx-2, by+11, 18, 5, 11, 5, rb) # big barrel forward
        m.box(gx-2, by+11, 18, 5, 1, 5, ir)
        for ry in (by+15, by+18): m.box(gx-3, ry, 16, 7, 1, 7, ir)  # shroud rings
        m.box(gx-3, by+22, 16, 7, 2, 7, ir)  # muzzle brake
        m.set(gx, by+24, 19, lt)
    return m

def widow(paint='olive'):
    """Long, squat 4-legged weapons platform: central cab + two side gun-arms."""
    pdk = paint + '_dk'
    m = Vox(); P, PD = C(paint), C(pdk)
    st, sd, ir, lt, rb = C('steel'), C('steel_dk'), C('iron_dk'), C('steel_lt'), C('rubber')
    gl, scr, lamp = C('glass'), C('screen'), C('lamp')
    # 4 tank legs — LONG stance: front pair well forward, back pair well back
    _tank_leg(m, 8, 16, +1, +1, paint, pdk)    # front-right
    _tank_leg(m, 8, 2, +1, -1, paint, pdk)     # back-right
    _tank_leg(m, -8, 16, -1, +1, paint, pdk)   # front-left
    _tank_leg(m, -8, 2, -1, -1, paint, pdk)    # back-left
    # ---- long squat armored torso (y 0..20, sits on the legs, z 12..25) ----
    m.box(-8, 0, 12, 16, 20, 13, st)
    m.box(-8, 0, 12, 1, 20, 13, P); m.box(7, 0, 12, 1, 20, 13, P)   # sides
    m.box(-8, 0, 24, 16, 20, 1, P)                                  # roof
    m.box(-8, 0, 12, 16, 1, 13, PD)                                 # rear plate (-Y)
    m.box(-8, 0, 12, 16, 20, 1, ir)                                 # belly
    _chamfer(m, -8, 0, 12, 7, 20, 24)
    # spine armor ridges down the length (reads long)
    for yy in range(3, 18, 3):
        m.box(-2, yy, 25, 4, 2, 1, PD)
    # central tractor-cab cockpit at the FRONT (glass + roll cage + grille)
    m.box(-6, 19, 17, 12, 1, 6, gl)
    m.box(-6, 18, 18, 12, 1, 5, scr)
    for bx in (-6, -2, 2, 5): m.box(bx, 20, 17, 1, 1, 6, ir)
    m.box(-6, 20, 17, 12, 1, 1, ir); m.box(-6, 20, 22, 12, 1, 1, ir)
    m.box(-6, 19, 13, 12, 1, 4, sd)                                 # lower grille
    for gx in range(-6, 7, 2): m.box(gx, 19, 13, 1, 1, 4, ir)
    # roof light bar (front)
    m.box(-6, 18, 25, 13, 1, 1, sd)
    for lx in (-5, -1, 3, 6): m.set(lx, 18, 25, lamp)
    # rear engine deck + twin exhaust stacks + sensor mast (back -Y)
    m.box(-6, 0, 20, 12, 2, 5, sd); m.box(-6, 1, 20, 12, 1, 5, PD)
    m.cyl(-5, 1, 24, 1, 5, rb); m.cyl(5, 1, 24, 1, 5, rb)
    m.set(-5, 1, 29, C('rust')); m.set(5, 1, 29, C('rust'))
    m.cyl(0, 1, 25, 0, 4, ir); m.set(0, 1, 29, lamp)
    # two big weapon arms on the SIDES, guns forward
    _widow_side_arm(m, +1, 'gatling', paint, pdk)
    _widow_side_arm(m, -1, 'cannon', paint, pdk)
    _hazard(m, -6, 19, 12, 8, axis='x')
    _bolts(m, [(-8,3,14),(7,3,14),(-8,3,22),(7,3,22),(-8,15,22),(7,15,22)])
    _weather(m, [(-8,2,14,1,8,4,'rust'),(7,4,17,1,6,3,'rust_dk'),
                 (-6,0,13,4,1,2,'rust'),(-8,6,21,4,1,2,'rust_dk')])
    return m


# ============================================================ JACKKNIFE (glass cannon)
def jackknife(paint='cat_yellow'):
    pdk = paint + '_dk'
    m = Vox(); P, PD = C(paint), C(pdk)
    st, sd, ir, rb = C('steel'), C('steel_dk'), C('iron_dk'), C('rubber')
    red, reddk = C('rust_red'), C('rust_red_dk')
    gl, scr, lamp = C('glass'), C('screen'), C('lamp')
    lt, ich = C('steel_lt'), C('ichor')
    _leg_tall(m, 4, paint, pdk); _leg_tall(m, -9, paint, pdk)   # wider stance
    # heavy braced hips (counter the top-heavy gun)
    m.box(-7, 2, 21, 14, 7, 4, PD)
    m.box(-7, 1, 21, 14, 1, 4, ir)
    m.box(-8, 3, 21, 1, 5, 4, PD); m.box(7, 3, 21, 1, 5, 4, PD)  # hip guards
    m.box(-2, 8, 19, 4, 3, 3, sd)                # forward brace strut
    # ---- bigger torso z=25..36 (still compact but substantial)
    m.box(-6, 2, 25, 13, 8, 11, st)
    m.box(-6, 2, 25, 1, 8, 11, P); m.box(6, 2, 25, 1, 8, 11, P)
    m.box(-6, 2, 25, 13, 1, 11, P)
    m.box(-6, 2, 35, 13, 8, 1, red)              # mismatched red roof (garish)
    m.box(-6, 2, 25, 13, 8, 1, C('farm_blue'))   # mismatched blue belt (garish)
    _chamfer(m, -6, 2, 25, 6, 9, 35)
    # exposed glowing reactor core on the chest (glass-cannon tell)
    m.box(-3, 9, 27, 6, 1, 5, ir)
    m.box(-2, 9, 28, 4, 1, 3, ich)
    m.set(0, 10, 29, ich)
    _hazard(m, -5, 9, 25, 8, axis='x')
    # small exposed cockpit up top-left
    m.box(-5, 8, 31, 4, 1, 4, gl); m.box(-5, 7, 32, 4, 1, 3, scr)
    m.box(-5, 9, 31, 4, 1, 1, ir)
    # ==== RIGHT ARM hoisting the HUGE cannon (the star) ====
    m.box(6, 3, 32, 5, 6, 5, P); m.box(6, 3, 32, 5, 6, 1, PD); m.box(6, 3, 36, 5, 6, 1, PD)  # shoulder
    m.box(7, 4, 27, 4, 5, 6, st); m.box(7, 4, 28, 4, 1, 5, P)     # upper arm fwd-down
    _piston(m, 9, 3, 27, 33)
    m.box(7, 4, 24, 4, 5, 3, ir)                 # elbow
    m.box(7, 7, 23, 4, 6, 4, sd); m.box(7, 7, 24, 4, 1, 4, P)     # forearm forward
    m.box(6, 12, 24, 6, 3, 3, ir)                # hands clamped on the gun
    m.box(5, 13, 23, 1, 2, 2, lt); m.box(11, 13, 23, 1, 2, 2, lt) # knuckles
    cx = 3
    m.box(cx, 8, 25, 9, 7, 8, sd)                # breech block (held forward)
    m.box(cx, 8, 25, 9, 1, 8, red)               # red faceplate (garish)
    m.box(cx, 8, 32, 9, 7, 1, PD)
    m.box(cx+1, 15, 27, 7, 16, 6, st)            # barrel housing
    m.box(cx+1, 15, 27, 7, 1, 6, P)
    for ry in range(17, 31, 3): m.box(cx, ry, 26, 9, 1, 8, ir)   # heat-shroud rings
    m.box(cx, 31, 26, 9, 3, 8, ir)               # big muzzle brake
    m.set(cx+4, 34, 29, lt)                      # bore
    for by in range(4, 9, 2): m.set(cx-1, by, 28, C('cat_yellow'))  # ammo belt
    # ==== LEFT ARM holding a drum autocannon ====
    m.box(-11, 3, 32, 5, 6, 5, P); m.box(-11, 3, 32, 5, 6, 1, PD); m.box(-11, 3, 36, 5, 6, 1, PD)
    m.box(-10, 4, 27, 4, 5, 6, st); m.box(-10, 4, 28, 4, 1, 5, P)  # upper arm
    _piston(m, -8, 3, 27, 33)
    m.box(-10, 4, 24, 4, 5, 3, ir)               # elbow
    m.box(-10, 7, 24, 4, 5, 4, sd); m.box(-10, 7, 25, 4, 1, 4, P)  # forearm
    m.box(-10, 11, 24, 4, 3, 3, ir)              # hand grip
    m.box(-11, 9, 25, 6, 6, 5, sd)               # autocannon body
    m.box(-11, 9, 25, 6, 1, 5, P)
    m.cyl(-8, 10, 30, 2, 3, C('farm_blue'))      # blue drum magazine
    m.box(-8, 10, 30, 1, 1, 3, C('farm_blue_dk'))
    m.box(-9, 14, 26, 3, 11, 3, rb)              # barrel forward
    m.box(-9, 14, 26, 3, 1, 3, ir)
    m.box(-9, 25, 26, 3, 1, 3, lt)               # muzzle
    # rear recoil spade + jury-rigged antenna + warning lamps
    m.box(-2, 0, 21, 4, 2, 8, sd); m.box(-2, -1, 21, 4, 1, 3, ir)  # rear brace
    m.cyl(-3, 3, 36, 0, 6, ir); m.set(-3, 3, 42, C('lamp_red'))
    m.box(-5, 9, 30, 3, 1, 1, lamp); m.set(3, 9, 33, C('lamp_red'))
    _weather(m, [(-6,2,26,1,5,3,'rust'),(6,2,30,1,4,4,'rust_dk'),
                 (4,2,33,4,1,4,'rust'),(4,1,0,4,3,1,'dirt_dk'),(-9,1,0,4,3,1,'dirt_dk')])
    return m


# ============================================================ RIGGED PARTS (for animation)
def workhorse_parts(paint='rust_red'):
    """Return the workhorse split into named parts with (vox, pivot, axis) for
    the movable joints. torso is static; legs/arms swing about their pivots."""
    pdk = paint + '_dk'
    full = workhorse(paint)
    legR = Vox(); _leg(legR, 3, paint, pdk)
    legL = Vox(); _leg(legL, -8, paint, pdk)
    armC = Vox(); _arm_claw(armC, paint, pdk)
    armG = Vox(); _arm_gun(armG, paint, pdk)
    moving = set()
    for p in (legR, legL, armC, armG):
        moving |= set(p.v)
    torso = Vox(); torso.v = {k: c for k, c in full.v.items() if k not in moving}
    return {
        'torso': torso,
        'legR': (legR, (5, 5, 17), 'x'),
        'legL': (legL, (-6, 5, 17), 'x'),
        'armO': (armC, (15, 6, 23), 'x'),   # claw arm (other)
        'armG': (armG, (-14, 6, 23), 'x'),  # gun arm shoulder
        'muzzle': (-13, 19, 12), 'drum': (-13, 6, 5), 'gun': 'gatling', 'biped': True,
    }


def _split_m(full, *movable):
    mv = set()
    for p in movable:
        mv |= set(p.v)
    torso = Vox(); torso.v = {k: c for k, c in full.v.items() if k not in mv}
    return torso


def longstride_parts(paint='farm_blue'):
    pdk = paint + '_dk'
    st, sd, ir, rb, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('rubber'), C('steel_lt')
    P, PD = C(paint), C(pdk)
    full = longstride(paint)
    legR = Vox(); _leg_tall(legR, 3, paint, pdk)
    legL = Vox(); _leg_tall(legL, -8, paint, pdk)
    armR = Vox(); xc = 11
    armR.box(xc, 4, 22, 5, 6, 9, st); armR.box(xc, 3, 24, 5, 1, 6, P)
    armR.box(xc, 4, 18, 5, 6, 4, sd); armR.box(xc, 8, 18, 5, 10, 4, ir)
    armR.box(xc+1, 18, 19, 3, 8, 2, rb); armR.box(xc+1, 26, 19, 3, 1, 2, lt)
    armR.box(xc+1, 7, 22, 3, 1, 1, lt)
    armL = Vox(); xc = -16
    armL.box(xc, 4, 22, 5, 6, 9, st); armL.box(xc, 3, 24, 5, 1, 6, P)
    armL.box(xc, 4, 16, 5, 6, 4, sd)
    armL.box(xc, 10, 15, 2, 6, 2, lt); armL.box(xc+3, 10, 17, 2, 6, 2, lt)
    armL.box(xc, 10, 15, 5, 1, 4, ir)
    torso = _split_m(full, legR, legL, armR, armL)
    return {'torso': torso, 'legR': (legR, (5, 4, 20), 'x'), 'legL': (legL, (-6, 4, 20), 'x'),
            'armG': (armR, (13, 6, 29), 'x'), 'armO': (armL, (-14, 6, 29), 'x'),
            'muzzle': (12, 27, 20), 'drum': (13, 9, 18), 'gun': 'rifle', 'biped': True}


def widow_parts(paint='olive'):
    pdk = paint + '_dk'
    full = widow(paint)
    legs = []
    for (hx, hy, sx, sy) in [(8, 16, 1, 1), (8, 2, 1, -1), (-8, 16, -1, 1), (-8, 2, -1, -1)]:
        L = Vox(); _tank_leg(L, hx, hy, sx, sy, paint, pdk)
        legs.append((L, (hx, hy, 13), 'x'))
    armG = Vox(); _widow_side_arm(armG, +1, 'gatling', paint, pdk)
    armO = Vox(); _widow_side_arm(armO, -1, 'cannon', paint, pdk)
    torso = _split_m(full, *[l for l, p, a in legs], armG, armO)
    return {'torso': torso, 'legs': legs, 'armG': (armG, (13, 6, 22), 'x'), 'armO': (armO, (-13, 6, 22), 'x'),
            'muzzle': (13, 28, 20), 'drum': (13, 6, 14), 'gun': 'gatling', 'biped': False}


def jackknife_parts(paint='cat_yellow'):
    pdk = paint + '_dk'
    st, sd, ir, rb, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('rubber'), C('steel_lt')
    red = C('rust_red'); P, PD = C(paint), C(pdk)
    full = jackknife(paint)
    legR = Vox(); _leg_tall(legR, 4, paint, pdk)
    legL = Vox(); _leg_tall(legL, -9, paint, pdk)
    armR = Vox()
    armR.box(6, 3, 32, 5, 6, 5, P); armR.box(6, 3, 32, 5, 6, 1, PD); armR.box(6, 3, 36, 5, 6, 1, PD)
    armR.box(7, 4, 27, 4, 5, 6, st); armR.box(7, 4, 28, 4, 1, 5, P)
    armR.box(7, 4, 24, 4, 5, 3, ir)
    armR.box(7, 7, 23, 4, 6, 4, sd); armR.box(7, 7, 24, 4, 1, 4, P)
    armR.box(6, 12, 24, 6, 3, 3, ir)
    armR.box(5, 13, 23, 1, 2, 2, lt); armR.box(11, 13, 23, 1, 2, 2, lt)
    cx = 3
    armR.box(cx, 8, 25, 9, 7, 8, sd); armR.box(cx, 8, 25, 9, 1, 8, red); armR.box(cx, 8, 32, 9, 7, 1, PD)
    armR.box(cx+1, 15, 27, 7, 16, 6, st); armR.box(cx+1, 15, 27, 7, 1, 6, P)
    for ry in range(17, 31, 3): armR.box(cx, ry, 26, 9, 1, 8, ir)
    armR.box(cx, 31, 26, 9, 3, 8, ir); armR.set(cx+4, 34, 29, lt)
    for by in range(4, 9, 2): armR.set(cx-1, by, 28, C('cat_yellow'))
    armL = Vox()
    armL.box(-11, 3, 32, 5, 6, 5, P); armL.box(-11, 3, 32, 5, 6, 1, PD); armL.box(-11, 3, 36, 5, 6, 1, PD)
    armL.box(-10, 4, 27, 4, 5, 6, st); armL.box(-10, 4, 28, 4, 1, 5, P)
    armL.box(-10, 4, 24, 4, 5, 3, ir)
    armL.box(-10, 7, 24, 4, 5, 4, sd); armL.box(-10, 7, 25, 4, 1, 4, P)
    armL.box(-10, 11, 24, 4, 3, 3, ir)
    armL.box(-11, 9, 25, 6, 6, 5, sd); armL.box(-11, 9, 25, 6, 1, 5, P)
    armL.cyl(-8, 10, 30, 2, 3, C('farm_blue')); armL.box(-8, 10, 30, 1, 1, 3, C('farm_blue_dk'))
    armL.box(-9, 14, 26, 3, 11, 3, rb); armL.box(-9, 14, 26, 3, 1, 3, ir)
    armL.box(-9, 25, 26, 3, 1, 3, lt)
    torso = _split_m(full, legR, legL, armR, armL)
    return {'torso': torso, 'legR': (legR, (6, 4, 20), 'x'), 'legL': (legL, (-7, 4, 20), 'x'),
            'armG': (armL, (-9, 6, 34), 'x'), 'armO': (armR, (8, 6, 34), 'x'),
            'muzzle': (-8, 25, 27), 'drum': (-8, 10, 30), 'gun': 'drum', 'biped': True}


# ============================================================ BARE WEAPON ARMS (swap system)
# Each returns the arm WITHOUT a weapon, ending in a wrist mount. A weapon (grip
# at origin, barrel +Y) is placed by translating it to the arm's MOUNT point.
def wh_bare_arm(paint='rust_red'):
    pdk = paint + '_dk'; P, PD = C(paint), C(pdk)
    st, sd, ir = C('steel'), C('steel_dk'), C('iron_dk')
    m = Vox(); xc = -16
    m.box(xc+1, 4, 18, 4, 5, 6, st)             # upper arm
    m.box(xc+1, 4, 23, 4, 5, 1, PD)
    m.box(xc+1, 3, 19, 4, 1, 4, P)
    m.box(xc+1, 4, 15, 4, 5, 3, ir)             # elbow
    m.box(xc, 5, 11, 6, 5, 5, sd)               # forearm / wrist clamp
    m.box(xc, 4, 12, 6, 1, 3, P)
    return m

def ls_bare_arm(paint='farm_blue'):
    pdk = paint + '_dk'; P = C(paint)
    st, sd, ir = C('steel'), C('steel_dk'), C('iron_dk')
    m = Vox(); xc = 11
    m.box(xc, 4, 22, 5, 6, 9, st); m.box(xc, 3, 24, 5, 1, 6, P)
    m.box(xc, 4, 18, 5, 6, 4, sd)               # forearm
    m.box(xc, 7, 15, 5, 5, 4, ir)               # wrist clamp forward
    m.box(xc, 6, 16, 5, 1, 3, P)
    return m

def widow_bare_arm(paint='olive', side=1):
    pdk = paint + '_dk'; P, PD = C(paint), C(pdk)
    st, sd, ir = C('steel'), C('steel_dk'), C('iron_dk')
    m = Vox(); sx = side; hx = sx*13; by = 6
    bx0 = 8 if sx > 0 else -13
    m.box(bx0, by+1, 20, 6, 6, 5, P); m.box(bx0, by+1, 20, 6, 6, 1, PD)   # shoulder bridge
    m.box(hx-2, by, 19, 5, 8, 7, P)             # pauldron
    m.box(hx-2, by, 19, 5, 8, 1, PD); m.box(hx-2, by, 25, 5, 8, 1, PD)
    m.box(hx-1, by+1, 18, 4, 6, 6, st)          # upper arm
    m.box(hx-1, by, 19, 4, 1, 5, P)
    m.box(hx-1, by+4, 16, 4, 5, 6, ir)          # wrist clamp forward
    return m

def jk_bare_arm(paint='cat_yellow'):
    pdk = paint + '_dk'; P, PD = C(paint), C(pdk)
    st, sd, ir = C('steel'), C('steel_dk'), C('iron_dk')
    m = Vox()
    m.box(-11, 3, 32, 5, 6, 5, P); m.box(-11, 3, 32, 5, 6, 1, PD); m.box(-11, 3, 36, 5, 6, 1, PD)
    m.box(-10, 4, 27, 4, 5, 6, st); m.box(-10, 4, 28, 4, 1, 5, P)   # upper arm
    m.box(-10, 4, 24, 4, 5, 3, ir)              # elbow
    m.box(-10, 7, 24, 4, 5, 4, sd)              # forearm
    m.box(-10, 10, 24, 4, 4, 4, ir)             # wrist clamp
    return m
