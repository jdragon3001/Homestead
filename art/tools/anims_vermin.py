"""Vermin animation sets. Each anim function takes t in [0,1) and returns a
posed merged Vox. Reuses the rigid-part rig in anim.py."""
import math
from anim import rot, trans, merge, bounce
from voxel import Vox
from palette import C
import asset_vermin as V

ICH, ICHD, LAMP = C('ichor'), C('ichor_dk'), C('lamp')


# =============================================================== SKITTER
_SK = V.skitter_parts()

def _sk_legs(sweep_a, sweep_b, lift_a, lift_b):
    out = []
    for i, (leg, piv, ax) in enumerate(_SK['legs']):
        a = (i in (0, 3, 4))                       # tripod group A
        sw = sweep_a if a else sweep_b
        lf = lift_a if a else lift_b
        L = rot(leg, piv, 'z', sw)
        if lf: L = trans(L, 0, 0, lf)
        out.append(L)
    return out

def sk_idle(t):
    bob = round(1.2 * bounce(t))
    head = rot(_SK['head'][0], _SK['head'][1], 'x', 3*math.sin(t*2*math.pi))
    legs = [l for l, p, a in _SK['legs']]
    return merge(trans(_SK['body'], 0, 0, bob), trans(head, 0, 0, bob), *legs)

def sk_run(t):
    ph = math.sin(t*2*math.pi)
    swA, swB = 20*ph, -20*ph
    liftA = 2 if ph > 0 else 0
    liftB = 2 if ph < 0 else 0
    bob = round(1.5*bounce(t*2))
    tilt = 4                                      # forward scuttle lean
    body = rot(_SK['body'], (0, 5, 4), 'x', tilt)
    head = rot(_SK['head'][0], _SK['head'][1], 'x', tilt)
    return merge(trans(body, 0, 0, bob), trans(head, 0, 0, bob),
                 *_sk_legs(swA, swB, liftA, liftB))

def sk_leap(t):
    # crouch -> spring up+fwd -> bite -> land
    if t < 0.25:
        k = t/0.25; dz = round(-2*k); dy = 0; bite = 0; legsw = -10*k
    elif t < 0.55:
        k = (t-0.25)/0.30; dz = round(10*math.sin(k*math.pi)); dy = round(8*k); bite = 0; legsw = 25
    else:
        k = (t-0.55)/0.45; dz = 0; dy = 8; bite = round(30*math.sin(min(1,k*2)*math.pi)); legsw = -8
    body = trans(_SK['body'], 0, dy, dz)
    head = trans(rot(_SK['head'][0], _SK['head'][1], 'x', -bite), 0, dy, dz)
    legs = [trans(rot(l, p, 'z', legsw if i % 2 else -legsw), 0, dy, dz)
            for i, (l, p, a) in enumerate(_SK['legs'])]
    return merge(body, head, *legs)

def sk_hurt(t):
    dy = round(-3*math.sin(min(1, t*2)*math.pi))     # jolt back
    sh = round(1.5*math.sin(t*34))
    legs = [trans(rot(l, p, 'z', 12 if i % 2 else -12), 0, 0, 0) for i, (l, p, a) in enumerate(_SK['legs'])]
    return merge(trans(_SK['body'], sh, dy, 0), trans(_SK['head'][0], sh, dy, 0), *legs)

def sk_death(t):
    # roll over: body drops & tips, legs curl up
    dz = round(-3*min(1, t*1.5))
    tip = 70*min(1, t*1.3)
    body = rot(trans(_SK['body'], 0, 0, dz), (0, 5, 1), 'y', tip)
    legs = [rot(rot(l, p, 'z', 30 if i % 2 else -30), (0, 5, 1), 'y', tip) for i, (l, p, a) in enumerate(_SK['legs'])]
    head = rot(trans(_SK['head'][0], 0, 0, dz), (0, 5, 1), 'y', tip)
    return merge(body, head, *legs)


# =============================================================== SPITTER
_SP = V.spitter_parts()
_MUZ = _SP['muzzle']

def _acid_glob(base, t2):
    """A lobbed acid glob arcing forward (+y) and up-then-down from the muzzle."""
    mx, my, mz = _MUZ
    y = my + t2*20
    z = mz + round(9*math.sin(t2*math.pi)) - round(t2*4)
    for dx, dy, dz in [(0,0,0),(1,0,0),(-1,0,0),(0,1,0),(0,0,1),(0,-1,0),(0,0,-1)]:
        base.v[(round(mx+dx), round(y+dy), round(z+dz))] = ICH if (dx+dy+dz) % 2 == 0 else ICHD

