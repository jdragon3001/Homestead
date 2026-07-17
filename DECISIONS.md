# DECISIONS

Ambiguity resolutions + dependency justifications. PRD wins mechanics; Overview wins tone/art.

## D-001 (setup) Deterministic sim = pure TypeScript; Rapier cosmetic-only
PRD §1.2 mandates `simulate(state, inputs, dt)` deterministic w/ seeded RNG, and M1 gate
requires state-hash equality over 10k ticks plus dusk-save night restarts (criterion 6).
Putting Rapier inside the sim makes hash-stable snapshots and replay painful (WASM world
serialization, float drift risk on rebuild). So: sim physics = simple deterministic TS
(circle colliders, heightfield-free flat-ish terrain, swept moves); Rapier is used on the
RENDER side only for cosmetic gibs/ragdoll debris (PRD §1.3 says gibs are pooled cosmetic
bodies; §13 gore slider "never mechanics"). Rendering reads sim state, never writes.
This keeps §1.4 (serializable inputs, no Math.random in sim) trivially true.

## D-002 (setup) Deps
- `three` — PRD-mandated renderer.
- `@dimforge/rapier3d-compat` — PRD-named physics lib; compat build (inlined WASM) avoids
  vite wasm plumbing. Used per D-001.
- `vite`, `typescript`, `vitest` — mandated by goal SETUP.
- `fake-indexeddb` (dev) — lets Vitest exercise the real IndexedDB save path headlessly.
- Seeded PRNG: hand-rolled sfc32 (~10 lines) instead of a dep. Smaller than any package.

