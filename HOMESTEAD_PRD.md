# HOMESTEAD — Product Requirements Document (Technical)

**Version:** 1.0
**Audience:** AI build agent / engineering
**Companion:** HOMESTEAD_Game_Design_Overview.md (vision & tone — read first)
**Authority:** Where this PRD and the Overview conflict, this PRD wins on mechanics/numbers;
the Overview wins on tone/art intent. All numeric values are initial tuning targets, expected
to change during balancing; implement them as data, never as hardcoded literals.

---

## 0. Scope Summary

| | |
|---|---|
| Genre | Third-person mech action + farming sim + base defense, run-based endless |
| Perspective | Over-the-shoulder third person, swappable shoulder side |
| Mode (Phase 1) | Single-player with AI allies and free hot-swap between allied mechs |
| Mode (Phase 2) | Online co-op up to 8 (4 pilots + 4 support). NOT built in Phase 1, but architecture must not preclude it (see §2.4) |
| Session | Runs of unbounded length; day (10 min) / night (8 min) cycle; score = nights survived |
| Platform | Browser (desktop). Keyboard+mouse primary; full gamepad mapping specified |
| Tech | TypeScript, Three.js (rendering), Rapier (physics via @dimforge/rapier3d), Web Audio |
| Art | Cel-shaded 3D: toon shading + outline pass, saturated stylized palette |
| Violence | Dismemberment, green ichor decals/particles, mech part destruction. No red gore |

### 0.1 Phased delivery
- **M1 — Vertical Slice (the contract for first delivery, see §16):** 1 map, 1 playable mech
  (Workhorse), Skitters + Spitters, crops + cattle + 1 turret type, spouse-AI sensor callouts,
  freighter economy, survive-to-Night-21 target content.
- **M2 — Full Mech Roster:** all 4 chassis, weapon catalog, work attachments, neighbor
  families + command wheel, hot-swap.
- **M3 — Full Bestiary & Escalation:** Bruisers, Shriekers, Burrowers, Broodmothers, Big Ones,
  multi-breach nights, silo cannon, alarm/bunker siege, takeover chain.
- **M4 — Meta & Polish:** global skill tree, per-run mech trees, difficulty knobs, save
  slots, gore/destruction polish, audio pass, tutorial night.
- **Phase 1.5:** inter-dome trading (out of scope for this PRD; stub the radio UI).
- **Phase 2:** networked co-op (separate PRD; see §2.4 for constraints imposed now).

---

## 1. Technical Foundation

### 1.1 Stack
- **Language:** TypeScript, strict mode.
- **Rendering:** Three.js. Toon/cel pipeline: `MeshToonMaterial` or custom shader with
  ramp-texture shading + inverted-hull or post-process outline pass. Target 60 FPS on a
  mid-range laptop GPU with ≤300 active enemies (instanced skinned meshes / vertex-animation
  textures for swarms — see §1.3).
- **Physics:** Rapier (rigid bodies, character controllers, ray/shape casts). Fixed timestep
  60 Hz, decoupled from render.
- **Audio:** Web Audio API; positional audio for breaches, footsteps, gunfire.
- **Persistence:** IndexedDB via a small wrapper (meta progression, settings, run saves).
- **No server in Phase 1.** All state local.

### 1.2 Architecture
- **ECS-style separation** (entity/component/system or equivalent strict data-vs-logic
  split). Mandatory reason: Phase 2 networking requires serializable game state.
- **Deterministic simulation core:** game logic advances via `simulate(state, inputs, dt)`
  with fixed dt. Rendering reads state; never writes it. RNG is a seeded PRNG stored in run
  state (single stream for sim; separate stream for cosmetic VFX).
- **All tuning in data files:** `/data/*.json` (weapons, enemies, crops, economy, spawn
  tables, skill trees). The build agent must implement loaders + schema validation, not
  constants in code.
- **Module layout (suggested):** `core/` (loop, time, rng, save), `sim/` (systems),
  `entities/`, `ai/`, `combat/`, `farm/`, `economy/`, `ui/`, `render/`, `audio/`, `data/`.

### 1.3 Performance requirements
- Swarm rendering: GPU instancing for Skitters (the dominant count). Skinned instancing or
  baked vertex-animation textures. Per-instance tint for damage states.
- Corpses/gibs: pooled; ragdoll for ≤2 s then freeze to static or despawn-fade. Hard cap
  gibs at 150 live rigid bodies; overflow spawns as non-physical decals/particles.
- Decals (ichor, acid burns, scorch): pooled atlas decal system, cap 400, oldest-first reuse.
- Enemy AI LOD: full behavior tree within 80 m of any mech/structure; beyond that, cheap
  flow-field steering toward current goal.
- Pathing: navmesh baked for the map + flow fields per goal-object class; burrowers ignore
  navmesh constraints on emergence.

### 1.4 Phase-2-readiness constraints (build now, use later)
- All player intents expressed as **serializable input commands** (move vector, aim, fire,
  interact, order), not direct state mutation.
