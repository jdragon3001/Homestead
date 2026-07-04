# KNOWN_ISSUES — M1

Simplifications shipped consciously (tagged //SIMPLIFIED where relevant) + open rough edges.

## Simplifications vs PRD (logged in DECISIONS.md)

- **Sim physics is pure TS; Rapier is cosmetic-only** (gibs/debris). D-001: determinism +
  save/hash criteria outweigh in-sim rigid bodies for M1. Enemy/mech collision is circle
  overlap; mechs pass through buildings (no navmesh — flat open valley makes it playable).
- **No navmesh/flow fields** (§1.3): straight-line steering everywhere. Fine on open
  farmland; revisit when structures matter for pathing (M2).
- **Aim is 2D (yaw) for hit tests**; pitch affects grenade arcs and camera only.
- **Skitter gnaw shake-off** = scatter/flamer blast or overdrive roll (D-008) — PRD's
  "melee or ally fire" needs Ripper Saw (M2) / allies (M2).
- **Camera boom** 13 m vs PRD's 6 m (D-005 note): FOV 55° vertical makes 6 m unusable on
  a 6.7 m mech; PRD numbers are declared tuning targets.
- **Terrain is flat**; ridge/hills are set dressing outside play space. Road +15% works.
- **Harvest allowed any day once mature** (Day 6 is flavored as harvest day; strict
  D6-only would strand crops maturing on D7).
- **Structures don't take damage states** (§13 cosmetic damage on barns/farmhouse not in);
  bunker door HP is fully implemented.

## Rough edges

- Mech/pilot can walk through buildings (no static colliders in sim — camera collides,
  bodies don't).
- No pause menu; day allows pause per PRD but M1 has no pause UI (close the tab — saves
  are dawn/dusk only).
- Night HUD minimap shows planned nodes at T1 even before dusk telegraph VFX ramp
  (cosmetic mismatch, sim intel is tier-correct).
- Placeholder audio is synth blips; flamer has no loop sound.
- Kid-drone, silo cannon, neighbor pilots etc. are M2/M3 scope (see BACKLOG.md) — radio
  UI for inter-dome trading is not stubbed visually (Phase 1.5 note in PRD §0.1; nothing
  to stub in M1's bunker suite yet).
- `?autotest=fullrun` variance: bot deaths cluster (N22–25); more seed spread would need
  more runs (slow in CI).
