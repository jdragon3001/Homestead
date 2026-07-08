"""Mech animation sets. One generic action vocabulary applied to each chassis's
rigged parts, so every mech animates but looks different (its own geometry).
Actions: idle, walk, fire, reload, turn, hit, death."""
import math
from anim import rot, trans, merge, bounce, ease
from voxel import Vox
from palette import C
import asset_mechs as M

LAMP, FIRE = C('lamp'), C('fire')


def _drum(anchor):
    """A detachable ammo drum/mag prop at the given anchor."""
    ax, ay, az = anchor
    d = Vox()
    d.cyl(ax, ay, az, 2, 3, C('steel_dk'))
    d.cyl(ax, ay, az, 2, 1, C('iron_dk'))
    d.set(ax, ay, az+1, C('cat_yellow'))
    return d


def _flash(m, muzzle):
    mx, my, mz = muzzle
    for dx, dz in [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (0, 2)]:
        m.v[(mx+dx, my+1, mz+dz)] = LAMP
        m.v[(mx+dx, my+2, mz+dz)] = FIRE


def make_set(P):
    biped = P['biped']

    def legs_rest():
        return [P['legR'][0], P['legL'][0]] if biped else [l for l, p, a in P['legs']]

    def walk_legs(sw):
        if biped:
            return [rot(P['legR'][0], P['legR'][1], 'x', sw), rot(P['legL'][0], P['legL'][1], 'x', -sw)]
        out = []
        for i, (l, p, a) in enumerate(P['legs']):
            out.append(rot(l, p, 'x', sw if i in (0, 3) else -sw))   # diagonal pairs
        return out

    def idle(t):
        bob = round(1.5*bounce(t)); sway = 3*math.sin(t*2*math.pi)
        torso = trans(P['torso'], 0, 0, bob)
        aG = trans(rot(P['armG'][0], P['armG'][1], 'x', sway*0.3), 0, 0, bob)
        aO = trans(rot(P['armO'][0], P['armO'][1], 'x', -sway*0.3), 0, 0, bob)
        return merge(torso, aG, aO, *legs_rest())

    def walk(t):
        sw = 16*math.sin(t*2*math.pi); bob = round(2*bounce(t*2))
        torso = trans(P['torso'], 0, 0, bob)
        aG = trans(rot(P['armG'][0], P['armG'][1], 'x', -sw*0.5), 0, 0, bob)
        aO = trans(rot(P['armO'][0], P['armO'][1], 'x', sw*0.5), 0, 0, bob)
        return merge(torso, aG, aO, *walk_legs(sw))

    def fire(t):
        kick = round(4*max(0, math.sin(t*2*math.pi))) if t < 0.5 else 0
        sh = round(1*math.sin(t*30))
        aG = trans(P['armG'][0], sh, -kick, 0)
        m = merge(trans(P['torso'], sh, 0, 0), aG, P['armO'][0], *legs_rest())
        if t < 0.4:
            _flash(m, P['muzzle'])
        return m

    def reload(t):
        # raise weapon -> eject old drum -> new drum rises -> slam weapon onto it -> settle
        if t < 0.22:
            arm = -16*ease(t/0.22)
        elif t < 0.58:
            arm = -16
        elif t < 0.76:
            arm = -16 + 24*ease((t-0.58)/0.18)
        else:
            arm = 8 - 8*ease((t-0.76)/0.24)
        aG = rot(P['armG'][0], P['armG'][1], 'x', arm)
        m = merge(P['torso'], aG, P['armO'][0], *legs_rest())
        if 0.14 <= t < 0.46:                       # old drum drops out
            p = (t-0.14)/0.32
            m = merge(m, trans(_drum(P['drum']), 0, round(p*2), -round(p*17)))
        if t >= 0.40:                              # new drum rises then locks
            if t < 0.60:
                p = (t-0.40)/0.20
                m = merge(m, trans(_drum(P['drum']), 0, 0, -round((1-p)*15)))
            else:
                m = merge(m, _drum(P['drum']))
        return m

    def turn(t):
        yaw = 55*math.sin(t*2*math.pi); cen = (0, 4, 10)   # pivot sweep (loops, tight canvas)
        parts = [rot(P['torso'], cen, 'z', yaw)]
        parts += [rot(l, cen, 'z', yaw) for l in legs_rest()]
        parts.append(rot(P['armG'][0], cen, 'z', yaw))
        parts.append(rot(P['armO'][0], cen, 'z', yaw))
        return merge(*parts)

    def hit(t):
        dy = round(-3*math.sin(min(1, t*2)*math.pi)); sh = round(1.5*math.sin(t*34))
        return merge(trans(P['torso'], sh, dy, 0), trans(P['armG'][0], sh, dy, 0),
                     trans(P['armO'][0], sh, dy, 0), *legs_rest())

    def death(t):
        tip = 80*ease(min(1, t*1.2)); dz = round(-4*ease(min(1, t*1.4))); cen = (0, 4, 2)
        parts = [rot(trans(P['torso'], 0, 0, dz), cen, 'y', tip)]
        parts += [rot(l, cen, 'y', tip) for l in legs_rest()]
        parts.append(rot(trans(P['armG'][0], 0, 0, dz), cen, 'y', tip))
        parts.append(rot(trans(P['armO'][0], 0, 0, dz), cen, 'y', tip))
        return merge(*parts)

    return {'idle': idle, 'walk': walk, 'fire': fire, 'reload': reload,
            'turn': turn, 'hit': hit, 'death': death}


MECHS = {
    'workhorse': make_set(M.workhorse_parts('rust_red')),
    'longstride': make_set(M.longstride_parts('farm_blue')),
    'widow': make_set(M.widow_parts('olive')),
    'jackknife': make_set(M.jackknife_parts('cat_yellow')),
}