- Entity IDs are stable, network-safe (no object references in state).
- Sim tick is separable from client render; no `Math.random()` in sim code.
- The "spouse support suite" (§9) is implemented as its own input-consuming station so a
  second client can drive it in Phase 2.
- Do **not** implement netcode, rollback, or servers in Phase 1.

---

## 2. World & Map: "Greenreach Valley"

### 2.1 Layout
- Playable area ≈ 1.2 km × 1.2 km inside a visible energy dome (hemisphere shader, subtle
  hex shimmer; opaque enough to hide the outside world except silhouettes on late nights).
- **Four farm compounds**, roughly N/E/S/W of a central **town depot** (freighter landing
  pad, notice board, community water tower). Player farm = south compound.
- Each farm compound contains: farmhouse, **barn** (mech bay: repair/reload/loadout swap),
  fields area (expandable, §7), cattle paddock, **bunker hatch** (player farm's bunker is the
  valley's main shelter), silo (player farm's silo contains the hidden cannon, §9.4).
- **Six dome weak points (breach nodes)** on the perimeter, IDs `WP1–WP6`, placed so that no
  farm is safe from at least two of them. Learnable landmarks (ridge, creek bed, tree line…).
- Terrain: gentle hills, a ridge along the north arc, dirt roads linking farms to depot.
  Roads give mechs +15% move speed (encourages positioning play).

### 2.2 Key interactive objects
| Object | Interactions |
|---|---|
| Barn (mech bay) | Repair (credits), reload reserves (free at barn), swap loadout/attachments, swap chassis (if owned) |
| Bunker hatch | Family enters when alarm sounded; player can enter to use command suite; blast door HP pool |
| Silo cannon | Concealed; deploys when activated; fired from bunker suite |
| Depot pad | Freighter lands weekly; sell/buy UI while present |
| Fields, sprinklers, paddock, feed trough | See §7 |
| Turret sockets | Free placement on owned land (grid-snapped), §9.2 |
| Anchor points | Scarecrow + 3–4 heavy posts per farm: a mech at an anchor can BRACE (§5.6) |

### 2.3 Time system
- **Day phase: 600 s. Night phase: 480 s** (night lengthens +6 s per night index, cap 720 s).
- Continuous sun/moon cycle; **dusk** is the last 90 s of day: light drops gradually, music
  shifts, sensor panel begins live updates. Breaches can only open at night-start ±20 s
  (later: staggered mid-night openings, §8.4).
- No pause during night (menu overlays translucent, sim continues at 0.2× "hold" only in
  single-player when in the command suite map — see §9.3). Day allows full pause.
- Calendar: 7 days/week. **Day 6 = harvest day, Day 7 = freighter day.** The year label
  (52 weeks) is cosmetic flavor on the HUD date; no seasonal mechanics.

---

## 3. Camera & Controls

### 3.1 Camera
- Over-the-shoulder third person; default right shoulder, **swap side** on input (Q / RS
  click). Boom ≈ 6 m for mechs, 2.2 m on foot; FOV 55° base, +8° while sprinting.
- Soft collision (spherecast) against terrain/buildings; auto-shortens.
- Aim mode (hold RMB / LT): boom tightens to 4 m, reticle bloom shown, slight zoom.
- Screen shake budget: additive trauma system fed by fire/impacts/explosions; user slider.

### 3.2 Input map (KB+M / Gamepad)
| Action | KB+M | Pad |
|---|---|---|
| Move / turn | WASD + mouse | LS + RS |
| Sprint (mech: overdrive, heat §5.4) | Shift | LS click |
| Fire LEFT arm weapon | LMB | LT... **NOTE:** pad uses LT=left arm, RT=right arm |
| Fire RIGHT arm weapon | RMB | RT |
| Aim mode | Hold MMB or C | LB hold |
| Shoulder weapon | E | RB |
| Back/utility slot | F | Y |
| Reload (contextual: active weapon; hold = all) | R | X |
| Interact / mount / dismount | G (hold 0.5 s to dismount) | A (hold) |
| Command wheel (orders, §10.4) | Tab (hold) | D-pad up (hold) |
| Ping / mark target | Middle-click tap | D-pad right |
| Call ammo drone | Z | D-pad down |
| Sound / cancel alarm | V (double-tap) | D-pad left (double-tap) |
| Hot-swap mech (solo) | 1–4 | Select + face buttons |
| Shoulder side swap | Q | RS click |
| Reactor overload | Hold X 3 s + confirm | Hold LB+RB+Y 3 s + confirm |

Every weapon fires on its own control; independent magazines, independent reloads (a mech
can fire the right arm while the left reloads).

### 3.3 On-foot mode
- Pilots can dismount anywhere. On foot: walk/sprint, one sidearm (pump shotgun, 6+24), a
  **repair tool** (channel on a mech/turret part: restores part HP at 15 HP/s, consumes
  repair charges — 5 carried, refill at barn), and interact.
- On-foot pilot HP 100; Skitter hit = 35. Being on foot at night is intentionally terrifying.
- If the pilot dies on foot → takeover chain (§11.3).

---

## 4. Mech Chassis Specifications

