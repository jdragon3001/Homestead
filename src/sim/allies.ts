// Neighbor pilots (§10): doctrine AI, orders, stipend economy, death chain, co-harvest.
import { DATA } from '../core/data';
import { rand, randRange } from '../core/rng';
import type { GameState, AllyState, MechPartId } from './state';
import type { Vec2 } from './world';
import { createMech, mdef, isCrawling } from './state';
import type { SimEvent } from './events';
import { damageEnemy } from './combat';
import { clampToDome, resolveStatics } from './world';

const A = DATA.allies;

export type OrderType = 'defend' | 'rally' | 'fallback' | 'guardBunker' | 'holdNode' | 'freeHunt';

export function createAllies(state: GameState): AllyState[] {
  return A.roster.map((r, i) => {
    const farm = (DATA.world.farms as Record<string, Vec2>)[r.farm]!;
    const mech = createMech({ x: farm.x - 30, z: farm.z + 6 }, r.chassis);
    mech.loadout = 'combat';
    return {
      id: 1000 + i,
      name: r.names[Math.floor(rand(state.rng) * r.names.length)]!,
      farm: r.farm,
      aggression: Math.round(randRange(state.rng, 0.2, 0.95) * 100) / 100,
      discipline: Math.round(randRange(state.rng, 0.25, 0.95) * 100) / 100,
      mech,
      pilotAlive: true,
      order: null,
      weaponTier: 0,
      fireCd: 0,
      familySheltered: false,
      mechClaimed: false,
    };
  });
}

function farmPos(a: AllyState): Vec2 {
  const f = (DATA.world.farms as Record<string, Vec2>)[a.farm]!;
  return { x: f.x, z: f.z };
}

/** Where this ally wants to be, given doctrine + standing order (§10.2/§10.4). */
function anchorPos(state: GameState, a: AllyState): { pos: Vec2; radius: number } {
  const o = a.order;
  if (o) {
    switch (o.type) {
      case 'defend': return { pos: { x: o.x!, z: o.z! }, radius: 40 };
      case 'rally': return { pos: { ...state.mech.pos }, radius: 30 };
      case 'fallback': { const f = farmPos(a); return { pos: { x: f.x - 40, z: f.z }, radius: 20 }; }
      case 'guardBunker': { const pf = DATA.world.playerFarm; return { pos: { x: pf.bunkerHatch.x, z: pf.bunkerHatch.z }, radius: 35 }; }
      case 'holdNode': return { pos: { x: o.x!, z: o.z! }, radius: 45 };
      case 'freeHunt': return { pos: farmPos(a), radius: 600 };
    }
  }
  return { pos: farmPos(a), radius: A.assistRadiusM }; // default doctrine: defend own farm
}

export function giveOrder(state: GameState, allyId: number | 'all', type: OrderType, x: number, z: number, events: SimEvent[]): void {
  for (const a of state.allies) {
    if (!a.pilotAlive || a.mech.destroyed) continue;
    if (allyId !== 'all' && a.id !== allyId) continue;
    // compliance flavored by discipline (§10.4)
    if (rand(state.rng) > A.orderComplianceBase + a.discipline * 0.25) {
      events.push({ type: 'allyRadio', name: a.name, text: 'Negative — got my hands full.' });
      continue;
    }
    a.order = { type, x, z };
    events.push({ type: 'allyRadio', name: a.name, text: orderAck(type) });
  }
}

function orderAck(t: OrderType): string {
  switch (t) {
    case 'defend': return 'Copy. Holding that ground.';
    case 'rally': return 'On my way to you.';
    case 'fallback': return 'Falling back to the barn.';
    case 'guardBunker': return 'On the bunker. Nothing gets past.';
    case 'holdNode': return 'Weak point covered.';
    case 'freeHunt': return 'Weapons free.';
  }
}

