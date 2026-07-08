"""Homestead Vermin — native alien fauna, VARIED body plans (not all bugs).
Chitin + green ichor + brown carapace armor. Front=+Y (mouth). z up (feet z=0).

Lineup:
  skitter     - fast low tick/flea swarmer (the one buggy one)
  spitter     - squat toad-mortar, bloated acid sacs
  bruiser     - rhino-beetle charger, horned quadruped
  shrieker    - moth/bat flyer
  burrower    - segmented centipede-worm, drill head
  broodmother - bloated termite-queen, giant egg sac
  bigone      - colossal armored crab/beetle siege-titan
"""
from voxel import Vox
from palette import C

CH, CHD, CHL = 'chitin', 'chitin_dk', 'chitin_lt'
CAR, CARD = 'carapace', 'carapace_dk'
ICH, ICHD, BONE, FLESH = 'ichor', 'ichor_dk', 'bone', 'flesh'


def _leg_seg(m, hx, hy, hz, kx, ky, kz, fx, fy, col, foot=True):
    """Two-segment leg hip->knee->foot as tubes; optional clawed foot."""
    m.line(hx, hy, hz, kx, ky, kz, C(col), r=0)
    m.line(kx, ky, kz, fx, fy, 0, C(col), r=0)
    if foot:
        m.set(fx, fy, 0, C(BONE))


# ------------------------------------------------------------ SKITTER (tick)
def skitter():
    m = Vox()
    ch, chd, chl = C(CH), C(CHD), C(CHL)
    # humped teardrop abdomen (rear high), tapering to a small head
    m.sphere(0, 3, 5, 3, ch, squash=1.2)
    m.sphere(0, 4, 7, 2, chl)                 # glossy hump highlight
    m.sphere(0, 7, 4, 2, ch)                  # thorax
    m.sphere(0, 10, 3, 2, ch)                 # small head, low & forward
    # needle mandibles
    m.box(-1, 11, 2, 3, 1, 1, C(FLESH))
    m.set(-1, 13, 2, C(BONE)); m.set(1, 13, 2, C(BONE)); m.set(0, 13, 3, C(BONE))
    m.set(-1, 10, 5, C(ICH)); m.set(1, 10, 5, C(ICH))   # eye pits
    # 6 short scuttling legs, splayed low
    for i, sy in enumerate((0, 1, 2)):
        yy = 4 + sy*2
        _leg_seg(m, 2, yy, 4, 4, yy+(sy-1), 3, 5, yy+(sy-1)*2, CHD)
        _leg_seg(m, -2, yy, 4, -4, yy+(sy-1), 3, -5, yy+(sy-1)*2, CHD)
    return m