def sp_idle(t):
    bob = round(1.0*bounce(t))
    m = merge(trans(_SP['body'], 0, 0, bob), trans(_SP['mortar'][0], 0, 0, bob))
    # acid glow pulse at the muzzle
    if bounce(t) > 0.5:
        m.v[(0, 3, 17)] = LAMP; m.v[(0, 3, 16)] = ICH
    return m

def sp_waddle(t):
    rockx = round(2*math.sin(t*2*math.pi))
    roll = 6*math.sin(t*2*math.pi)
    bob = round(1.0*bounce(t*2))
    body = rot(trans(_SP['body'], rockx, 0, bob), (0, 5, 0), 'y', roll)
    mortar = rot(trans(_SP['mortar'][0], rockx, 0, bob), (0, 5, 0), 'y', roll)
    return merge(body, mortar)

def sp_spit(t):
    # charge -> kick(recoil) -> glob in flight -> recover
    if t < 0.35:                              # charge: crouch, glow builds
        k = t/0.35; dz = round(-2*k); kick = 0; charge = k
    elif t < 0.5:                             # kick: mortar jerks back+up
        k = (t-0.35)/0.15; dz = round(3*math.sin(k*math.pi)); kick = 2*math.sin(k*math.pi); charge = 1
    else:
        k = (t-0.5)/0.5; dz = round(-1*(1-k)); kick = 0; charge = 0
    mortar = rot(trans(_SP['mortar'][0], 0, round(-kick), dz+round(kick)), _SP['mortar'][1], 'x', -kick*3)
    body = trans(_SP['body'], 0, 0, dz)
    m = merge(body, mortar)
    # charging glow
    if charge > 0.4:
        m.v[(0, 3, 17)] = LAMP; m.v[(0, 3, 18)] = ICH; m.v[(-1, 2, 16)] = ICH; m.v[(1, 4, 16)] = ICH
    # glob in flight after kick
    if t >= 0.5:
        _acid_glob(m, (t-0.5)/0.5)
    return m

def sp_hurt(t):
    dy = round(-3*math.sin(min(1, t*2)*math.pi)); sh = round(1.5*math.sin(t*30))
    return merge(trans(_SP['body'], sh, dy, 0), trans(_SP['mortar'][0], sh, dy, 0))

def sp_death(t):
    dz = round(-4*min(1, t*1.4)); tip = 40*min(1, t*1.3)
    body = rot(trans(_SP['body'], 0, 0, dz), (0, 5, 0), 'x', tip)
    mortar = rot(trans(_SP['mortar'][0], 0, 0, dz), (0, 5, 0), 'x', tip)
    m = merge(body, mortar)
    if t > 0.3:                               # acid spills out
        for i in range(int((t-0.3)*10)):
            m.v[(i-4, 2, 0)] = ICHD
    return m


SETS = {
    'skitter': {'idle': sk_idle, 'run': sk_run, 'leap': sk_leap, 'hurt': sk_hurt, 'death': sk_death},
    'spitter': {'idle': sp_idle, 'waddle': sp_waddle, 'spit': sp_spit, 'hurt': sp_hurt, 'death': sp_death},
}


# =============================================================== BRUISER
from anim import ease
_BR = V.bruiser_parts()

def _br_legs(swA, swB):
    return [rot(l, p, 'x', swA if i in (0, 3) else swB) for i, (l, p, a) in enumerate(_BR['legs'])]

def br_idle(t):
    bob = round(1.2*bounce(t))
    return merge(trans(_BR['body'], 0, 0, bob), *[l for l, p, a in _BR['legs']])

def br_stomp(t):
    ph = math.sin(t*2*math.pi); sw = 16*ph
    bob = round(2*bounce(t*2)); roll = 3*math.sin(t*2*math.pi)
    body = rot(trans(_BR['body'], 0, 0, bob), (0, 5, 2), 'y', roll)
    return merge(body, *_br_legs(sw, -sw))

def br_charge(t):
    lean = 14; churn = 22*math.sin(t*2*math.pi); dy = round(1.5*math.sin(t*2*math.pi))
    body = rot(_BR['body'], (0, 5, 2), 'x', lean)
    legs = [trans(rot(l, p, 'x', churn if i in (0, 3) else -churn), 0, dy, 0) for i, (l, p, a) in enumerate(_BR['legs'])]
    return merge(trans(body, 0, dy, 0), *legs)

