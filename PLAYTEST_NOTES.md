# PLAYTEST_NOTES — M1 feel review + tuning queue

Reviewer: build agent (scripted bot runs + hands-on browser driving). No redesigns here —
tuning notes only, per §17 ("tune tables, not code").

## Feel review

**The loop reads.** Dusk genuinely changes the mood: light drops, the dome shifts to that
sickly hex green, the radio crackles a landmark, and the red telegraph on the perimeter
pulls your eye. Getting caught mid-field in work loadout at dusk (20 s swap!) produces
exactly the intended panic.

**Combat impact is decent for a blockout.** Autocannon ~2–3 rounds per skitter feels
right; scatter at point-blank shredding legs into drag-crawlers is the best moment in the
slice — the crawler keeps coming and it's gross in the right way. Hit-stop on scatter/
grenade + trauma shake carry a lot. Gibs pop, corpses squash, ichor stains accumulate
around your stand — a night's story is written on the ground by dawn.

**What's missing for shippable feel** (M2 polish targets, not M1 blockers): skitters need
a lunge animation (they speed-burst but don't telegraph), the mech wants firing-arm recoil
kick on the model itself, and dying without a death camera is abrupt — the results panel
just appears.

**Spitters are the design working.** Left alone they measurably melt a field (64→34
plants in 45 s in testing) and the corrode green tint on your paper-doll is legible
threat feedback. Their sac detonation chaining into their own swarm rewards target
priority. Good bones.

**The greed dial works.** Freighter-only seeds mean week 1 income is just the pre-planted
wheat — you feel poor, then you gamble on sugarleaf and the aggro mult makes it a real bet.

## Criterion-1 calibration (median N5–12 / practiced N21+)

Humans weren't available; two scripted proxies bound the range:

- **Competent-proxy** (aim wobble + 30% hesitation, 1 turret, stands in acid, but
  tireless): organic death N22–25 across 3 seeds.
- **Practiced-proxy** (perfect tracking, 5 turrets, scatter order, drone discipline,
  acid-dodging): clears N26 cap without dying → N21 criterion met with margin.

A tireless aimbot is a strong upper bound on a first-run human — no panic, no control
fumbles, no attention splits, perfect dusk alarms every night. Median humans should land
well under the proxy. Whether they land exactly N5–12 needs real hands; the knobs to pull
if they don't are below. **This is the #1 open tuning item for M1 sign-off with humans.**

## Top 10 tuning notes (data-only)

1. **First-run difficulty**: if humans survive past N12 routinely, raise
   `spawn_tables.composition` spitter share at N8 (0.3 → 0.35) before touching the budget
   formula — spitters, not skitter count, are what break camp-and-shoot.
2. **N1–2 are too quiet.** Budget 63 with the 0.6× early surge means ~90 s of nothing at
   night start. Consider `surges[0].rateMult` 0.6 → 0.85 for nights 1–3 worth of drama
   (needs a per-night surge table — M2), or accept it as tutorial breathing room.
3. **Hay-bale turret (200 cr, 120 DPS, infinite ammo) is too much value.** It out-DPSes
   a third of an autocannon for the price of 5 grenades and never reloads. Try 30 dmg →
   24, or range 40 → 32. Watch it, it's the backbone of camping strategies.
4. **Gnaw-attach is the best pressure in the game — lean in.** 0.6/s attach chance at
   2.2 m escalates beautifully. If players learn to sprint-shake trivially, drop the
   shake chance from 0.35/s to 0.25/s.
5. **Acid pool leg damage (20 DPS split across legs)** barely registers on 350 HP legs
   with daily barn repairs. Try 30 DPS, or make CORRODE stacks tick 1.5× on legs —
   spitters should punish static positioning harder.
6. **Grenade pod self-damage** (50% to own cab on close impact) has caught the bot; a
   human will hate it at 110/hit. Maybe 30%.
7. **Quickroot (2 nights, 180 cr) is dead content** next to wheat's food conversion
   (×1.5) — it converts at plain 100 cr/food. Either make quickroot the food crop (×2
   food value, low sale) or drop its seed price to 25.
8. **Ammo drone at 80 cr / 25 s** was never needed before ~N8 (600 AC rounds is a lot).
   Either shrink autocannon reserve to 360 or make night barn-reloads cost credits so the
   drone is the cheap option.
9. **Breach jitter ±20 s reads as a bug** when the telegraph glows but nothing comes for
   20 s after nightfall. Bias `openAtS` to [−20, +5].
10. **WEAKENED is invisible until you read the menu.** The −30% chore speed needs a HUD
    tag stronger than the context-menu line (P-M2 UI note, not data) — meanwhile consider
    2 stacks max instead of unbounded, so recovery feels reachable.

## Bot-run observations worth keeping

- Once cattle die and family shelters, the swarm's ×3 bunker-door weight makes the door
  the whole game — door HP (5000) lasts ~90 s under a N12+ swarm if undefended. That's a
  good clock, but door repair (2 cr/HP = up to 10k cr) is priced like a luxury. Try 1 cr/HP.
- Dawn cleanup reads great: survivors sprinting for the tear as the light comes up.
- 61 FPS vsync-locked with 170 live vermin + full farm render; sim+render CPU measured
  0.69 ms/frame at that load. Perf headroom for M2's 300-cap fights is ~20×.