# ------------------------------------------------------------ SPITTER (toad)
def spitter():
    """Living mortar: hunched toad body, toothy front mouth, and a big acid
    chamber on the back that lobs poison out an upward launcher tube."""
    m = Vox()
    ch, chd, chl = C(CH), C(CHD), C(CHL)
    ich, ichd = C(ICH), C(ICHD)
    # squat wide toad body, low at the front
    m.sphere(0, 6, 3, 4, ch, squash=0.7)
    m.box(-4, 3, 0, 9, 8, 3, ch)             # low belly
    # ---- the MORTAR: a big acid chamber humped on the back, launcher up top ----
    m.sphere(0, 3, 8, 5, ch, squash=1.25)    # bulbous chamber (dominant back)
    m.sphere(0, 3, 9, 4, ichd)               # acid-filled inner glow
    m.box(-2, 1, 12, 5, 5, 3, chd)           # raised launcher tube rim
    m.box(-2, 1, 12, 5, 1, 3, ch)
    m.box(-1, 2, 14, 3, 3, 1, ich)           # open muzzle - glowing acid pool
    m.box(-1, 2, 15, 3, 3, 1, ichd)          # muzzle lip
    # acid welling up and dribbling out the launcher
    m.set(0, 3, 16, ich); m.set(-1, 2, 16, ich); m.set(1, 4, 15, ich)
    m.set(0, 5, 14, ichd); m.set(-2, 3, 13, ich)
    # pulsing feed-sacs on the flanks glowing into the chamber
    m.sphere(-4, 4, 6, 2, ichd); m.sphere(4, 4, 6, 2, ichd)
    m.set(-4, 4, 8, ich); m.set(4, 4, 8, ich)
    m.set(-4, 3, 5, ich); m.set(4, 3, 5, ich)
    # wide toothy front mouth (kept)
    m.box(-4, 10, 1, 9, 2, 4, C(FLESH))
    m.box(-4, 11, 1, 9, 1, 4, ichd)          # acid throat
    for fx in (-4, -2, 0, 2, 4):
        m.set(fx, 12, 1, C(BONE)); m.set(fx, 12, 4, C(BONE))   # tooth rim
    # bulging eyes above the mouth
    m.sphere(-3, 9, 5, 1, chl); m.sphere(3, 9, 5, 1, chl)
    m.set(-3, 9, 6, ich); m.set(3, 9, 6, ich)
    # 4 stubby splayed legs
    for (lx, ly, sx) in [(4, 7, 1), (-4, 7, -1), (4, 2, 1), (-4, 2, -1)]:
        m.box(lx, ly, 0, 2, 2, 3, chd)
        m.set(lx+sx, ly, 0, C(BONE))         # toe
    return m


# ------------------------------------------------------------ BRUISER (rhino-beetle)
def bruiser():
    m = Vox()
    ch, car, card = C(CH), C(CAR), C(CARD)
    # low, long, armored humped body (quadruped charger)
    m.sphere(0, 5, 6, 5, ch, squash=1.1)
    m.box(-5, 1, 4, 11, 10, 5, ch)            # bulk
    # humped brown carapace shell over the back
    m.sphere(0, 4, 9, 5, car, squash=0.6)
    m.box(-5, 1, 10, 11, 9, 2, card)
    for yy in range(2, 10, 2):
        m.box(-1, yy, 12, 3, 1, 1, C('bone'))  # spine studs
    # armored head lowered at the front + big charging horn
    m.sphere(0, 11, 4, 3, car)
    m.box(-3, 12, 2, 7, 2, 3, C(FLESH))       # maw
    for fx in (-3, 0, 3):
        m.set(fx, 14, 2, C(BONE))             # tusks
    m.box(-1, 13, 5, 3, 4, 2, C('bone'))      # forward horn
    m.set(0, 17, 6, C('bone'))
    m.set(-2, 10, 7, C(ICH)); m.set(2, 10, 7, C(ICH))   # small eyes
    # side armor plates
    m.box(-6, 3, 5, 1, 6, 4, card); m.box(5, 3, 5, 1, 6, 4, card)
    # 4 thick pillar legs
    for (lx, ly, sx) in [(5,8,1),(-5,8,-1),(5,2,1),(-5,2,-1)]:
        m.box(lx, ly, 0, 3, 3, 5, ch)
        m.box(lx, ly, 0, 3, 3, 1, card)
        m.set(lx+sx, ly+1, 0, C(BONE))        # claw
    return m


