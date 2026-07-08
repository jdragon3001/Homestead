"""Cattle animation set."""
import math
from anim import rot, trans, merge, bounce, ease
from asset_people import cattle_parts

_C = cattle_parts()

def _legs(sw):
    out = []
    for i, (l, p, a) in enumerate(_C['legs']):
        d = 0 if i in (0, 3) else 1                  # diagonal pairs
        out.append(rot(l, p, 'x', sw if d == 0 else -sw))
    return out

def graze(t):
    down = 30 + 10*bounce(t*2); bob = round(0.5*bounce(t))
    head = rot(_C['head'][0], _C['head'][1], 'x', down)
    return merge(trans(_C['body'], 0, 0, bob), head, *[l for l, p, a in _C['legs']])

def walk(t):
    sw = 14*math.sin(t*2*math.pi); bob = round(1*bounce(t*2))
    return merge(trans(_C['body'], 0, 0, bob), trans(_C['head'][0], 0, 0, bob), *_legs(sw))

def panic(t):
    sw = 26*math.sin(t*4*math.pi); bob = round(1.5*bounce(t*4))
    head = rot(_C['head'][0], _C['head'][1], 'x', -15)   # head up, alarmed
    return merge(trans(_C['body'], 0, 0, bob), trans(head, 0, 0, bob), *_legs(sw))

def die(t):
    tip = 80*ease(min(1, t*1.3)); dz = round(-3*ease(min(1, t*1.5))); cen = (0, 4, 0)
    body = rot(trans(_C['body'], 0, 0, dz), cen, 'y', tip)
    head = rot(trans(_C['head'][0], 0, 0, dz), cen, 'y', tip)
    legs = [rot(l, cen, 'y', tip) for l, p, a in _C['legs']]
    return merge(body, head, *legs)

CATTLE = {'cattle': {'graze': graze, 'walk': walk, 'panic': panic, 'die': die}}
