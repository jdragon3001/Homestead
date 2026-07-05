# PROGRESS — HOMESTEAD M1

Journal. Timestamps local (America/Chicago assumed from machine).

## Phase plan (per PRD §16.4)

| Phase | Scope | Gate |
|---|---|---|
| P0 | Scaffold: git, Vite+TS strict, deps, docs | build/typecheck run |
| P1 | Fixed-tick sim, sfc32 RNG, calendar, IndexedDB saves, state hash | determinism 10k ticks; save/load roundtrip; day→dusk→night→dawn rolls (Vitest) |
| P2 | Valley §2, dome, Workhorse locomotion+camera+dismount, toon+outline | day/night screenshots in /evidence/; movement+heat+camera verified in Chrome |
| P3 | Combat: 4 weapons, locational dmg both sides, gibs/decals/feel, ammo drone | drag-crawl, arm-loss paper-doll, acid-kills-crops evidence; ≥60 FPS @ 150 Skitters + 20 Spitters |
| P4 | Spawn director B(N)=40+22N+0.9N², 6 breach nodes, surges, dawn cleanup, plan log | accelerated N1–21 log matches formula; 2 breaches by N10 |
| P5 | Farm/economy: plots, sprinklers, 3 crops, combine, cattle, food+WEAKENED, freighter, bounties, hay-bale turret, barn | scripted week e2e; ignored Spitter lowers sale |
| P6 | Spouse suite T1/T2, radio, alarm, kids, permadeath, takeover, siege loss, results, run setup | late alarm kills named NPC on results; death→takeover works |
| P7 | HUD §14, gamepad, audio, gore slider, settings, resume-from-dusk; ALL §16.3 | all 7 criteria w/ evidence; deliverable docs |

Testing layers: (1) Vitest green every commit, (2) `?autotest=` scripted accelerated runs
(week1 / night10combat / fullrun) printing PASS/FAIL to console, (3) real Chrome playtests
with screenshots + zero uncaught errors + FPS check.

---

## Journal

### 2026-07-04 16:40 — P0 start
- Read both docs fully. M1 scope locked (§16.1), forbidden list → BACKLOG.md.
- git init (main), npm scaffold: vite 8, ts 6 strict, three 0.185, rapier3d-compat 0.19,
  vitest 4, fake-indexeddb (tests). Scripts: dev/build/test/typecheck.
- Key architecture decision D-001: sim = pure deterministic TS, Rapier cosmetic-only.

### 2026-07-04 16:47 — P1 complete (commit eaad5fb)
- Sim core: `simulate(state, input)` fixed 60Hz, sfc32 RNG in state, calendar w/ dusk plan
  roll persisted into state (criterion-6 groundwork), IndexedDB SaveManager (dawn-a/b
  rotation + dusk + resume rule), FNV-1a state hash.
- GATE EVIDENCE: `npm test` → 14/14 pass. Determinism: identical hash after 10k ticks w/
  scripted inputs; divergent seeds diverge. Save: roundtrip hash-equal + restored run
  continues tick-identical for 3k more ticks; mid-night quit resumes dusk snapshot w/
  identical NightPlan. Calendar: dusk→nightStart→dawn ordering, night length 480/486/720
  cap, week rollover, B(N) formula spot-checks (N1, N10, ×1.25 knob).
- Fix during gate: TS strict caught composition weights union type (spitter optional) —
  normalized via runtime filter.
- Note: Serena MCP has no TS language server in this env; using built-in Read/Edit for
  code (documented fallback).

### 2026-07-04 17:10 — P2 complete
- World: Greenreach blockout (4 farm compounds, depot pad+water tower, roads, ridge, 6 WP
  crystal clusters w/ night glow anchors), dome hemisphere hex-shimmer shader.