# ------------------------------------------------------------ SHRIEKER (moth/bat)
def shrieker():
    m = Vox()
    ch, chd, chl = C(CH), C(CHD), C(CHL)
    # furry-chitin body, upright-ish
    m.sphere(0, 4, 10, 3, ch, squash=1.3)
    m.sphere(0, 6, 13, 2, ch)                 # head thrown back mid-scream
    m.box(-2, 7, 11, 5, 3, 4, C(FLESH))       # wide screaming maw
    for fx in (-2, 0, 2):
        m.set(fx, 10, 11, C(BONE)); m.set(fx, 10, 14, C(BONE))
    m.set(-2, 6, 15, C(ICH)); m.set(2, 6, 15, C(ICH))     # eyes
    m.line(0, 7, 16, -2, 9, 20, chd); m.line(0, 7, 16, 2, 9, 20, chd)  # antennae
    m.set(-2, 9, 20, C(ICH)); m.set(2, 9, 20, C(ICH))
    # big scalloped moth wings (two spars + membrane), swept up-out
    for sx in (+1, -1):
        m.line(sx*2, 4, 12, sx*12, 6, 18, chl)       # top spar up-out
        m.line(sx*2, 3, 9, sx*11, 2, 8, chd)         # lower spar
        for i in range(2, 12):
            x = sx*i
            zt = 9 + (i*9)//12
            zb = 8 + (i*2)//12
            for z in range(zb, zt+1):
                if (x, 4, z) not in m.v:
                    m.set(x, 4, z, chl if (i % 3) else chd)
        m.set(sx*12, 6, 19, C(BONE))                 # wing claw
        m.set(sx*9, 2, 7, C(BONE))
    # tail + tucked legs
    m.line(0, 2, 9, 0, -3, 6, chd, r=1); m.set(0, -3, 6, C(BONE))
    _leg_seg(m, 2, 5, 8, 3, 6, 5, 3, 7, CHD)
    _leg_seg(m, -2, 5, 8, -3, 6, 5, -3, 7, CHD)
    return m


# ------------------------------------------------------------ BURROWER (centipede)
def burrower():
    m = Vox()
    ch, chd = C(CH), C(CHD)
    # dirt mound it erupts from
    m.box(-5, 0, 0, 11, 7, 2, C('dirt_dk'))
    m.box(-4, 1, 0, 9, 5, 1, C('dirt'))
    # long segmented body curving up & forward out of the ground
    segs = [(0,2,1,3),(0,3,3,3),(0,5,5,3),(0,7,7,3),(0,9,8,3),(0,11,8,2)]
    for i, (x, y, z, r) in enumerate(segs):
        m.sphere(x, y, z, r, ch if i % 2 else chd)
        m.box(x-1, y, z+r-1, 3, 1, 1, C(BONE))     # dorsal plate ridge
        # little legs on each segment
        m.set(x+r, y, z-r+1, chd); m.set(x-r, y, z-r+1, chd)
    # drill-maw head: concentric bone rings of teeth, forward
    m.sphere(0, 12, 8, 2, ch)
    m.box(-2, 13, 6, 5, 1, 5, C(FLESH))
    for (ax, az) in [(-2,6),(2,6),(-2,10),(2,10),(0,5),(0,11),(-3,8),(3,8)]:
        m.set(ax, 14, az, C(BONE))                 # ring of drill teeth
    m.set(0, 13, 8, C(ICH))
    return m


# ------------------------------------------------------------ BROODMOTHER (queen)
def broodmother():
    m = Vox()
    ch, chd = C(CH), C(CHD)
    # MASSIVE bloated glowing egg-sac abdomen (dominant mass, rear)
    m.sphere(0, 4, 9, 7, ch, squash=1.15)
    m.sphere(0, 4, 9, 6, C(ICHD))                  # inner glow mass
    for (ex, ey, ez) in [(-4,1,13),(4,1,13),(0,0,15),(-3,2,6),(3,2,6),
                          (0,6,16),(-5,4,10),(5,4,10)]:
        m.set(ex, ey, ez, C(ICH))                  # egg glow cells
    m.box(-2, 1, 3, 5, 3, 2, C(FLESH))             # birth opening underneath
    m.box(-2, 1, 3, 5, 1, 2, C(ICH))
    # small head + thorax jutting forward-low
    m.sphere(0, 12, 5, 2, ch)
    m.sphere(0, 10, 5, 3, ch)                      # thorax collar
    m.box(-1, 13, 4, 3, 1, 2, C(FLESH))            # mandibles
    m.set(-1, 14, 4, C(BONE)); m.set(1, 14, 4, C(BONE))
    m.set(-1, 12, 6, C(ICH)); m.set(1, 12, 6, C(ICH))
    # short legs bracing the huge abdomen
    for (lx, ly, sx) in [(6,10,1),(-6,10,-1),(6,5,1),(-6,5,-1),(5,2,1),(-5,2,-1)]:
        _leg_seg(m, lx-sx, ly, 6, lx, ly, 4, lx+sx, ly, CHD)
    return m