All values are data (`data/mechs.json`). Shared slot layout: `L_ARM`, `R_ARM`, `SHOULDER`,
`BACK` (utility), plus `WORK` attachment points used by farm gear (§7.5). Locational parts:
`CAB` (core HP), `L_ARM`, `R_ARM`, `L_LEG(s)`, `R_LEG(s)`, each mounted weapon.

| Stat | Workhorse | Longstride | Widow | Jackknife |
|---|---|---|---|---|
| Role | All-rounder / best farmer | Scout / responder | Stable heavy platform | Glass cannon |
| Legs | 2 | 2 (long) | 4 | 2 |
| CAB HP | 1000 | 650 | 900 | 700 |
| Arm HP (each) | 300 | 200 | 260 | 240 |
| Leg HP (each) | 350 | 240 | 220 ×4 | 280 |
| Walk / Overdrive (m/s) | 6 / 9 | 8.5 / 13 | 4.5 / 6 | 5.5 / 8 |
| Ammo reserve multiplier | 1.0× | 0.7× | 1.2× | 0.6× |
| Reload speed modifier | 1.0× | 1.1× faster | 1.0× | 0.75× (slower) |
| Spread/recoil modifier | 1.0× | 1.15× worse | 0.8× (best) | 1.0× |
| Shoulder mount class | Medium | Light | **Heavy** | Medium |
| Exotic weapons allowed | – | – | – | **Yes** (railgun, twin shoulder) |
| Combine hitch | **Yes** | No | No | No |
| Lifter efficiency (chore speed) | 1.3× | 0.8× | 1.0× | 0.7× |
| Base price (freighter) | start | 2,800 cr | 3,600 cr | 4,200 cr |

### 4.1 Locational damage & destruction (mechs)
- Weapon destroyed → weapon gone until barn repair (or field-repair if HP>0 was "disabled"
  at ≤25%: disabled ≠ destroyed; disabled parts are field-repairable, destroyed are not).
- Arm destroyed → its weapon lost, lifting/repair speed halved on that side.
- Biped leg destroyed → mech collapses to **crawl**: 1.5 m/s drag, arms still fire. Widow
  loses legs gracefully: −25% speed per leg, collapses at 2 lost on the same side.
- CAB at 0 → mech destroyed (run-permanent). Pilot auto-eject attempt: survival 60% base
  (meta tree up to 95%); on success pilot appears on foot with 40 HP.
- Visual damage states per part at 100/60/25% (plating dents → panels missing/sparks →
  bare frame/smoke). Destroyed parts physically detach as debris bodies.

### 4.2 Reactor overload
Hold-to-confirm (§3.2). 4 s klaxon → 30 m radius 2,500 dmg + shockwave, terrain scorch.
Mech permanently destroyed. Auto-eject fires at detonation-1 s with the same survival roll
+10%. Cannot trigger with pilot outside the mech.

### 4.3 Heat (light system)
Overdrive and continuous fire build `heat 0–100`. At 100: forced 3 s vent (no fire, no
overdrive). Vent manually anytime (1.5 s). Keeps sustained-fire dominance in check without
deep sim.

---

## 5. Weapons Catalog (initial; `data/weapons.json`)

Slots: A = arm, S = shoulder, B = back. Prices in credits. DPS values are tuning targets.

| Weapon | Slot | Mag / Reserve | Damage model | Price | Notes |
|---|---|---|---|---|---|
| Autocannon | A | 120 / 480 | 40/shot, 8/s hitscan-ish projectile | start (×1) | Bread and butter |
| Scatter Cannon ("shotgun") | A | 8 / 64 | 12×18 pellets, heavy knockback | 350 | Limb-shredder up close |
| Flamer | A | 200 fuel / 600 | 90 DPS cone + 20/s burn 3 s | 420 | Great vs Skitter clumps; crops flammable (§7.4)! |
| Minigun | A | 400 / 1200 | 22/shot, 25/s after 1 s spin-up | 700 | Widow's best friend |
| Ripper Saw | A | – (heat only) | 160 DPS melee | 300 | Ammo-free fallback; also a WORK tool (clearing) |
| Grenade Pod | S | 6 / 30 | 220 AoE 4 m, arc | 500 | |
| Missile Rack | S | 4 / 16 | 320 ea, lock-on 1.2 s | 900 | Shrieker answer |
| Mortar Tube | S (Widow heavy) | 3 / 18 | 500 AoE 6 m, long arc | 1,100 | Fires from map/aim-mode reticle |
| Railgun | S (Jackknife only) | 1 / 10 | 1,400 pierce line | 1,600 | Plate-stripper for Big Ones |
| Ammo Cache | B | – | +50% reserves all weapons | 400 | |
| Shield Pylon | B | – | Projects 800 HP bubble 8 s, 60 s cd | 800 | |
| Repair Rig | B | 3 charges | Self/ally part repair 200 HP | 600 | |
| Floodlights | B | – | Night vision cone; Vermin flinch 0.5 s on first hit | 250 | |

