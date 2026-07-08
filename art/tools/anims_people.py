"""People animation sets — one humanoid vocabulary, palette variants per person."""
import math
from anim import rot, trans, merge, bounce, ease
import asset_people as P


def make_human(parts):
    def legs_rest():
        return [parts['legL'][0], parts['legR'][0]]
    def arms_rest():
        return [parts['armL'][0], parts['armR'][0]]

    def idle(t):
        bob = round(0.6*bounce(t)); sway = 4*math.sin(t*2*math.pi)
        aL = rot(parts['armL'][0], parts['armL'][1], 'x', sway*0.2)
        aR = rot(parts['armR'][0], parts['armR'][1], 'x', -sway*0.2)
        return merge(trans(parts['torso'], 0, 0, bob), trans(aL, 0, 0, bob), trans(aR, 0, 0, bob), *legs_rest())

    def walk(t):
        sw = 22*math.sin(t*2*math.pi); bob = round(0.8*bounce(t*2))
        lL = rot(parts['legL'][0], parts['legL'][1], 'x', sw); lR = rot(parts['legR'][0], parts['legR'][1], 'x', -sw)
        aL = rot(parts['armL'][0], parts['armL'][1], 'x', -sw); aR = rot(parts['armR'][0], parts['armR'][1], 'x', sw)
        return merge(trans(parts['torso'], 0, 0, bob), trans(aL, 0, 0, bob), trans(aR, 0, 0, bob), lL, lR)

    def run(t):
        sw = 34*math.sin(t*2*math.pi); bob = round(1*bounce(t*2)); lean = 16
        torso = rot(trans(parts['torso'], 0, 0, bob), (0, 2, 6), 'x', lean)
        lL = rot(parts['legL'][0], parts['legL'][1], 'x', sw); lR = rot(parts['legR'][0], parts['legR'][1], 'x', -sw)
        aL = rot(parts['armL'][0], parts['armL'][1], 'x', -sw*1.2); aR = rot(parts['armR'][0], parts['armR'][1], 'x', sw*1.2)
        return merge(torso, trans(aL, 0, 0, bob), trans(aR, 0, 0, bob), lL, lR)

    def chore(t):
        work = math.sin(t*2*math.pi); bend = 18 + 8*work
        torso = rot(parts['torso'], (0, 2, 6), 'x', bend)
        aL = rot(rot(parts['armL'][0], parts['armL'][1], 'x', 60+30*work), (0, 2, 6), 'x', bend)
        aR = rot(rot(parts['armR'][0], parts['armR'][1], 'x', 60+30*work), (0, 2, 6), 'x', bend)
        return merge(torso, aL, aR, *legs_rest())

    def die(t):
        tip = 90*ease(min(1, t*1.2)); dz = round(-2*ease(min(1, t*1.4))); cen = (0, 2, 0)
        torso = rot(trans(parts['torso'], 0, 0, dz), cen, 'x', -tip)
        limbs = [rot(l, cen, 'x', -tip) for l in legs_rest() + arms_rest()]
        return merge(torso, *limbs)

    return {'idle': idle, 'walk': walk, 'run': run, 'chore': chore, 'die': die}


PEOPLE = {
    'pilot': make_human(P.human_parts(skin='skin', hair='hair_brn', shirt='cloth_red', pants='denim_dk', hat='helmet')),
    'spouse': make_human(P.human_parts(skin='skin2', hair='hair_blond', shirt='cloth_grn', pants='denim', hair_style='long')),
    'kid': make_human(P.human_parts(skin='skin', hair='hair_brn', shirt='cloth_tan', pants='denim', scale='kid')),
}