def br_slam(t):
    if t < 0.45:
        k = t/0.45; e = math.sin(k*math.pi/2); tilt = -20*e; fl = 26*e
    else:
        k = (t-0.45)/0.55; e = math.sin(min(1, k*1.6)*math.pi/2); tilt = -20+46*e; fl = 26-46*e
    body = rot(_BR['body'], (0, 5, 2), 'x', tilt)
    legs = [rot(l, p, 'x', fl if i in (0, 1) else -6) for i, (l, p, a) in enumerate(_BR['legs'])]
    m = merge(body, *legs)
    if t > 0.5:
        for dx in range(-6, 7, 2):
            m.v[(dx, 12, 0)] = C('dirt')
    return m

def br_hurt(t):
    dy = round(-3*math.sin(min(1, t*2)*math.pi)); sh = round(1.5*math.sin(t*32))
    return merge(trans(_BR['body'], sh, dy, 0), *[trans(l, sh, dy, 0) for l, p, a in _BR['legs']])

def br_death(t):
    tip = 80*ease(min(1, t*1.3)); dz = round(-3*ease(min(1, t*1.5)))
    body = rot(trans(_BR['body'], 0, 0, dz), (0, 5, 1), 'y', tip)
    legs = [rot(rot(l, p, 'x', 18 if i % 2 else -18), (0, 5, 1), 'y', tip) for i, (l, p, a) in enumerate(_BR['legs'])]
    return merge(body, *legs)


# =============================================================== SHRIEKER
_SH = V.shrieker_parts()

def _sh_wings(ang):
    return [rot(w, p, 'y', ang if i == 0 else -ang) for i, (w, p, a) in enumerate(_SH['wings'])]

def sh_hover(t):
    flap = 30*math.sin(t*2*math.pi); bob = round(2*math.sin(t*2*math.pi+1))
    return merge(trans(_SH['body'], 0, 0, bob), *[trans(w, 0, 0, bob) for w in _sh_wings(flap)])

def sh_fly(t):
    flap = 34*math.sin(t*4*math.pi); bob = round(1.5*math.sin(t*4*math.pi)); lean = 12
    body = rot(trans(_SH['body'], 0, 0, bob), (0, 4, 10), 'x', lean)
    wings = [trans(rot(w, p, 'y', flap if i == 0 else -flap), 0, 0, bob) for i, (w, p, a) in enumerate(_SH['wings'])]
    return merge(body, *wings)

def sh_dive(t):
    tilt = 42*ease(min(1, t*1.3)); tuck = -34; dy = round(6*ease(t))
    body = rot(_SH['body'], (0, 4, 10), 'x', tilt)
    wings = [trans(rot(w, p, 'y', tuck if i == 0 else -tuck), 0, dy, 0) for i, (w, p, a) in enumerate(_SH['wings'])]
    return merge(trans(body, 0, dy, 0), *wings)

def sh_screech(t):
    spread = 18 + 12*bounce(t); pulse = bounce(t)
    m = merge(_SH['body'], *_sh_wings(spread))
    if pulse > 0.25:                          # expanding sonic rings from the maw
        r = 2 + pulse*5
        for ang in range(0, 360, 40):
            x = round(r*math.cos(math.radians(ang))); z = round(12 + r*math.sin(math.radians(ang)))
            m.v[(x, 11 + round(pulse*4), max(0, z))] = LAMP
    return m

def sh_hurt(t):
    dz = round(-3*math.sin(min(1, t*2)*math.pi)); sh = round(1.5*math.sin(t*30))
    return merge(trans(_SH['body'], sh, 0, dz), *[trans(w, sh, 0, dz) for w in _sh_wings(-10)])

def sh_death(t):
    fall = round(-11*ease(min(1, t*1.2))); crump = -50*ease(min(1, t*1.4)); spin = 40*t
    body = rot(trans(_SH['body'], 0, 0, fall), (0, 4, 8), 'y', spin)
    wings = [rot(trans(rot(w, p, 'y', crump if i == 0 else -crump), 0, 0, fall), (0, 4, 8), 'y', spin)
             for i, (w, p, a) in enumerate(_SH['wings'])]
    return merge(body, *wings)


# =============================================================== BURROWER
_BU = V.burrower_parts()
# breach arch: worm rises out of the mound (u=0), crests, dives into ground ahead (u=pi)
_BU_H = 11.0        # arch height
_BU_YR = 7.0        # forward reach
_BU_DU = 0.42       # arc spacing between body nodes

