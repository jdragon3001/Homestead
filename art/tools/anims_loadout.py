"""Animate mechs with mounted weapons. Generic locomotion + per-weapon fire and
reload. A loadout is built by mech_loadout.loadout(mech, [weapons])."""
import math
from anim import rot, trans, merge as amerge, bounce, ease
from voxel import Vox
from palette import C
import mech_loadout as L

LAMP, FIRE, SMOKE = C('lamp'), C('fire'), C('smoke')
LASER, LASER_LT = C('laser'), C('laser_lt')
BEAM, BEAM_LT = C('beam'), C('beam_lt')
PLASMA, PLASMA_DK = C('plasma'), C('plasma_dk')
SHIELD, SHIELD_LT = C('shield'), C('shield_lt')
REDL = C('lamp_red')

BALLISTIC = {'machinegun', 'grenade', 'rocketpod', 'flak', 'railgun', 'missilerack', 'mortar'}
ENERGY = {'laser', 'beamcannon', 'plasma', 'shield', 'tesla'}


# ---- part helpers -------------------------------------------------
def _legs(ld):
    return [ld['legR'][0], ld['legL'][0]] if ld['biped'] else [l for l, p, a in ld['legs']]

def _walk_legs(ld, sw):
    if ld['biped']:
        return [rot(ld['legR'][0], ld['legR'][1], 'x', sw), rot(ld['legL'][0], ld['legL'][1], 'x', -sw)]
    return [rot(l, p, 'x', sw if i in (0, 3) else -sw) for i, (l, p, a) in enumerate(ld['legs'])]

def _slot_posed(s, ang=0.0, dpos=(0, 0, 0)):
    a, w = s['arm'], s['wvox']
    if ang:
        a = rot(a, s['pivot'], 'x', ang); w = rot(w, s['pivot'], 'x', ang)
    if any(dpos):
        a = trans(a, *dpos); w = trans(w, *dpos)
    return amerge(a, w)

def _base(ld, torso_dpos=(0, 0, 0), legs=None, arm_angs=None, top_dz=0):
    dp = torso_dpos
    parts = [trans(ld['torso'], *dp)] + [trans(f, *dp) for f in ld['fixed']]
    if ld.get('top'):                                    # top weapon rides the torso
        parts.append(trans(ld['top']['wvox'], dp[0], dp[1], dp[2] + top_dz))
    parts += legs if legs is not None else _legs(ld)
    for i, s in enumerate(ld['slots']):
        ang = arm_angs[i] if arm_angs else 0.0
        parts.append(_slot_posed(s, ang, dp))
    return amerge(*parts)


# ---- FX -----------------------------------------------------------
def _flash(m, muz, big=False):
    mx, my, mz = muz
    pts = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1)]
    if big:
        pts += [(2, 0), (-2, 0), (0, 2), (1, -1), (-1, 1)]
    for dx, dz in pts:
        m.v[(mx+dx, my+1, mz+dz)] = LAMP
        m.v[(mx+dx, my+2, mz+dz)] = FIRE

def _beam(m, muz, length, col, thick=1, cend=None):
    mx, my, mz = muz
    for i in range(length):
        m.v[(mx, my+1+i, mz)] = col
        if thick > 0 and i % 2 == 0:
            m.v[(mx, my+1+i, mz+1)] = col; m.v[(mx, my+1+i, mz-1)] = col
            if thick > 1:
                m.v[(mx+1, my+1+i, mz)] = col; m.v[(mx-1, my+1+i, mz)] = col
    if cend:
        ex, ey = mx, my+length
        for dx, dz in [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (2, 0), (-2, 0), (0, 2), (0, -2)]:
            m.v[(ex+dx, ey, mz+dz)] = cend

def _arc_glob(m, muz, t2, col, cold, rng=18, up=9):
    mx, my, mz = muz
    y = my + t2*rng
    z = mz + round(up*math.sin(t2*math.pi)) - round(t2*3)
    for dx, dy, dz in [(0, 0, 0), (1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, 0, 1), (0, -1, 0), (0, 0, -1)]:
        m.v[(round(mx+dx), round(y+dy), round(max(0, z+dz)))] = col if (dx+dy+dz) % 2 == 0 else cold


# ---- locomotion (weapon-agnostic) ---------------------------------
def idle(ld):
    def f(t):
        bob = round(1.5*bounce(t)); sway = 3*math.sin(t*2*math.pi)
        return _base(ld, torso_dpos=(0, 0, bob), arm_angs=[sway*0.25]*len(ld['slots']))
    return f

