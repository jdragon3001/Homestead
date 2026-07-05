// Spawn director (§8.3): spends B(N) as a continuous drip over the night through the
// planned breach nodes, rate shaped by soft surges. Logs its plan + spend for tuning.
import { DATA } from '../core/data';
import { rand, randWeighted } from '../core/rng';
import type { GameState } from './state';
import type { SimEvent } from './events';
import { nightLengthS } from './time';
import { spawnEnemy } from './enemyAi';

function surgeMult(frac: number): number {
  let mult = DATA.spawn.surges[0]!.rateMult;
  for (const s of DATA.spawn.surges) if (frac >= s.atFrac) mult = s.rateMult;
  return mult;
}

/** Average surge multiplier over the whole night (used to normalize so total spend ≈ budget). */
let avgMultCache: number | null = null;
function avgSurgeMult(): number {
  if (avgMultCache === null) {
    let sum = 0;
    const steps = 200;
    for (let i = 0; i < steps; i++) sum += surgeMult(i / steps);
    avgMultCache = sum / steps;
  }
  return avgMultCache;
}

export function directorSystem(state: GameState, dt: number, events: SimEvent[]): void {
  const ts = state.time;
  const plan = state.nightPlan;
  if (ts.phase !== 'night' || plan === null) return;
  const d = state.director;
  const nightLen = nightLengthS(ts.nightIndex);
  const frac = ts.tInPhaseS / nightLen;

  // breach open events (±jitter around night start)
  for (let i = 0; i < plan.breaches.length; i++) {
    const b = plan.breaches[i]!;
    const openAt = Math.max(0, b.openAtS);
    if (!d.opened.includes(b.nodeId) && ts.tInPhaseS >= openAt) {
      d.opened.push(b.nodeId);
      events.push({ type: 'breachOpen', nodeId: b.nodeId });
    }
  }
  if (d.opened.length === 0) return;

  // MASSIVE SIGNATURE (§6): the Big One walks out of the first open tear
  if (plan.bigOne === true && d.bigOneSpawned !== true) {
    d.bigOneSpawned = true;
    d.lastBigOneNight = ts.nightIndex;
    const node = DATA.world.breachNodes.find((n) => n.id === d.opened[0])!;
    const bo = spawnEnemy(state, 'big_one', node.x, node.z);
    if (bo) {
      d.spent += DATA.enemies.big_one.spawnCost;
      events.push({ type: 'bigOne', x: node.x, z: node.z });
      events.push({ type: 'log', msg: `[director] N${ts.nightIndex}: BIG ONE at ${node.id}` });
    }
  }

  // continuous drip: rate normalized so integral over the night ≈ budget
  const rate = (plan.budget / nightLen) * (surgeMult(frac) / avgSurgeMult());
  d.spendCredit += rate * dt;

  // spend
  let guard = 0;
  while (guard++ < 20) {
    const kind = randWeighted(state.rng, plan.composition);
    const def = DATA.enemies[kind as keyof typeof DATA.enemies];
    if (!def || d.spendCredit < def.spawnCost) break;
    if (state.enemies.filter((e) => !e.dead).length >= DATA.spawn.concurrentCap) break; // defer while capped
    let sx: number, sz: number;
    if (kind === 'burrower') {
      // §8.3: burrowers bypass nodes — soil emergence within the valley
      const pf = DATA.world.playerFarm;
      const ang = rand(state.rng) * Math.PI * 2;
      const rr = 60 + rand(state.rng) * 160;
      sx = pf.barn.x + Math.sin(ang) * rr;
      sz = pf.barn.z + Math.cos(ang) * rr;
    } else {
      const nodeId = d.opened[Math.floor(rand(state.rng) * d.opened.length)]!;
      const node = DATA.world.breachNodes.find((n) => n.id === nodeId)!;
      sx = node.x + (rand(state.rng) - 0.5) * 16;
      sz = node.z + (rand(state.rng) - 0.5) * 16;
    }
    const e = spawnEnemy(state, kind, sx, sz);
    if (!e) break;
    d.spendCredit -= def.spawnCost;
    d.spent += def.spawnCost;
    d.spawned[kind] = (d.spawned[kind] ?? 0) + 1;
  }
}

export function onNightStart(state: GameState, events: SimEvent[]): void {
  state.director.bigOneSpawned = false;
  state.director = { spendCredit: 0, spent: 0, spawned: {}, opened: [] };
  void events;
}

export function onDawn(state: GameState, events: SimEvent[]): void {
  const d = state.director;
  events.push({
    type: 'log',
    msg: `[director] N${state.time.nightIndex} done: spent=${d.spent}/${state.nightPlan?.budget ?? '?'} spawned=${JSON.stringify(d.spawned)}`,
  });
  // breaches seal: everyone flees to the nearest node (§8.1); stragglers die at sunrise
  for (const e of state.enemies) {
    if (!e.dead) e.fleeing = true;
  }
  state.dawnCleanupT = 45; // seconds of fleeing before sunrise kills stragglers
}

export function dawnCleanupSystem(state: GameState, dt: number, events: SimEvent[]): void {
  if (state.dawnCleanupT <= 0) return;
  state.dawnCleanupT -= dt;
  const nodes = DATA.world.breachNodes;
  for (const e of state.enemies) {
    if (e.dead || !e.fleeing) continue;
    let best = nodes[0]!;
    let bd = Infinity;
    for (const n of nodes) {
      const dist = Math.hypot(n.x - e.pos.x, n.z - e.pos.z);
      if (dist < bd) { bd = dist; best = n; }
    }
    const def = DATA.enemies[e.kind as keyof typeof DATA.enemies];
    const speed = (e.crawling ? def.crawlSpeed : def.speed) * 1.2;
    if (bd < 6) {
      e.dead = true;
      e.corpseT = 0.01; // despawned into the tear
      events.push({ type: 'enemyFled', id: e.id });
      continue;
    }
    e.pos.x += ((best.x - e.pos.x) / bd) * speed * dt;
    e.pos.z += ((best.z - e.pos.z) / bd) * speed * dt;
  }
  if (state.dawnCleanupT <= 0) {
    for (const e of state.enemies) {
      if (!e.dead && e.fleeing) {
        e.dead = true;
        e.corpseT = DATA.enemies[e.kind as keyof typeof DATA.enemies].corpsePersistS;
        events.push({ type: 'enemyKilled', id: e.id, kind: e.kind, x: e.pos.x, z: e.pos.z, bounty: 0 });
      }
    }
  }
}