def _bu_arch(u_head, spin=0.0, lunge=0, wob=0.0):
    """Place head + segments along the breach arch; nodes past either ground end
    are hidden (in the earth). Head leads; it pitches nose-up rising, nose-down diving."""
    parts = [_BU['mound']]
    nodes = [(_BU['head'], 3, True)] + [(S, r, False) for (S, r) in _BU['segs']]
    for j, (Vx, r, is_head) in enumerate(nodes):
        u = u_head - j*_BU_DU
        if u < 0 or u > math.pi:                      # in the earth -> hidden
            continue
        y = round(_BU_YR*(1 - math.cos(u)))           # forward 0..2*YR
        z = round(_BU_H*math.sin(u) + wob*math.sin(u*3 + j))
        vv = Vx
        if is_head:
            pitch = round(38*math.cos(u))             # nose-up rising, nose-down diving
            vv = rot(Vx, (0, 0, 0), 'x', pitch)
            if spin:
                vv = rot(vv, (0, 0, 0), 'y', spin)
        parts.append(trans(vv, 0, y + lunge, z))
    return parts

def bu_idle(t):
    # head just out of the mound, breathing sway
    u = 0.42*math.pi + 0.05*math.sin(t*2*math.pi)
    return merge(*_bu_arch(u, wob=0.8*math.sin(t*2*math.pi)))

def bu_emerge(t):
    # burst up and out of the ground, head first, cresting the arch
    u = ease(min(1, t)) * 0.62*math.pi
    parts = _bu_arch(u)
    if t < 0.4:                                        # dirt kicked up from the mound
        for dx in (-3, 0, 3):
            parts.append(trans(Vox_dirt(), dx, 0, round(3*math.sin(t*8))))
    return merge(*parts)

def bu_drill(t):
    # head churning down at the dive point, spinning, worm creeping through
    u = 0.86*math.pi + 0.08*math.sin(t*2*math.pi)
    return merge(*_bu_arch(u, spin=t*720, wob=1.0*math.sin(t*3)))

def bu_submerge(t):
    # dive back into the earth, head first and down
    u = (0.62 + 0.38*ease(min(1, t))) * math.pi
    return merge(*_bu_arch(u))

def bu_death(t):
    if t < 0.5:
        u = 0.55*math.pi + 0.06*math.sin(t*10)
        return merge(*_bu_arch(u, wob=2.2*math.sin(t*7)))
    k = (t-0.5)/0.5                                     # go limp and slump into the mound
    u = (0.55 - 0.55*ease(k))*math.pi
    return merge(*_bu_arch(u, wob=0.5*(1-k)))

def Vox_dirt():
    d = Vox(); d.set(0, 0, 0, C('dirt')); return d


# =============================================================== BROODMOTHER
_BM = V.broodmother_parts()

def bm_idle(t):
    bob = round(1.5*bounce(t)); jig = round(1*math.sin(t*4*math.pi))
    return merge(trans(_BM['body'], 0, 0, bob), trans(_BM['abdomen'], 0, 0, bob+jig), *[l for l, p, a in _BM['legs']])

def bm_waddle(t):
    roll = 8*math.sin(t*2*math.pi); bob = round(1.5*bounce(t*2)); sw = 11*math.sin(t*2*math.pi)
    body = rot(trans(_BM['body'], 0, 0, bob), (0, 4, 0), 'y', roll)
    abd = rot(trans(_BM['abdomen'], 0, 0, bob+round(math.sin(t*4*math.pi))), (0, 4, 0), 'y', roll)
    legs = [rot(l, p, 'x', sw if i % 2 else -sw) for i, (l, p, a) in enumerate(_BM['legs'])]
    return merge(body, abd, *legs)

def bm_birth(t):
    contract = round(2*bounce(t*3))
    abd = trans(_BM['abdomen'], 0, 0, -contract)
    m = merge(_BM['body'], abd, *[l for l, p, a in _BM['legs']])
    bx, by, bz = _BM['birth']
    m.v[(bx, by, bz+1)] = LAMP; m.v[(bx, by, bz)] = ICH
    if t > 0.4:                               # a fresh spawn drops out beneath the rear
        p = (t-0.4)/0.6; gy = by-round(p*4); gz = bz-round(p*2)
        for dx, dy, dz in [(0, 0, 0), (1, 0, 0), (-1, 0, 0), (0, 0, 1)]:
            m.v[(dx, gy+dy, max(0, gz+dz))] = ICH if dx == 0 else ICHD
    return m

def bm_hurt(t):
    dy = round(-2*math.sin(min(1, t*2)*math.pi)); sh = round(1.5*math.sin(t*28))
    return merge(trans(_BM['body'], sh, dy, 0), trans(_BM['abdomen'], sh, dy, 0), *[l for l, p, a in _BM['legs']])