def walk(ld):
    def f(t):
        sw = 16*math.sin(t*2*math.pi); bob = round(2*bounce(t*2))
        return _base(ld, torso_dpos=(0, 0, bob), legs=_walk_legs(ld, sw),
                     arm_angs=[-sw*0.4]*len(ld['slots']))
    return f


# ---- fire (dispatch by weapon) ------------------------------------
def _fire_slot(ld, si):
    s = ld['slots'][si]; w = s['weapon']; muz = s['muzzle']

    def f(t):
        angs = [0.0]*len(ld['slots'])
        sh = 0
        if w == 'machinegun':
            angs[si] = -3*abs(math.sin(t*8*math.pi)); sh = round(1*math.sin(t*30))
            m = _base(ld, torso_dpos=(sh, 0, 0), arm_angs=angs)
            if math.sin(t*8*math.pi) > 0.2:
                _flash(m, muz)
        elif w == 'laser':
            angs[si] = -1.5; m = _base(ld, arm_angs=angs)
            _beam(m, muz, 20, LASER, thick=1)
            if t % 0.34 < 0.17:
                _beam(m, muz, 20, LASER_LT, thick=0)
            m.v[(muz[0], muz[1], muz[2])] = LASER_LT
        elif w == 'grenade':
            kick = -8 if t < 0.25 else 0; angs[si] = kick; sh = round(1*math.sin(t*20))
            m = _base(ld, torso_dpos=(sh, 0, 0), arm_angs=angs)
            if t < 0.2:
                _flash(m, muz)
            if t >= 0.15:
                _arc_glob(m, muz, (t-0.15)/0.85, FIRE, REDL, rng=20, up=10)
        elif w == 'railgun':
            if t < 0.55:                                   # charge
                angs[si] = 0; m = _base(ld, arm_angs=angs)
                g = bounce(t*6)
                if g > 0.4:
                    m.v[(muz[0], muz[1]-2, muz[2])] = BEAM_LT; m.v[(muz[0], muz[1]-4, muz[2])] = BEAM
            else:                                          # fire
                angs[si] = -6*math.sin((t-0.55)/0.45*math.pi); sh = round(2*math.sin(t*40))
                m = _base(ld, torso_dpos=(sh, 0, 0), arm_angs=angs)
                _beam(m, muz, 24, BEAM_LT, thick=0, cend=BEAM)
        elif w == 'rocketpod':
            m = _base(ld, arm_angs=angs)
            for k in range(6):                             # 6 staggered streaks
                tt = (t*1.4 - k*0.12)
                if 0 <= tt <= 1:
                    sy = muz[1] + round(tt*22); sz = muz[2] - 2 + k
                    sx = muz[0] - 4 + (k*2 % 9)
                    m.v[(sx, sy, sz)] = FIRE; m.v[(sx, max(0, sy-1), sz)] = REDL
                    m.v[(sx, max(0, sy-3), sz)] = SMOKE
            if t < 0.3:
                _flash(m, (muz[0], muz[1], muz[2]), big=True)
        elif w == 'flak':
            sh = round(1*math.sin(t*30)); m = _base(ld, torso_dpos=(sh, 0, 0), arm_angs=angs)
            if t < 0.25:
                for dx in (-2, 1):
                    _flash(m, (muz[0]+dx, muz[1], muz[2]))
            for k, (ox, oz) in enumerate([(-3, 0), (3, 0), (-3, 3), (3, 3), (0, -2)]):  # spreading flak
                tt = t*1.3
                if tt <= 1:
                    m.v[(muz[0]+round(ox*tt), muz[1]+round(tt*16), muz[2]+round(oz*tt))] = FIRE
        elif w == 'plasma':
            angs[si] = -5 if t < 0.3 else 0; m = _base(ld, arm_angs=angs)
            if t < 0.25:
                m.v[(muz[0], muz[1], muz[2])] = LAMP
            if t >= 0.2:
                _arc_glob(m, muz, (t-0.2)/0.8, PLASMA, PLASMA_DK, rng=18, up=11)
        elif w == 'sword':
            # big overhead-to-down swing of the weapon arm
            sw_ang = -70 + 110*ease(min(1, t*1.4)) if t < 0.7 else -70 + 110*ease(1) - 90*ease((t-0.7)/0.3)
            angs[si] = sw_ang; m = _base(ld, arm_angs=angs)
        elif w == 'shield':
            angs[si] = 6 + 3*math.sin(t*2*math.pi); m = _base(ld, arm_angs=angs)
            if bounce(t*2) > 0.4:                          # shimmer
                mx, my, mz = muz
                for dz in range(-3, 6, 2):
                    m.v[(mx-4, my, mz+dz)] = SHIELD_LT; m.v[(mx+4, my, mz+dz)] = SHIELD_LT
        else:
            m = _base(ld, arm_angs=angs)
        return m
    return f