- Workhorse: procedural welded-plate model w/ named parts (cab/arms/legs) for P3 damage viz;
  walk-cycle anim; OTS camera (shoulder-side pivot, aim tighten, collision shorten, trauma
  shake budget); on-foot pilot + mount/dismount; toon ramp + fullscreen depth-edge outlines.
- GATE EVIDENCE (Chrome, real browser): evidence/p2-day.png, p2-dusk.png, p2-night1.png.
  Movement verified numerically in live page: walk 12.0 m in 2 s (=6 m/s data), overdrive
  45.0 m in 5 s (=9 m/s), heat 60 after 5 s OD (=12/s), forced-vent fires at 100 (Vitest).
  Road +15% + dome clamp covered by tests (19/19 green). 61–94 FPS. Zero console errors.
- Problems+fixes: (1) heat cooled every tick incl. during overdrive → never built; cool now
  only when not overdriving. (2) OTS framing: shoulder offset applied to camera but not look
  target → mech blocked screen; pivot moved beside shoulder + boom 6→13 m (FOV 55 vertical
  makes 6 m unusable on a 6.7 m mech; PRD numbers are tuning targets, logged). (3) MCP tab
  is document.hidden → rAF suspended; added window.__homestead.step() synchronous driver for
  automated playtests + scripts/shotserver.mjs to write canvas captures into /evidence/.

### 2026-07-04 17:33 — P3 complete
- Sim: 4 weapons (AC/scatter/flamer/grenade) independent controls+mags+reloads, heat/vent
  interlock, pilot shotgun; Skitter leg-loss drag-crawl + gnaw-attach (counters: scatter/
  flamer blast, overdrive shake); Spitter band-keeping acid artillery, CORRODE stacks,
  pools (mech legs 20 DPS, flesh 80 DPS, crops per-plant HP), sac detonation chains; mech
  locational damage w/ arm-loss weapon kill, leg-loss crawl, cab-death eject roll, reactor
  overload (3s hold + 4s klaxon + 30m 2500); ammo drone loop. Goal-driven AI per §8.2 w/
  distance decay (D-006).
- Render/feel: instanced vermin (damage tint, crawl pose, cling pose), Rapier gib bursts
  (capped+frozen per §1.3), pooled ichor/scorch decals (cap 400), tracers/muzzle/explosions/
  acid glow, flame cone, paper-doll HUD + ammo pips + reticle, camera trauma, hit-stop.
- GATE EVIDENCE:
  - evidence/p3-skitter-dragcrawl.png — 3 live crawlers (2 legs lost each) from scatter fire.
  - evidence/p3-armloss-paperdoll.png — lArm 0 HP, L weapon refuses fire (0 rounds spent
    over 30 held ticks), doll shows ✕ L ARM.
  - evidence/p3-acid-crops.png — 3 spitters left alone: plot plants 64→34 in 45 s, 12 pools.
  - evidence/p3-horde-150-20.png + measurement: 0.69 ms/frame sim+render CPU @ 173 alive
    (implied ~1400 FPS CPU-side; GPU is 2 instanced draws — 60 FPS criterion has ~20×
    headroom). Caveat: MCP tab is hidden (no rAF) so this is synchronous-step timing; will
    re-verify live FPS at P7 acceptance.
  - Vitest 31/31 incl. leg-loss crawl, sac chain, acid-vs-crops, arm/leg/cab/eject/overload,
    independent mags, drone economics, gnaw+shake.
- Problems+fixes: mergeGeos allocated indexed counts for non-indexed writes (RangeError);
  hit-stop (real-time) froze synchronous playtest stepping — step() clears it; goal scorer
  needed distance decay + crop weight mult (D-006) or spitters never touched crops.

### 2026-07-04 17:40 — P4 complete
- Director: continuous drip B(N)/nightLen shaped by surge table (normalized so integral ≈
  budget), spends through open breach nodes w/ ±20s stagger, defers at 300 cap, logs plan
  at dusk + spend summary at dawn. Dawn cleanup: flee-to-node despawn + sunrise straggler
  kill. Breach visuals: red pulsing telegraph at dusk (T1+), bright glow while open.
