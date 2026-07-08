"""Homestead farm props: cattle, crops, hay, crate, sprinkler, fence, water
tank, scarecrow. Front=+Y. z up."""
from voxel import Vox
from palette import C


def cattle():
    m = Vox()
    w, bl, no = C('cow_white'), C('cow_black'), C('cow_nose')
    br, brd = C('boot'), C('wood_dk')
    # 4 legs
    for (lx, ly) in [(-3, 1), (2, 1), (-3, 7), (2, 7)]:
        m.box(lx, ly, 0, 2, 2, 3, w)
        m.box(lx, ly, 0, 2, 2, 1, br)      # hooves
    # body barrel
    m.box(-4, 1, 3, 8, 8, 5, w)
    m.box(-4, 1, 3, 8, 1, 5, w)
    # black patches
    m.box(-4, 2, 4, 3, 3, 3, bl)
    m.box(1, 5, 5, 3, 3, 2, bl)
    m.box(-4, 6, 3, 2, 2, 4, bl)
    # head (front +Y)
    m.box(-2, 9, 4, 4, 3, 4, w)
    m.box(-2, 11, 4, 4, 1, 2, no)          # muzzle
    m.set(-2, 11, 5, C('black')); m.set(1, 11, 5, C('black'))  # nostrils
    m.set(-2, 9, 8, C('black')); m.set(1, 9, 8, C('black'))    # eyes
    m.box(-2, 9, 8, 1, 1, 1, w); m.box(1, 9, 8, 1, 1, 1, w)
    # horns/ears
    m.set(-3, 9, 8, brd); m.set(2, 9, 8, brd)
    # tail
    m.line(0, 0, 7, 0, -1, 3, bl, r=0)
    return m


def crop(stage=2):
    """0=sprout,1=growing,2=mature wheat patch on soil tile."""
    m = Vox()
    d, dd = C('dirt'), C('dirt_dk')
    m.box(0, 0, 0, 9, 9, 1, d)             # soil tile
    m.box(0, 0, 0, 9, 1, 1, dd)
    # furrow rows
    for ry in range(1, 9, 2):
        m.box(0, ry, 0, 9, 1, 1, dd)
    if stage == 0:
        for (x, y) in [(1,1),(3,3),(5,5),(7,7),(2,6),(6,2)]:
            m.set(x, y, 1, C('crop_green'))
        return m
    gh = 3 if stage == 1 else 6
    col = C('crop_green') if stage == 1 else C('wheat')
    head = C('crop_green') if stage == 1 else C('gold')
    for x in range(1, 9, 2):
        for y in range(1, 9, 2):
            m.box(x, y, 1, 1, 1, gh, col)   # stalk
            if stage == 2:
                m.set(x, y, gh, head)       # wheat head
                m.set(x, y, gh+1, head)
    return m


def hay_bale():
    m = Vox()
    h, hd = C('hay'), C('hay_dk')
    m.cyl(4, 4, 0, 4, 8, h, axis='y')      # round bale lying on side (axis y)
    # banding lines
    for yy in (1, 4, 7):
        m.cyl(4, 4, yy, 4, 1, hd, axis='y')
    return m


def crate():
    m = Vox()
    w, wd, wl = C('wood'), C('wood_dk'), C('wood_lt')
    m.box(0, 0, 0, 7, 7, 7, w)
    # plank gaps + frame
    for e in range(0, 7, 2):
        m.box(0, 0, e, 7, 7, 1, wd) if False else None
    # edge frame
    for (ex, ey) in [(0,0),(6,0),(0,6),(6,6)]:
        m.box(ex, ey, 0, 1, 1, 7, wl)
    m.box(0, 0, 0, 7, 7, 1, wl); m.box(0, 0, 6, 7, 7, 1, wl)
    m.box(0, 0, 3, 7, 7, 1, wd)            # mid band
    # stencil mark
    m.set(3, 0, 4, C('flag_red')); m.set(3, 0, 3, C('flag_red'))
    return m


