// Entity-body separation: mass-weighted positional pushout (PBD-style, one pass).
// Mechs are immovable anchors; vermin/cattle/pilot get shoved apart so bodies stop
// stacking inside each other. Partial correction + slop keeps crowds jitter-free.
import { DATA } from '../core/data';
import type { GameState } from './state';
import { mdef } from './state';
import { clampToDome, type Vec2 } from './world';

interface Body { pos: Vec2; r: number; invMass: number }

const SLOP = 0.04;
const CORRECT = 0.6; // fraction of penetration resolved per tick — soft, no vibration

export function separationSystem(state: GameState): void {
  const bodies: Body[] = [];
  if (!state.mech.destroyed) bodies.push({ pos: state.mech.pos, r: mdef(state.mech).radiusM, invMass: 0 });
  for (const a of state.allies) {
    if (a.pilotAlive && !a.mech.destroyed) bodies.push({ pos: a.mech.pos, r: mdef(a.mech).radiusM, invMass: 0 });
  }
  if (state.player.mode === 'foot' && state.pilot.alive) bodies.push({ pos: state.pilot.pos, r: 0.5, invMass: 4 });
  for (const c of state.cattle) if (!c.dead) bodies.push({ pos: c.pos, r: 0.9, invMass: 1.2 });
  for (const e of state.enemies) {
    if (e.dead || e.attached || e.flying || e.chargeT > 0) continue; // chargers plow through
    if (e.kind === 'burrower' && e.burrow !== 'surfaced') continue;
    const def = DATA.enemies[e.kind as keyof typeof DATA.enemies];
    if (!def) continue;
    bodies.push({ pos: e.pos, r: def.radiusM, invMass: 1 / (def.radiusM * def.radiusM) });
  }
  // ponytail: O(n²) pair sweep — n ≤ concurrent cap (~60), ~2k pairs; grid hash if cap grows
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i]!;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j]!;
      const w = a.invMass + b.invMass;
      if (w === 0) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const rr = a.r + b.r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2);
      const nx = d > 0.001 ? dx / d : 1, nz = d > 0.001 ? dz / d : 0; // stacked pair: deterministic +x
      const push = Math.max(0, rr - d - SLOP) * CORRECT;
      if (push <= 0) continue;
      a.pos.x -= nx * push * (a.invMass / w);
      a.pos.z -= nz * push * (a.invMass / w);
      b.pos.x += nx * push * (b.invMass / w);
      b.pos.z += nz * push * (b.invMass / w);
    }
  }
  for (const b of bodies) if (b.invMass > 0) clampToDome(b.pos);
}
