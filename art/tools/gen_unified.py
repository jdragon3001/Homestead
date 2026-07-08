"""Homestead animation set as 3 linked artifact pages (host caps ~350KB/page):
  machines.html  - 4 mech chassis, full action set (incl. reload)
  swarm.html     - 7 vermin, full action set
  homestead.html - people, cattle, drones
img-data-URI + CSS-transform (host-safe), crisp flat-color voxel sprites. ASCII only.
Run:  python3 gen_unified.py           (build all, no cross-links)
      python3 gen_unified.py link      (rebuild with cross-page nav from URLS below)
"""
import base64, io, os, sys
from PIL import Image
from anim import union_bounds
from voxel import render_iso
from palette import PAL
import anims_mech, anims_vermin, anims_people, anims_cattle, anims_drones

STAGE = (32, 36, 43)
TARGET = 200   # display box (px): each sprite scaled to fit this fully, no cropping
# published artifact URLs (filled after first publish, for cross-page nav)
URLS = {'machines': 'https://claude.ai/code/artifact/b3e1a1bf-fda4-495f-9d37-1c05674de889',
        'swarm': 'https://claude.ai/code/artifact/b389a48f-5021-4e75-bf0a-4b240d17f33b',
        'homestead': 'https://claude.ai/code/artifact/349baeb7-0454-4686-90b3-91d7363141de'}

FR = {'idle': 6, 'hurt': 5, 'hover': 8, 'graze': 7, 'brace': 6, 'scan': 8,
      'walk': 8, 'run': 8, 'fly': 8, 'stomp': 8, 'waddle': 8, 'chomp': 7,
      'fire': 8, 'reload': 9, 'turn': 8, 'death': 8, 'die': 8, 'burst': 8,
      'spit': 10, 'leap': 9, 'charge': 8, 'slam': 9, 'screech': 8, 'dive': 8,
      'drill': 9, 'emerge': 8, 'submerge': 8, 'birth': 8, 'drop': 10,
      'roar': 8, 'panic': 8}
def nframes(name): return FR.get(name, 8)

def sheet(fn, name, wb, s):
    n = nframes(name)
    imgs = [render_iso(fn(i/n), PAL, '', s=s, world_bounds=wb, return_img=True, ss=1, outline_w=1, pad=1) for i in range(n)]
    w, h = imgs[0].size
    strip = Image.new('RGBA', (w*n, h), (0, 0, 0, 0))
    for i, im in enumerate(imgs):
        strip.alpha_composite(im, (i*w, 0))
    bg = Image.new('RGB', strip.size, STAGE); bg.paste(strip, (0, 0), strip)
    q = bg.quantize(colors=32, method=Image.FASTOCTREE)
    buf = io.BytesIO(); q.save(buf, 'PNG', optimize=True)
    uri = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
    return uri, w, h, n, n/13.0

LABELS = {'idle': 'Idle', 'walk': 'Walk', 'run': 'Run', 'fire': 'Fire', 'reload': 'Reload',
          'turn': 'Turn', 'hit': 'Take Hit', 'death': 'Death', 'die': 'Death', 'hurt': 'Hurt',
          'stomp': 'Stomp-walk', 'charge': 'Charge', 'slam': 'Horn Slam', 'hover': 'Hover',
          'fly': 'Fly', 'dive': 'Dive Attack', 'screech': 'Screech', 'drill': 'Drill-bite',
          'emerge': 'Emerge', 'submerge': 'Submerge', 'waddle': 'Waddle', 'birth': 'Birth Spawn',
          'burst': 'Death Burst', 'roar': 'Roar', 'chomp': 'Maw Chomp', 'brace': 'Brace',
          'spit': 'Spit (mortar)', 'leap': 'Leap-bite', 'graze': 'Graze', 'panic': 'Panic-run',
          'chore': 'Field Work', 'scan': 'Scan Sweep', 'drop': 'Airdrop'}
NAMES = {'workhorse': 'Workhorse', 'longstride': 'Longstride', 'widow': 'Widow', 'jackknife': 'Jackknife',
         'skitter': 'Skitter', 'spitter': 'Spitter', 'bruiser': 'Bruiser', 'shrieker': 'Shrieker',
         'burrower': 'Burrower', 'broodmother': 'Broodmother', 'bigone': 'Big One',
         'pilot': 'Pilot', 'spouse': 'Spouse', 'kid': 'Kid', 'cattle': 'Cattle',
         'drone_utility': 'Utility Drone', 'drone_ammo': 'Ammo Drone'}
