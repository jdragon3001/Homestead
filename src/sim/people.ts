// Family & spouse suite (§8.5, §9.1, §11): alarm pathing, kid chores, radio callouts,
// bunker siege, takeover chain (M1: spouse on-foot only), game over.
import { DATA } from '../core/data';
import stringsJson from '../../data/strings.json';
import { rand, randInt } from '../core/rng';
import type { GameState } from './state';
import { weaponSlot } from './state';
import type { SimEvent } from './events';
import { resolveStatics } from './world';

const W = DATA.world;
const S = stringsJson.radio;

function pick(state: GameState, lines: string[]): string {
  return lines[Math.floor(rand(state.rng) * lines.length)]!;
}

function landmarkOf(nodeId: string): string {
  return W.breachNodes.find((n) => n.id === nodeId)?.landmark ?? nodeId;
}

export function effectiveSensorTier(state: GameState): number {
  return Math.max(1, state.sensorTier - (state.weakenedStacks > 0 ? DATA.economy.weakenedSensorTierPenalty : 0));
}

function radio(events: SimEvent[], text: string): void {
  events.push({ type: 'radio', text });
}

/** Dusk callout: detail scales with sensor tier (§8.4). Spouse must be alive to run the suite. */
export function duskCallout(state: GameState, events: SimEvent[]): void {
  const spouse = state.npcs.find((n) => n.role === 'spouse' && n.alive);
  if (!spouse || state.nightPlan === null) return;
  const plan = state.nightPlan;
  const tier = effectiveSensorTier(state);
  const landmarks = plan.breaches.map((b) => landmarkOf(b.nodeId));
  const multi = landmarks.length > 1;
  if (tier <= 1) {
    radio(events, pick(state, multi ? S.duskT1Multi : S.duskT1)
      .replace('{landmark}', landmarks[0]!)
      .replace('{landmarks}', landmarks.join(' and the ')));
    return;
  }
  // T2: count estimate ±25% + composition list
  const avgCost = Object.entries(plan.composition).reduce((a, [k, w]) => a + (DATA.enemies[k as keyof typeof DATA.enemies]?.spawnCost ?? 2) * w, 0);
  const trueCount = Math.round(plan.budget / Math.max(1, avgCost));
  const err = stringsJson.estimateErrorPct;
  const est = Math.max(1, Math.round(trueCount * (1 - err + rand(state.rng) * 2 * err)));
  const comp = pick(state, (plan.composition['spitter'] ?? 0) > 0 ? S.compMixed : S.compSkitterOnly);
  radio(events, pick(state, multi ? S.duskT2Multi : S.duskT2)
    .replace('{count}', String(est))
    .replace('{comp}', comp)
    .replace('{landmark}', landmarks[0]!)
    .replace('{landmarks}', landmarks.join(' and the ')));
}

export function peopleSystem(state: GameState, dt: number, events: SimEvent[]): void {
  const hatch = W.playerFarm.bunkerHatch;

  // takeover beat countdown
  if (state.takeoverT > 0) {
    state.takeoverT -= dt;
    if (state.takeoverT <= 0) performTakeover(state, events);
  }

  for (const npc of state.npcs) {
    if (!npc.alive || npc.inBunker) continue;
    const speed = (npc.role === 'kid' ? W.npcSpeeds.kid : W.npcSpeeds.adult);
    if (state.alarm) {
      // path to the bunker hatch
      const dx = hatch.x - npc.pos.x, dz = hatch.z - npc.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 3) {
        npc.inBunker = true;
        events.push({ type: 'npcEnteredBunker', name: npc.name });
        radio(events, pick(state, S.npcSafe).replaceAll('{name}', npc.name));
      } else {
        npc.pos.x += (dx / d) * speed * dt;
        npc.pos.z += (dz / d) * speed * dt;
        resolveStatics(npc.pos, 0.4);
      }
    } else if (state.time.phase === 'day') {
      // chores: drift between farmhouse, paddock, fields
      const targets = [W.playerFarm.farmhouse, W.playerFarm.paddock, { x: state.plots[0]?.x ?? 0, z: state.plots[0]?.z ?? 0 }];
      const t = targets[(npc.id + Math.floor(state.time.tInPhaseS / 90)) % targets.length]!;
      const dx = t.x - npc.pos.x, dz = t.z - npc.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 4) {
        npc.pos.x += (dx / d) * speed * 0.4 * dt;
        npc.pos.z += (dz / d) * speed * 0.4 * dt;
      }
    }
  }

  // bunker siege (§8.2): breached door at night → occupants die 10 s per person
  if (state.time.phase === 'night' && state.bunkerDoorHp <= 0) {
    const occupants = state.npcs.filter((n) => n.alive && n.inBunker);
    if (occupants.length > 0) {
      state.siegeT += dt;
      if (state.siegeT >= DATA.economy.bunkerKillSPerPerson) {
        state.siegeT = 0;
        const victim = occupants[randInt(state.rng, 0, occupants.length - 1)]!;
        victim.alive = false;
        state.stats.peopleLost.push(victim.name);
        events.push({ type: 'npcKilled', name: victim.name, role: victim.role });
      }
    }
  } else {
    state.siegeT = 0;
  }

  checkGameOver(state, events);
}