**Ammo economy:** barn reload is free and instant between nights; mid-night barn reload takes
6 s channel. **Ammo drone** (Z): 80 cr, arrives in 25 s, parachutes a crate (full reserve
refill, 8 m radius, anyone can use, 20 s despawn). Generosity target: a prepared player
should run dry only when overextending; drones exist so running dry is a decision point,
not a run-ender.

### 5.6 Brace (anchor points)
At an anchor object (interact): mech locks stance — immune to knockback/stagger and Big One
push, −80% turn rate. Counters Bruiser stagger-lock and lets you hold a Big One's charge.

---

## 6. Vermin Bestiary (`data/enemies.json`)

Global rules: green ichor particles + decals on all hits; **locational parts** with breakoff
gibs; corpses persist ≤20 s (pool-managed); every kill awards bounty credits + meta XP (§12).
AI is goal-driven (§8.2). Difficulty scales via spawn tables (§8.3), not stat inflation
(stats may scale at most +2%/night after Night 40 as a soft endless pressure valve).

| Enemy | HP | Speed | Attack | Bounty / XP | Parts & behaviors |
|---|---|---|---|---|---|
| **Skitter** | 80 | 9 m/s | Lunge bite 60 (vs mech parts 30) | 1 cr / 1 XP | 4 legs: lose 2+ → drags at 2 m/s still biting. Swarm steering, leaps onto mech parts and gnaws (attaches; shake off via melee or ally fire) |
| **Spitter** | 140 | 4 m/s | Acid glob: 40 impact + applies CORRODE (armor part takes 8 DPS, 6 s, stacks ×3); glob leaves 3 m acid pool 12 s (80 DPS to flesh/crops, 20 DPS to mech legs) | 3 cr / 3 XP | Prefers 25–35 m range, targets crops when unengaged. Sac on back: shooting it (150 HP) detonates acid AoE onto nearby Vermin |
| **Bruiser** | 900 | 3 m/s | Charge slam 250 + stagger; smashes turrets/structures ×3 dmg | 8 cr / 5 XP | 4 armor plates (200 HP each) negate 70% dmg to covered zones until shot off. Headplate off → crit zone ×2.5 |
| **Shrieker** | 120 | 12 m/s fly | Dive grab: instantly kills cattle/on-foot NPC it carries off (3 s window to shoot it down); scream: +20% speed to Vermin in 20 m, 10 s | 4 cr / 4 XP | Ignores ground turret LoS if flying high; AA = missiles, minigun, shotgun close. Wing hit → crashes, crawls |
| **Burrower** | 400 | 5 m/s (underground 7) | Emerges anywhere on soil incl. inside fields: 5 s tremor telegraph (visible dirt mound; T4 sensors pre-mark tunnels); emergence knockback | 6 cr / 5 XP | Can re-burrow after 10 s surfaced. Underground = untargetable; mortar/grenades on the mound deal 50% |
| **Broodmother** | 1,600 | 2 m/s | None direct; spawns 1 Skitter / 4 s (max 12 alive from her) | 20 cr / 15 XP | Egg sac part (600 HP) = kill switch stopping spawns; body armor plates like Bruiser |
| **Big One** | 12,000 | 2.5 m/s (charge 8) | Stomp 400 AoE; grab-and-throw a mech (200 + ragdoll toss) unless mech is BRACED; smashes buildings | 50 cr / 100 XP | 8 armor plates (500 ea). Legs (2,000 ea): one destroyed → speed halved, no charge. **Mouth** exposed 3 s after any charge or when roaring: ×4 damage. Silo cannon hit = 4,000 + guaranteed plate strip. No scripted sequence — pure systems |

**First-appearance schedule (default; data-driven):** Skitter N1, Spitter N4, Bruiser N8,
Shrieker N14, Burrower N20, Broodmother N26, Big One N30 then every 8–12 nights (weighted
random, forecastable by T3+ sensors as "MASSIVE SIGNATURE").

---

## 7. Farming, Cattle & Food

### 7.1 Fields
- Player farm starts with 2 field plots (30 m × 30 m). Additional plots purchasable and
  placed on owned land: 300 cr + terrain flattening anim. Max 8 plots (M1: max 4).
- A plot holds one crop type. Crop lifecycle: `PLANTED → GROWING(n nights) → MATURE → HARVESTED`
  (or `DESTROYED`). Crops are individual destructible instances on a grid (per-plant HP 30;
  acid pools & trampling by Bruisers+ destroy them; flamer friendly-fire destroys them —
  player fire is not exempt).
- **Sprinklers:** each plot requires ≥1 sprinkler in range (80 cr) or growth is paused.
  Sprinklers are destructible (HP 150, repairable). No manual watering.

### 7.2 Crop types (`data/crops.json`)
| Crop | Grow nights | Sale value / plot | Risk profile |
|---|---|---|---|
| Quickroot | 2 | 180 cr | Low value, fast turnaround |
| Dome Wheat | 4 | 420 cr | Baseline; feeds compound efficiently (×1.5 food value) |
| Sugarleaf | 6 | 800 cr | High value; Vermin PREFER it (aggro weight ×2) |
| Glasscorn | 9 | 1,700 cr | Jackpot crop; a 9-night protection commitment |

