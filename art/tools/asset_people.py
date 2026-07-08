"""Homestead people — voxel farmers/pilots. Small humanoids, front=+Y (face).
Parametric so pilot/spouse/kid/neighbor are palette+prop variants of one base."""
from voxel import Vox
from palette import C


def human(skin='skin', hair='hair_brn', shirt='denim', pants='denim_dk',
          boots='boot', hat=None, scale='adult', hair_style='short'):
    m = Vox()
    sk, sd = C(skin), C(skin + '_dk') if (skin + '_dk') in _ok else C(skin)
    hr = C(hair)
    sh = C(shirt); shd = C(shirt + '_dk') if (shirt + '_dk') in _ok else C(shirt)
    pa = C(pants); bo = C(boots)
    kid = scale == 'kid'
    H = 0  # z offsets shrink for kid handled by building shorter segments
    # ---- legs
    leg_h = 4 if kid else 6
    m.box(-2, 1, 0, 2, 3, 1, bo)          # left boot
    m.box(1, 1, 0, 2, 3, 1, bo)           # right boot
    m.box(-2, 1, 1, 2, 2, leg_h-1, pa)    # left leg
    m.box(1, 1, 1, 2, 2, leg_h-1, pa)     # right leg
    z = leg_h
    # ---- torso
    tor_h = 3 if kid else 4
    tw = 5 if not kid else 4
    x0 = -tw//2
    m.box(x0, 1, z, tw, 3, tor_h, sh)
    m.box(x0, 1, z, tw, 1, tor_h, shd)    # back darker (it's -Y? front is +Y=y+) -> keep as shade
    m.box(x0, 0, z+tor_h-1, tw, 1, 1, shd)  # collar hint
    # belt
    m.box(x0, 1, z, tw, 3, 1, C('boot'))
    # ---- arms (hang at sides)
    arm_h = tor_h + 1
    m.box(x0-2, 1, z-1, 2, 2, arm_h, sh)  # left sleeve
    m.box(x0+tw, 1, z-1, 2, 2, arm_h, sh) # right sleeve
    m.box(x0-2, 1, z-1, 2, 2, 1, sk)      # left hand
    m.box(x0+tw, 1, z-1, 2, 2, 1, sk)     # right hand
    z += tor_h
    # ---- neck + head
    m.box(-1, 1, z, 2, 2, 1, sk)          # neck
    z += 1
    hs = 3
    m.box(-1, 1, z, 3, 3, hs, sk)         # head
    # face: eyes
    m.set(-1, 4, z+1, C('black')); m.set(1, 4, z+1, C('black'))
    # hair
    if hair_style == 'short':
        m.box(-1, 1, z+hs-1, 3, 3, 1, hr)     # top
        m.box(-1, 0, z+1, 3, 1, 2, hr)        # back... front is +Y so hair back at y=0
    elif hair_style == 'long':
        m.box(-1, 0, z+hs-1, 3, 4, 1, hr)
        m.box(-1, 0, z-1, 3, 1, hs+1, hr)     # long back hair
    elif hair_style == 'bald':
        pass
    # hat
    if hat == 'straw':
        m.box(-2, 0, z+hs, 5, 5, 1, C('hay'))     # wide brim
        m.box(-1, 1, z+hs, 3, 3, 2, C('hay_dk'))  # crown
    elif hat == 'cap':
        m.box(-1, 1, z+hs, 3, 3, 1, C(hair if False else 'cloth_red'))
        m.box(-1, 3, z+hs, 3, 2, 1, C('cloth_red'))  # bill fwd
    elif hat == 'helmet':
        m.box(-2, 0, z+hs-1, 5, 4, 2, C('cat_yellow'))
        m.box(-1, 3, z, 3, 1, 2, C('glass'))         # visor
    return m


# palette membership guard (some colors have no _dk variant)
from palette import IX as _ok  # noqa: E402


def pilot():      return human('skin', 'hair_brn', 'cloth_red', 'denim_dk', hat='helmet')
def spouse():     return human('skin2', 'hair_blond', 'cloth_grn', 'denim', hair_style='long')
def kid():        return human('skin', 'hair_brn', 'cloth_tan', 'denim', scale='kid', hair_style='short')
def neighbor():   return human('skin2', 'hair_gray', 'denim', 'wood_dk', hat='straw')
def farmer_wife(): return human('skin', 'hair_brn', 'cloth_red', 'cloth_tan', hair_style='long', hat='straw')


def _split_p(full, *movable):
    mv = set()
    for p in movable:
        mv |= set(p.v)
    torso = Vox(); torso.v = {k: c for k, c in full.v.items() if k not in mv}
    return torso


def human_parts(**kw):
    """Split a human into torso(+head) and 4 swinging limbs with hip/shoulder pivots."""
    full = human(**kw)
    kid = kw.get('scale', 'adult') == 'kid'
    sh = C(kw.get('shirt', 'denim')); pa = C(kw.get('pants', 'denim_dk'))
    bo = C(kw.get('boots', 'boot')); sk = C(kw.get('skin', 'skin'))
    leg_h = 4 if kid else 6
    tor_h = 3 if kid else 4
    tw = 5 if not kid else 4
    x0 = -tw//2
    z = leg_h
    arm_h = tor_h + 1
    legL = Vox(); legL.box(-2, 1, 0, 2, 3, 1, bo); legL.box(-2, 1, 1, 2, 2, leg_h-1, pa)
    legR = Vox(); legR.box(1, 1, 0, 2, 3, 1, bo); legR.box(1, 1, 1, 2, 2, leg_h-1, pa)
    armL = Vox(); armL.box(x0-2, 1, z-1, 2, 2, arm_h, sh); armL.box(x0-2, 1, z-1, 2, 2, 1, sk)
    armR = Vox(); armR.box(x0+tw, 1, z-1, 2, 2, arm_h, sh); armR.box(x0+tw, 1, z-1, 2, 2, 1, sk)
    torso = _split_p(full, legL, legR, armL, armR)
    sho = z - 1 + arm_h - 1
    return {'torso': torso,
            'legL': (legL, (-1, 2, leg_h), 'x'), 'legR': (legR, (2, 2, leg_h), 'x'),
            'armL': (armL, (x0-1, 2, sho), 'x'), 'armR': (armR, (x0+tw+1, 2, sho), 'x')}


def cattle_parts():
    from asset_farm import cattle as _cattle
    full = _cattle()
    w, br = C('cow_white'), C('boot')
    legs = []
    for (lx, ly) in [(-3, 1), (2, 1), (-3, 7), (2, 7)]:
        L = Vox(); L.box(lx, ly, 0, 2, 2, 3, w); L.box(lx, ly, 0, 2, 2, 1, br)
        legs.append((L, (lx, ly, 3), 'x'))
    head = Vox()
    head.box(-2, 9, 4, 4, 3, 4, w); head.box(-2, 11, 4, 4, 1, 2, C('cow_nose'))
    head.set(-2, 11, 5, C('black')); head.set(1, 11, 5, C('black'))
    head.set(-2, 9, 8, C('black')); head.set(1, 9, 8, C('black'))
    head.box(-2, 9, 8, 1, 1, 1, w); head.box(1, 9, 8, 1, 1, 1, w)
    head.set(-3, 9, 8, C('wood_dk')); head.set(2, 9, 8, C('wood_dk'))
    body = _split_p(full, *[l for l, p, a in legs], head)
    return {'body': body, 'legs': legs, 'head': (head, (0, 9, 5), 'x')}
