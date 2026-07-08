"""Drone animation sets — spinning rotors (redrawn per frame) + hover/fly/deploy."""
import math
from anim import trans, rot, merge
from voxel import Vox
from palette import C
import asset_world as W

LT, IR = C('steel_lt'), C('iron_dk')


def _strip_z(vox, zset):
    b = Vox(); b.v = {k: c for k, c in vox.v.items() if k[2] not in zset}
    return b

def _blades(cx, cy, cz, a, r=4, col=LT):
    d = Vox()
    for rr in range(-r, r+1):
        d.set(round(cx+rr*math.cos(a)), round(cy+rr*math.sin(a)), cz, col)
        d.set(round(cx+rr*math.cos(a+1.5708)), round(cy+rr*math.sin(a+1.5708)), cz, col)
    d.set(cx, cy, cz, IR)
    return d

_UTIL = W.drone_utility(); _AMMO = W.drone_ammo()
_UTIL_B = _UTIL                                        # rotor is separate; nothing to strip
_AMMO_B = _strip_z(_AMMO, {11})
_UTIL_ROT_C = (0, 0, 7)                                # single top rotor center
_AMMO_ROT = [(-6, -6, 11), (6, -6, 11), (-6, 6, 11), (6, 6, 11)]


def _hash_rotor(cx, cy, cz, a, r=6, g=2, col=LT):
    """Single main rotor as a spinning tic-tac-toe (#) grid: 2 bars each way."""
    d = Vox(); ca, sa = math.cos(a), math.sin(a)
    def put(lx, lz):
        d.set(round(cx + lx*ca - lz*sa), round(cy + lx*sa + lz*ca), cz, col)
    for u in range(-r, r+1):
        put(u, g); put(u, -g)
        put(g, u); put(-g, u)
    d.set(cx, cy, cz, IR)
    return d

def _spun(base, rotors, a):
    m = merge(base)
    for (cx, cy, cz) in rotors:
        m = merge(m, _blades(cx, cy, cz, a))
    return m

def _spun_heli(a):
    cx, cy, cz = _UTIL_ROT_C
    return merge(_UTIL_B, _hash_rotor(cx, cy, cz, a))

def util_hover(t):
    a = t*8*math.pi; bob = round(1.2*math.sin(t*2*math.pi))
    return trans(_spun_heli(a), 0, 0, bob)

def util_fly(t):
    a = t*8*math.pi; bob = round(0.8*math.sin(t*4*math.pi))
    return trans(rot(_spun_heli(a), (0, 0, 3), 'x', 16), 0, 0, bob)

def util_scan(t):
    a = t*8*math.pi; yaw = 32*math.sin(t*2*math.pi)
    return rot(_spun_heli(a), (0, 0, 3), 'z', yaw)

def ammo_hover(t):
    a = t*8*math.pi; bob = round(1.0*math.sin(t*2*math.pi))
    return trans(_spun(_AMMO_B, _AMMO_ROT, a), 0, 0, bob)

def ammo_fly(t):
    a = t*8*math.pi; bob = round(0.8*math.sin(t*4*math.pi))
    return trans(rot(_spun(_AMMO_B, _AMMO_ROT, a), (0, 0, 6), 'x', 14), 0, 0, bob)

def ammo_drop(t):
    a = t*8*math.pi
    crate = Vox(); crate.v = {k: c for k, c in _AMMO_B.v.items() if k[2] < 5}
    upper = Vox(); upper.v = {k: c for k, c in _AMMO_B.v.items() if k[2] >= 5}
    m = _spun(upper, _AMMO_ROT, a)
    drop = round(t*11)
    m = merge(m, trans(crate, 0, 0, -drop))
    for zz in range(5-drop, 5):                       # tether line
        m.v[(0, 0, zz)] = IR
    if t > 0.3:                                        # parachute canopy blooms
        rr = int((t-0.3)*9); cz = 5 - drop + 8
        for ang in range(0, 360, 40):
            m.v[(round(rr*math.cos(math.radians(ang))), round(rr*math.sin(math.radians(ang))), cz)] = C('cloth_tan')
        m.v[(0, 0, cz)] = C('flag_red')
    return m

DRONES = {
    'drone_utility': {'hover': util_hover, 'fly': util_fly, 'scan': util_scan},
    'drone_ammo': {'hover': ammo_hover, 'fly': ammo_fly, 'drop': ammo_drop},
}