### 7.3 Farm actions (day loop)
- **Planter pass** (mech w/ planter attachment or on-foot slow): drive plot rows, ~25 s/plot.
- **Harvest** (Day 6): combine pulled by Workhorse (or depot rental combine 50 cr/day for
  non-Workhorse valleys); driving pass ~40 s/plot; neighbors AI-harvest their own plots in
  parallel (co-harvest visual set piece).
- Harvested value goes into the **granary** pending freighter sale.

### 7.4 Cattle
- Paddock capacity 12. Calf 150 cr (freighter). Matures in 3 weeks. Mature: **sell 500 cr**
  or **slaughter = 4 food units**. Cattle graze free (no feed pipeline).
- Cattle HP 200; Vermin goal-target them (§8.2). Cattle flee at 6 m/s toward the paddock/barn
  when attacked. Killed cattle = lost investment; Vermin that reach a corpse FEED (stationary
  8 s — deliberate bait tactic, telegraphed by a "feeding" state).

### 7.5 Work attachments (WORK slots; swap at barn, free)
Planter, Combine hitch (Workhorse), Lifter forks (crate/fence-building speed ×2), Bale claw.
Combat weapons on arms are replaced by work tools in "work loadout"; **loadout swap takes
20 s at the barn** — getting caught at dusk in work loadout is the intended risk.

### 7.6 Food & compound upkeep
- Every person in the compound (family + sheltering survivors) eats **1 food unit/week**,
  auto-deducted at freighter day before sale. Crops convert: 100 cr of sale value = 1 food
  (Dome Wheat ×1.5). Slaughtered cattle = 4 food.
- **Shortfall → WEAKENED state** (per week short, stacking, recovers 1 stack/fed week):
  chore speed −30%, kid drone grounded, spouse sensor readouts degrade one tier, NPC pilot
  aim −15%. Never lethal by itself.

---

## 8. Night Systems: Breaches, Spawning, Enemy AI

### 8.1 Breach nodes
Six perimeter weak points `WP1–WP6`. Per night, the spawn director (§8.3) selects 1–N nodes.
Breach visual: red cloud gathering at dusk over selected nodes (visible if sensors ≥T1) →
tear-open VFX at night start (±20 s stagger when multiple). Breaches close at dawn; Vermin
inside at dawn attempt to flee to the nearest node and despawn; stragglers die at sunrise.

### 8.2 Enemy goal AI
Each Vermin runs a utility scorer over goal categories, re-evaluated every 3 s or on damage:

`CATTLE (base 10) > PEOPLE_OUTSIDE (9) > CROPS—Spitters only as primary (8) >
DEFENSES/turrets (6) > BUNKER_DOOR (5, weight ×3 once no cattle/people outside remain) >
ATTACK_MECH (4, boosted to 12 for 8 s when damaged by that mech — standard aggro)`

- Sugarleaf/Glasscorn plots add aggro weight (§7.2). Shriekers ignore CROPS. Bruisers weight
  DEFENSES ×2. Broodmothers seek the densest defended area and squat.
- **Bunker siege:** the bunker blast door has **5,000 HP** (repairable by day, 2 cr/HP).
  If breached at night, Vermin enter and kill occupants over time (10 s per person, killable
  inside — last-stand on-foot defense is possible). All occupants dead + no playable
  characters remaining = **run over** (§11.4).

### 8.3 Spawn director (`data/spawn_tables.json`)
- Budget model: night N has spawn budget `B(N) = 40 + 22·N + 0.9·N²` points, spent over the
  night as a continuous stream (no wave gaps): drip rate ramps in 3 soft surges (minute 1,
  mid-night, final 2 minutes strongest).
- Costs: Skitter 2, Spitter 6, Bruiser 20, Shrieker 8, Burrower 14, Broodmother 45,
  Big One 300. Composition weights per night band from the first-appearance schedule (§6).
- Simultaneous breach count: N1–4: 1; N5–9: 1–2; N10–15: 2; N16–24: 2–3; N25+: 3–4;
  N35+: up to 5. Burrower spawns bypass nodes (soil emergence) from N20.
- Cap concurrent enemies at 300 (director defers spend when capped).
- All of the above lives in data; the director must log its plan per night for tuning.

### 8.4 Sensors & forecast (bunker suite upgrades; freighter purchases)
| Tier | Price | Dusk/live info | Next-night forecast |
|---|---|---|---|
| T1 (start) | – | Which nodes are hot (direction only) | none |
| T2 | 600 | + count estimate (±25%) and composition list | none |
| T3 | 1,400 | + exact counts | Node + composition forecast at **70% accuracy** |
| T4 | 3,000 | + burrow tunnel pre-marks on map | Forecast at **90% accuracy — never 100%**; MASSIVE SIGNATURE (Big One) warnings |

Forecast accuracy = per-element chance the shown prediction is true; wrong elements are
re-rolled silently (the UI never reveals which part was wrong). WEAKENED spouse (§7.6)
degrades effective tier by 1.

