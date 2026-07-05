// Hay-bale Gun Nest (§9.2): infinite ammo, destructible, disguised until firing.
import { DATA } from '../core/data';
import type { GameState } from './state';
import type { SimEvent } from './events';
import { damageEnemy } from './combat';

export function turretSystem(state: GameState, dt: number, events: SimEvent[]): void {
  for (const t of state.turrets) {
    if (t.destroyed) continue;
    const def = DATA.turrets[t.kind as keyof typeof DATA.turrets];
    t.cooldownT = Math.max(0, t.cooldownT - dt);
    if (t.cooldownT > 0) continue;
    let target = null;
    let bd = Infinity;
    for (const e of state.enemies) {
      if (e.dead || e.fleeing) continue;
      if (e.flying) continue; // ground turret LoS can't track flyers (§6 — flak post is the counter)
      if (e.burrow === 'under' || e.burrow === 'tremor') continue;
      const d = Math.hypot(e.pos.x - t.x, e.pos.z - t.z);
      if (d <= def.rangeM && d < bd) { bd = d; target = e; }
    }
    if (!target) continue;
    t.cooldownT = 1 / def.fireRate;
    if (!t.revealed) {
      t.revealed = true;
      events.push({ type: 'turretRevealed', id: t.id });
    }
    damageEnemy(state, target, def.damage, 'body', events);
    events.push({ type: 'turretShot', id: t.id, x: t.x, z: t.z, tx: target.pos.x, tz: target.pos.z });
  }
}
