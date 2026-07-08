"""Generate the Animation Lab artifact: autoplaying mech GIFs, redesigned
vermin statics, and the full animation checklist. Self-contained, ASCII-only."""
import base64, io, os
from PIL import Image

R = '../renders'
STAGE = (32, 36, 43)

def png_uri(path, maxw=210):
    im = Image.open(path).convert('RGBA')
    if im.width > maxw:
        im = im.resize((maxw, round(im.height*maxw/im.width)), Image.LANCZOS)
    bg = Image.new('RGB', im.size, STAGE); bg.paste(im, (0, 0), im)
    q = bg.quantize(colors=64, method=Image.FASTOCTREE)
    buf = io.BytesIO(); q.save(buf, 'PNG', optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()

def gif_uri(path):
    with open(path, 'rb') as f:
        return "data:image/gif;base64," + base64.b64encode(f.read()).decode()

MECH_ANIMS = [
    ("anim_workhorse_walk.gif", "Walk", "leg swing + body bob + arm counter-sway"),
    ("anim_workhorse_idle.gif", "Idle", "breathing bob, weapon settle"),
    ("anim_workhorse_fire.gif", "Fire", "muzzle flash + gatling recoil + shake"),
]
VERMIN = [
    ("verm_skitter.png", "Skitter", "Fast low tick-swarmer", "6-leg bug (the one buggy one)"),
    ("verm_spitter.png", "Spitter", "Acid artillery", "squat toad-mortar, glowing sacs"),
    ("verm_bruiser.png", "Bruiser", "Armored shock troop", "rhino-beetle charger, horned"),
    ("verm_shrieker.png", "Shrieker", "Flyer", "moth/bat, screaming maw"),
    ("verm_burrower.png", "Burrower", "Sapper", "segmented centipede-worm, drill head"),
    ("verm_broodmother.png", "Broodmother", "Spawner", "bloated termite-queen, egg sac"),
    ("verm_bigone.png", "Big One", "Siege boss", "8-legged crab-titan fortress (no humanoid)"),
]
# checklist: entity -> {anim: state}  (done / next / planned)
CHECK = [
    ("Workhorse mech", "idle*, walk*, fire*, turn, stagger, eject, death"),
    ("Longstride / Widow / Jackknife", "same mech set (rig per chassis)"),
    ("Skitter", "idle, scuttle-run, leap-bite, hurt, death, leg-loss crawl"),
    ("Spitter", "idle, waddle, spit-arc (windup/lob/recover), hurt, death"),
    ("Bruiser", "idle, stomp-walk, charge, slam, armor-break, death"),
    ("Shrieker", "hover, fly, dive-attack, screech (AoE), hurt, death"),
    ("Burrower", "burrow-idle, emerge, drill-bite, submerge, death"),
    ("Broodmother", "waddle, birth-spawn, hurt, death-burst"),
    ("Big One", "siege-walk, roar, maw-chomp, leg-brace, armor-shed, death"),
    ("People", "idle, walk, run, chore, mount, carry, die"),
    ("Drones", "hover, fly, rotor-spin, deploy/drop"),
    ("Cattle", "graze, walk, panic-run, die"),
    ("FX", "breach open/pulse, gib burst, silo-cannon fire, dome shimmer, crop sway"),
]

def build():
    mech = "".join(f'''<figure class="card anim">
      <div class="stage"><img src="{gif_uri(R+'/'+f)}" alt="{t}"></div>
      <figcaption><span class="chip live">LIVE</span><h3>{t}</h3><p>{d}</p></figcaption>
    </figure>''' for f, t, d in MECH_ANIMS)
    verm = "".join(f'''<figure class="card">
      <div class="stage"><img src="{png_uri(R+'/'+f)}" alt="{t}"></div>
      <figcaption><span class="chip new">NEW</span><h3>{t}</h3><p>{d}<br><span class="note">{n}</span></p></figcaption>
    </figure>''' for f, t, d, n in VERMIN)
    rows = "".join(f'''<tr><td>{e}</td><td class="mono">{a}</td></tr>''' for e, a in CHECK)
    html = TEMPLATE.format(mech=mech, verm=verm, rows=rows)
    html = html.encode('ascii', 'xmlcharrefreplace').decode('ascii')
    out = os.path.abspath('../anim.html')
    open(out, 'w', encoding='ascii').write(html)
    print("wrote", out, f"({os.path.getsize(out)//1024} KB)")

TEMPLATE = r'''<title>HOMESTEAD - Animation Lab</title>
<style>
:root{{ --bg:#14110d; --panel:#1d1913; --ink:#f0e7d8; --soft:#a89a86; --line:#332b20;
  --rust:#c9633a; --wheat:#d3a34a; --ichor:#84b657; --live:#e0574a; --stage:#20242b; --stage2:#2b3038; }}
:root[data-theme="light"]{{ --bg:#efe7db; --panel:#e4d8c6; --ink:#241d16; --soft:#5c5044;
  --line:#cbbca6; --rust:#b0532c; --wheat:#b8862c; --ichor:#5f8a3c; --live:#c14434; }}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--ink);font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5}}
.wrap{{max-width:1180px;margin:0 auto;padding:clamp(20px,4vw,52px)}}
.mono{{font-family:ui-monospace,SF Mono,Menlo,Consolas,monospace}}
.eyebrow{{font-family:ui-monospace,monospace;text-transform:uppercase;letter-spacing:.22em;font-size:11px;color:var(--rust);font-weight:600}}
h1{{font-size:clamp(32px,6vw,60px);line-height:1;margin:.3em 0 .2em;font-weight:800;letter-spacing:-.02em;text-transform:uppercase}}
h1 .rust{{color:var(--rust)}}
.lede{{max-width:64ch;color:var(--soft);font-size:clamp(15px,1.6vw,18px)}}
.cat{{margin-top:44px}}
.cat h2{{font-size:clamp(21px,3vw,30px);margin:.1em 0;font-weight:800;text-transform:uppercase}}
.blurb{{color:var(--soft);margin:.2em 0 16px;max-width:64ch}}
.grid{{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}}
.card{{margin:0;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--panel)}}
.card.anim{{border-color:var(--live)}}
.stage{{aspect-ratio:1/1;display:grid;place-items:center;padding:10px;background:radial-gradient(120% 120% at 50% 22%,var(--stage2),var(--stage))}}
.stage img{{max-width:100%;max-height:100%;object-fit:contain;image-rendering:auto;filter:drop-shadow(0 8px 10px rgba(0,0,0,.4))}}
figcaption{{padding:11px 13px 14px}}
figcaption h3{{margin:.3em 0 .15em;font-size:16px}}
figcaption p{{margin:0;font-size:12.5px;color:var(--soft)}}
.note{{color:var(--wheat);font-size:11.5px}}
.chip{{display:inline-block;font-family:ui-monospace,monospace;font-size:10px;text-transform:uppercase;letter-spacing:.14em;padding:2px 8px;border-radius:20px;color:var(--bg);font-weight:700}}
.chip.live{{background:var(--live)}} .chip.new{{background:var(--ichor)}}
table{{width:100%;border-collapse:collapse;margin-top:8px;font-size:14px}}
td{{border-top:1px solid var(--line);padding:9px 10px;vertical-align:top}}
td:first-child{{font-weight:700;width:34%}}
td.mono{{color:var(--soft);font-size:12.5px}}
.legend{{color:var(--soft);font-size:12.5px;margin-top:10px}}
.toggle{{position:fixed;top:14px;right:14px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:20px;padding:7px 13px;cursor:pointer;font-family:ui-monospace,monospace;font-size:12px}}
footer{{margin-top:48px;border-top:2px solid var(--line);padding-top:20px;color:var(--soft);font-size:14px}}
</style>
<button class="toggle" id="tg">theme</button>
<div class="wrap">
  <header>
    <span class="eyebrow">Animation Lab - Build 01</span>
    <h1>Motion <span class="rust">&amp; Redesigns</span></h1>
    <p class="lede">The voxel animation rig is live - rigid parts swing about pivots
    (Teardown-style), composited per frame into autoplaying loops. Below: the first
    working mech animations, the <strong>redesigned creatures</strong> (varied body
    plans, no more all-spiders, Big One is now a crab-titan not a humanoid), and the
    full checklist of every animation each entity needs.</p>
  </header>

  <section class="cat">
    <span class="eyebrow">Live - rig proof</span>
    <h2>Mech Animations</h2>
    <p class="blurb">Workhorse chassis. These autoplay. The same rig drives the other
    three chassis; each entity gets its full action set next.</p>
    <div class="grid">{mech}</div>
  </section>

  <section class="cat">
    <span class="eyebrow">Approve these first</span>
    <h2>Redesigned Vermin</h2>
    <p class="blurb">Distinct silhouettes so the swarm never reads as one bug. Only the
    Skitter stays buggy. Confirm these before I animate them.</p>
    <div class="grid">{verm}</div>
  </section>

  <section class="cat">
    <span class="eyebrow">Scope</span>
    <h2>Animation Checklist</h2>
    <p class="blurb">Every action every moving entity needs. <span class="mono">*</span> = done.</p>
    <table><tbody>{rows}</tbody></table>
    <p class="legend">Static props (barn, crates, fences, trees, silo...) need no animation -
    they drop straight in. Everything above is the animation work.</p>
  </section>

  <footer><span class="mono">NEXT -&gt;</span> rig the other 3 mechs + all creatures,
  author each action, and fill this page with autoplaying loops for the whole roster.</footer>
</div>
<script>
const b=document.documentElement,t=document.getElementById('tg');
t.onclick=()=>{{const d=b.getAttribute('data-theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');b.setAttribute('data-theme',d==='dark'?'light':'dark');}};
</script>
'''

if __name__ == '__main__':
    build()