export function soundAlarm(state: GameState, events: SimEvent[]): void {
  if (state.alarm) return;
  state.alarm = true;
  events.push({ type: 'alarmOn' });
  radio(events, pick(state, S.alarmOn));
}

function performTakeover(state: GameState, events: SimEvent[]): void {
  // §11.3 chain: spouse → a surviving kid (suite-only) → surviving neighbor pilots
  const spouse = state.npcs.find((n) => n.role === 'spouse' && n.alive);
  if (spouse && state.controlling === 'pilot') {
    state.controlling = 'spouse';
    state.npcs = state.npcs.filter((n) => n.id !== spouse.id);
    state.pilot.alive = true;
    state.pilot.hp = DATA.economy.pilotHp;
    state.pilot.pos = { ...spouse.pos };
    state.pilot.weapon = weaponSlot('pilot_shotgun');
    state.pilot.repairCharges = DATA.economy.repairCharges;
    state.pilot.repairPool = 0;
    state.player.mode = 'foot';
    events.push({ type: 'takeover', name: spouse.name });
    radio(events, pick(state, S.takeover));
    return;
  }
  const kid = state.npcs.find((n) => n.role === 'kid' && n.alive);
  if (kid && state.controlling !== 'kid' && !state.allies.some((a) => a.pilotAlive && !a.mech.destroyed && state.controlling === `ally:${a.id}`)) {
    // kid plays entirely from the bunker suite (§11.3): no combat body
    state.controlling = 'kid';
    kid.inBunker = true;
    state.pilot.alive = true; // "playable character" for run-over checks
    state.pilot.hp = 1;
    state.pilot.pos = { x: DATA.world.playerFarm.bunkerHatch.x, z: DATA.world.playerFarm.bunkerHatch.z };
    state.player.mode = 'foot';
    events.push({ type: 'takeover', name: kid.name, suiteOnly: true });
    return;
  }
  const ally = state.allies.find((a) => a.pilotAlive && !a.mech.destroyed);
  if (ally) {
    state.controlling = `ally:${ally.id}`;
    const own = state.mech;
    state.mech = ally.mech;
    ally.mech = own;
    ally.pilotAlive = true; // the neighbor is now the player character
    state.pilot.alive = true;
    state.pilot.hp = DATA.economy.pilotHp;
    state.pilot.pos = { ...state.mech.pos };
    state.player.mode = 'mech';
    state.names.pilot = ally.name;
    events.push({ type: 'takeover', name: ally.name });
    return;
  }
  // no candidates: checkGameOver ends the run
}

export function onPilotKilled(state: GameState, events: SimEvent[]): void {
  const name = state.controlling === 'pilot' ? state.names.pilot : state.names.spouse;
  if (!state.stats.peopleLost.includes(name)) state.stats.peopleLost.push(name);
  const anyNext = state.npcs.some((n) => n.alive)
    || state.allies.some((a) => a.pilotAlive && !a.mech.destroyed);
  if (anyNext) {
    state.takeoverT = stringsJson.takeoverBeatS;
    events.push({ type: 'takeoverIncoming', seconds: stringsJson.takeoverBeatS });
  }
  // else: checkGameOver will end the run
}

function checkGameOver(state: GameState, events: SimEvent[]): void {
  if (state.gameOver) return;
  const playableLeft = state.pilot.alive || state.takeoverT > 0
    || state.npcs.some((n) => n.alive)
    || state.allies.some((a) => a.pilotAlive && !a.mech.destroyed);
  const occupantsAlive = state.npcs.some((n) => n.alive && n.inBunker);
  const doorFallen = state.bunkerDoorHp <= 0;
  const anyNpcAlive = state.npcs.some((n) => n.alive);
  if (!playableLeft || (doorFallen && !occupantsAlive && !anyNpcAlive && !state.pilot.alive)) {
    state.gameOver = true;
    events.push({
      type: 'gameOver',
      nights: state.time.nightsSurvived,
      kills: state.stats.kills,
      creditsEarned: state.stats.creditsEarned,
      cropsShipped: state.stats.cropsShipped,
      peopleLost: state.stats.peopleLost,
      mechsLost: state.stats.mechsLost,
      xp: state.xpBank,
    });
  }
}

/** Kid chore helpers (§16.1): each living kid outside the bunker speeds farm jobs. */
export function kidChoreBonus(state: GameState): number {
  const kids = state.npcs.filter((n) => n.role === 'kid' && n.alive).length;
  return 1 + kids * stringsJson.kidChoreSpeedBonus;
}

export function breachCallout(state: GameState, nodeId: string, events: SimEvent[]): void {
  if (!state.npcs.some((n) => n.role === 'spouse' && n.alive)) return;
  radio(events, pick(state, S.breachOpen).replace('{landmark}', landmarkOf(nodeId)));
}

export function dawnCallout(state: GameState, events: SimEvent[]): void {
  if (!state.npcs.some((n) => n.role === 'spouse' && n.alive)) return;
  radio(events, pick(state, S.dawn));
  // alarm auto-cancels at dawn (§8.5); everyone comes back up
  for (const npc of state.npcs) if (npc.alive) npc.inBunker = false;
}
