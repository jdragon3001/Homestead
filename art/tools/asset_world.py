"""Homestead world assets: trees, rock, ground tile, orbital freighter,
drones, turrets, breach FX. Front=+Y. z up."""
from voxel import Vox
from palette import C


def tree(kind='oak'):
    m = Vox()
    tr, trd = C('trunk'), C('trunk_dk')
    lf, lfd, lfl = C('leaf'), C('leaf_dk'), C('leaf_lt')
    # trunk
    m.box(-1, -1, 0, 3, 3, 8, tr)
    m.box(-1, -1, 0, 1, 3, 8, trd)
    # roots flare
    m.box(-2, -2, 0, 5, 5, 1, trd)
    # branches
    m.line(0, 0, 6, 4, 2, 9, tr); m.line(0, 0, 7, -3, -2, 9, tr)
    # blocky cube canopy — chunky overlapping leaf BOXES (voxels are cubes, not spheres)
    m.box(-5, -5, 8, 11, 11, 5, lf)        # main leaf mass
    m.box(-6, -3, 9, 12, 7, 3, lf)         # wider E-W band, breaks the cube silhouette
    m.box(-3, -6, 10, 7, 12, 3, lfd)       # wider N-S band, darker
    m.box(-4, -4, 13, 9, 9, 3, lfl)        # upper crown, lighter
    m.box(-2, -2, 16, 5, 5, 2, lf)         # top nub
    m.box(-5, -5, 8, 11, 11, 1, lfd)       # shaded underside
    return m


def pine():
    m = Vox()
    tr = C('trunk_dk'); lf, lfd = C('leaf_dk'), C('leaf')
    m.box(-1, -1, 0, 2, 2, 5, tr)
    z = 4
    for r in (5, 4, 3, 2, 1):               # stacked conic tiers
        m.box(-r, -r, z, 2*r+1, 2*r+1, 2, lf if r % 2 else lfd)
        # bevel corners
        for (cx, cy) in [(-r,-r),(r,-r),(-r,r),(r,r)]:
            m.set(cx, cy, z, None); m.set(cx, cy, z+1, None)
        z += 2
    m.set(0, 0, z, C('leaf_lt'))
    return m


def rock():
    m = Vox()
    s, sd, sl = C('stone'), C('stone_dk'), C('steel_lt')
    # blocky boulder — chunky offset stone BOXES (cubes), flat-bottomed at z0
    m.box(-4, -4, 0, 9, 8, 4, s)             # main mass
    m.box(-2, -3, 4, 6, 6, 2, s)             # upper block
    m.box(3, -1, 0, 4, 4, 3, sd)             # side lump (E)
    m.box(-5, 0, 0, 3, 4, 2, sd)             # side lump (W)
    m.box(-1, -1, 6, 3, 3, 1, sl)            # bright top facet
    m.set(-2, 2, 4, C('grass')); m.set(2, -3, 3, C('grass'))  # moss dabs
    return m


def ground_tile(top='grass'):
    m = Vox()
    t = C(top); d, dd = C('dirt'), C('dirt_dk')
    m.box(0, 0, 3, 8, 8, 1, t)              # top layer
    m.box(0, 0, 0, 8, 8, 3, d)             # dirt body
    m.box(0, 0, 0, 8, 8, 1, dd)
    # a few pebbles/tufts
    m.set(2, 5, 4, C('leaf_dk')); m.set(6, 2, 4, C('stone'))
    return m


