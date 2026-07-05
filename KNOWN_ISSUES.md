# KNOWN_ISSUES

Simplifications shipped consciously (tagged //SIMPLIFIED where relevant) + open rough edges.

## Simplifications vs PRD (logged in DECISIONS.md)

- **Sim physics is pure TS; Rapier is cosmetic-only** (gibs/debris). D-001: determinism +
  save/hash criteria outweigh in-sim rigid bodies for M1. Entity collision = circle
  overlap + AABB push-out against building footprints (data/world.json farmBuildings).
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
- ~~Structures don't take damage states~~ RESOLVED G12d: scars → tint + boarded-up planks;
  bunker door HP is fully implemented.

## Rough edges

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

## M2–M4 build (G4–G11) — resolved / still open

Resolved since M1:
- Gnaw shake-off now also via Ripper Saw hits and ally fire (M2 weapons + G5 allies).
- Terrain has a render heightfield (analytic, sines + ridge); sim stays planar 2D —
  heights are cosmetic, all gameplay distances are ground-plane. // ponytail: 2.5D forever
  unless a design need appears.
- Skitter "melee or ally fire" per PRD both exist.

Open, shipped consciously:
- **Kid takeover is suite-only with a 1-HP stand-in body** parked at the hatch; if
  vermin reach the hatch interior the chain advances. Matches §11.3 intent (kid can't
  fight) without an interior scene.
- **Bunker siege has no walkable interior**: door falls → occupants die on the §8.2
  clock. Last-stand-inside is representable but unbuilt (out of §18 scope for now).
- **Ally minitrees** approximated by weekly stipend weapon tiers (D-009).
- **Shrieker carry is abstract** (no carried-body render; victim dies after the 3 s
  window unless the flyer drops).
- **Chrome throttles unfocused windows to 30 Hz rAF** — not a perf bug; 60 fps focused
  with 300 live vermin (D-016).
- **TTS radio voice** is the platform SpeechSynthesis voice (PRD placeholder tier);
  toggleable in settings.
- **Big One forecast** shows MASSIVE SIGNATURE at T3+, but its breach node isn't marked
  separately from normal nodes.
