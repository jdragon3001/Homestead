"""Homestead structures: barn, farmhouse, silo, bunker, depot, dome segment.
Front=+Y. z up. Larger scale than props."""
from voxel import Vox
from palette import C


def barn():
    m = Vox()
    r, rd = C('barn_red'), C('barn_red_dk')
    wt, wd = C('white'), C('wood_dk')
    # walls  (x 0..21, y 0..17, z 0..13)
    m.box(0, 0, 0, 22, 18, 14, r)
    # hollow it (thick walls)
    for x in range(2, 20):
        for y in range(2, 16):
            for z in range(1, 13):
                m.set(x, y, z, None)
    m.box(0, 0, 0, 22, 18, 1, wd)          # foundation
    # white corner trim
    for (cx, cy) in [(0,0),(20,0),(0,16),(20,16)]:
        m.box(cx, cy, 1, 2, 2, 13, wt)
    # front (+Y=y17) big double doors + white X
    m.box(7, 17, 1, 8, 1, 11, wd)
    m.box(7, 17, 1, 1, 1, 11, wt); m.box(14, 17, 1, 1, 1, 11, wt)
    m.box(7, 17, 11, 8, 1, 1, wt)
    m.line(7, 17, 1, 10, 17, 11, wt); m.line(14, 17, 1, 11, 17, 11, wt)  # X brace
    # hayloft door up top front
    m.box(9, 17, 15, 4, 1, 3, wd)
    m.box(9, 17, 18, 4, 1, 1, wt)
    # gambrel roof (two slopes each side, stepped)
    # lower steep slope z14..18, upper shallow z18..22
    def roofrow(z, inset, col):
        m.box(inset, 0, z, 22-2*inset, 18, 1, col)
    steps = [(14,0),(15,1),(16,2),(17,3),(18,5),(19,7),(20,9)]
    for z, ins in steps:
        roofrow(z, ins, r if z % 2 else rd)
    m.box(9, 0, 21, 4, 18, 1, rd)          # ridge
    # cupola on ridge
    m.box(9, 7, 22, 4, 4, 3, wt)
    m.box(9, 7, 25, 4, 4, 1, rd)
    m.set(10, 8, 26, C('gold'))            # weathervane
    return m


def barn_open():
    """Player barn: same shell, front double-doors cut away so the armory shows through."""
    m = barn()
    wt = C('white')
    for x in range(7, 15):          # clear the door panel + front-face wall behind it
        for z in range(1, 12):
            m.set(x, 17, z, None)
    m.box(7, 17, 11, 8, 1, 1, wt)   # keep a white lintel across the top of the opening
    m.box(6, 17, 1, 1, 1, 11, wt); m.box(14, 17, 1, 1, 1, 11, wt)  # white jambs
    return m


def farmhouse():
    m = Vox()
    wl, wd = C('wood_lt'), C('wood_dk')
    r = C('barn_red_dk')
    # body
    m.box(0, 0, 0, 16, 14, 11, wl)
    for x in range(2, 14):
        for y in range(2, 12):
            for z in range(1, 10):
                m.set(x, y, z, None)
    m.box(0, 0, 0, 16, 14, 1, wd)
    # windows + door (front +Y=13)
    m.box(6, 13, 1, 4, 1, 6, wd)           # door
    m.box(2, 13, 5, 3, 1, 3, C('glass')); m.box(11, 13, 5, 3, 1, 3, C('glass'))
    # pitched roof
    steps = [(11,0),(12,1),(13,2),(14,3),(15,4),(16,5),(17,6)]
    for z, ins in steps:
        m.box(ins, -1, z, 16-2*ins, 16, 1, r)
    m.box(7, -1, 17, 2, 16, 1, C('barn_red'))  # ridge
    # chimney
    m.box(12, 3, 11, 2, 2, 6, C('stone'))
    m.box(12, 3, 16, 2, 2, 1, C('stone_dk'))
    # porch posts
    m.box(0, 14, 1, 1, 1, 7, wd); m.box(15, 14, 1, 1, 1, 7, wd)
    m.box(0, 14, 8, 16, 2, 1, r)           # porch roof
    return m