def freighter():
    """Orbital cargo lifter — bulky industrial hover-freighter. Front=+Y."""
    m = Vox()
    h, hd, hl = C('steel'), C('steel_dk'), C('steel_lt')
    ru = C('rust'); y = C('cat_yellow')
    # main hull
    m.box(-10, 0, 6, 20, 30, 8, h)
    m.box(-10, 0, 6, 20, 30, 1, hd)         # belly
    m.box(-10, 0, 13, 20, 30, 1, hl)        # deck
    # tapered nose (front +Y)
    for i in range(4):
        m.box(-10+i+1, 30+i, 7, 18-2*i, 1, 6, h)
    # bridge/cockpit up front-top
    m.box(-4, 24, 14, 8, 5, 4, hd)
    m.box(-4, 28, 15, 8, 1, 3, C('glass'))
    # cargo containers on deck
    cols = [C('flag_red'), C('farm_blue'), C('olive'), C('cat_yellow')]
    for i, cy in enumerate(range(2, 22, 5)):
        m.box(-8, cy, 14, 7, 4, 4, cols[i % 4])
        m.box(0, cy, 14, 8, 4, 4, cols[(i+2) % 4])
        m.box(-8, cy, 14, 16, 4, 1, hd)     # container tops rim
    # engine nacelles + thrusters (rear -Y, underside)
    for ex in (-9, 6):
        m.box(ex, -2, 4, 3, 6, 6, hd)
        m.box(ex, -3, 5, 3, 1, 4, C('lamp'))   # thruster glow
    # hazard stripes + running lights
    m.box(-10, 4, 6, 1, 2, 8, y); m.box(9, 4, 6, 1, 2, 8, y)
    for ly in range(2, 30, 4):
        m.set(-10, ly, 10, C('lamp_red')); m.set(9, ly, 10, C('lamp'))
    # rust weathering
    m.box(-10, 8, 8, 1, 4, 3, ru); m.box(9, 16, 7, 1, 3, 4, ru)
    return m


def drone_utility():
    m = Vox()
    st, std, ir = C('steel'), C('steel_dk'), C('iron_dk')
    # helicopter fuselage: cockpit front (+Y), body, tapering tail boom (-Y)
    m.box(-2, -3, 2, 5, 7, 3, st)                    # main body y-3..3
    m.box(-2, -3, 2, 5, 7, 1, std)                   # belly
    m.box(-1, 4, 3, 3, 1, 2, C('glass'))             # cockpit windshield (front)
    m.set(0, 4, 3, C('lamp_red'))                    # nose light
    m.box(-1, -9, 3, 3, 6, 2, st)                    # tail boom back
    m.box(0, -9, 3, 1, 6, 1, std)
    m.box(-1, -10, 4, 3, 1, 3, std)                  # tail fin
    m.set(0, -10, 6, C('lamp_red'))
    m.box(-3, -1, 0, 1, 5, 1, ir); m.box(3, -1, 0, 1, 5, 1, ir)   # landing skids
    m.box(-3, 0, 1, 1, 1, 1, std); m.box(3, 0, 1, 1, 1, 1, std)
    m.box(-1, 0, 5, 3, 3, 1, std)                    # rotor mast base
    m.set(0, 0, 6, ir)                               # rotor hub (rotor drawn by anim)
    m.set(-2, -2, 1, C('lamp_green')); m.set(2, -2, 1, C('lamp_red'))  # nav lights
    return m


