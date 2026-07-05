// Turrets (§9.2): infinite ammo, destructible. Gun (hay-bale/water-tank), AA flak
// (the only counter to flyers), Tesla fence contact zones. 'Crewed' = suite manual control.
import { DATA } from '../core/data';
import type { GameState } from './state';
import type { SimEvent } from './events';
import { damageEnemy } from './combat';

interface TurretDef { damage: number; fireRate: number; rangeM: number; kind?: string }

export function turretSystem(state: GameState, dt: number, events: SimEvent[]): void {
  for (const t of state.turrets) {
    if (t.destroyed) continue;
    const def = DATA.turrets[t.kind as keyof typeof DATA.turrets] as TurretDef;
    const crewed = state.crewedTurretId === t.id; // §9.1 manual takeover: one at a time
    t.cooldownT = Math.max(0, t.cooldownT - dt);

    // Tesla fence: continuous contact damage, no targeting
    if (def.kind === 'contact') {
      for (const e of state.enemies) {
        if (e.dead || e.flying || e.burrow === 'under' || e.burrow === 'tremor') continue;
        if (Math.hypot(e.pos.x - t.x, e.pos.z - t.z) <= def.rangeM) {
          damageEnemy(state, e, def.damage * dt, 'body', events);
          if (!t.revealed) { t.revealed = true; events.push({ type: 'turretRevealed', id: t.id }); }
          if (t.cooldownT <= 0) {
            t.cooldownT = 0.4;
            events.push({ type: 'teslaZap', id: t.id, x: t.x, z: t.z, tx: e.pos.x, tz: e.pos.z });
          }
        }
      }
      continue;
    }

    if (t.cooldownT > 0) continue;
    let target = null;
    let bd = Infinity;
    for (const e of state.enemies) {
      if (e.dead || e.fleeing) continue;
      if (def.kind === 'aa') {
        if (!e.flying) continue; // flak only tracks the sky
      } else {
        if (e.flying) continue; // ground turret LoS can't track flyers (§6)
      }
      if (e.burrow === 'under' || e.burrow === 'tremor') continue;
      const d = Math.hypot(e.pos.x - t.x, e.pos.z - t.z);
      if (d <= def.rangeM && d < bd) { bd = d; target = e; }
    }
    if (!target) continue;
    t.cooldownT = 1 / (def.fireRate * (crewed ? 1.4 : 1));
    if (!t.revealed) {
      t.revealed = true;
      events.push({ type: 'turretRevealed', id: t.id });
    }
    damageEnemy(state, target, def.damage * (crewed ? 1.2 : 1), 'body', events);
    events.push({ type: 'turretShot', id: t.id, x: t.x, z: t.z, tx: target.pos.x, tz: target.pos.z });
  }
}