def bm_burst(t):
    if t < 0.5:                               # swell + glow
        sw = round(2*bounce(t*4))
        m = merge(_BM['body'], trans(_BM['abdomen'], 0, 0, sw), *[l for l, p, a in _BM['legs']])
        if bounce(t*4) > 0.6:
            m.v[(0, 4, 15)] = LAMP
    else:                                     # rupture: sac voxels fly outward
        k = (t-0.5)/0.5
        m = merge(_BM['body'], *[l for l, p, a in _BM['legs']])
        for (x, y, z), c in _BM['abdomen'].v.items():
            ox = x + round(x*k*0.9); oy = y + round((y-4)*k*0.9); oz = z + round((z-9)*k*1.3 - k*2)
            m.v[(ox, oy, max(0, oz))] = c
    return m


# =============================================================== BIG ONE (boss)
_BG = V.bigone_parts()

def _bg_legs(swA, swB, liftA=0, liftB=0):
    out = []
    for i, (l, p, a) in enumerate(_BG['legs']):
        g = i in (0, 2, 5, 7)
        L = rot(l, p, 'x', swA if g else swB)
        lf = liftA if g else liftB
        if lf: L = trans(L, 0, 0, lf)
        out.append(L)
    return out

def bg_walk(t):
    ph = math.sin(t*2*math.pi); sw = 12*ph
    liftA = 2 if ph > 0 else 0; liftB = 2 if ph < 0 else 0
    bob = round(2*bounce(t*2)); roll = 3*math.sin(t*2*math.pi)
    body = rot(trans(_BG['body'], 0, 0, bob), (0, 8, 6), 'y', roll)
    return merge(body, *_bg_legs(sw, -sw, liftA, liftB))

def bg_roar(t):
    rise = ease(min(1, t*1.6)) if t < 0.62 else ease(max(0, 1-(t-0.62)/0.38))
    tilt = -18*rise; dz = round(4*rise)
    body = rot(trans(_BG['body'], 0, 0, dz), (0, 8, 3), 'x', tilt)
    legs = [rot(l, p, 'x', -12 if i in (0, 4) else 3) for i, (l, p, a) in enumerate(_BG['legs'])]
    m = merge(body, *legs)
    if rise > 0.4:                            # roar shockwave rings
        r = 2 + rise*6
        for ang in range(0, 360, 30):
            x = round(r*math.cos(math.radians(ang))); z = round(8 + r*math.sin(math.radians(ang)))
            m.v[(x, 18 + round(rise*3), max(0, z))] = LAMP
    return m

def bg_chomp(t):
    dip = math.sin(min(1, t*1.5)*math.pi); tilt = 14*dip; dy = round(3*dip)
    body = rot(trans(_BG['body'], 0, dy, 0), (0, 8, 6), 'x', tilt)
    return merge(body, *[trans(l, 0, dy, 0) for l, p, a in _BG['legs']])

def bg_brace(t):
    splay = 8 + round(2*bounce(t)); low = round(-2*ease(min(1, t*2)))
    body = trans(_BG['body'], 0, 0, low)
    legs = [rot(l, p, 'x', -splay if i in (0, 1, 4, 5) else splay) for i, (l, p, a) in enumerate(_BG['legs'])]
    return merge(body, *legs)

def bg_death(t):
    dz = round(-6*ease(min(1, t*1.3))); tip = 32*ease(min(1, t*1.3))
    body = rot(trans(_BG['body'], 0, 0, dz), (0, 8, 3), 'y', tip)
    legs = [rot(rot(l, p, 'x', 20 if i % 2 else -20), (0, 8, 3), 'y', tip) for i, (l, p, a) in enumerate(_BG['legs'])]
    return merge(body, *legs)


SETS.update({
    'bruiser': {'idle': br_idle, 'stomp': br_stomp, 'charge': br_charge, 'slam': br_slam, 'hurt': br_hurt, 'death': br_death},
    'shrieker': {'hover': sh_hover, 'fly': sh_fly, 'dive': sh_dive, 'screech': sh_screech, 'hurt': sh_hurt, 'death': sh_death},
    'burrower': {'idle': bu_idle, 'emerge': bu_emerge, 'drill': bu_drill, 'submerge': bu_submerge, 'death': bu_death},
    'broodmother': {'idle': bm_idle, 'waddle': bm_waddle, 'birth': bm_birth, 'hurt': bm_hurt, 'burst': bm_burst},
    'bigone': {'walk': bg_walk, 'roar': bg_roar, 'chomp': bg_chomp, 'brace': bg_brace, 'death': bg_death},
})