def drone_ammo():
    m = Vox()
    w, wd, wl = C('wood'), C('wood_dk'), C('wood_lt')
    st, std, ir, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('steel_lt')
    # ammo crate slung under the quad
    m.box(-3, -3, 0, 7, 7, 5, w)
    m.box(-3, -3, 0, 7, 7, 1, wd); m.box(-3, -3, 4, 7, 7, 1, wd)
    for (ex, ey) in [(-3,-3),(3,-3),(-3,3),(3,3)]:      # corner frame
        m.box(ex, ey, 0, 1, 1, 5, wl)
    m.box(-1, -3, 1, 3, 1, 3, C('cat_yellow'))          # ammo stencil
    m.set(0, -3, 2, ir)
    # central flight body + skids
    m.box(-2, -2, 5, 5, 5, 3, std)
    m.box(-2, -2, 7, 5, 5, 1, st)
    m.set(0, 3, 6, C('lamp_red'))                       # nav cam
    # 4 motor booms out to corner pods, each with a spinning 2-blade prop
    for (ax, ay) in [(-6,-6),(6,-6),(-6,6),(6,6)]:
        m.line(0, 0, 7, ax, ay, 8, std)                 # boom arm
        m.box(ax-1, ay-1, 8, 3, 3, 2, ir)               # motor pod
        m.set(ax, ay, 10, lt)                           # shaft
        # rotor disc: bright blades crossing the hub (reads as spinning)
        for d in range(-4, 5):
            m.set(ax+d, ay, 11, lt)                      # blade span X
            m.set(ax, ay+d, 11, lt)                      # blade span Y
        for d in (-4, -3, 3, 4):
            m.set(ax+d, ay, 11, C('steel'))             # blade tips (motion)
            m.set(ax, ay+d, 11, C('steel'))
        m.box(ax, ay, 11, 1, 1, 1, ir)                  # hub cap
    # small folded parachute pack on top (deploys on drop)
    m.box(-2, -2, 8, 5, 5, 2, C('cloth_tan'))
    m.box(-2, -2, 8, 5, 1, 2, C('canvas'))
    m.set(0, 0, 10, C('flag_red'))
    return m


def turret_haybale():
    m = Vox()
    h, hd = C('hay'), C('hay_dk')
    st, ir = C('steel_dk'), C('iron_dk')
    m.box(0, 0, 0, 10, 10, 6, h)            # hay bale nest
    for z in (1, 3, 5):
        m.box(0, 0, z, 10, 10, 1, hd)       # bands
    # autocannon poking out the front (+Y)
    m.box(3, 4, 5, 4, 4, 3, st)             # gun mount
    m.box(4, 8, 6, 2, 6, 1, ir)             # barrel
    m.box(4, 8, 5, 2, 1, 3, st)
    m.set(4, 14, 6, C('rubber'))            # muzzle
    m.box(2, 2, 6, 2, 2, 1, C('cat_yellow'))  # ammo box (disguised)
    return m


def turret_watertank():
    m = Vox()
    st, std = C('steel_lt'), C('steel_dk')
    for (lx, ly) in [(0,0),(6,0),(0,6),(6,6)]:
        m.box(lx, ly, 0, 2, 2, 4, std)
    m.cyl(4, 4, 4, 4, 7, st)                # tank body
    m.cyl(4, 4, 11, 4, 1, std)
    m.box(0, 4, 6, 1, 3, 4, C('rust'))     # streak
    # autocannon turret on top
    m.box(2, 2, 12, 5, 5, 3, std)
    m.box(3, 6, 13, 3, 5, 2, C('iron_dk')) # twin barrels fwd
    m.set(3, 11, 13, C('rubber')); m.set(5, 11, 13, C('rubber'))
    m.set(3, 3, 15, C('lamp_red'))
    return m


def silo_cannon():
    m = Vox()
    st, std, ir = C('steel'), C('steel_dk'), C('iron_dk')
    # heavy artillery gun on a turntable base
    m.cyl(4, 4, 0, 5, 2, std)               # base ring
    m.box(0, 0, 2, 9, 7, 4, st)             # breech housing
    m.box(0, 0, 2, 9, 7, 1, std)
    # big barrel angled up, forward +Y
    m.line(4, 6, 4, 4, 16, 10, ir, r=1)     # thick barrel
    m.box(3, 15, 9, 3, 3, 3, std)           # muzzle brake
    m.set(4, 18, 11, C('rubber'))
    # recoil cylinders + shield
    m.box(1, 5, 5, 1, 4, 2, C('rust')); m.box(7, 5, 5, 1, 4, 2, C('rust'))
    m.box(0, 6, 6, 9, 1, 4, std)            # gun shield
    m.set(1, 6, 8, C('cat_yellow')); m.set(7, 6, 8, C('cat_yellow'))  # hazard
    return m