BLURB = {
    'workhorse': 'Rust-red ranch biped. Gatling + claw.',
    'longstride': 'Blue scout. Long legs, marksman rifle.',
    'widow': 'Olive 4-legged platform. Two side guns.',
    'jackknife': 'Yellow glass-cannon. Hoists an oversized gun.',
    'skitter': 'Fast tick-swarmer. Tripod gait, pounce.',
    'spitter': 'Living mortar. Lobs acid out its back.',
    'bruiser': 'Rhino-beetle charger. Horn slam.',
    'shrieker': 'Moth flyer. Dive + sonic screech.',
    'burrower': 'Centipede sapper. Erupts, drills, submerges.',
    'broodmother': 'Bloated queen. Spawns young, then bursts.',
    'bigone': 'Siege-boss crab-titan. Roar, chomp, brace.',
    'pilot': 'You. Walk, run, work, fall.', 'spouse': 'Homestead partner.',
    'kid': 'The little one.', 'cattle': 'Graze, wander, panic, drop.',
    'drone_utility': 'Recon quad. Hover, fly, scan.', 'drone_ammo': 'Resupply quad. Tethered airdrop.'}

PAGES = {
    'machines': dict(file='machines.html', s=3, favicon='mech',
        eyebrow='Homestead - Machines (1 / 3)', h1='The <span class="r">Machines</span> You Pilot',
        lede='Four agricultural mech chassis, each with its full combat set - idle, walk, fire, '
             'the magazine-swap <strong>reload</strong> (eject old drum, drop the new one, slam the '
             'weapon down to reseat it), a turn, a stagger and a death. Same rig, four very different builds.',
        groups=[('Mechs', 'Every chassis moves to its own geometry.', anims_mech.MECHS)]),
    'swarm': dict(file='swarm.html', s=4, target=154, favicon='bug',
        eyebrow='Homestead - The Swarm (2 / 3)', h1='The <span class="g">Swarm</span>, Moving',
        lede='Seven creatures out of the breach, each a distinct body plan (only one is a bug). '
             'Locomotion, attacks, hurt and death - plus each one\'s signature: the mortar spit, the '
             'horn charge, the sonic screech, the burrow, the birth-spawn, the boss roar.',
        groups=[('Vermin', 'Seven distinct silhouettes.', anims_vermin.SETS)]),
    'homestead': dict(file='homestead.html', s=5, favicon='tractor',
        eyebrow='Homestead - Life (3 / 3)', h1='The <span class="w">Homestead</span>, Alive',
        lede='The people on foot, the herd, and the support drones - everything else that moves '
             'around the farm between waves.',
        groups=[('People', 'On foot.', anims_people.PEOPLE),
                ('Livestock', 'The herd.', anims_cattle.CATTLE),
                ('Drones', 'Automated support quads.', anims_drones.DRONES)]),
}
NAV_ORDER = [('machines', 'Machines'), ('swarm', 'The Swarm'), ('homestead', 'Homestead Life')]


def _nav(cur):
    items = []
    for key, label in NAV_ORDER:
        if key == cur:
            items.append(f'<span class="nav-cur">{label}</span>')
        elif URLS.get(key):
            items.append(f'<a href="{URLS[key]}">{label}</a>')
        else:
            items.append(f'<span class="nav-off">{label}</span>')
    return '<nav class="nav">' + '<span class="nav-sep">/</span>'.join(items) + '</nav>'


def build_page(key):
    cfg = PAGES[key]; css = []; sections = []; total = 0; count = 0
    for title, sub, group in cfg['groups']:
        blocks = []
        for ent, anims in group.items():
            cards = []
            for name, fn in anims.items():
                k = f'{ent}_{name}'; count += 1
                frames = [fn(i/nframes(name)) for i in range(nframes(name))]
                wb = union_bounds(frames, margin=1)      # tight per-anim canvas
                # adaptive render scale so the frame lands near TARGET px (no CSS scaling)
                probe = render_iso(frames[0], PAL, '', s=1, world_bounds=wb, return_img=True, ss=1, outline_w=1, pad=1)
                s = max(2, min(11, round(cfg.get('target', TARGET) / max(probe.size))))
                uri, w, h, n, dur = sheet(fn, name, wb, s)
                total += len(uri)
                css.append(f"@keyframes k_{k}{{to{{transform:translateX(-{w*n}px)}}}}")
                css.append(f".st_{k}{{width:{w}px;height:{h}px}}.st_{k} img{{width:{w*n}px;height:{h}px;animation:k_{k} {dur:.2f}s steps({n}) infinite}}")
                cards.append(f'<figure class="card"><div class="stage"><div class="st st_{k}"><img src="{uri}" alt=""></div></div><figcaption>{LABELS.get(name, name.title())}</figcaption></figure>')
            blocks.append(f'<div class="ent"><div class="ent-h"><h3>{NAMES.get(ent, ent.title())}</h3><p>{BLURB.get(ent, "")}</p></div><div class="grid">{"".join(cards)}</div></div>')
        sections.append(f'<section class="cat"><div class="cat-h"><span class="eyebrow">{title}</span><h2>{title}</h2><p class="blurb">{sub}</p></div>{"".join(blocks)}</section>')
    html = TEMPLATE.format(css='\n'.join(css), sections='\n'.join(sections), nav=_nav(key),
                           eyebrow=cfg['eyebrow'], h1=cfg['h1'], lede=cfg['lede'], count=count)
    html = html.encode('ascii', 'xmlcharrefreplace').decode('ascii')
    out = os.path.abspath('../' + cfg['file'])
    open(out, 'w', encoding='ascii').write(html)
    print(f"{key:10s} {cfg['file']:16s} {os.path.getsize(out)//1024:4d} KB  {count} loops  payload ~{total//1024}KB  s={cfg['s']}")