## D-003 (setup) Schema validation hand-rolled
Criterion 7 needs /data/*.json loaded + validated. A ~60-line structural validator
(required keys, types, ranges) covers it; ajv would be a heavier dep for the same test
outcome. // ponytail: hand validator, swap to ajv if schemas grow past M1.

## D-004 (P1) State hash = FNV-1a over stable-stringified sim state
Float bits hashed via full JSON serialization with sorted keys. Same engine + same ops =
identical IEEE754 results, so exact-equality hashing is valid within a browser/node run.
Cross-engine determinism is NOT required by M1 criteria.

## D-005 (P2) Outline pass = fullscreen depth+normal edge post-process
One shader covers instanced swarms and static meshes alike; inverted-hull would need
per-mesh duplication and breaks on InstancedMesh scaling. Toon = MeshToonMaterial with
3-step gradient ramp.

## D-006 (P3) Goal scorer distance decay + spitter crop weighting
§8.2 gives category weights; §6 says Spitters "target crops when unengaged". Pure category
dominance made crops unreachable (cattle 10 always beats crops 8 at any distance). Resolution:
score = weight×100 − dist×2 (≈50 m per weight point) and crop targets carry the crop's
aggroWeightMult (Sugarleaf ×2 ⇒ 16, above cattle). PRD-consistent: keeps the §8.2 ordering
at comparable distances, honors §6's crop-artillery role, makes Sugarleaf genuinely risky.

## D-007 (P3) Sim = mutable state
ECC user rule prefers immutability; PRD §1.2 mandates simulate(state,...) as the single
writer at 60 Hz. Structural cloning per tick is a perf non-starter; PRD wins on architecture.
Discipline kept: sim is the ONLY writer, render reads, inputs are serialized commands.

## D-008 (P3) Gnaw shake-off
PRD: "shake off via melee or ally fire" — M1 has no melee weapon and no allies. M1 counters:
scatter-cannon/flamer blast hits attached Skitters (they're on your hull), or overdrive
sprint (35%/s detach roll). Logged for M2 revisit when Ripper Saw lands.

## D-009 (G5) Ally personality = 2 axes, doctrine AI, no per-ally skill trees
§10.1 personality axes aggression/discipline drive chase range, retreat threshold, and order
compliance rolls. §12.3 "neighbors auto-spend their minitrees" is modeled by the weekly
stipend weapon-tier bump (§10.2) instead of literal tree state. // ponytail: tier ladder,
upgrade to real per-ally trees if ally balance needs finer knobs.

## D-010 (G6) Plate armor = chip-a-random-plate + 70% body reduction
§6 "plates negate 70% to covered zones until shot off." Zonal hitboxes don't exist in a 2D
sim; resolution: while any plate lives, body damage ×0.3 and the full hit chips one random
surviving plate. Headplate = plate[0]; destroyed ⇒ crit mult on body. Big One mouth window
bypasses plates entirely (×4).

## D-011 (G6) Burrower = 4-state machine, buried untargetable, AoE 50%
under → tremor(5s telegraph) → surfaced(≥10s) → re-burrow when target >24m. Direct fire
skips buried/tremor targets in every hit path (hitEnemies, rail pierce, flamer cone, saw,
turrets); explosive AoE deals buriedDamageMult=0.5. Spawns bypass breach nodes (§8.3).

## D-012 (G7) Forecast honesty = preroll next-night plan at dusk
T3/T4 forecast (§9.3) must predict a plan that doesn't exist yet without breaking
determinism. Resolution: at dusk N the director also rolls N+1's plan and stores it
(state.prerolledPlan); next dusk consumes it verbatim. The forecast is a per-node 70/90%
corruption of the stored plan, so what you saw is what (mostly) arrives.

## D-013 (G7) Suite time scale = tick-skipping (1 of 5) not dt-scaling
§9.3 "world runs 0.2× while in the suite (solo)". Scaling dt would break the fixed-tick
determinism contract; skipping 4 of 5 render-loop sim ticks keeps every executed tick
identical to normal play.

## D-014 (G8) Meta effects = snapshot into state at newRun
Global-tree unlocks are copied into state.metaUnlocked so a run is fully reproducible from
its seed + knobs even if the profile spends XP mid-run. Effects read via metaMod/metaAdd
(tiered chains take the strongest owned tier; flat nodes sum). ARSENAL gating filters one
catalog source used by both UI and the order command.

## D-015 (G9) Music = procedural WebAudio scheduler, LCG isolated from sim RNG
No audio assets in the repo; day plucks/dusk drones/night percussion layers keyed to the
§8.3 surge table, Big One theme on presence. The music randomness uses its own LCG —
Math.random never touches the sim, and the sim RNG never feeds render/audio.

## D-016 (G11) Perf: 300 live vermin @60fps, 0.18ms/tick sim cost
InstancedMesh per kind + single-pass outline holds 60fps focused with 300 live enemies
(§1.3 cap). Unfocused Chrome throttles rAF to 30Hz regardless of scene cost (documented in
KNOWN_ISSUES).

## D-017 (GFX8) CC0 GLB models bake into the existing instanced toon pipeline
Quaternius CC0 packs (via poly.pizza, manifest in public/models/MODELS.json) replace the
procedural enemy/cattle/NPC/scatter sculpts. Enemies bake to ONE vertex-colored geometry
per kind (per-vertex atlas sampling; skinned bind poses frozen at an animation frame via
applyBoneTransform so humanoids don't T-pose) and hot-swap into the same InstancedMesh —
damage tints, death anims, hit radii and the 300-cap perf budget are untouched. Low-count
actors (≤16 cows, ~4 NPCs, pilot) use real SkinnedMesh clones + AnimationMixer clips.
Procedural geo stays as the instant fallback until each GLB streams in.

## D-018 (GFX8) Hand-rolled selective bloom, no EffectComposer
Bright-extract + separable gaussian at quarter res, composited additively in the same quad
pass as the depth-edge outline. EffectComposer was rejected: its ping-pong render targets
complicate the shared depth texture the outline needs, and double tone mapping is easy to
trip. HDR-pushed MeshBasic colors (>1.0) mark emitters: headlamps, rift rings, windows.

## D-019 (GFX11) Teardown-look overhaul: smooth ramp, baked voxel AO, per-voxel destruction
Cel look dropped: toonRamp() is now a near-linear 64-step curve (one-file change keeps all
MeshToonMaterial call sites), AgX tone mapping, sun shadow frustum fixed (updateProjectionMatrix
was never called — shadows silently never landed). Exporter bakes 0fps-style per-corner AO +
per-voxel color jitter into vertex colors (AO-nonuniform cells stay 1x1 quads so gradients
interpolate correctly) and optionally ships the raw voxel grid ('vox' + '_pal') for destructibles.
Destruction: buildings are their authored voxel models as InstancedMesh grids (~0.26 m cubes,
per-voxel HP, char-darkening rim, noisy carve); a flood fill from the ground layer drops
unsupported components — big ones fall as ONE rigid piece (mini InstancedMesh on a single Rapier
cuboid body via the gibs lifecycle), small ones crumble through the pooled ballistic voxel-debris
InstancedMesh (terrain bounce, settle-freeze, fade; no Rapier per cube). Props/enemies/missiles
burst into their real authored voxels. // ponytail: debris collides with terrain only, not
buildings — upgrade path is Rapier voxel colliders per structure if it ever reads wrong.