# ------------------------------------------------------------ BIG ONE (crab-titan)
def bigone():
    m = Vox()
    ch, car, card = C(CH), C(CAR), C(CARD)
    # colossal domed armored carapace — LOW, WIDE, long. A walking fortress.
    m.sphere(0, 8, 14, 12, car, squash=0.62)       # huge domed shell
    m.sphere(0, 8, 8, 11, ch, squash=0.9)          # body under shell
    m.box(-11, 2, 6, 23, 14, 8, ch)                # bulk
    # shell plating seams + spine ridge
    for yy in range(2, 16, 3):
        m.box(-11, yy, 20, 23, 1, 1, card)
    for yy in range(3, 15, 2):
        m.box(-1, yy, 21, 3, 1, 2, C('bone'))      # dorsal spikes
    m.box(-12, 4, 10, 2, 10, 6, card); m.box(11, 4, 10, 2, 10, 6, card)  # side flanks
    # massive crushing maw + mandibles at the low front (the soft spot inside)
    m.box(-6, 16, 4, 13, 3, 7, C(FLESH))           # cavernous mouth
    m.box(-6, 17, 4, 13, 1, 7, C(ICHD))
    for fx in range(-6, 7, 2):
        m.set(fx, 19, 4, C('bone')); m.set(fx, 19, 10, C('bone'))   # tusks up/down
    m.box(-8, 15, 11, 17, 2, 2, card)              # brow ridge over the maw
    m.box(-7, 16, 6, 3, 2, 4, C('bone')); m.box(5, 16, 6, 3, 2, 4, C('bone'))  # side pincers
    m.set(-4, 14, 15, C(ICH)); m.set(4, 14, 15, C(ICH))            # glowing eyes deep-set
    m.set(-4, 14, 15, C(ICH))
    # 8 thick pillar legs (crab), splayed wide & low
    legpos = [(11,13,1),(12,8,1),(11,3,1),(10,0,1),
              (-11,13,-1),(-12,8,-1),(-11,3,-1),(-10,0,-1)]
    for (lx, ly, sx) in legpos:
        kx = lx + sx*3
        m.line(lx-sx*2, ly, 8, kx, ly, 11, C(CH), r=1)   # femur up-out
        m.line(kx, ly, 11, lx+sx*2, ly, 0, C(CH), r=1)   # tibia down
        m.box(lx+sx*2-1, ly-1, 0, 3, 3, 2, card)          # foot
        m.set(lx+sx*3, ly, 0, C('bone'))                  # claw tip
    return m


# ============================================================ RIGGED PARTS (animation)
def skitter_parts():
    ch, chd, chl = C(CH), C(CHD), C(CHL)
    body = Vox()
    body.sphere(0, 3, 5, 3, ch, squash=1.2); body.sphere(0, 4, 7, 2, chl)
    body.sphere(0, 7, 4, 2, ch)
    head = Vox()
    head.sphere(0, 10, 3, 2, ch)
    head.box(-1, 11, 2, 3, 1, 1, C(FLESH))
    head.set(-1, 13, 2, C(BONE)); head.set(1, 13, 2, C(BONE)); head.set(0, 13, 3, C(BONE))
    head.set(-1, 10, 5, C(ICH)); head.set(1, 10, 5, C(ICH))
    legs = []
    for sy in (0, 1, 2):
        yy = 4 + sy*2
        R = Vox(); _leg_seg(R, 2, yy, 4, 4, yy+(sy-1), 3, 5, yy+(sy-1)*2, CHD)
        legs.append((R, (2, yy, 4), 'z'))
        L = Vox(); _leg_seg(L, -2, yy, 4, -4, yy+(sy-1), 3, -5, yy+(sy-1)*2, CHD)
        legs.append((L, (-2, yy, 4), 'z'))
    return {'body': body, 'head': (head, (0, 9, 4), 'x'), 'legs': legs}