### 8.5 The alarm
Player-triggered (V). All non-combatant NPCs path to the bunker (kids sprint 4 m/s, adults
5 m/s). NPCs caught outside when Vermin are within 30 m of them are valid PEOPLE_OUTSIDE
targets. Auto-alarm is an unlockable meta node, intentionally NOT default — the timing
decision is core drama. Alarm can be canceled at dawn automatically.

---

## 9. Defense Systems

### 9.1 The bunker command suite
A station (interact from inside bunker; also remotely accessible read-only via mech HUD map).
Functions: sensor map (tier-gated), turret manual-control takeover (one at a time), drone
dispatch (ammo/repair/kid utility drone), silo cannon fire control, alarm. Operated by
spouse AI by default (she announces breaches via radio VO + map pings; announcement detail =
sensor tier). In solo play the player may enter and use it; sim continues (see §2.3).

### 9.2 Turrets (`data/turrets.json`) — infinite ammo, destructible
| Turret | Price | HP | Output | Notes |
|---|---|---|---|---|
| Hay-bale Gun Nest | 200 | 400 | 30 dmg, 4/s, 40 m | Disguised until firing |
| Water-tank Autocannon | 550 | 700 | 90 dmg, 1.5/s, 60 m | Anti-Bruiser plate stripper |
| Flak Post | 650 | 500 | AA burst vs flyers, 50 m | M3 (with Shriekers) |
| Tesla Fence segment | 120/seg | 250 | 60 DPS contact | Zone denial between posts |

Placement: grid-snapped free placement on owned land, day-time build (5 s anim) or night
build at ×1.5 price (drone-delivered, 20 s). Destroyed turret leaves wreck: **repair at 50%
of price** (on-foot tool or repair drone) within same run, else rebuy.

### 9.3 Drones
- **Ammo drone** §5. **Repair drone** (unlock, 150 cr/call): channels 300 HP part repair.
- **Kid utility drone:** flown by a kid NPC (assign task via command wheel) or directly by
  player from the suite: scout camera; upgrades add 3× small grenades (80 AoE) and a light
  MG (10 dmg, 5/s). Kid effectiveness 70% of player manual control. Drone HP 80; if shot
  down, rebuild at barn next day 100 cr. Kids operate it FROM the bunker (safe).

### 9.4 Silo cannon
Concealed in the player-farm silo. Unlock state: present from run start, **1 shell/night**
(meta tree +1). Deploy 6 s, aim via suite (spouse AI will fire on player ping "SILO TARGET"),
shell = 4,000 dmg 8 m AoE, guaranteed Big One plate strip, friendly-fire fully enabled.

---

## 10. Allied AI & Command

### 10.1 Neighbor pilots
3 families at run start; player assigns each a chassis (from owned/unlocked pool — default
run: they field Longstride, Widow, Jackknife variants with starter weapons). Each pilot gets
generated personality axes: `aggression 0–1`, `discipline 0–1` (affects order compliance
radius and retreat thresholds), plus a name/portrait/voice set.

### 10.2 Behavior
Default doctrine: defend own farm; assist within 150 m; retreat to barn at CAB ≤25% (low
discipline retreats late, high aggression chases kills). Pilots buy their own upgrades weekly
from a stipend AI economy (invisible to player, tuned so their power curve tracks ~80% of an
average player).

### 10.3 NPC death
Pilot mech destroyed → their ejection roll; on death, their family becomes non-combatant,
shelters at player bunker from next day, their farm's fields/paddock become player-workable
(income to player, food headcount increases). Their intact mech (if pilot died on foot) is
player-claimable.

### 10.4 Command wheel (hold Tab)
Per-pilot or ALL: `DEFEND [ping location]`, `RALLY ON ME`, `FALL BACK (barn)`,
`GUARD BUNKER`, `HOLD WEAK POINT [nearest ping]`, `FREE HUNT`. Compliance flavored by
discipline. Also hosts kid-drone tasking and "SILO TARGET" ping.

### 10.5 Solo hot-swap
Keys 1–4 possess any living allied mech instantly (2 s black-in/out, camera flies over).
The vacated mech resumes AI under its last standing order. Spouse/kids are NOT possessable
until the takeover chain triggers (§11.3).

---

## 11. Player, Family, Death & Run Lifecycle

### 11.1 Run setup screen
Pilot (gender, name, 6 preset faces/palettes) → spouse (gender, preset) → 2 kids
auto-generated (regeneratable) → assign 4 chassis (player + 3 neighbors) from unlocked pool →
**difficulty knobs:** starting credits (400 / 800 / 1,500), breach frequency (−25% / normal /
+25% budget), Vermin aggression (goal re-eval speed & aggro ranges ±20%) → map (M1: one map,
"Greenreach Valley") → seed (random or manual).

### 11.2 Player start state
Workhorse (or any owned chassis) with Autocannon ×1 + work attachments; 2 field plots
(1 pre-planted Dome Wheat), 2 sprinklers, 3 cattle, sensor T1, silo cannon (1 shell), no
turrets, 800 cr default.