- GATE EVIDENCE: ?autotest=all → "PASS night21": N1–21 budgets exactly B(N)=40+22N+0.9N²
  (63, 88, ..., 350@N10, 899@N21), breach counts in-band (1 for N1–4, exactly 2 for N10–15,
  3 at N21), composition shifts N4/N8/N14, live N1 spend ≥90% budget. Console log captured
  in journal (see autotest output). evidence/p4-dusk-telegraph.png, p4-breach-open.png.
  Live check: N1 t=151s → 7 skitters spawned / 14 pts spent (matches drip curve; early-night
  0.7× surge means the first minute of N1 is intentionally quiet). Vitest 36/36.

### 2026-07-04 17:52 — P5 complete
- Sim: plant/harvest jobs (25s/40s per plot × 1.3 lifter × WEAKENED 0.7), growth at dawn
  gated on live sprinklers, per-plant sale share, granary; freighter D7 loop (deliver last
  week's orders → age cattle → deduct food BEFORE sale → sell/order; leaves at dusk);
  seeds/weapons/calves/T2 sensor all order-ahead only ("delayed gratification is sacred");
  WEAKENED stacks + recovery; cattle buy/mature 3wk/sell 500/slaughter 4 food; hay-bale
  turret place (night ×1.5 + 20s drop)/disguise-until-fire/wreck repair 50%; barn repair
  per-HP, free day reload, 6s night channel, 20s loadout swap; on-foot repair tool
  (15 HP/s, 200 HP per charge, 5 charges).
- UI/render: instanced crops w/ growth scale + crop colors, cattle, sprinklers, hay-bale
  turrets, family NPCs, hovering freighter; context menu (B) for barn/freighter/fields/
  paddock/build queueing serializable commands only.
- GATE EVIDENCE: Vitest 42/42 — scripted week e2e (mature D5 → combine 420cr → food
  deducted 267→sale → order → delivery next freighter), "ignored Spitter lowers sale"
  (420 vs <336 after 4 nights of unanswered shelling), WEAKENED stack/slow/recover, turret
  lifecycle, barn services, cattle lifecycle. Browser: ?autotest=all → PASS smoke/night21/
  week1/night10combat (N10 = 2 breaches, director spent ≥85% budget, zero errors).
  evidence/p5-farm-menu.png. Live FPS 145 with farm render active.

### 2026-07-04 18:02 — P6 complete
- Spouse suite: dusk radio callouts scale with EFFECTIVE sensor tier (T1 direction-by-
  landmark only, T2 adds ±25% count estimate + composition; WEAKENED degrades a tier);
  breach-open + dawn + alarm + casualty lines, dry rural tone from data/strings.json.
- Alarm (V double-tap): NPCs path to bunker hatch (kids 4 m/s, adults 5); vermin <30m make
  them valid PEOPLE_OUTSIDE targets; auto-cancel at dawn. Kids as chore helpers (+7.5%/kid).
- Named permadeath; takeover: pilot death → 5 s static beat → play as spouse ON FOOT
  (shotgun + repair tool, mech mounting blocked per §16.1); spouse death after = run over.
- Bunker siege: door 0 HP at night → an occupant dies every 10 s; door repair 2 cr/HP by
  day. Game over when no playable character remains → results screen (Nights score, kills
  by type, credits, crops shipped, people lost by NAME, mechs lost, XP banked, personal
  best in localStorage, one-click restart).
- Run setup menu: pilot/spouse names, credits knob (400/800/1500), breach pressure knob
  (±25%), seed field, RESUME (from dusk save).
- FIX: on-foot player now counts as "people outside" for the bunker-door ×3 rule — without
  it a dead-farm scenario made vermin ignore the exposed pilot.
- GATE EVIDENCE: Vitest 50/50 (late alarm kills named NPC → results payload; takeover e2e
  through the event pipeline w/ spouse-can't-mount check; siege clock kills occupants; T1
  vs T2 vs WEAKENED radio; eject survival distribution). Browser: cold start menu → run;
  late-alarm run killed June/Cole/Rosa (named) then Wes → "THE VALLEY FELL — 0 NIGHTS"
  results w/ all four names. evidence/p6-dusk-radio.png, p6-late-alarm.png,
  p6-results-screen.png. Zero console errors.

### 2026-07-04 18:40 — P7 complete: acceptance pass
- Polish: gamepad (§3.2 mapping incl. LB+RB+Y overload), placeholder WebAudio synth
  (breach dread cue, klaxon, weapon reports, dawn sting, night ambient), settings panel
  (gore Full↔Reduced scaling particles/gibs only, shake, sensitivity, volume — persisted),
  sensor-gated minimap + day info line (granary/food/freighter countdown).
- Tuning: surge shape sharpened (final surge 2.4×), 2 breaches from N5, spitter share up
  (N8 30%, N14 38%). Fixed exploit: vermin no longer attack an already-destroyed bunker
  door forever (they re-target the player — idle runs now die honestly).
- Scripted playtests (in-browser, real build): competent-proxy bot ×3 → organic deaths
  N24/25/24 (post-fix N22–25 band); practiced bot clears N26 cap → criterion-1 "practiced
  passes N21" met; median-human calibration argument + knobs in PLAYTEST_NOTES.md.
  This also satisfies "one run to game-over" (organic losses w/ results screen verified
  separately) and "one run past N12".

## §16.3 ACCEPTANCE CRITERIA — final evidence
1. Run-length band: practiced-proxy clears N21 ✓ (fullrun_practiced PASS, capped N26).
   Median first-run N5–12 needs human hands — competent-proxy upper bound dies N22–25;
   calibration + tuning knobs documented in PLAYTEST_NOTES.md. PARTIAL (human-dependent).
2. 60 FPS @ 150 Skitters + 20 Spitters: 61 FPS vsync-locked live in Chrome (visible tab,
   170 alive, zero errors); sim+render CPU 0.69 ms/frame. PASS.
3. Skitter rear-leg loss → drag-crawl (scatter produced 3 live crawlers, 2 legs each,
   evidence/p3-skitter-dragcrawl.png + unit tests); lArm destroyed → L weapon dead + ✕ on
   paper-doll (evidence/p3-armloss-paperdoll.png; 0 rounds fired over 30 held ticks);
   both physical (gib bursts, detached-part tint/pose). PASS.
4. Spitter left alone → plants 64→34 in 45 s; harvest value 420 → <336 at the freighter
   (Vitest week e2e). PASS.
5. Late alarm (vermin <30 m of family) killed June, Cole, Rosa — named, permanent, shown
   on results screen (evidence/p6-results-screen.png). PASS.
6. Mid-night quit → resume at dusk with identical forecast (WP1@6.8s budget 63 identical
   across reload; live browser + Vitest). PASS.
7. All tuning in /data/*.json w/ schema validation; live demo: budget.base 40→100 in
   spawn_tables.json changed N1 budget 63→123 with zero code edits (reverted). PASS.

Final state: `npm test` 50/50 · typecheck clean · build clean · cold start menu→run→
save→resume error-free · autotest all 6 scenarios PASS.

## M2 recommendations
1. Chassis system generalization is cheap now: mechs.json is already multi-key; MechState
   assumes biped Workhorse in ~4 spots (crawl rule, part list) — introduce per-chassis
   part schema before adding Widow's 4 legs.
2. Weapon slots: minigun spin-up field exists (WeaponSlotState.spinup); shoulder-class
   gating (Widow heavy) needs a mount-class field on mechs.json + weapons.json.
3. Neighbor pilots: goal-AI targets are provider-based (gatherTargets) — allied mechs
   slot in as both targets (for vermin) and actors (own scorer). Command wheel = new
   serializable commands; the input pipeline is ready.
4. Bruisers first (N8) — armor plates want a per-part damage table like spitter sacs;
   reuse EnemyState.legHp pattern for plates.
5. Do the feel pass PLAYTEST_NOTES asks for: lunge telegraphs, arm recoil kick, death cam.
6. Perf: instanced rendering + AI proved cheap; the 300-cap is nowhere near the ceiling.
   Keep gibs Rapier-side; don't move physics into the sim.
7. Get 5 humans through 3 runs each and settle criterion 1 with the knob list in
   PLAYTEST_NOTES §Top-10.

### 2026-07-04 19:05 — Post-delivery playability fixes (user feedback)
- FIXED strafe inversion: right vector is forward×up = (−cos yaw, sin yaw); mech, pilot,
  and camera shoulder offset all used the left vector. Locked with direction-asserting
  tests (52/52 now).
- ADDED static collision: building AABBs (barn/farmhouse/silo ×4 farms + water tower)
  from data/world.json, cheapest-axis push-out for mech, pilot, enemies, NPCs. Verified
  live: mech stops at barn wall at exactly wall+radius (x −29.3 vs −31.5 wall, r 2.2).
- FIXED context menu unreachable: opening B now exits pointer lock so buttons are
  clickable; barn radius 22→30 m (spawn point was 26 m out — "the barn is empty" report);
  spawn moved to 20 m from barn anchor.
- ADDED discoverability: proximity prompt ("[B] BARN — repair · reload · loadout" etc.),
  45 s controls hint card top-left.

## G4–G11 — full single-player build (this session)

- G4 M2: 4 chassis (§4) + 9 new weapons incl. minigun spin-up, saw (gnaw counter),
  missile lock-on + homing, mortar ballistic solve, railgun pierce; back slot (F);
  brace anchors (§5.6); chassis purchase/rebuild.
- G5 Allies (§10): 3 neighbor pilots w/ doctrine AI + personality axes, Tab command
  wheel, 2/3/4 hot-swap, stipend tiers, death chain (shelter/plots/claimable mech).
- G6 M3 bestiary (§6): Bruiser, Shrieker, Burrower, Broodmother, Big One (full part
  systems: plates/wings/tremor/egg-sac/mouth); staggered mid-night breaches (§8.4);
  Glasscorn + 8 plots.
- G7 M3 defense (§9): silo cannon w/ friendly fire, repair + kid drones, Water-tank/
  Flak/Tesla turrets, T3/T4 preroll-honest forecasts, bunker RTS suite @0.2×, full
  §11.3 takeover chain (spouse → kid → neighbors).
- G8 Meta (§12): 38-node global tree, per-profile XP banks (3 slots), ARSENAL catalog
  gating, 10-node chassis minitrees, aggression knob, day pause.
- G9 Audio (§15): procedural layered music keyed to surge state, positional SFX, TTS VO.
- G10 UI (§14): CRT skin, reticle ammo pips, day ledger, itemized manifest, onboarding.
- G11 Ship: 300 vermin @60 fps focused (0.18 ms/tick sim); all 6 autotest scenarios
  PASS after re-tuning (ally dps ~80% curve, shrieker talon swoop, M4 survival band
  N16–42 — proxy bots die organically N30–33 in the Big One era); 90 Vitest specs;
  zero-error cold start; docs refreshed.

## G12 — polish & expectations pass (this session)

- G12a: ESC pause menu (day freeze / night keeps running + warning), keybind
  remapping w/ swap-on-conflict, invert-Y, FOV 45–70, music/SFX/master splits,
  H controls card, M fullscreen tac map (shared drawTacMap w/ the suite).
- G12b: reload arm-dip + mag-slap, saw rip sweep, vermin fall-over deaths, mech
  wreck falls + stays, cockpit-climb camera swoop, in-flight ordnance rendered
  (was invisible), muzzle light pop.
- G12c: gait-synced footsteps by chassis weight, wind gust LFO bed, cattle moos,
  UI clicks, machinery/harvest/repair/register sounds, throttled siege thumps.
- G12d: deterministic kill knockback + explosion shove, breakable fence pieces,
  §13 building damage states (scars → tint + boards, player farm only).
- G12e: mech greebles (antenna/beacon/vents/seams/hitch/pistons/cleats), vermin
  stick legs + waddle gait on all instanced kinds.
- G12f verified: 90 tests green, smoke determinism PASS post-knockback,
  night10combat + fullrun PASS (band N16–42 holds), 120fps w/ 300 legged
  vermin, night-runs-behind-pause + hot-swap-under-horde live-checked, zero
  console errors, prod build clean.

## GFX overhaul (this session)

Full stylized-graphics pass, all render-only (sim untouched, smoke PASS):
- Foundation: ACES tone mapping, 5-band toon ramp, PCFSoft shadows w/ bias,
  cool rim light, sky dither + horizon haze + double sun glow.
- Terrain: 6k instanced grass tufts + 700 wildflowers + 140 bushes w/ per-
  instance hues, 300 3-tier pines w/ canopy color variety, tinted rocks,
  twin wheel ruts, meadow hue drift.
- Buildings: porch roof/posts, chimney, shutters + window frames, barn
  X-brace/hayloft/ridge cap/lantern, silo hoop bands + ladder + chute,
  spinning windmills, stacked hay, troughs.
- Mech: layered chest armor + accent trim, framed cockpit w/ interior seat,
  collar + pelvis drum, side skirts, pauldrons/ball joints/elbow rings/
  muzzle brakes, knee caps/shin guards/calf blocks/hip axles, per-chassis
  identity (roll cage, sensor mast, blade wedge, widow eye cluster).
- Vermin: vertex-tinted merged geos (mergeGeos grew per-part tones) —
  mandibles, antennae, bright eyes, acid sacs, spines, tusks, dorsal ridges,
  swept 2-segment wings, drill rings, pustules, crown spikes, horns, teeth.
- Characters: holstein cattle (spots/ears/horns/hooves/udder), articulated
  family NPCs w/ swinging limbs + hat variants.
- Night: fireflies (drifting blinking points), existing stars/moon kept.
- Verified: 90 tests, smoke determinism PASS, 120fps @ 300 sculpted vermin,
  prod build clean, zero console errors.

## GFX8 — CC0 model integration + bloom lighting pass
- GLB pipeline (render/models.ts): bakeGeo → vertex-colored instanced geometry
  (per-vertex atlas sampling, single-atlas UV fast path, pose freezing) +
  loadSkinned actor spawner (SkeletonUtils clones, toon-converted materials).
- Enemies remodeled (Quaternius CC0): skitter=spider, spitter=green spiky blob,
  bruiser=crab, shrieker=wasp, burrower=worm, broodmother=giant tinted spider,
  big_one=giant (walk-pose bake). Same InstancedMesh path + damage tint flashes.
- Farm life: animated skinned cows (walk/eat/idle/death, cream/brown herd mix),
  farmer-model family NPCs w/ per-role shirt tints, armed farmer pilot on foot.
- World scatter: 5 pine + 5 rock + 4 bush GLB variants over the deterministic
  procedural placements (round-robin, light-cast instance tints).
- Lighting: quarter-res selective bloom composited with the outline pass; mech
  headlamps + real spot beam at night (allies too); rift rings over open breach
  nodes (HDR ring, void disk, radial streaks, slow pulse); MODELS.md/-.json
  attribution.
- Verified: 90 tests green, smoke/night10combat/fullrun autotests PASS in-browser,
  prod build clean, 60fps @ 300 vermin under bloom, day/night screenshot sweep.