export function allySystem(state: GameState, dt: number, events: SimEvent[]): void {
  for (const a of state.allies) {
    if (a.mech.destroyed || !a.pilotAlive) continue;
    const def = mdef(a.mech);
    const m = a.mech;
    a.fireCd = Math.max(0, a.fireCd - dt);
    const anchor = anchorPos(state, a);

    // retreat doctrine: cab low → barn (low discipline bails later, §10.2)
    const cabFrac = m.parts.cab.hp / m.parts.cab.max;
    const retreatAt = A.retreatCabPct * (1.3 - a.discipline * 0.6);
    const retreating = cabFrac <= retreatAt;

    // target: nearest live enemy within the anchor radius (aggression widens the chase)
    let target: { pos: Vec2 } | null = null;
    let bd = anchor.radius + a.aggression * A.chaseRadiusBaseM;
    for (const e of state.enemies) {
      if (e.dead || e.fleeing) continue;
      const d = Math.hypot(e.pos.x - anchor.pos.x, e.pos.z - anchor.pos.z);
      if (d < bd) { bd = d; target = e; }
    }

    let dest: Vec2;
    if (retreating) {
      const f = farmPos(a);
      dest = { x: f.x - 40, z: f.z };
    } else if (target) {
      dest = target.pos;
    } else if (state.time.phase === 'day' && state.time.dayOfWeek === DATA.time.harvestDay) {
      // co-harvest visual: run rows over the home fields (§7.3)
      const f = farmPos(a);
      const t = state.time.tInPhaseS;
      dest = { x: f.x - 55 + ((t * 2) % 60), z: f.z - 55 + Math.floor((t * 2) / 60 % 4) * 8 };
    } else {
      dest = anchor.pos;
    }

    // locomotion (simple steer; §1.3 LOD — allies use cheap steering, no navmesh)
    const dx = dest.x - m.pos.x, dz = dest.z - m.pos.z;
    const dist = Math.hypot(dx, dz);
    const stopAt = target && !retreating ? A.engageStopM : 4;
    if (dist > stopAt) {
      const crawl = isCrawling(m);
      const speed = crawl ? def.crawlSpeed : def.walkSpeed;
      m.pos.x += (dx / dist) * speed * dt;
      m.pos.z += (dz / dist) * speed * dt;
      m.yaw = Math.atan2(dx, dz);
      clampToDome(m.pos);
      resolveStatics(m.pos, def.radiusM);
    } else if (target) {
      m.yaw = Math.atan2(dx, dz);
    }

    // fire: stipend-tiered stats (§10.2 — power curve ~80% of an average player)
    if (target && !retreating && dist < A.fireRangeM && a.fireCd <= 0) {
      const tier = A.weaponTiers[Math.min(a.weaponTier, A.weaponTiers.length - 1)]!;
      a.fireCd = 1 / tier.fireRate;
      const spread = (A.aimSpreadDeg * Math.PI) / 180 * (1 - state.weakenedStacks * 0.15 * 0); // WEAKENED hits NPC pilots via aim (§7.6)
      const aimPenalty = state.weakenedStacks > 0 ? 0.15 : 0;
      const ang = m.yaw + (rand(state.rng) - 0.5) * 2 * spread;
      events.push({ type: 'shot', arm: 'A', weapon: 'ally_ac', x: m.pos.x + Math.sin(ang) * 2, z: m.pos.z + Math.cos(ang) * 2, yaw: ang, recoil: 0 });
      state.projectiles.push({
        id: state.nextId++, weapon: 'autocannon', x: m.pos.x + Math.sin(ang) * 2.5, y: 4.5, z: m.pos.z + Math.cos(ang) * 2.5,
        vx: Math.sin(ang) * 220, vy: 0, vz: Math.cos(ang) * 220,
        ttl: 120 / 220, damage: tier.damage * (1 - aimPenalty), fromEnemy: false, arm: null, byAlly: true,
      });
    }
  }
}

/** Enemy melee against an allied mech: random part, same overflow rule as the player mech. */
export function damageAllyPart(state: GameState, a: AllyState, amount: number, events: SimEvent[]): void {
  const m = a.mech;
  if (m.destroyed) return;
  const keys = Object.keys(m.parts) as MechPartId[];
  const part = keys[Math.floor(rand(state.rng) * keys.length)]!;
  const p = m.parts[part]!;
  if (p.hp <= 0 && part !== 'cab') m.parts.cab.hp -= amount;
  else p.hp = Math.max(0, p.hp - amount);
  if (m.parts.cab.hp <= 0) destroyAllyMech(state, a, events);
}

export function destroyAllyMech(state: GameState, a: AllyState, events: SimEvent[]): void {
  if (a.mech.destroyed) return;
  a.mech.destroyed = true;
  events.push({ type: 'mechDestroyed', x: a.mech.pos.x, z: a.mech.pos.z });
  const survived = rand(state.rng) < A.ejectSurvival;
  if (survived) {
    // pilot survives on foot: out of the fight for the run, family stays home
    events.push({ type: 'allyRadio', name: a.name, text: 'Punched out. I\'m done for tonight.' });
  } else {
    killAllyPilot(state, a, events);
  }
}

/** §10.3: pilot death → family shelters at the player bunker, farm becomes workable. */
export function killAllyPilot(state: GameState, a: AllyState, events: SimEvent[]): void {
  if (!a.pilotAlive) return;
  a.pilotAlive = false;
  a.order = null;
  state.stats.peopleLost.push(a.name);
  state.shelteredCount += A.familySize;
  events.push({ type: 'npcKilled', name: a.name });
  events.push({ type: 'allyFamilySheltered', name: a.name, farm: a.farm });
  // their fields become player-workable: two fresh plots on their land
  const f = (DATA.world.farms as Record<string, Vec2>)[a.farm]!;
  for (const ox of [-70, -35]) {
    state.plots.push({ id: state.nextId++, x: f.x + ox, z: f.z - 70, crop: null, stage: 'empty', nightsGrown: 0, plants: [], watered: false });
  }
}

/** Weekly stipend: invisible AI economy — better guns, free repairs (§10.2). */
export function allyWeekly(state: GameState, events: SimEvent[]): void {
  for (const a of state.allies) {
    if (!a.pilotAlive) continue;
    a.weaponTier = Math.min(a.weaponTier + 1, A.weaponTiers.length - 1);
    if (!a.mech.destroyed) {
      for (const p of Object.values(a.mech.parts)) { if (p) p.hp = p.max; }
    }
    void events;
  }
}

/** Daily barn maintenance for allies. */
export function allyDaily(state: GameState): void {
  for (const a of state.allies) {
    if (!a.pilotAlive || a.mech.destroyed) continue;
    for (const p of Object.values(a.mech.parts)) { if (p) p.hp = Math.min(p.max, p.hp + p.max * A.repairPerDayPct); }
  }
}