def sprinkler():
    m = Vox()
    st, std = C('steel'), C('steel_dk')
    m.box(1, 1, 0, 3, 3, 1, std)          # base
    m.cyl(2, 2, 1, 0, 6, st)              # post
    m.box(0, 0, 7, 5, 5, 1, std)         # head
    m.cyl(2, 2, 8, 1, 1, st)
    # spray arms
    for (dx, dy) in [(-2,0),(2,0),(0,-2),(0,2)]:
        m.set(2+dx, 2+dy, 8, C('chrome'))
    m.set(2, 2, 9, C('shield'))          # water droplet
    return m


def fence():
    m = Vox()
    w, wd = C('wood'), C('wood_dk')
    # two posts + two rails (one segment)
    m.box(0, 0, 0, 2, 2, 7, w); m.box(10, 0, 0, 2, 2, 7, w)
    m.box(0, 0, 2, 12, 1, 1, wd)         # lower rail
    m.box(0, 0, 5, 12, 1, 1, wd)         # upper rail
    m.box(0, 0, 6, 2, 2, 1, wd); m.box(10, 0, 6, 2, 2, 1, wd)  # post caps
    return m


def water_tank():
    m = Vox()
    st, std, ru = C('steel_lt'), C('steel_dk'), C('rust')
    for (lx, ly) in [(1,1),(7,1),(1,7),(7,7)]:
        m.box(lx, ly, 0, 2, 2, 4, std)   # legs
    m.cyl(5, 5, 4, 5, 9, st)             # tank
    m.cyl(5, 5, 13, 5, 1, std)          # lid
    m.box(4, 5, 13, 3, 3, 1, std)
    # rust streaks + water stencil
    m.box(0, 5, 6, 1, 3, 4, ru)
    m.set(5, 0, 9, C('shield'))
    return m


def scarecrow():
    """LDR-Suits scarecrow: wide hat with colored bulbs, jack-o-lantern
    lightbulb head, cross-post body, ragged shirt, stick arms."""
    m = Vox()
    w, wd = C('wood'), C('wood_dk')
    cloth, clothd = C('cloth_tan'), C('canvas')
    # cross post
    m.box(1, 1, 0, 2, 2, 16, wd)          # vertical stake
    m.box(-6, 1, 11, 14, 1, 2, w)         # horizontal arm bar
    # ragged shirt draped
    m.box(-3, 0, 9, 8, 3, 5, cloth)
    m.box(-3, 0, 9, 8, 1, 5, clothd)
    for tatter in [(-3,13),(4,12),(0,9)]:
        m.set(tatter[0], 0, tatter[1], clothd)
    # straw stick arms out along the bar
    m.box(-6, 1, 12, 3, 1, 1, C('hay'))
    m.box(5, 1, 12, 3, 1, 1, C('hay'))
    m.set(-6, 1, 11, C('hay_dk')); m.set(7, 1, 11, C('hay_dk'))  # straw hands
    # lightbulb / jack-o head (glowing)
    m.sphere(1, 1, 17, 2, C('lamp'))
    m.set(0, 3, 17, C('black')); m.set(2, 3, 17, C('black'))     # eyes
    m.box(0, 3, 16, 3, 1, 1, C('black'))                         # jagged grin
    m.set(1, 3, 15, C('black'))
    # wide-brim hat with colored christmas bulbs
    m.box(-3, -2, 19, 9, 8, 1, wd)        # brim
    m.box(0, 1, 19, 3, 3, 2, C('wood'))   # crown
    bulbs = [C('lamp_red'), C('lamp'), C('lamp_green'), C('lamp_red'), C('lamp_green'), C('lamp')]
    ring = [(-3,1),(-2,-1),(0,-2),(3,-2),(5,-1),(5,3)]
    for (bx, by), bc in zip(ring, bulbs):
        m.set(bx, by, 20, bc)
    return m
