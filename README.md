# HOMESTEAD — Single-Player (M1–M4 feature-complete)

Third-person mech farm-defense in the browser. Farm by day, hold the line by night,
buy power weekly, lose eventually. Score = Nights survived.

## Run

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # typecheck + production build to dist/
npm run test         # Vitest (105 tests)
npm run typecheck    # tsc --noEmit (strict)
```

Cold start: run setup menu → pilot/spouse names, starting credits (400/800/1500),
breach pressure (±25%), optional seed → START RUN. RESUME appears when a save exists
(mid-night quits resume from that night's dusk with the identical forecast).

## Controls (KB+M / gamepad per PRD §3.2)

| Action | Key | Pad |
|---|---|---|
| Move | WASD | LS |
| Aim / turn | mouse (click canvas for pointer lock) | RS |
| Overdrive sprint | Shift | LS click |
| Fire left / right arm | LMB / RMB | LT / RT |
| Fire shoulder | E | RB |
| Aim mode | MMB or C | LB |
| Reload | R | X |
| Interact / mount / dismount (hold) | G | A |
| Vent heat | T | — |
| Call ammo drone (80 cr) | Z | D-pad down |
| Alarm | V double-tap | D-pad left double-tap |
| Reactor overload | hold X | hold LB+RB+Y |
| Shoulder side swap | Q | RS click |
| **Context actions** (barn/freighter/fields/build) | **B** | — |
| Settings (gore/shake/sensitivity/volume/TTS) | O | — |
| Debug console | F8 | — |
| **Command wheel (ally orders)** | **Tab (hold)** | — |
| Hot-swap into neighbor mech | 2 / 3 / 4 | Y |
| Back-slot item (shield/rig/cache) | F | pad Y |
| Brace (at anchor points) | G tap | A |
| Day pause | P | — |

## Debug console (F8)

Time-skip (60s / to dusk / to night), sim speed ×1–×60, +1000 cr, spawn
skitters/spitters at your reticle. FPS overlay top-left.

## Autotests (layer 2)

Append `?autotest=NAME` to the URL. Prints PASS/FAIL to page + console.

- `smoke` — in-browser determinism (10k ticks) + calendar roll
- `night21` — director plans N1–21 match B(N)=40+22N+0.9N², breach bands, composition
- `week1` — grow → harvest → freighter sale → order → next-week delivery
- `night10combat` — practiced bot fights N1→N10; verifies dual breach + ≥85% budget spend
- `fullrun` — competent-proxy bot ×3 full runs (organic death band N15–26)
- `fullrun_practiced` — perfect-play bot must clear N21
- `all` — everything (≈30 s)

Playtest driving hooks (dev): `window.__homestead.{state, step(n), force(input, ticks), input.queueCommand(cmd)}`.

## Data-driven tuning (criterion 7)

Every gameplay number lives in `/data/*.json` (validated at load): `spawn_tables.json`
(budget curve, surges, breach bands, composition), `enemies.json`, `weapons.json`,
`mechs.json`, `crops.json`, `economy.json`, `turrets.json`, `world.json`, `time.json`,
`vfx.json`, `strings.json` (radio VO). Edit and reload — no code changes.

## Layout

`src/core` loop/rng/save/hash/data · `src/sim` deterministic fixed-tick simulation
(the only state writer; serializable inputs) · `src/render` Three.js views (read-only)
· `src/ui` HUD/menus/input · `data/` tuning · `tests/` Vitest · `evidence/` gate
screenshots · PROGRESS.md build journal · DECISIONS.md ambiguity log · BACKLOG.md
out-of-scope (§16.2).

## Beyond the slice (M2–M4, all single-player)

- **4 chassis** (Workhorse/Longstride/Widow/Jackknife) with per-chassis in-run skill
  trees bought at the barn; full weapon catalog incl. Minigun, Ripper Saw, Missile
  Rack (lock-on), Mortar, Railgun, and back-slot Shield/Repair Rig/Ammo Cache/Floodlights.
- **Neighbor pilots** on the other farms: doctrine AI, Tab command wheel, 2/3/4
  hot-swap, pilot-death chain (family shelters with you, plots become workable,
  mechs claimable).
- **Full bestiary**: Bruiser (plates+charge), Shrieker (flyer, dive-grab, scream),
  Burrower (tremor telegraph), Broodmother (egg-sac spawner), and the Big One
  (N30+ every 8–12 nights, brace beats the grab-throw).
- **Defense suite**: Water-tank Autocannon, Flak Post (only counter to flyers),
  Tesla Fence, silo cannon (1 shell/night, friendly fire), repair + kid drones,
  T3/T4 sensor forecasts, bunker RTS map at 0.2× time.
- **Meta**: account XP across runs, 3-branch global tree (PILOT/HOMESTEAD/ARSENAL
  catalog unlocks), 3 profile slots, aggression knob.
- **Audio**: procedural layered music keyed to the spawn director, positional SFX,
  TTS radio barks.

## Credits and licenses

Code: MIT (see `LICENSE`). The game's theme and art direction are inspired by the
animated short *Love, Death & Robots: "Suits"*; this project is not affiliated with or
endorsed by Netflix or Blur Studio, and contains none of their material.

Bundled 3D models (`public/models/`) keep their own licenses and attribution: Quaternius
models are CC0; "Poly by Google" models are CC-BY 3.0 (models by Google, via poly.pizza);
the drone is by NateGazzard (CC-BY). Source pages are listed in `public/models/MODELS.json`.
