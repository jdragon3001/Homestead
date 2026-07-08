"""Mech arsenal preview: the 10 weapons + loadout rules. Static renders,
img-data-URI (host-safe), ASCII-only."""
import base64, io, os
from PIL import Image
from voxel import render_iso
from palette import PAL
import asset_weapons as W

STAGE = (32, 36, 43)

def uri(name, s=10):
    im = render_iso(W.BUILD[name](), PAL, '', s=s, return_img=True, ss=1, outline_w=1, pad=1)
    bg = Image.new('RGB', im.size, STAGE); bg.paste(im, (0, 0), im)
    q = bg.quantize(colors=32, method=Image.FASTOCTREE)
    buf = io.BytesIO(); q.save(buf, 'PNG', optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode(), im.size

WEAPS = {
    'machinegun': ('Machine Gun', 'LIGHT', 'Six-barrel gatling. The only light gun - fits any slot on any mech.'),
    'shield': ('Force Shield', 'LIGHT', 'Front-facing energy barrier. Universal - any slot, any mech.'),
    'laser': ('Laser Cannon', 'WORKHORSE', 'Continuous purple beam. Focusing rings, hot lens.'),
    'grenade': ('Grenade Launcher', 'WORKHORSE', 'Wide-bore lobber with a revolver drum.'),
    'sword': ('Energy Sword', 'LONGSTRIDE', 'Melee blade, glowing cutting edge. Swing attack.'),
    'railgun': ('Railgun', 'LONGSTRIDE', 'Twin-rail marksman gun. Charges, then a piercing shot.'),
    'rocketpod': ('Rocket Pod x36', 'WIDOW', 'Six-by-six tube barrage. Salvo of 36 rockets.'),
    'flak': ('Flak Cannon', 'WIDOW', 'Four splayed barrels. Exploding spread.'),
    'beamcannon': ('Beam Cannon', 'JACKKNIFE - FIXED', 'Built-in heavy cannon. Big exploding beam. Cannot be removed.'),
    'plasma': ('Plasma Mortar', 'JACKKNIFE', 'Angled tube, lobbed plasma glob.'),
}
GROUPS = [
    ('Light - universal', 'Mount in ANY slot on ANY mech.', ['machinegun', 'shield']),
    ('Workhorse specials', '1 slot (gun arm). Claw arm fixed.', ['laser', 'grenade']),
    ('Longstride specials', '1 slot (right arm). Claw arm fixed.', ['sword', 'railgun']),
    ('Widow specials', '2 slots (both side arms).', ['rocketpod', 'flak']),
    ('Jackknife', 'Beam Cannon fixed on the right; 1 swap slot on the left.', ['beamcannon', 'plasma']),
]
LOADOUT = [
    ('Workhorse', '1 slot', 'MG / Shield / Laser / Grenade'),
    ('Longstride', '1 slot', 'MG / Shield / Sword / Railgun'),
    ('Widow (tank)', '2 slots', 'each: MG / Shield / Rocket Pod / Flak'),
    ('Jackknife', 'fixed + 1 slot', 'Beam Cannon (fixed) + [MG / Shield / Plasma]'),
]

def build():
    secs = []
    for title, sub, keys in GROUPS:
        cards = []
        for k in keys:
            u, (w, h) = uri(k)
            nm, tag, desc = WEAPS[k]
            chip = 'fixed' if 'FIXED' in tag else ('light' if tag == 'LIGHT' else 'spec')
            cards.append(f'''<figure class="card"><div class="stage"><img src="{u}" alt=""></div>
              <figcaption><span class="chip {chip}">{tag}</span><h3>{nm}</h3><p>{desc}</p></figcaption></figure>''')
        secs.append(f'''<section class="cat"><div class="cat-h"><span class="eyebrow">{title}</span>
          <p class="blurb">{sub}</p></div><div class="grid">{''.join(cards)}</div></section>''')
    rows = ''.join(f'<tr><td>{a}</td><td class="mono">{b}</td><td class="mono">{c}</td></tr>' for a, b, c in LOADOUT)
    html = TEMPLATE.format(secs='\n'.join(secs), rows=rows)
    html = html.encode('ascii', 'xmlcharrefreplace').decode('ascii')
    out = os.path.abspath('../weapons.html')
    open(out, 'w', encoding='ascii').write(html)
    print('wrote', out, f'({os.path.getsize(out)//1024} KB)')

TEMPLATE = r'''<title>HOMESTEAD - Mech Arsenal</title>
<style>
:root{{ --bg:#13100c; --panel:#1c1812; --ink:#f1e8d9; --soft:#a89a86; --line:#322a20;
  --rust:#c9633a; --wheat:#d3a34a; --laser:#b048e8; --beam:#82e0f0; --stage:#20242b; --stage2:#2b3038; }}
:root[data-theme="light"]{{ --bg:#efe7db; --panel:#e5d9c7; --ink:#231c15; --soft:#5c5044;
  --line:#cbbca6; --rust:#b0532c; --wheat:#b8862c; --stage:#dfd4c2; --stage2:#cdbfa8; }}
*{{box-sizing:border-box}} body{{margin:0;background:var(--bg);color:var(--ink);font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5}}
.wrap{{max-width:1180px;margin:0 auto;padding:clamp(20px,4vw,52px)}}
.mono{{font-family:ui-monospace,SF Mono,Menlo,monospace}}
.eyebrow{{font-family:ui-monospace,monospace;text-transform:uppercase;letter-spacing:.2em;font-size:11px;color:var(--rust);font-weight:600}}
h1{{font-size:clamp(32px,6vw,58px);line-height:1;margin:.25em 0 .2em;font-weight:800;letter-spacing:-.02em;text-transform:uppercase}}
h1 .l{{color:var(--laser)}} h1 .b{{color:var(--beam)}}
.lede{{max-width:66ch;color:var(--soft);font-size:clamp(15px,1.6vw,18px)}}
.cat{{margin-top:38px}} .cat-h{{border-top:2px solid var(--line);padding-top:14px;margin-bottom:12px}}
.cat-h .eyebrow{{color:var(--wheat)}} .blurb{{color:var(--soft);margin:.2em 0;font-size:14px}}
.grid{{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}}
.card{{margin:0;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--panel)}}
.stage{{aspect-ratio:4/3;display:grid;place-items:center;padding:12px;background:radial-gradient(120% 120% at 50% 30%,var(--stage2),var(--stage))}}
.stage img{{max-width:100%;max-height:100%;object-fit:contain;image-rendering:pixelated;filter:drop-shadow(0 6px 8px rgba(0,0,0,.4))}}
figcaption{{padding:11px 13px 14px}} figcaption h3{{margin:.35em 0 .2em;font-size:16px}} figcaption p{{margin:0;font-size:12.5px;color:var(--soft)}}
.chip{{display:inline-block;font-family:ui-monospace,monospace;font-size:9.5px;text-transform:uppercase;letter-spacing:.12em;padding:2px 7px;border-radius:20px;color:var(--bg);font-weight:700}}
.chip.light{{background:var(--beam)}} .chip.spec{{background:var(--wheat)}} .chip.fixed{{background:var(--rust)}}
table{{width:100%;border-collapse:collapse;margin-top:10px;font-size:14px}} td,th{{border-top:1px solid var(--line);padding:9px 10px;text-align:left;vertical-align:top}}
th{{color:var(--soft);font-family:ui-monospace,monospace;font-size:11px;text-transform:uppercase;letter-spacing:.1em}}
td:first-child{{font-weight:700}} td.mono{{color:var(--soft);font-size:12.5px}}
.toggle{{position:fixed;top:14px;right:14px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:20px;padding:7px 13px;cursor:pointer;font-family:ui-monospace,monospace;font-size:12px}}
footer{{margin-top:44px;border-top:2px solid var(--line);padding-top:18px;color:var(--soft);font-size:14px}}
</style>
<button class="toggle" id="tg">theme</button>
<div class="wrap">
  <header><span class="eyebrow">Homestead - Mech Arsenal</span>
  <h1>Swap the <span class="l">Guns</span>, <span class="b">Read</span> the Slots</h1>
  <p class="lede">Ten weapons. Two are light and universal (machine gun, shield) - they drop into
  any slot on any chassis. The rest are chassis-specific specials that can't be cross-mounted.
  Static looks below; fire animations + on-mech loadouts come next.</p></header>
  {secs}
  <section class="cat"><div class="cat-h"><span class="eyebrow">Loadout rules</span></div>
  <table><thead><tr><th>Mech</th><th>Slots</th><th>Can mount</th></tr></thead><tbody>{rows}</tbody></table>
  </section>
  <footer><span class="mono">NEXT -&gt;</span> mount each weapon on its mech + author fire animations
  (laser beam, exploding beam, 36-rocket salvo, sword swing, shield shimmer, flak spread, plasma lob).</footer>
</div>
<script>const b=document.documentElement,t=document.getElementById('tg');
t.onclick=()=>{{const d=b.getAttribute('data-theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');b.setAttribute('data-theme',d==='dark'?'light':'dark');}};</script>
'''

if __name__ == '__main__':
    build()
