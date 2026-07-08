"""Shared Homestead / LDR-'Suits' voxel palette.

One master palette so every exported .vox shares indices (clean for the game).
Reference by name: C['rust_red']. Warm agricultural day tones + dark steel +
sickly Vermin chitin/green.
"""

_NAMED = [
    # --- steel / mechanical
    ('steel',      (86, 90, 99)),
    ('steel_dk',   (58, 61, 69)),
    ('steel_lt',   (140, 146, 158)),
    ('iron_dk',    (44, 46, 52)),
    ('rubber',     (34, 33, 38)),      # tires, tracks, gun barrels
    ('chrome',     (176, 182, 194)),
    ('rust',       (120, 66, 42)),     # weathered rust patches
    ('rust_dk',    (88, 48, 32)),
    # --- mech family paints (rust-red / farm-blue / olive / yellow)
    ('rust_red',   (168, 64, 42)),
    ('rust_red_dk',(126, 46, 30)),
    ('farm_blue',  (74, 108, 140)),
    ('farm_blue_dk',(50, 78, 106)),
    ('olive',      (108, 116, 62)),
    ('olive_dk',   (78, 86, 44)),
    ('cat_yellow', (204, 162, 52)),
    ('cat_yellow_dk',(168, 128, 34)),
    # --- glass / light
    ('glass',      (196, 222, 232)),
    ('glass_dk',   (120, 158, 176)),
    ('lamp',       (255, 240, 176)),   # headlight / bulb lit
    ('lamp_red',   (226, 92, 70)),
    ('lamp_green', (120, 196, 96)),
    ('screen',     (120, 90, 150)),    # cockpit interior glow (purple)
    # --- vermin
    ('chitin',     (74, 62, 92)),
    ('chitin_dk',  (50, 42, 64)),
    ('chitin_lt',  (108, 94, 132)),
    ('carapace',   (74, 62, 58)),      # brown armor plates (bruiser)
    ('carapace_dk',(52, 42, 40)),
    ('ichor',      (126, 196, 76)),    # green blood / glow
    ('ichor_dk',   (86, 150, 52)),
    ('flesh',      (150, 120, 128)),   # soft belly / mouth
    ('flesh_dk',   (108, 82, 92)),
    ('bone',       (216, 208, 186)),   # needle teeth / claws
    # --- wood / farm / nature
    ('barn_red',   (150, 56, 44)),
    ('barn_red_dk',(112, 40, 32)),
    ('wood',       (140, 96, 58)),
    ('wood_dk',    (104, 70, 42)),
    ('wood_lt',    (176, 132, 84)),
    ('hay',        (198, 168, 92)),
    ('hay_dk',     (164, 134, 66)),
    ('leaf',       (86, 138, 66)),
    ('leaf_dk',    (60, 104, 48)),
    ('leaf_lt',    (128, 176, 92)),
    ('trunk',      (96, 68, 46)),
    ('trunk_dk',   (70, 50, 34)),
    ('wheat',      (214, 178, 84)),
    ('crop_green', (110, 158, 70)),
    ('dirt',       (122, 90, 60)),
    ('dirt_dk',    (96, 70, 46)),
    ('grass',      (108, 146, 74)),
    ('stone',      (120, 120, 128)),
    ('stone_dk',   (92, 92, 100)),
    # --- people
    ('skin',       (222, 176, 138)),
    ('skin_dk',    (176, 128, 92)),
    ('skin2',      (168, 120, 86)),
    ('skin2_dk',   (128, 88, 62)),
    ('hair_brn',   (94, 66, 42)),
    ('hair_blond', (196, 162, 92)),
    ('hair_gray',  (176, 176, 178)),
    ('denim',      (72, 96, 128)),
    ('denim_dk',   (52, 72, 100)),
    ('cloth_red',  (168, 74, 60)),
    ('cloth_grn',  (86, 116, 74)),
    ('cloth_tan',  (176, 150, 110)),
    ('boot',       (72, 54, 40)),
    # --- cattle
    ('cow_white',  (232, 230, 222)),
    ('cow_black',  (54, 50, 50)),
    ('cow_nose',   (204, 150, 146)),
    # --- misc
    ('white',      (232, 232, 230)),
    ('black',      (30, 28, 32)),
    ('shield',     (120, 200, 220)),   # dome energy
    ('shield_lt',  (188, 236, 246)),   # force-field shimmer
    # --- energy weapons
    ('laser',      (176, 72, 232)),    # purple laser beam
    ('laser_dk',   (120, 44, 176)),
    ('laser_lt',   (212, 150, 248)),
    ('beam',       (130, 224, 240)),   # heavy exploding beam (cyan-white)
    ('beam_lt',    (214, 250, 255)),
    ('plasma',     (150, 240, 150)),   # plasma mortar
    ('plasma_dk',  (96, 190, 110)),
    ('fire',       (238, 120, 48)),
    ('smoke',      (96, 96, 104)),
    ('gold',       (210, 168, 74)),
    ('canvas',     (150, 140, 120)),
    ('flag_red',   (176, 60, 52)),
]

PAL = [rgb for _, rgb in _NAMED]
IX = {name: i for i, (name, _) in enumerate(_NAMED)}

def C(name):
    return IX[name]
