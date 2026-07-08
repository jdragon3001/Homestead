"""Swappable mech weapons. Canonical mount: grip/receiver at origin (0,0,0),
barrel points +Y (forward), z up. Any weapon drops onto any arm hardpoint by
translating its origin to the arm's mount point.

Classes:
  LIGHT (any slot, any mech): machinegun, shield
  SPECIAL (mech-specific): laser, grenade (workhorse); sword, railgun (longstride);
                           rocketpod, flak (widow); beamcannon, plasma (jackknife)
"""
from voxel import Vox
from palette import C


def _muzzle_ring(m, y, r, col, cx=0, cz=2):
    for a in range(0, 360, 45):
        import math
        x = round(cx + r*math.cos(math.radians(a))); z = round(cz + r*math.sin(math.radians(a)))
        m.set(x, y, z, col)


# ============================================================ LIGHT (universal)
def machinegun(accent='cat_yellow'):
    """The gatling. Universal light weapon. mount at grip, 6 barrels fwd."""
    sd, st, ir, lt = C('steel_dk'), C('steel'), C('iron_dk'), C('steel_lt')
    m = Vox()
    m.box(-3, 0, 0, 6, 6, 6, sd)                 # housing z0..6
    m.box(-3, 0, 0, 6, 1, 6, C(accent))          # front id stripe (bottom)
    m.box(-3, 0, 5, 6, 6, 1, ir)                 # back plate
    ring = [(-2, 1), (1, 1), (2, 3), (1, 5), (-2, 5), (-3, 3)]
    for bx, bz in ring:
        m.box(bx, 6, bz, 1, 8, 1, lt)            # 6 bright barrels fwd y6..14
    m.box(-1, 7, 3, 2, 6, 1, ir)                 # dark hub
    m.box(-3, 14, 0, 6, 1, 6, ir)                # muzzle plate
    return m


def shield(accent='shield'):
    """Front-facing force-field projector. Small emitter + curved energy barrier."""
    sd, lt, sh, shl = C('steel_dk'), C('steel_lt'), C('shield'), C('shield_lt')
    m = Vox()
    # compact emitter housing at the grip
    m.box(-2, 0, 0, 4, 3, 5, sd)
    m.box(-2, 0, 2, 4, 1, 2, C('lamp'))          # emitter glow
    m.box(-1, 3, 1, 2, 1, 3, lt)                 # projector prong
    # curved force-field panel bulging forward (+Y), facing enemies
    import math
    for zi in range(-4, 9):                      # z -4..8 (tall barrier)
        for xi in range(-6, 7):                  # x -6..6 (wide)
            # ellipse membrane; front bulge in y by distance from center
            d = (xi/6.0)**2 + ((zi-2)/6.0)**2
            if d <= 1.0:
                y = 6 + round(2*(1-d))           # bulge toward +Y
                col = shl if (xi + zi) % 3 == 0 else sh   # hex shimmer
                m.set(xi, y, zi, col)
    # brighter rim
    for zi in range(-4, 9):
        for xi in range(-6, 7):
            d = (xi/6.0)**2 + ((zi-2)/6.0)**2
            if 0.72 <= d <= 1.0:
                m.set(xi, 6, zi, shl)
    return m


# ============================================================ WORKHORSE specials
def laser(accent='rust_red'):
    """Purple laser cannon. Sleek emitter, focusing rings, glowing lens."""
    st, lt, sd, ir = C('steel'), C('steel_lt'), C('steel_dk'), C('iron_dk')
    la, lad, lal = C('laser'), C('laser_dk'), C('laser_lt')
    m = Vox()
    m.box(-2, 0, 0, 5, 5, 5, st)                 # receiver
    m.box(-2, 0, 0, 5, 1, 5, C(accent))
    m.box(-2, 0, 4, 5, 5, 1, ir)
    m.box(-1, 5, 1, 3, 9, 3, lt)                 # sleek emitter barrel fwd y5..14
    for ry in (6, 9, 12):                        # focusing rings
        m.box(-2, ry, 0, 5, 1, 5, lad)
        m.set(0, ry, -1, la); m.set(0, ry, 4, la)
    m.box(-1, 14, 1, 3, 1, 3, la)                # emitter aperture
    m.box(0, 15, 2, 1, 1, 1, lal)                # hot lens core
    m.set(-1, 3, 2, la); m.set(1, 3, 2, la)      # side charge cells
    return m


