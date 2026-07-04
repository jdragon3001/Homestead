# HOMESTEAD — M1 Vertical Slice

Third-person mech farm-defense in the browser. Farm by day, hold the line by night,
buy power weekly, lose eventually. Score = Nights survived.

## Run

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # typecheck + production build to dist/
npm run test         # Vitest (50 tests)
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
| Settings (gore/shake/sensitivity/volume) | O | — |
| Debug console | F8 | — |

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