def silo():
    m = Vox()
    st, std, ru = C('steel_lt'), C('steel_dk'), C('rust')
    m.cyl(8, 8, 0, 8, 26, st)              # tall cylinder
    # corrugation ribs
    for z in range(0, 26, 3):
        m.cyl(8, 8, z, 8, 1, std)
    # domed cap
    m.sphere(8, 8, 26, 8, std, squash=0.5)
    m.cyl(8, 8, 26, 3, 3, st)
    # rust streaks
    m.box(0, 8, 4, 1, 4, 18, ru)
    m.box(15, 4, 8, 1, 3, 14, ru)
    # hatch + ladder (front +Y)
    m.box(6, 15, 2, 4, 1, 5, std)
    for z in range(2, 24, 2):
        m.set(8, 16, z, C('iron_dk'))     # ladder rungs
    return m


def bunker():
    m = Vox()
    cc, ccd = C('stone'), C('stone_dk')
    st = C('steel_dk')
    # low sloped concrete bunker
    m.box(0, 0, 0, 20, 16, 6, cc)
    m.box(2, 2, 6, 16, 12, 2, cc)          # stepped top
    m.box(4, 4, 8, 12, 8, 1, ccd)
    m.box(0, 0, 0, 20, 16, 1, ccd)         # base shadow
    # heavy blast door (front +Y=15), steel, health-bar target
    m.box(6, 15, 1, 8, 1, 8, st)
    m.box(6, 15, 1, 1, 1, 8, C('iron_dk')); m.box(13, 15, 1, 1, 1, 8, C('iron_dk'))
    m.box(9, 15, 1, 2, 1, 8, C('steel'))   # door seam
    m.set(7, 15, 4, C('lamp_red'))         # status light
    # sandbags along front
    for bx in range(0, 20, 3):
        m.box(bx, 16, 0, 3, 2, 2, C('cloth_tan'))
    # antenna
    m.cyl(16, 8, 8, 0, 6, st); m.set(16, 8, 14, C('lamp_red'))
    return m


def depot():
    m = Vox()
    w, wd, tin = C('wood'), C('wood_dk'), C('steel')
    # open-fronted shed / market depot
    m.box(0, 0, 0, 20, 14, 1, wd)          # floor
    # posts
    for (cx, cy) in [(0,0),(18,0),(0,12),(18,12)]:
        m.box(cx, cy, 1, 2, 2, 10, w)
    # back + side walls
    m.box(0, 0, 1, 20, 1, 10, w)
    m.box(0, 0, 1, 1, 14, 10, w); m.box(19, 0, 1, 1, 14, 10, w)
    # tin roof (slight slope)
    for i, z in enumerate(range(11, 14)):
        m.box(-1, -1+i, z, 22, 16-i, 1, tin)
    # counter + crates + awning stripe
    m.box(2, 10, 1, 16, 2, 3, wd)
    m.box(0, 12, 8, 20, 1, 2, C('flag_red'))
    m.box(3, 4, 1, 3, 3, 3, C('wood_lt')); m.box(13, 5, 1, 3, 3, 4, C('wood_lt'))  # goods
    return m


def dome_segment():
    m = Vox()
    sh, fr = C('shield'), C('steel_dk')
    # curved translucent shield panel with a hex frame
    for z in range(0, 24):
        # arc: x extent narrows toward top
        import math
        span = int(10 * math.sin((z/24) * 3.14159 * 0.5) + 2)
        y = int(6 * (1 - math.cos((z/24) * 3.14159 * 0.5)))
        for x in range(-span, span+1):
            m.set(x, y, z, sh)
    # frame ribs
    for z in range(0, 24, 4):
        import math
        span = int(10 * math.sin((z/24) * 3.14159 * 0.5) + 2)
        y = int(6 * (1 - math.cos((z/24) * 3.14159 * 0.5)))
        for x in range(-span, span+1):
            m.set(x, y, z, fr)
    for x in (-6, 0, 6):
        for z in range(0, 24):
            import math
            span = int(10 * math.sin((z/24) * 3.14159 * 0.5) + 2)
            if -span <= x <= span:
                y = int(6 * (1 - math.cos((z/24) * 3.14159 * 0.5)))
                m.set(x, y, z, fr)
    # base emitters
    m.box(-11, 0, 0, 3, 3, 2, fr); m.box(8, 0, 0, 3, 3, 2, fr)
    return m