def _thick_beam(m, muz, length, core, glow, r=3):
    """Wide energy column: filled disc cross-section along +Y, bright core."""
    mx, my, mz = muz
    for i in range(length):
        y = my + 1 + i
        for dx in range(-r, r+1):
            for dz in range(-r, r+1):
                dd = dx*dx + dz*dz
                if dd <= r*r:
                    m.v[(mx+dx, y, mz+dz)] = core if dd <= 1 else glow
    return m


def _beamcannon_fire(ld):
    """Jackknife's FIXED right beam cannon: charge -> HUGE thick exploding beam."""
    muz = (7, 32, 28)                                      # right cannon muzzle

    def f(t):
        sh = round(3*math.sin(t*36)) if t > 0.5 else 0     # heavy recoil shake
        m = _base(ld, torso_dpos=(sh, 0, 0))
        if t < 0.4:                                         # charge: growing glow ball
            g = ease(t/0.4)
            for dx in range(-2, 3):
                for dz in range(-2, 3):
                    if dx*dx + dz*dz <= round(4*g):
                        m.v[(muz[0]+dx, muz[1], muz[2]+dz)] = BEAM
            if g > 0.5:
                m.v[(muz[0], muz[1]+1, muz[2])] = BEAM_LT
        else:                                               # fat exploding beam
            k = (t-0.4)/0.6
            rr = 4 if (t*40) % 2 < 1 else 3                 # pulsing width
            _thick_beam(m, muz, 28, BEAM_LT, BEAM, r=rr)
            if k > 0.35:                                     # big explosion bloom at impact
                ex, ey = muz[0], muz[1]+28
                for dx in range(-5, 6):
                    for dz in range(-5, 6):
                        d = dx*dx + dz*dz
                        if d <= 25 and (d > 9 or (dx+dz) % 2 == 0):
                            m.v[(ex+dx, ey + (dx % 2), muz[2]+dz)] = LAMP if d <= 9 else FIRE
        return m
    return f


def fire(ld):
    return _fire_slot(ld, 0)


# ---- reload -------------------------------------------------------
def _drum(anchor):
    ax, ay, az = anchor
    d = Vox(); d.cyl(ax, ay, az, 2, 3, C('steel_dk')); d.cyl(ax, ay, az, 2, 1, C('iron_dk'))
    d.set(ax, ay, az+1, C('cat_yellow'))
    return d

def reload(ld):
    s = ld['slots'][0]; w = s['weapon']; mnt = s['mount']
    drum_at = (mnt[0], mnt[1]+2, mnt[2]-1)

    def f(t):
        if w in ENERGY:
            # heat vent / recharge: arm dips, weapon glow dims then restores + vent puffs
            dip = -6*math.sin(min(1, t*1.4)*math.pi)
            m = _base(ld, arm_angs=[dip]+[0]*(len(ld['slots'])-1))
            mx, my, mz = s['muzzle']
            if 0.2 < t < 0.7:
                for dz in (0, 2, 4):
                    m.v[(mx-3, my-4, mz+dz)] = SMOKE; m.v[(mx+3, my-4, mz+dz)] = SMOKE
            if t > 0.75:
                m.v[(mx, my, mz)] = BEAM_LT
            return m
        # ballistic: raise -> eject old drum -> new drum rises -> seat -> settle
        if t < 0.22:
            arm = -14*ease(t/0.22)
        elif t < 0.58:
            arm = -14
        elif t < 0.76:
            arm = -14 + 22*ease((t-0.58)/0.18)
        else:
            arm = 8 - 8*ease((t-0.76)/0.24)
        m = _base(ld, arm_angs=[arm]+[0]*(len(ld['slots'])-1))
        if 0.14 <= t < 0.46:
            p = (t-0.14)/0.32
            m = amerge(m, trans(_drum(drum_at), 0, round(p*2), -round(p*16)))
        if t >= 0.40:
            if t < 0.60:
                p = (t-0.40)/0.20
                m = amerge(m, trans(_drum(drum_at), 0, 0, -round((1-p)*14)))
            else:
                m = amerge(m, _drum(drum_at))
        return m
    return f


