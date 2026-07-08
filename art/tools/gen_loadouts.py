"""Mech loadout animation pages: one per chassis, showing each weapon mounted
with its fire + reload/vent animation. Crisp img-sprite + translate CSS (host-safe,
the version that renders reliably). ASCII-only.
Run:  python3 gen_loadouts.py            (build all)
"""
import base64, io, os
from PIL import Image
from anim import union_bounds
from voxel import render_iso
from palette import PAL
import mech_loadout as L
import anims_loadout as A

STAGE = (32, 36, 43)
TARGET = 200
URLS = {'workhorse': 'https://claude.ai/code/artifact/3fa29d6f-a7e4-43f1-9712-b1f248457ee9',
        'longstride': 'https://claude.ai/code/artifact/299d9f93-1584-46e2-84b0-aa02ca68ca41',
        'widow': 'https://claude.ai/code/artifact/7b026bac-44cb-4e03-b56a-6b0f28165edb',
        'jackknife': 'https://claude.ai/code/artifact/3bee2193-02af-41a9-8280-8ca2e841e89c'}

FR = {'idle': 6, 'walk': 8, 'fire': 10, 'reload': 11, 'vent': 9, 'beam': 10, 'sword': 10}

MECHS = {
    'workhorse': ('Workhorse', 'rust_red', 'Rust-red ranch biped. One weapon slot (gun arm); claw stays.',
                  ['machinegun', 'shield', 'laser', 'grenade']),
    'longstride': ('Longstride', 'farm_blue', 'Blue long-legged scout. One slot (right arm); claw stays.',
                   ['machinegun', 'shield', 'sword', 'railgun']),
    'widow': ('Widow', 'olive', 'Olive 4-legged platform. TWO slots (both side arms).',
              ['machinegun', 'shield', 'rocketpod', 'flak']),
    'jackknife': ('Jackknife', 'cat_yellow', 'Yellow glass-cannon. Beam Cannon fixed on the right + one swap slot.',
                  ['machinegun', 'shield', 'plasma']),
}
WLABEL = {'machinegun': 'Machine Gun', 'shield': 'Force Shield', 'laser': 'Laser', 'grenade': 'Grenade Launcher',
          'sword': 'Energy Sword', 'railgun': 'Railgun', 'rocketpod': 'Rocket Pod x36', 'flak': 'Flak Cannon',
          'plasma': 'Plasma Mortar', 'beamcannon': 'Beam Cannon',
          'missilerack': 'Missile Rack x4', 'mortar': 'Mortar', 'tesla': 'Tesla Coil'}
NAV = [('workhorse', 'Workhorse'), ('longstride', 'Longstride'), ('widow', 'Widow'), ('jackknife', 'Jackknife')]


def _ld(mech, weapon):
    return L.loadout(mech, [weapon, 'machinegun'] if mech == 'widow' else [weapon])


def sheet(fn, n):
    frames = [fn(i/n) for i in range(n)]
    wb = union_bounds(frames, margin=2)
    probe = render_iso(frames[0], PAL, '', s=1, world_bounds=wb, return_img=True, ss=1, outline_w=1, pad=1)
    s = max(2, min(11, round(TARGET / max(probe.size))))
    imgs = [render_iso(f, PAL, '', s=s, world_bounds=wb, return_img=True, ss=1, outline_w=1, pad=1) for f in frames]
    w, h = imgs[0].size
    strip = Image.new('RGBA', (w*n, h), (0, 0, 0, 0))
    for i, im in enumerate(imgs):
        strip.alpha_composite(im, (i*w, 0))
    bg = Image.new('RGB', strip.size, STAGE); bg.paste(strip, (0, 0), strip)
    q = bg.quantize(colors=32, method=Image.FASTOCTREE)
    buf = io.BytesIO(); q.save(buf, 'PNG', optimize=True)
    uri = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
    return uri, w, h, n


def card(css, key, label, fn, name):
    n = FR.get(name, 10)
    uri, w, h, nn = sheet(fn, n)   # adaptive-s already sizes the frame near TARGET
    css.append(f"@keyframes k_{key}{{to{{transform:translateX(-{w*nn}px)}}}}")
    css.append(f".st_{key}{{width:{w}px;height:{h}px}}.st_{key} img{{width:{w*nn}px;height:{h}px;"
               f"animation:k_{key} {nn/13:.2f}s steps({nn}) infinite}}")
    return (f'<figure class="card"><div class="stage"><div class="st st_{key}"><img src="{uri}" alt=""></div></div>'
            f'<figcaption>{label}</figcaption></figure>')


