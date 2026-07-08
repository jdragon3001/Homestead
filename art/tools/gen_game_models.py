"""Build every game entity's voxel model and emit public/voxels.json for the
Three.js engine. Greedy-meshed, vertex-colored, y-up, floored at y=0, facing +Z,
scaled to the game's expected height (meters).

Static models -> one merged geo. Rigged models (mech, cattle, human, drone) ->
named parts with pivots the engine rotates procedurally.
"""
import json, os
import asset_vermin as VN
import asset_world as WD
import asset_structures as ST
import asset_farm as FM
import asset_weapons as WP
import asset_people as PP
import asset_mechs as MC
import mech_loadout as LO
from voxel import Vox
from voxel_export import export_parts

OUT = os.path.abspath('../../public/voxels.json')


def _extent_z(parts):
    zs = [z for _, vox, _ in parts for (_, _, z) in vox.v]
    return min(zs), max(zs)


def _floor_and_scale(parts, target_h):
    """Shift so the lowest voxel sits on the ground plane; scale to target_h meters."""
    zmin, zmax = _extent_z(parts)
    h = (zmax - zmin + 1)
    scale = target_h / h
    out = []
    for name, vox, piv in parts:
        shifted = Vox(); shifted.v = {(x, y, z - zmin): c for (x, y, z), c in vox.v.items()}
        p = (piv[0], piv[1], piv[2] - zmin) if piv else (0, 0, 0)
        out.append((name, shifted, p))
    return out, scale


MODELS = {}


def static(name, vox, target_h):
    parts, scale = _floor_and_scale([('body', vox, (0, 0, 0))], target_h)
    MODELS[name] = export_parts(parts, scale)


def rigged(name, parts, target_h):
    parts2, scale = _floor_and_scale(parts, target_h)
    MODELS[name] = export_parts(parts2, scale)


# ---- enemies (static base pose; engine adds procedural motion) -------
ENEMY_H = {'skitter': 1.05, 'spitter': 2.0, 'bruiser': 2.6, 'shrieker': 1.35,
           'burrower': 1.7, 'broodmother': 4.8, 'big_one': 9.5}
for eid, fn in [('skitter', VN.skitter), ('spitter', VN.spitter), ('bruiser', VN.bruiser),
                ('shrieker', VN.shrieker), ('burrower', VN.burrower),
                ('broodmother', VN.broodmother), ('big_one', VN.bigone)]:
    static(eid, fn(), ENEMY_H[eid])

# ---- scatter props + structures -------------------------------------
static('tree', WD.tree(), 11.0)
static('pine', WD.pine(), 13.0)
static('rock', WD.rock(), 2.2)
static('hay', FM.hay_bale(), 1.3)
static('scarecrow', FM.scarecrow(), 2.2)
static('crate', FM.crate(), 1.0)
static('fence', FM.fence(), 1.2)
static('water_tank', FM.water_tank(), 3.2)
static('sprinkler', FM.sprinkler(), 1.1)
static('barn', ST.barn(), 7.0)
static('barn_open', ST.barn_open(), 7.0)
static('farmhouse', ST.farmhouse(), 6.0)
static('silo', ST.silo(), 9.0)
static('bunker', ST.bunker(), 3.5)
static('depot', ST.depot(), 5.0)
static('freighter', WD.freighter(), 8.0)
static('turret_haybale', WD.turret_haybale(), 2.2)
static('turret_watertank', WD.turret_watertank(), 3.4)
static('silo_cannon', WD.silo_cannon(), 4.0)
static('breach', WD.breach(), 3.0)

# ---- crops (crop() signature may or may not take an id) -------------
import inspect
_crop_params = len(inspect.signature(FM.crop).parameters)
for cid in ('quickroot', 'dome_wheat', 'sugarleaf', 'glasscorn'):
    static('crop_' + cid, FM.crop(cid) if _crop_params else FM.crop(), 0.9)

# ---- weapons: raw voxel units (grip at origin), mounted at the mech's voxel
# scale in-engine so 1 weapon voxel == 1 mech voxel (they were authored to match)
for wid, fn in WP.BUILD.items():
    MODELS['weapon_' + wid] = export_parts([('body', fn(), (0, 0, 0))], 1.0)

# ---- mechs (rigged: named parts + pivots the engine articulates) -----
MECH_H = 8.6


def _merge(*vs):
    o = Vox()
    for v in vs:
        o.v.update(v.v)
    return o


def _mirror_x(vox):
    o = Vox(); o.v = {(-x, y, z): c for (x, y, z), c in vox.v.items()}
    return o


def mech_rig(chassis):
    ld = LO.loadout(chassis, ['machinegun', 'machinegun'] if chassis == 'widow' else ['machinegun'])
    torso = ld['torso']
    tzs = [z for (_, _, z) in torso.v]
    cab_piv = (0, 0, min(tzs))                              # sway from the waist
    parts = [('cab', torso, cab_piv)]                      # no baked top weapon: S-slot weapon mounts here
    if ld['biped']:
        parts.append(('lLeg', ld['legL'][0], ld['legL'][1]))
        parts.append(('rLeg', ld['legR'][0], ld['legR'][1]))
        gp = ld['slots'][0]['pivot']                       # both arms are bare weapon mounts (L + mirrored R)
        arm = ld['slots'][0]['arm']
        parts.append(('lArm', arm, gp))
        parts.append(('rArm', _mirror_x(arm), (-gp[0], gp[1], gp[2])))
    else:
        names = ['rLeg', 'lLeg', 'rLeg2', 'lLeg2']
        for i, (l, p, a) in enumerate(ld['legs']):
            parts.append((names[i], l, p))
        parts.append(('rArm', ld['slots'][0]['arm'], ld['slots'][0]['pivot']))
        parts.append(('lArm', ld['slots'][1]['arm'], ld['slots'][1]['pivot']))
    rigged('mech_' + chassis, parts, MECH_H)


for ch in ('workhorse', 'longstride', 'widow', 'jackknife'):
    mech_rig(ch)

# ---- life: cattle, people, drone (rigged for procedural animation) ---
_c = PP.cattle_parts()
_cattle = [('body', _c['body'], (0, 0, 0))]
for i, (l, p, a) in enumerate(_c['legs']):
    _cattle.append(('leg%d' % i, l, p))
_cattle.append(('head', _c['head'][0], _c['head'][1]))
rigged('cow', _cattle, 1.9)


def person_rig(name, target_h=1.75, **kw):
    h = PP.human_parts(**kw)
    parts = [('torso', h['torso'] if not isinstance(h['torso'], tuple) else h['torso'][0], (0, 0, 0))]
    for key in ('legL', 'legR', 'armL', 'armR'):
        v = h[key]
        parts.append((key, v[0], v[1]))
    rigged(name, parts, target_h)


person_rig('person_pilot', 1.75)
person_rig('person_spouse', 1.72)
person_rig('person_kid', 1.2)

# drone: helicopter body (static); the engine spins a hash rotor on top
rigged('drone', [('body', WD.drone_utility(), (0, 0, 0))], 0.8)


def write():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as f:
        json.dump(MODELS, f, separators=(',', ':'))
    kb = os.path.getsize(OUT) // 1024
    print(f"wrote {OUT}  ({len(MODELS)} models, {kb} KB)")
    # quick per-model quad summary
    for k, v in list(MODELS.items())[:6]:
        q = sum(len(pt['geo']['i']) // 6 for pt in v['parts'])
        print(f"  {k:14s} {q} quads  scale={v['scale']:.4f}")


if __name__ == '__main__':
    write()
