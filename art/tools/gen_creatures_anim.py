"""Animated creatures page. Each animation is rendered as a horizontal sprite
sheet (one quantized PNG) and played with CSS steps() — far smaller than GIF,
so a whole roster of loops fits under the artifact size cap. ASCII-only output.
"""
import base64, io, os
from PIL import Image
from anim import union_bounds
from voxel import render_iso
from palette import PAL
import anims_vermin as AV

STAGE = (32, 36, 43)
FRAMES = {'idle': 8, 'run': 12, 'waddle': 12, 'leap': 10, 'spit': 12, 'hurt': 8, 'death': 10}
FPS = {'idle': 8, 'hurt': 14, 'death': 10}   # default 13

def sheet(fn, name, s=6, colors=48, wb=None):
    n = FRAMES.get(name.split('_')[-1], 10)
    frames = [fn(i/n) for i in range(n)]
    if wb is None:
        wb = union_bounds(frames, margin=2)
    imgs = [render_iso(fr, PAL, '', s=s, world_bounds=wb, return_img=True) for fr in frames]
    w, h = imgs[0].size
    strip = Image.new('RGBA', (w*n, h), (0, 0, 0, 0))
    for i, im in enumerate(imgs):
        strip.alpha_composite(im, (i*w, 0))
    bg = Image.new('RGB', strip.size, STAGE); bg.paste(strip, (0, 0), strip)
    q = bg.quantize(colors=colors, method=Image.FASTOCTREE)
    buf = io.BytesIO(); q.save(buf, 'PNG', optimize=True)
    uri = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
    fps = FPS.get(name.split('_')[-1], 13)
    return uri, w, h, n, n/fps

LABELS = {
    'idle': 'Idle', 'run': 'Scuttle-run', 'waddle': 'Waddle', 'leap': 'Leap-bite',
    'spit': 'Spit (mortar arc)', 'hurt': 'Hurt', 'death': 'Death',
}
BLURB = {
    'skitter': 'Fast tick-swarmer - tripod leg gait, pounce bite.',
    'spitter': 'Living mortar - charges, kicks, lobs an acid glob out its back.',
}

def build():
    css = []; sections = []
    for ent, anims in AV.SETS.items():
        # one shared canvas per creature so every action's card is the same size
        allf = []
        for name, fn in anims.items():
            nn = FRAMES.get(name, 10)
            allf += [fn(i/nn) for i in range(nn)]
        ent_wb = union_bounds(allf, margin=2)
        cards = []
        for name, fn in anims.items():
            key = f'{ent}_{name}'
            uri, w, h, n, dur = sheet(fn, key, wb=ent_wb)
            # data-URI lives ONLY in <img src> (host-allowed); CSS animates transform.
            css.append(f"@keyframes k_{key}{{to{{transform:translateX(-{w*n}px)}}}}")
            css.append(f".win_{key}{{width:{w}px;height:{h}px}}")
            css.append(f".win_{key} img{{width:{w*n}px;height:{h}px;"
                       f"animation:k_{key} {dur:.2f}s steps({n}) infinite}}")
            cards.append(f'''<figure class="card">
        <div class="stage"><div class="win win_{key}"><img src="{uri}" alt=""></div></div>
        <figcaption><h3>{LABELS.get(name, name.title())}</h3></figcaption>
      </figure>''')
        sections.append(f'''<section class="cat">
      <div class="cat-head"><span class="eyebrow">{ent} - {len(anims)} actions</span>
      <h2>{ent.title()}</h2><p class="blurb">{BLURB.get(ent, "")}</p></div>
      <div class="grid">{''.join(cards)}</div></section>''')
    html = TEMPLATE.format(css='\n'.join(css), sections='\n'.join(sections))
    html = html.encode('ascii', 'xmlcharrefreplace').decode('ascii')
    out = os.path.abspath('../creatures.html')
    open(out, 'w', encoding='ascii').write(html)
    print("wrote", out, f"({os.path.getsize(out)//1024} KB)")

TEMPLATE = r'''<title>HOMESTEAD - Creature Animations</title>
<style>
:root{{ --bg:#14110d; --panel:#1d1913; --ink:#f0e7d8; --soft:#a89a86; --line:#332b20;
  --rust:#c9633a; --ichor:#84b657; --stage:#20242b; --stage2:#2b3038; }}
:root[data-theme="light"]{{ --bg:#efe7db; --panel:#e4d8c6; --ink:#241d16; --soft:#5c5044;
  --line:#cbbca6; --rust:#b0532c; --ichor:#5f8a3c; }}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--ink);font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5}}
.wrap{{max-width:1180px;margin:0 auto;padding:clamp(20px,4vw,52px)}}
.mono{{font-family:ui-monospace,SF Mono,Menlo,monospace}}
.eyebrow{{font-family:ui-monospace,monospace;text-transform:uppercase;letter-spacing:.2em;font-size:11px;color:var(--rust);font-weight:600}}
h1{{font-size:clamp(32px,6vw,58px);line-height:1;margin:.3em 0 .2em;font-weight:800;letter-spacing:-.02em;text-transform:uppercase}}
h1 .g{{color:var(--ichor)}}
.lede{{max-width:64ch;color:var(--soft);font-size:clamp(15px,1.6vw,18px)}}
.cat{{margin-top:40px}}
.cat-head h2{{font-size:clamp(20px,3vw,28px);margin:.1em 0;font-weight:800;text-transform:uppercase}}
.blurb{{color:var(--soft);margin:.2em 0 14px;max-width:64ch;font-size:14px}}
.grid{{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}}
.card{{margin:0;border:1px solid var(--line);border-radius:13px;overflow:hidden;background:var(--panel)}}
.stage{{aspect-ratio:1/1;display:grid;place-items:center;padding:8px;background:radial-gradient(120% 120% at 50% 25%,var(--stage2),var(--stage))}}
.win{{overflow:hidden;position:relative}}
.win img{{position:absolute;left:0;top:0;max-width:none;display:block}}
figcaption{{padding:9px 12px 12px}}
figcaption h3{{margin:0;font-size:14px}}
.toggle{{position:fixed;top:14px;right:14px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:20px;padding:7px 13px;cursor:pointer;font-family:ui-monospace,monospace;font-size:12px}}
footer{{margin-top:44px;border-top:2px solid var(--line);padding-top:18px;color:var(--soft);font-size:14px}}
@media (prefers-reduced-motion:reduce){{.sprite{{animation:none!important}}}}
{css}
</style>
<button class="toggle" id="tg">theme</button>
<div class="wrap">
  <header>
    <span class="eyebrow">Creature Animations - Build 01</span>
    <h1>The <span class="g">Swarm</span>, Moving</h1>
    <p class="lede">Every action rendered as a looping sprite sheet. First two creatures
    fully rigged and animated; the rest (bruiser, shrieker, burrower, broodmother, big one)
    follow the same pipeline. These autoplay.</p>
  </header>
  {sections}
  <footer><span class="mono">NEXT -&gt;</span> rig + animate the remaining 5 creatures,
  then the mechs' full sets, people, drones, cattle and FX.</footer>
</div>
<script>
const b=document.documentElement,t=document.getElementById('tg');
t.onclick=()=>{{const d=b.getAttribute('data-theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');b.setAttribute('data-theme',d==='dark'?'light':'dark');}};
</script>
'''

if __name__ == '__main__':
    build()