TEMPLATE = r'''<title>HOMESTEAD - Animations</title>
<style>
:root{{ --bg:#13100c; --panel:#1c1812; --panel2:#221d16; --ink:#f1e8d9; --soft:#a89a86; --line:#322a20;
  --rust:#c9633a; --wheat:#d3a34a; --ichor:#84b657; --stage:#20242b; --stage2:#2b3038; }}
:root[data-theme="light"]{{ --bg:#efe7db; --panel:#e5d9c7; --panel2:#dccbb4; --ink:#231c15; --soft:#5c5044;
  --line:#cbbca6; --rust:#b0532c; --wheat:#b8862c; --ichor:#5f8a3c; --stage:#dfd4c2; --stage2:#cdbfa8; }}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--ink);font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5}}
.wrap{{max-width:1240px;margin:0 auto;padding:clamp(20px,4vw,54px)}}
.mono{{font-family:ui-monospace,SF Mono,Menlo,monospace}}
.eyebrow{{font-family:ui-monospace,monospace;text-transform:uppercase;letter-spacing:.22em;font-size:11px;color:var(--rust);font-weight:600}}
h1{{font-size:clamp(34px,7vw,64px);line-height:.98;margin:.25em 0 .2em;font-weight:800;letter-spacing:-.02em;text-transform:uppercase}}
h1 .g{{color:var(--ichor)}} h1 .r{{color:var(--rust)}} h1 .w{{color:var(--wheat)}}
.lede{{max-width:66ch;color:var(--soft);font-size:clamp(15px,1.6vw,18px)}}
.nav{{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:22px 0 6px;font-family:ui-monospace,monospace;font-size:13px}}
.nav a{{color:var(--wheat);text-decoration:none;border-bottom:1px solid transparent}}
.nav a:hover{{border-color:var(--wheat)}}
.nav-cur{{color:var(--ink);font-weight:700}}
.nav-off{{color:var(--soft)}} .nav-sep{{color:var(--line)}}
.meta{{font-family:ui-monospace,monospace;font-size:13px;color:var(--soft);margin-top:4px}}
.meta b{{color:var(--wheat)}}
.cat{{margin-top:40px}}
.cat-h{{border-top:2px solid var(--line);padding-top:16px;margin-bottom:8px}}
.cat-h h2{{font-size:clamp(22px,3.2vw,32px);margin:.05em 0;font-weight:800;text-transform:uppercase}}
.blurb{{color:var(--soft);margin:.1em 0;max-width:66ch;font-size:14px}}
.ent{{margin-top:24px}}
.ent-h{{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;margin-bottom:12px}}
.ent-h h3{{margin:0;font-size:20px;font-weight:800}}
.ent-h p{{margin:0;color:var(--soft);font-size:13px}}
.grid{{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(216px,1fr))}}
.card{{margin:0;border:1px solid var(--line);border-radius:11px;overflow:hidden;background:var(--panel);display:flex;flex-direction:column}}
.stage{{flex:1;display:grid;place-items:center;padding:10px;overflow:hidden;background:radial-gradient(120% 120% at 50% 26%,var(--stage2),var(--stage))}}
.st{{overflow:hidden;position:relative}}
.st img{{position:absolute;left:0;top:0;max-width:none;display:block;image-rendering:auto}}
figcaption{{padding:8px 10px 10px;font-size:12.5px;color:var(--ink);font-weight:600;text-align:center}}
.toggle{{position:fixed;top:14px;right:14px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:20px;padding:7px 13px;cursor:pointer;font-family:ui-monospace,monospace;font-size:12px;z-index:9}}
footer{{margin-top:50px;border-top:2px solid var(--line);padding-top:20px;color:var(--soft);font-size:14px}}
@media (prefers-reduced-motion:reduce){{.win img{{animation:none!important}}}}
{css}
</style>
<button class="toggle" id="tg">theme</button>
<div class="wrap">
  <header>
    <span class="eyebrow">{eyebrow}</span>
    <h1>{h1}</h1>
    <p class="lede">{lede}</p>
    {nav}
    <p class="meta"><b>{count}</b> looping animations on this page. All autoplay.</p>
  </header>
  {sections}
  <footer><span class="mono">HOMESTEAD</span> - voxel animation set. Rigid parts swung about
  pivots, Teardown-style. Static props (barn, fences, crops, silos) drop in un-animated.</footer>
</div>
<script>
const b=document.documentElement,t=document.getElementById('tg');
t.onclick=()=>{{const d=b.getAttribute('data-theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');b.setAttribute('data-theme',d==='dark'?'light':'dark');}};
</script>
'''

if __name__ == '__main__':
    for key in PAGES:
        build_page(key)