### 11.3 Takeover chain (on player character death)
1. **Spouse** — takes the family mech if one is intact, else on-foot (shotgun + repair tool)
   with bunker-suite access. 2. **A surviving kid** — CANNOT pilot mechs or fight on foot;
   plays entirely from the bunker suite: drones, turret manual control, silo cannon, alarm —
   the desperate endgame mode. 3. **Surviving neighbor pilots** (then their spouses).
Each takeover is a 5 s cinematic beat (radio static, name card).

### 11.4 Game over & scoring
Run ends when **no playable character remains** OR **bunker door breached and all occupants
killed**. Results screen: nights survived (primary score), credits earned, kills by type,
crops shipped, people lost (named), mechs lost, meta-XP earned tally, personal best
comparison. One-click restart with same knobs/seed-reroll.

### 11.5 Saving
Auto-save at every dawn and every dusk (two rotating slots + "latest"). Quitting mid-night →
resume from that night's dusk save (night restarts). Meta progression saves independently
and immediately on XP award/spend. Three manual profile slots.

---

## 12. Progression

### 12.1 Bounties & meta-XP
Credits and XP per kill per §6 table. XP is account-level, persists across runs, spent in
the **global tree**. In-run credits die with the run.

### 12.2 Global meta tree (`data/meta_tree.json`) — 3 branches, ~15 nodes each (M4)
- **PILOT:** reload speed +10/20/30%, heat cap +25%, overdrive drain −30%, ejection survival
  +10/+20/+35%, on-foot HP +50, repair tool speed ×1.5, hot-swap transition −1 s, auto-alarm
  unlock (dusk−30 s), brace deploy ×2 speed.
- **HOMESTEAD:** starting credits +200/+400/+700, crop yield +8/15%, turret prices −15%,
  extra starting cattle +2, sprinkler HP ×2, bunker door +2,000 HP, food value +25%,
  starting sensor T2, silo shells +1.
- **ARSENAL (catalog unlocks):** each node adds items to the freighter forever — Minigun,
  Missile Rack, Mortar, Railgun, Flak Post, Tesla Fence, Repair Drone, Shield Pylon,
  Longstride chassis, Widow chassis, Jackknife chassis, drone gun upgrade, Ammo Cache.
  (First run: Workhorse + Autocannon/Scatter/Flamer/Grenade Pod + Hay-bale turret only.)

### 12.3 In-run mech skill trees
Per-chassis 10–12 node minitrees bought with credits at the barn (e.g., Workhorse: +15% arm
HP, hitch speed, stagger resist; Widow: shoulder cooling, spread −10%…). Reset each run.
Neighbor pilots auto-spend theirs.

---

## 13. Destruction, Gore & VFX Requirements
- Enemy dismemberment: parts listed in §6 detach with physics impulse + ichor burst decal.
  Crawl/limp states are REQUIRED behaviors, not cosmetic.
- Mech part detachment per §4.1 with sparks, hydraulic-fluid spray (dark), hanging-cable
  dangle bones.
- Environmental: fences break, crops flatten/burn per-instance, barn/farmhouse take cosmetic
  damage states (structures short of the bunker are not destroyable to rubble in Phase 1 —
  damage decals + boarded-up next-day visual only).
- Acid: ground pool decal + bubbling particles + green point light; corrode effect shows
  eating-paint shader on affected mech part.
- Ragdoll-on-death everywhere within budget caps (§1.3). A gore intensity slider (Full /
  Reduced) scales particle counts and gib chances, never mechanics.

## 14. UI/HUD
- **Pilot HUD:** per-weapon ammo pips L/R/S/B around reticle; heat bar; part-damage mech
  paper-doll; minimap (sensor-tier-gated intel); night timer to dawn; credit ticker on
  bounty; radio subtitle line (spouse callouts); alarm state; order-wheel overlay.
- **Day HUD:** task-light checklist (plant/repair/orders/freighter), calendar (Week W, Day D,
  Night N score), granary + food forecast, freighter countdown.
- **Freighter UI:** SELL manifest (auto-filled granary+meat, food deduction shown) → BUY
  catalog (owned/unlocked filter, delivery = next freighter badge) → ORDER CONFIRM.
- **Bunker suite UI:** full-map RTS-lite view per §9.1.
- Diegetic-flavored skin: CRT scanlines, stenciled labels, duct-tape notes. All text strings
  in a localization table; tone per Overview §2 (dry, rural).

## 15. Audio
- Positional: breach tear (valley-wide dread cue), Skitter chitter density = proximity mix,
  Bruiser footfall subwoofer, Shrieker scream, dawn rooster + wind-down music.
- Music: day = warm banjo/pedal-steel ambient; dusk = low drones; night = percussive
  escalation layers keyed to spawn-director surge state; Big One = full theme.
- VO: radio-filtered spouse/pilot barks, ~60 lines M3 (placeholder TTS acceptable until M4).

---

## 16. Milestone 1 — Vertical Slice (build this first)

**Goal:** prove the loop — *farm by day, defend by night, buy power weekly, lose eventually* —
with one mech on one map, at shippable feel quality for combat impact.