# has a magazine reload (vs energy vent) -- both produce an anim, label differs
def reload_label(weapon):
    return 'Vent' if weapon in ENERGY else 'Reload'


# ---- top-mount weapon fire/reload ---------------------------------
def _lightning(m, muz, t, reach=11, branches=3):
    mx, my, mz = muz
    for br in range(branches):
        ang = t*6.283*(br+1) + br*2.1; x, y, z = mx, my, mz
        for step in range(reach):
            x += round(math.cos(ang + step*0.9))
            z += 1
            y += round(0.6*math.sin(ang*2 + step))
            m.v[(x, y, z)] = BEAM_LT if step % 2 else BEAM

def fire_top(ld):
    tw = ld['top']; w = tw['weapon']; muz = tw['muzzle']

    def f(t):
        sh = 0; tdz = 0
        if w == 'missilerack':
            sh = round(1*math.sin(t*24)) if t < 0.4 else 0
            m = _base(ld, torso_dpos=(sh, 0, 0))
            for k in range(4):                              # 4 missiles launch staggered
                tt = t*1.5 - k*0.14
                if 0 <= tt <= 1:
                    sx = muz[0] - 3 + (k % 2)*4; sy = muz[1] + round(tt*20); sz = muz[2] + round(tt*10)
                    m.v[(sx, sy, sz)] = FIRE; m.v[(sx, max(0, sy-1), sz-1)] = REDL
                    m.v[(sx, max(0, sy-3), max(0, sz-2))] = SMOKE
            if t < 0.25:
                _flash(m, muz, big=True)
        elif w == 'mortar':
            tdz = round(-1.5*math.sin(min(1, t*3)*math.pi))  # tube recoil down
            m = _base(ld, top_dz=tdz)
            if t < 0.2:
                _flash(m, muz)
            if t >= 0.12:                                    # shell lobs high then forward
                t2 = (t-0.12)/0.88
                sy = muz[1] + round(t2*16); sz = muz[2] + round(18*math.sin(t2*math.pi))
                for dx, dz in [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)]:
                    m.v[(muz[0]+dx, sy, max(0, sz+dz))] = FIRE if (dx+dz) % 2 else REDL
        elif w == 'tesla':
            m = _base(ld)
            m.v[(muz[0], muz[1], muz[2])] = BEAM_LT           # electrode hot
            _lightning(m, muz, t)
            if (t*20) % 2 < 1:
                m.v[(muz[0], muz[1], muz[2]+1)] = LAMP
        elif w == 'rocketpod':                               # top salvo forward
            m = _base(ld)
            for k in range(8):
                tt = t*1.5 - k*0.09
                if 0 <= tt <= 1:
                    sx = muz[0] - 5 + (k % 6)*2; sy = muz[1] + round(tt*24); sz = muz[2] - 1 + (k // 6)*3
                    m.v[(sx, sy, sz)] = FIRE; m.v[(sx, max(0, sy-2), sz)] = SMOKE
            if t < 0.3:
                _flash(m, muz, big=True)
        else:
            m = _base(ld)
        return m
    return f

def reload_top(ld):
    tw = ld['top']; w = tw['weapon']; muz = tw['muzzle']; vent = (w == 'tesla')

    def f(t):
        dip = round(-2*math.sin(min(1, t*1.3)*math.pi))       # weapon dips during reload
        m = _base(ld, top_dz=dip)
        mx, my, mz = muz
        if vent:                                              # tesla: coil vent + recharge
            if 0.2 < t < 0.7:
                for dz in (0, 2, 4):
                    m.v[(mx-3, my, mz-dz)] = SMOKE; m.v[(mx+3, my, mz-dz)] = SMOKE
            if t > 0.7:
                m.v[(mx, my, mz)] = BEAM_LT
        else:                                                 # ballistic: rounds blink out then reseat
            loaded = t < 0.25 or t > 0.7
            col = REDL if loaded else SMOKE
            if w == 'mortar':
                if 0.3 < t < 0.7:                             # a fresh shell drops into the bore
                    m.v[(mx, my, mz + round((0.7-t)/0.4*8))] = FIRE
                else:
                    m.v[(mx, my, mz)] = col
            else:                                             # missilerack / rocketpod: warhead tips reseat
                for dx in (-3, 1) if w == 'missilerack' else range(-5, 6, 2):
                    m.v[(mx+dx, my, mz)] = col
        return m
    return f