def build_page(mech):
    name, paint, blurb, weapons = MECHS[mech]
    css = []; groups = []
    # locomotion (with machine gun mounted)
    base = _ld(mech, 'machinegun')
    loco = card(css, f'{mech}_idle', 'Idle', A.idle(base), 'idle') + \
        card(css, f'{mech}_walk', 'Walk', A.walk(base), 'walk')
    groups.append(('Locomotion', 'Weapon rides on the arm.', loco))
    # per-weapon: fire + reload/vent
    for w in weapons:
        ld = _ld(mech, w)
        rl = A.reload_label(w)
        cards = card(css, f'{mech}_{w}_fire', 'Fire', A.fire(ld), 'fire') + \
            card(css, f'{mech}_{w}_reload', rl, A.reload(ld), 'reload' if w not in A.ENERGY else 'vent')
        note = ''
        groups.append((WLABEL[w], note, cards))
    # top-mounted third slot
    topw = L.CFG[mech]['top']
    trl = A.reload_label(topw)
    tcards = card(css, f'{mech}_top_fire', 'Fire', A.fire_top(base), 'fire') + \
        card(css, f'{mech}_top_reload', trl, A.reload_top(base), 'reload' if topw not in A.ENERGY else 'vent')
    groups.append((f'Top Slot - {WLABEL[topw]}', 'Roof-mounted third slot.', tcards))
    if mech == 'jackknife':                       # the fixed beam cannon
        ld = _ld('jackknife', 'machinegun')
        cards = card(css, 'jackknife_beamcannon_fire', 'Fire (fixed)', A._beamcannon_fire(ld), 'beam')
        groups.append(('Beam Cannon - FIXED', 'Built into the right arm. Cannot be swapped.', cards))

    secs = '\n'.join(
        f'<section class="cat"><div class="cat-h"><span class="eyebrow">{t}</span>'
        f'{"<p class=blurb>"+s+"</p>" if s else ""}</div><div class="grid">{c}</div></section>'
        for t, s, c in groups)
    nav = '<nav class="nav">' + '<span class="nav-sep">/</span>'.join(
        (f'<span class="nav-cur">{lab}</span>' if k == mech else
         (f'<a href="{URLS[k]}">{lab}</a>' if URLS.get(k) else f'<span class="nav-off">{lab}</span>'))
        for k, lab in NAV) + '</nav>'
    html = TEMPLATE.format(css='\n'.join(css), secs=secs, nav=nav, name=name.upper(), blurb=blurb)
    html = html.encode('ascii', 'xmlcharrefreplace').decode('ascii')
    out = os.path.abspath(f'../loadout_{mech}.html')
    open(out, 'w', encoding='ascii').write(html)
    print(f"{mech:11s} loadout_{mech}.html  {os.path.getsize(out)//1024} KB")


TEMPLATE = r'''<title>HOMESTEAD - Loadout: {name}</title>
<style>
:root{{ --bg:#13100c; --panel:#1c1812; --ink:#f1e8d9; --soft:#a89a86; --line:#322a20;
  --rust:#c9633a; --wheat:#d3a34a; --laser:#b048e8; --beam:#82e0f0; --stage:#20242b; --stage2:#2b3038; }}
:root[data-theme="light"]{{ --bg:#efe7db; --panel:#e5d9c7; --ink:#231c15; --soft:#5c5044; --line:#cbbca6;
  --rust:#b0532c; --wheat:#b8862c; --stage:#dfd4c2; --stage2:#cdbfa8; }}
*{{box-sizing:border-box}} body{{margin:0;background:var(--bg);color:var(--ink);font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5}}
.wrap{{max-width:1180px;margin:0 auto;padding:clamp(20px,4vw,52px)}}
.mono{{font-family:ui-monospace,SF Mono,Menlo,monospace}}
.eyebrow{{font-family:ui-monospace,monospace;text-transform:uppercase;letter-spacing:.2em;font-size:11px;color:var(--wheat);font-weight:600}}
h1{{font-size:clamp(34px,7vw,62px);line-height:1;margin:.2em 0 .2em;font-weight:800;letter-spacing:-.02em;text-transform:uppercase}}
.lede{{max-width:66ch;color:var(--soft);font-size:clamp(15px,1.6vw,18px)}}
.nav{{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:22px 0 4px;font-family:ui-monospace,monospace;font-size:13px}}
.nav a{{color:var(--wheat);text-decoration:none;border-bottom:1px solid transparent}} .nav a:hover{{border-color:var(--wheat)}}
.nav-cur{{color:var(--ink);font-weight:700}} .nav-off{{color:var(--soft)}} .nav-sep{{color:var(--line)}}
.cat{{margin-top:34px}} .cat-h{{border-top:2px solid var(--line);padding-top:14px;margin-bottom:10px}}
.cat-h .eyebrow{{color:var(--rust)}} .blurb{{color:var(--soft);margin:.2em 0;font-size:13.5px}}
.grid{{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(216px,1fr))}}
.card{{margin:0;border:1px solid var(--line);border-radius:11px;overflow:hidden;background:var(--panel);display:flex;flex-direction:column}}
.stage{{flex:1;display:grid;place-items:center;padding:10px;overflow:hidden;background:radial-gradient(120% 120% at 50% 26%,var(--stage2),var(--stage))}}
.st{{overflow:hidden;position:relative}} .st img{{position:absolute;left:0;top:0;max-width:none;display:block;image-rendering:pixelated}}
figcaption{{padding:8px 10px 10px;font-size:12.5px;color:var(--ink);font-weight:600;text-align:center}}
.toggle{{position:fixed;top:14px;right:14px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:20px;padding:7px 13px;cursor:pointer;font-family:ui-monospace,monospace;font-size:12px;z-index:9}}
footer{{margin-top:44px;border-top:2px solid var(--line);padding-top:18px;color:var(--soft);font-size:14px}}
@media (prefers-reduced-motion:reduce){{.st img{{animation:none!important}}}}
{css}
</style>
<button class="toggle" id="tg">theme</button>
<div class="wrap">
  <header><span class="eyebrow">Homestead - Mech Loadout</span>
  <h1>{name}</h1>
  <p class="lede">{blurb} Machine Gun and Force Shield are universal (any slot);
  the rest are this chassis's specials. Each weapon shown firing + reloading. All autoplay.</p>
  {nav}</header>
  {secs}
  <footer><span class="mono">Reload</span> = magazine swap (ballistic) - <span class="mono">Vent</span> = heat purge / recharge (energy).</footer>
</div>
<script>const b=document.documentElement,t=document.getElementById('tg');
t.onclick=()=>{{const d=b.getAttribute('data-theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');b.setAttribute('data-theme',d==='dark'?'light':'dark');}};</script>
'''

if __name__ == '__main__':
    for mk in MECHS:
        build_page(mk)
