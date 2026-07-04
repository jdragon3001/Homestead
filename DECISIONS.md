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