def spitter_parts():
    """body (toad + mouth + legs), mortar (back chamber that kicks/pulses),
    and the launcher muzzle position for spawning acid globs."""
    ch, chd, chl = C(CH), C(CHD), C(CHL)
    ich, ichd = C(ICH), C(ICHD)
    body = Vox()
    body.sphere(0, 6, 3, 4, ch, squash=0.7)
    body.box(-4, 3, 0, 9, 8, 3, ch)
    body.box(-4, 10, 1, 9, 2, 4, C(FLESH)); body.box(-4, 11, 1, 9, 1, 4, ichd)
    for fx in (-4, -2, 0, 2, 4):
        body.set(fx, 12, 1, C(BONE)); body.set(fx, 12, 4, C(BONE))
    body.sphere(-3, 9, 5, 1, chl); body.sphere(3, 9, 5, 1, chl)
    body.set(-3, 9, 6, ich); body.set(3, 9, 6, ich)
    for (lx, ly, sx) in [(4, 7, 1), (-4, 7, -1), (4, 2, 1), (-4, 2, -1)]:
        body.box(lx, ly, 0, 2, 2, 3, chd); body.set(lx+sx, ly, 0, C(BONE))
    mortar = Vox()
    mortar.sphere(0, 3, 8, 5, ch, squash=1.25)
    mortar.sphere(0, 3, 9, 4, ichd)
    mortar.box(-2, 1, 12, 5, 5, 3, chd); mortar.box(-2, 1, 12, 5, 1, 3, ch)
    mortar.box(-1, 2, 14, 3, 3, 1, ich); mortar.box(-1, 2, 15, 3, 3, 1, ichd)
    mortar.sphere(-4, 4, 6, 2, ichd); mortar.sphere(4, 4, 6, 2, ichd)
    return {'body': body, 'mortar': (mortar, (0, 3, 6), 'x'), 'muzzle': (0, 3, 16)}


def _split(full, *movable):
    """Return the static body = full model minus all movable-part voxels."""
    mv = set()
    for p in movable:
        mv |= set(p.v)
    body = Vox(); body.v = {k: c for k, c in full.v.items() if k not in mv}
    return body

def bruiser_parts():
    ch, car, card = C(CH), C(CAR), C(CARD)
    legs = []
    for (lx, ly, sx) in [(5, 8, 1), (-5, 8, -1), (5, 2, 1), (-5, 2, -1)]:
        L = Vox(); L.box(lx, ly, 0, 3, 3, 5, ch); L.box(lx, ly, 0, 3, 3, 1, card)
        L.set(lx+sx, ly+1, 0, C(BONE))
        legs.append((L, (lx+1, ly+1, 5), 'x'))
    body = _split(bruiser(), *[l for l, p, a in legs])
    return {'body': body, 'legs': legs, 'pivot': (0, 5, 2)}

def shrieker_parts():
    ch, chd, chl = C(CH), C(CHD), C(CHL)
    wings = []
    for sx in (+1, -1):
        W = Vox()
        W.line(sx*2, 4, 12, sx*12, 6, 18, chl)
        W.line(sx*2, 3, 9, sx*11, 2, 8, chd)
        for i in range(2, 12):
            x = sx*i; zt = 9 + (i*9)//12; zb = 8 + (i*2)//12
            for z in range(zb, zt+1):
                if (x, 4, z) not in W.v:
                    W.set(x, 4, z, chl if (i % 3) else chd)
        W.set(sx*12, 6, 19, C(BONE)); W.set(sx*9, 2, 7, C(BONE))
        wings.append((W, (sx*2, 4, 11), 'y'))
    body = _split(shrieker(), *[w for w, p, a in wings])
    return {'body': body, 'wings': wings}

