"""Mount swappable weapons on mech hardpoints. Assembles a mech + chosen
weapon(s) into a parts dict ready for animation."""
from voxel import Vox
from palette import C
import asset_mechs as M
import asset_weapons as WP


def _trans(vox, d):
    dx, dy, dz = d
    o = Vox(); o.v = {(x+dx, y+dy, z+dz): c for (x, y, z), c in vox.v.items()}
    return o

def merge(*parts):
    o = Vox()
    for p in parts:
        o.v.update(p.v if isinstance(p, Vox) else p)
    return o

# weapon muzzle in LOCAL weapon coords (grip at origin) -> add mount to get world
MUZZLE_LOCAL = {
    'machinegun': (0, 14, 2), 'shield': (0, 8, 2), 'laser': (0, 15, 2),
    'grenade': (0, 9, 2), 'sword': (0, 19, 2), 'railgun': (0, 19, 2),
    'rocketpod': (0, 6, 3), 'flak': (0, 12, 1), 'beamcannon': (0, 20, 1),
    'plasma': (0, 10, 11), 'missilerack': (0, 8, 1), 'mortar': (0, 3, 9), 'tesla': (0, 2, 10),
}

CFG = {
    'workhorse': dict(parts=M.workhorse_parts, paint='rust_red', bare=M.wh_bare_arm,
                      pivot=(-14, 6, 23), mount=(-13, 4, 10), fixed='armO', biped=True,
                      top='missilerack', top_mount=(0, 2, 32)),
    'longstride': dict(parts=M.longstride_parts, paint='farm_blue', bare=M.ls_bare_arm,
                       pivot=(13, 6, 29), mount=(13, 7, 15), fixed='armO', biped=True,
                       top='mortar', top_mount=(0, 3, 37)),
    'jackknife': dict(parts=M.jackknife_parts, paint='cat_yellow', bare=M.jk_bare_arm,
                      pivot=(-9, 6, 34), mount=(-8, 9, 24), fixed='armO', biped=True,
                      top='tesla', top_mount=(0, 3, 38)),
    'widow': dict(parts=M.widow_parts, paint='olive', bare=M.widow_bare_arm,
                  pivots=[(13, 6, 22), (-13, 6, 22)], mounts=[(13, 11, 15), (-13, 11, 15)], biped=False,
                  top='rocketpod', top_mount=(-3, 8, 27)),
}


def loadout(mech, weapons):
    """weapons = [name] (biped: 1 slot) or [name,name] (widow: 2 slots)."""
    cfg = CFG[mech]; P = cfg['parts'](cfg['paint']); paint = cfg['paint']
    out = {'mech': mech, 'torso': P['torso'], 'biped': cfg['biped'], 'fixed': [], 'slots': []}
    tw = cfg['top']; tm = cfg['top_mount']; tmz = MUZZLE_LOCAL[tw]     # top hardpoint
    out['top'] = dict(weapon=tw, mount=tm, wvox=_trans(WP.BUILD[tw](paint), tm),
                      muzzle=(tm[0]+tmz[0], tm[1]+tmz[1], tm[2]+tmz[2]))
    if cfg['biped']:
        out['legR'] = P['legR']; out['legL'] = P['legL']
        out['fixed'].append(P[cfg['fixed']][0])                 # claw / big cannon
        w = weapons[0]; mnt = cfg['mount']
        mzx, mzy, mzz = MUZZLE_LOCAL[w]
        out['slots'].append(dict(arm=cfg['bare'](paint), pivot=cfg['pivot'], weapon=w,
                                 wvox=_trans(WP.BUILD[w](paint), mnt), mount=mnt,
                                 muzzle=(mnt[0]+mzx, mnt[1]+mzy, mnt[2]+mzz)))
    else:
        out['legs'] = P['legs']
        for i, w in enumerate(weapons):
            mnt = cfg['mounts'][i]; mzx, mzy, mzz = MUZZLE_LOCAL[w]
            out['slots'].append(dict(arm=cfg['bare'](paint, side=(1 if i == 0 else -1)),
                                     pivot=cfg['pivots'][i], weapon=w,
                                     wvox=_trans(WP.BUILD[w](paint), mnt), mount=mnt,
                                     muzzle=(mnt[0]+mzx, mnt[1]+mzy, mnt[2]+mzz)))
    return out


def compose(ld):
    """Merge a loadout into one Vox (rest pose) for a static render."""
    parts = [ld['torso']] + ld['fixed'] + [ld['top']['wvox']]
    if ld['biped']:
        parts += [ld['legR'][0], ld['legL'][0]]
    else:
        parts += [l for l, p, a in ld['legs']]
    for s in ld['slots']:
        parts += [s['arm'], s['wvox']]
    return merge(*parts)