def breach():
    """Dome rift — jagged tear with glowing edges + emerging ichor."""
    m = Vox()
    dk, gl, gl2 = C('iron_dk'), C('shield'), C('ichor')
    # jagged vertical tear (dark torn membrane)
    pts = [(0,0),(1,2),(-1,4),(1,6),(0,8),(2,10),(-1,12),(1,14),(0,16)]
    for i in range(len(pts)-1):
        x0, z0 = pts[i]; x1, z1 = pts[i+1]
        m.line(x0, 0, z0, x1, 0, z1, dk)
        m.line(x0-1, 0, z0, x1-1, 0, z1, dk)
        m.line(x0+1, 0, z0, x1+1, 0, z1, dk)
    # glowing torn edges (shield energy)
    for (x, z) in pts:
        m.set(x-2, 0, z, gl); m.set(x+2, 0, z, gl)
        m.set(x-2, 1, z, gl2)
    # ichor drip pooling at base + creeping tendrils
    m.box(-3, -1, 0, 7, 3, 1, gl2)
    m.set(0, -1, 3, gl2); m.set(-1, -1, 5, gl2); m.set(2, -1, 7, gl2)
    return m


def bush(kind='round'):
    """Low leaf blob for field scatter. ~7 voxels wide, chunky overlapping boxes."""
    m = Vox()
    lf, lfd, lfl = C('leaf'), C('leaf_dk'), C('leaf_lt')
    if kind == 'wide':
        m.box(-3, -2, 0, 7, 5, 2, lfd)
        m.box(-2, -3, 1, 5, 7, 2, lf)
        m.box(-1, -1, 2, 3, 3, 2, lfl)
    else:
        m.box(-2, -2, 0, 5, 5, 2, lfd)
        m.box(-3, -1, 1, 7, 3, 2, lf)
        m.box(-1, -2, 2, 3, 5, 1, lf)
        m.box(-1, -1, 3, 2, 2, 1, lfl)
    return m


def bush_flowering():
    m = bush('wide')
    # scatter a few blossom voxels on the crown
    for (x, y, z) in [(-2, 0, 2), (1, -2, 2), (0, 2, 2), (2, 1, 2), (-1, -1, 3)]:
        m.set(x, y, z, C('cloth_red'))
    m.set(0, 0, 4, C('lamp'))
    return m


def flower_patch():
    """A few flower stalks on a grass base — replaces the smooth GLB flowers."""
    m = Vox()
    gr, st = C('grass'), C('leaf_dk')
    petals = [C('cloth_red'), C('lamp'), C('shield_lt'), C('cat_yellow')]
    m.box(-2, -2, 0, 5, 5, 1, gr)
    spots = [(-1, -1), (1, 0), (0, 1), (-1, 1), (1, -1)]
    for i, (x, y) in enumerate(spots):
        m.set(x, y, 1, st)
        m.set(x, y, 2, petals[i % len(petals)])
    return m


def anchor_post():
    """Brace-spot winch post (PRD anchor points): stone footing, squared post,
    winch drum + rope wraps. Replaces the ugly bare T-cross."""
    m = Vox()
    wd, wdd = C('wood'), C('wood_dk')
    m.box(-2, -2, 0, 5, 5, 1, C('stone_dk'))       # stone footing pad
    m.box(-1, -1, 1, 3, 3, 2, C('stone'))          # footing collar
    m.box(-1, -1, 0, 2, 2, 9, wd)                  # main post
    m.box(-1, -1, 4, 2, 2, 2, C('hay_dk'))         # rope wraps
    m.box(-3, -1, 8, 6, 2, 2, wdd)                 # winch drum crossbeam
    m.box(-3, -1, 7, 1, 2, 1, wdd); m.box(2, -1, 7, 1, 2, 1, wdd)  # drum cheeks
    m.box(-1, -1, 10, 2, 2, 1, C('rust'))          # iron cap
    return m
