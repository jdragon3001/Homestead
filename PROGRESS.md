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