def grenade(accent='rust_red'):
    """Grenade launcher. Stubby wide bore + revolver drum of yellow-tip grenades."""
    sd, st, ir, lt = C('steel_dk'), C('steel'), C('iron_dk'), C('steel_lt')
    m = Vox()
    m.box(-2, 0, 0, 5, 5, 5, sd)                 # body
    m.box(-2, 0, 0, 5, 1, 5, C(accent))
    m.cyl(0, 2, 5, 3, 4, st)                     # fat barrel fwd y5..9 (bore)
    m.cyl(0, 2, 9, 3, 1, ir)
    m.cyl(0, 2, 8, 2, 2, C('black'))             # dark bore opening
    m.set(0, 2, 10, C('fire'))                   # loaded round hint
    # revolver drum below with grenade rounds
    m.cyl(0, 1, -3, 3, 2, st, axis='y')
    for a in range(0, 360, 60):
        import math
        x = round(2*math.cos(math.radians(a))); z = round(1 + 2*math.sin(math.radians(a)))
        m.set(x, 1, z-2, C('cat_yellow'))        # grenade tips in drum
    return m


# ============================================================ LONGSTRIDE specials
def sword(accent='farm_blue'):
    """Melee energy blade. Steel blade with a glowing edge, hilt at grip."""
    sd, st, lt, ch = C('steel_dk'), C('steel'), C('steel_lt'), C('chrome')
    edge = C('beam_lt'); edk = C('beam')
    m = Vox()
    # hilt + guard at the grip
    m.box(-1, 0, 0, 3, 2, 4, sd)                 # grip
    m.box(-1, 0, 1, 3, 1, 2, C('rubber'))
    m.box(-3, 2, 1, 7, 1, 2, lt)                 # crossguard
    m.set(-3, 2, 2, C(accent)); m.set(3, 2, 2, C(accent))
    # long tapering blade forward +Y, standing up along z
    L = 16
    for i in range(L):
        y = 3 + i
        w = 3 if i < L-4 else (2 if i < L-2 else 1)   # taper to a point
        x0 = -(w//2)
        m.box(x0, y, 1, w, 1, 3, ch)             # blade body (flat)
        m.set(x0, y, 1, edk)                     # dark spine
        m.set(x0+w-1, y, 3, edge)                # bright cutting edge
        if i % 4 == 0:
            m.set(0, y, 2, edge)                 # fuller glow line
    m.set(0, 3+L, 2, edge)                        # glowing tip
    return m


def railgun(accent='farm_blue'):
    """Twin-rail marksman gun. Long parallel rails, charge coil, converging muzzle."""
    st, sd, lt, ir = C('steel'), C('steel_dk'), C('steel_lt'), C('iron_dk')
    be, bel = C('beam'), C('beam_lt')
    m = Vox()
    m.box(-2, 0, 0, 5, 5, 6, sd)                 # receiver
    m.box(-2, 0, 0, 5, 1, 6, C(accent))
    # charge coil (rings) at the breech
    for ry in (1, 3):
        m.box(-3, ry, 1, 7, 1, 4, be)
    # two long parallel rails fwd y5..19
    ch = C('chrome')
    m.box(-3, 5, 1, 1, 14, 3, ch)
    m.box(2, 5, 1, 1, 14, 3, ch)
    m.box(-3, 5, 2, 6, 1, 1, ir)                 # bottom bridge
    m.box(-3, 18, 1, 6, 1, 3, lt)                # muzzle bridge (converge)
    for ry in range(6, 18, 3):                   # energy arcs between rails
        m.set(0, ry, 2, bel)
    m.set(0, 19, 2, bel)
    return m


# ============================================================ WIDOW specials
def rocketpod(accent='olive'):
    """36-tube rocket pod (6x6), top-mounted barrage. Red rocket tips in tubes."""
    st, sd, ir, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('steel_lt')
    m = Vox()
    m.box(-6, 0, -2, 13, 7, 11, st)              # big launcher block
    m.box(-6, 0, -2, 13, 7, 1, sd)               # bottom
    m.box(-6, 0, 8, 13, 7, 1, sd)                # top
    m.box(-6, 0, -2, 1, 7, 11, sd); m.box(6, 0, -2, 1, 7, 11, sd)  # sides
    # 6x6 = 36 tubes on the front face (+Y): each a bored tube with a red rocket tip
    xs = [-5, -3, -1, 1, 3, 5]                    # 6 columns
    zs = [-1, 1, 3, 5, 7, 9]                      # 6 rows -> 36 tubes
    for gz in zs:
        for gx in xs:
            m.set(gx, 5, gz, C('black'))          # bore depth
            m.set(gx, 6, gz, C('lamp_red'))       # rocket tip in the tube
    m.box(-6, 6, -2, 13, 1, 1, C(accent))        # front id band
    for hz in (0, 8):
        m.box(-6, 0, hz, 13, 1, 1, C('cat_yellow'))  # hazard bands
    return m


def flak(accent='olive'):
    """Flak cannon. Cluster of 4 fat splayed barrels for exploding spread."""
    st, sd, ir, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('steel_lt')
    m = Vox()
    m.box(-3, 0, -2, 7, 6, 6, sd)                # breech
    m.box(-3, 0, -2, 7, 1, 6, C(accent))
    m.box(-3, 0, 3, 7, 6, 1, ir)
    for (bx, bz) in [(-2, 0), (1, 0), (-2, 3), (1, 3)]:   # 4 fat barrels, splayed
        sx = 1 if bx > 0 else -1; sz = 1 if bz > 0 else -1
        m.box(bx, 6, bz, 2, 6, 2, st)            # barrel fwd
        m.box(bx+sx, 11, bz+sz, 2, 2, 2, ir)     # muzzle flared out (spread)
        m.set(bx+sx, 12, bz+sz, C('black'))
    m.set(0, 2, 1, C('lamp_red'))                # ammo indicator
    return m


# ============================================================ JACKKNIFE specials
def beamcannon(accent='cat_yellow'):
    """Fixed heavy beam cannon (jackknife). Big barrel, focusing coils, wide
    aperture that fires a big exploding beam."""
    st, sd, ir, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('steel_lt')
    be, bel = C('beam'), C('beam_lt')
    m = Vox()
    m.box(-4, 0, -3, 9, 7, 8, sd)                # big breech block
    m.box(-4, 0, -3, 9, 1, 8, C(accent))
    m.box(-4, 0, 4, 9, 7, 1, ir)
    m.box(-3, 7, -2, 7, 12, 6, st)               # heavy barrel fwd y7..19
    for ry in range(9, 19, 3):                   # focusing coils (energy)
        m.box(-4, ry, -2, 9, 1, 6, be)
    # wide charged aperture
    m.box(-3, 19, -2, 7, 1, 6, ir)
    m.box(-2, 19, -1, 5, 1, 4, be)
    m.box(-1, 20, 0, 3, 1, 2, bel)               # glowing beam core
    m.set(-3, 3, 0, be); m.set(3, 3, 0, be)      # capacitor cells
    return m


def plasma(accent='cat_yellow'):
    """Plasma mortar. Angled tube lobs a glowing plasma glob."""
    st, sd, ir, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('steel_lt')
    pl, pld = C('plasma'), C('plasma_dk')
    m = Vox()
    m.box(-2, 0, -1, 5, 5, 5, sd)                # base
    m.box(-2, 0, -1, 5, 1, 5, C(accent))
    # angled tube pointing up-and-forward
    m.line(0, 2, 3, 0, 8, 9, st, r=1)            # tube spine
    m.box(-2, 4, 4, 5, 4, 4, st)                 # tube mid mass
    for ry in (4, 6):
        m.box(-2, ry, 4, 5, 1, 4, pld)           # glow bands
    # muzzle with a forming plasma glob
    m.sphere(0, 8, 9, 2, pld)
    m.sphere(0, 9, 10, 1, pl)
    m.set(0, 10, 11, C('lamp'))
    return m


# ============================================================ TOP-MOUNT specials
def missilerack(accent='rust_red'):
    """Workhorse top: rack of 4 big guided missiles, warheads fwd (+Y)."""
    st, sd, ir, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('steel_lt')
    m = Vox()
    m.box(-4, 0, 0, 9, 4, 3, sd)                 # rack base
    m.box(-4, 0, 0, 9, 1, 3, C(accent))
    m.box(-4, 0, 0, 1, 4, 3, ir); m.box(4, 0, 0, 1, 4, 3, ir)
    for mx in (-3, 1):                            # 2x2 = 4 big missiles
        for mz in (0, 3):
            m.box(mx, 1, mz, 2, 7, 2, lt)         # missile body y1..7
            m.box(mx, 8, mz, 2, 1, 2, C('lamp_red'))  # warhead
            m.box(mx, 0, mz, 2, 1, 2, ir)         # exhaust tail
            m.set(mx-1 if mx < 0 else mx+2, 1, mz, C(accent))  # side fin
    return m


def mortar(accent='farm_blue'):
    """Longstride top: fat upward tube on a bipod, lobs a shell high."""
    st, sd, ir, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('steel_lt')
    m = Vox()
    m.box(-3, -1, 0, 7, 6, 2, sd)                # base plate
    m.box(-3, -1, 0, 7, 6, 1, C(accent))
    m.box(-2, 1, 2, 5, 5, 6, st)                 # tube body z2..7
    m.box(-2, 1, 2, 5, 1, 6, C(accent))
    m.box(-2, 1, 7, 5, 5, 1, ir)                 # muzzle rim
    m.box(-1, 2, 8, 3, 3, 1, C('black'))         # bore opening (up)
    m.set(0, 3, 9, C('fire'))                    # loaded shell tip
    m.box(-4, 3, 0, 1, 1, 3, ir); m.box(4, 3, 0, 1, 1, 3, ir)  # bipod legs
    return m


def tesla(accent='cat_yellow'):
    """Jackknife top: tesla coil, chain-lightning emitter. Stacked coils + electrode."""
    st, sd, ir = C('steel'), C('steel_dk'), C('iron_dk')
    be, bel, la = C('beam'), C('beam_lt'), C('laser')
    m = Vox()
    m.box(-2, 0, 0, 5, 5, 3, sd)                 # base
    m.box(-2, 0, 0, 5, 1, 3, C(accent))
    m.box(-1, 1, 3, 3, 3, 6, st)                 # central column z3..8
    for z in (4, 6, 8):                          # stacked coil rings
        m.box(-2, 1, z, 5, 3, 1, bel)
    m.sphere(0, 2, 10, 2, be)                    # top electrode
    m.set(0, 2, 11, C('lamp'))
    m.set(-3, 2, 9, bel); m.set(3, 2, 9, bel)    # arc nubs
    m.set(0, 4, 9, la)
    return m


def flamer(accent='rust_red'):
    """Flamethrower: fuel tank + wide nozzle with a pilot flame."""
    st, sd, ir, lt = C('steel'), C('steel_dk'), C('iron_dk'), C('steel_lt')
    m = Vox()
    m.box(-2, 0, 0, 5, 5, 5, sd)                 # receiver
    m.box(-2, 0, 0, 5, 1, 5, C(accent))
    m.cyl(0, 2, 5, 3, 5, st)                     # barrel y5..9
    m.box(-2, 2, 9, 5, 3, 1, ir)                 # nozzle rim
    m.box(-1, 3, 10, 3, 1, 1, C('fire'))         # pilot flame
    m.set(0, 4, 11, C('lamp'))
    m.cyl(0, 1, -4, 2, 4, C('rust_red'), axis='y')   # fuel tank slung under
    m.set(0, 1, -2, C('cat_yellow'))
    return m


# registry: which weapons each mech can mount (light = universal)
LIGHT = ['machinegun', 'shield']
SPECIALS = {
    'workhorse': ['laser', 'grenade'],
    'longstride': ['sword', 'railgun'],
    'widow': ['rocketpod', 'flak'],
    'jackknife': ['plasma'],           # + fixed beamcannon (non-swappable)
}
FIXED = {'jackknife': 'beamcannon'}
# top-mounted third slot: one extra weapon per mech (widow's is the rocket pod)
TOP = {'workhorse': 'missilerack', 'longstride': 'mortar', 'widow': 'rocketpod', 'jackknife': 'tesla'}
BUILD = {
    'machinegun': machinegun, 'shield': shield, 'laser': laser, 'grenade': grenade,
    'sword': sword, 'railgun': railgun, 'rocketpod': rocketpod, 'flak': flak,
    'beamcannon': beamcannon, 'plasma': plasma,
    'missilerack': missilerack, 'mortar': mortar, 'tesla': tesla, 'flamer': flamer,
}