def burrower_parts():
    ch, chd = C(CH), C(CHD)
    mound = Vox()
    mound.box(-5, 0, 0, 11, 7, 2, C('dirt_dk')); mound.box(-4, 1, 0, 9, 5, 1, C('dirt'))
    mound.box(-3, 2, 0, 7, 3, 1, C('dirt_dk'))            # churned rim around the hole
    # body segments as UNIT spheres at origin (head->tail); anim places them on an arc
    radii = [3, 3, 3, 3, 2, 2]
    seg_parts = []
    for i, r in enumerate(radii):
        S = Vox(); S.sphere(0, 0, 0, r, ch if i % 2 else chd)
        S.box(-1, 0, r-1, 3, 1, 1, C(BONE))              # dorsal plate (+z)
        S.set(r, 0, 0, chd); S.set(-r, 0, 0, chd)        # flank shade
        seg_parts.append((S, r))
    head = Vox()
    head.sphere(0, 0, 0, 3, ch)
    head.box(-2, 1, -1, 5, 3, 3, C(FLESH))               # snout points +Y (travel dir)
    for (ax, az) in [(-2, -1), (2, -1), (-2, 2), (2, 2), (0, -2), (0, 3), (-3, 0), (3, 0)]:
        head.set(ax, 3, az, C(BONE))                     # ring of teeth at the snout
    head.set(-1, 2, 1, C(ICH)); head.set(1, 2, 1, C(ICH))  # eye glow
    return {'mound': mound, 'radii': radii, 'segs': seg_parts, 'head': head}

def broodmother_parts():
    ch, chd = C(CH), C(CHD)
    legs = []
    for (lx, ly, sx) in [(6,10,1),(-6,10,-1),(6,5,1),(-6,5,-1),(5,2,1),(-5,2,-1)]:
        L = Vox(); _leg_seg(L, lx-sx, ly, 6, lx, ly, 4, lx+sx, ly, CHD)
        legs.append((L, (lx-sx, ly, 6), 'x'))
    abdomen = Vox()
    abdomen.sphere(0, 4, 9, 7, ch, squash=1.15); abdomen.sphere(0, 4, 9, 6, C(ICHD))
    for (ex, ey, ez) in [(-4,1,13),(4,1,13),(0,0,15),(-3,2,6),(3,2,6),(0,6,16),(-5,4,10),(5,4,10)]:
        abdomen.set(ex, ey, ez, C(ICH))
    abdomen.box(-2, 1, 3, 5, 3, 2, C(FLESH)); abdomen.box(-2, 1, 3, 5, 1, 2, C(ICH))
    body = _split(broodmother(), *[l for l, p, a in legs], abdomen)
    return {'body': body, 'abdomen': abdomen, 'legs': legs, 'birth': (0, 1, 2)}

def bigone_parts():
    ch, car, card = C(CH), C(CAR), C(CARD)
    legs = []
    legpos = [(11,13,1),(12,8,1),(11,3,1),(10,0,1),(-11,13,-1),(-12,8,-1),(-11,3,-1),(-10,0,-1)]
    for (lx, ly, sx) in legpos:
        L = Vox(); kx = lx + sx*3
        L.line(lx-sx*2, ly, 8, kx, ly, 11, C(CH), r=1)
        L.line(kx, ly, 11, lx+sx*2, ly, 0, C(CH), r=1)
        L.box(lx+sx*2-1, ly-1, 0, 3, 3, 2, card); L.set(lx+sx*3, ly, 0, C('bone'))
        legs.append((L, (lx-sx*2, ly, 9), 'x'))
    body = _split(bigone(), *[l for l, p, a in legs])
    return {'body': body, 'legs': legs, 'pivot': (0, 8, 6)}