### 16.1 In scope
- Greenreach Valley map (all 4 farms present; only player farm fully interactive; neighbor
  farms are static set dressing with NO neighbor pilots yet).
- Workhorse only. Weapons: Autocannon, Scatter Cannon, Flamer, Grenade Pod. Work
  attachments: planter + combine hitch + lifter. Loadout swap. Ammo economy + ammo drone.
- Locational damage on Workhorse (arms/legs/cab, crawl state, ejection, reactor overload).
- Enemies: Skitter + Spitter, full part-damage/crawl/acid systems. Spawn director with
  budget curve, 6 breach nodes, 1→2 simultaneous breaches by N10.
- Farm: 4 plots max, Quickroot/Dome Wheat/Sugarleaf, sprinklers, cattle (buy/mature/sell/
  slaughter), food upkeep + WEAKENED, granary, harvest day with combine.
- Spouse AI: bunker suite functions of T1–T2 sensors (buyable), radio callouts, alarm, kids
  as chore helpers (no drone yet). Family permadeath + takeover to spouse (on-foot) only.
- Defense: Hay-bale Gun Nest turret (buy/place/destroy/repair). No silo cannon.
- Freighter: weekly land/sell/order-for-next-week loop with M1 catalog.
- Day 10 min / night 8 min (+scaling), dusk risk, save at dawn/dusk, results screen with
  nights-survived score, difficulty knobs (credits + breach frequency).
- Cel-shaded look: toon shading + outlines, ichor decals, part gibs, damage states. Gamepad
  + KB/M.

### 16.2 Explicitly OUT of M1
Other 3 chassis, hot-swap, neighbor pilots/command wheel, Bruiser+, silo cannon, kid drone,
meta tree (award + bank XP, spending UI stubbed), Tesla/flak turrets, inter-dome trading,
multiplayer anything.

### 16.3 M1 acceptance criteria
1. A median playtester's first run ends between Night 5 and Night 12; a practiced run can
   pass Night 21 (tables tuned to this).
2. 60 FPS with 150 concurrent Skitters + 20 Spitters on a mid-range laptop.
3. Destroying a Skitter's rear legs reliably produces the drag-crawl; blowing off the
   Workhorse's left arm removes its weapon and updates the paper-doll; both are visibly
   physical.
4. A Spitter left alone will measurably destroy crops (economic damage appears at the next
   freighter sale).
5. Sounding the alarm late (Vermin <30 m from an outdoor family NPC) can result in a named,
   permanent NPC death, surfaced on the results screen.
6. Quitting mid-night and reloading restarts that night from dusk with identical forecast.
7. All tuning values load from /data JSON; changing `spawn_tables.json` alters difficulty
   with no code change.

### 16.4 Suggested build order within M1
1. Core loop scaffolding: fixed-tick sim, seeded RNG, time/calendar, save/load.
2. Terrain + dome + farm blockout; Workhorse locomotion + camera + dismount.
3. Combat vertical: Autocannon vs Skitter with full locational damage/gibs/ichor. **Get the
   feel right here before anything else.**
4. Spawn director + breach nodes + night flow + dawn cleanup.
5. Farm systems + calendar + freighter economy.
6. Spouse/bunker/alarm/family NPCs + takeover.
7. Turrets, drones, remaining weapons, difficulty knobs, results/score, polish pass.

---

## 17. Risks & Mitigations
| Risk | Mitigation |
|---|---|
| Browser perf with swarms + physics | Instancing + AI LOD + gib caps (§1.3) are requirements, not options; test at 300 enemies from week 1 |
| Farming feels like homework | Keep day tasks under ~4 min of the 10; the rest is strategy (placement, shopping, positioning). If playtests drag, shrink field pass times, never add task types |
| Night difficulty curve too spiky | Spawn director is fully data-driven + logs its plan; tune tables, not code |
| Scope creep before M1 | §16.2 is contractual. New ideas go to a `BACKLOG.md` |
| Phase 2 co-op retrofit pain | §1.4 constraints enforced in code review from commit 1 |

## 18. Out of Scope (recorded for later phases)
Inter-dome trading & caravans (1.5) · co-op netcode, support-player stations as clients,
revive flows (2) · additional maps/planets, new Vermin families, seasonal events (post-1) ·
dome-segment reinforcement purchases (explicitly deferred by design) · photo mode.

## 19. Naming & String Bible (quick reference)
Game: **HOMESTEAD** · Valley/map: **Greenreach Valley** · Aliens: **Vermin** (formal UI:
"hostiles"; farmer VO: "vermin," "bugs," "DBs" never used) · Types: Skitter, Spitter,
Bruiser, Shrieker, Burrower, Broodmother, **Big One** (never "boss" in UI) · Mechs:
**Workhorse, Longstride, Widow, Jackknife** · Currency: **credits (cr)** · The weekly ship:
**the freighter** · The unseen civilization: **the Hub** · Shelter: **the bunker** · The
score: **"Nights"**.

— End of PRD v1.0 —
