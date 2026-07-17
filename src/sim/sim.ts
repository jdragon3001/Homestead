// Deterministic fixed-tick simulation core (PRD §1.2).
// simulate() is the ONLY writer of GameState. Rendering reads state; never writes it.
// No Math.random() anywhere under src/sim — state.rng only.
import { DATA } from '../core/data';
import { seedRng } from '../core/rng';
import type { GameState, Knobs } from './state';
import { createRun, weaponSlot, SIGNATURE_LOADOUT } from './state';
import { damageMechPart, damageStructure } from './combat';
import type { TickInput } from './input';
import type { SimEvent } from './events';
import { timeSystem, rollNightPlan } from './time';
import { mechSystem } from './mech';
import { combatSystem } from './combat';
import { enemySystem, spawnEnemy } from './enemyAi';
import { directorSystem, dawnCleanupSystem, onNightStart, onDawn } from './director';
import { farmSystem, growthAtDawn } from './farm';
import { turretSystem } from './turrets';
import { freighterArrive, freighterDepart, freighterSell } from './economy';
import { handleCommand } from './commands';
import { peopleSystem, soundAlarm, duskCallout, breachCallout, dawnCallout, onPilotKilled } from './people';
import { defenseSystem, buildForecast } from './defense';
import { metaAdd } from './meta';
import { effectiveSensorTier } from './people';
import { createAllies, allySystem, allyWeekly, allyDaily, giveOrder, type OrderType } from './allies';
import { separationSystem } from './collide';

export const TICK_DT = 1 / DATA.time.tickHz;

export function newRun(seed: string, knobs?: Partial<Knobs>): GameState {
  const k: Knobs = {
    startingCredits: knobs?.startingCredits ?? DATA.economy.defaultStartingCredits,
    breachBudgetMult: knobs?.breachBudgetMult ?? 1,
    aggressionMult: knobs?.aggressionMult ?? 1,
  };
  const s = createRun(seed, k, seedRng(seed), k.startingCredits);
  s.metaUnlocked = [...(knobs?.metaUnlocked ?? [])];
  // global-tree starting effects (§12.2)
  s.credits += metaAdd(s, 'startCredits');
  s.pilot.hp += metaAdd(s, 'footHp');
  s.bunkerDoorHp += metaAdd(s, 'doorHpBonus');
  s.sensorTier = Math.max(s.sensorTier, Math.round(metaAdd(s, 'startSensor')));
  for (let i = 0; i < metaAdd(s, 'startCattle'); i++) {
    const pf = DATA.world.playerFarm;
    s.cattle.push({ id: s.nextId++, pos: { x: pf.paddock.x + i, z: pf.paddock.z }, hp: DATA.economy.cattleHp, ageWeeks: 2, dead: false, corpseT: 0, fleeing: false });
  }
  s.allies = createAllies(s); // 3 neighbor pilots (§10.1)
  return s;
}

export function simulate(state: GameState, input: TickInput): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.gameOver) return events;

  applyCommands(state, input, events);
  if (input.alarm) soundAlarm(state, events);
  timeSystem(state, TICK_DT, events);
  // phase-transition hooks run before systems so the director/farm see fresh state
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    if (e.type === 'nightStart') {
      onNightStart(state, events);
      state.siloShells = DATA.economy.siloShellsPerNight + metaAdd(state, 'siloBonus'); // §9.4 (+meta)
    }
    else if (e.type === 'dawn') {
      onDawn(state, events);
      growthAtDawn(state, events);
      dawnCallout(state, events);
    } else if (e.type === 'dusk') {
      freighterDepart(state, events);
      duskCallout(state, events);
      if (metaAdd(state, 'autoAlarm') >= 1 && !state.alarm) soundAlarm(state, events); // PILOT: auto-alarm (§12.2)
      // §9.3: preroll next-night plan so T3/T4 can forecast it honestly
      const upcoming = (e as { night: number }).night;
      const preroll = rollNightPlan(state, upcoming + 1);
      state.prerolledPlan = preroll;
      if (effectiveSensorTier(state) >= 3) {
        const f = buildForecast(state, preroll);
        events.push({ type: 'forecast', ...f });
        if (f.bigOne) events.push({ type: 'massiveSignature', night: f.night });
      }
    } else if (e.type === 'newDay') {
      allyDaily(state);
      if ((e as { dayOfWeek?: number }).dayOfWeek === DATA.time.freighterDay) {
        freighterArrive(state, events);
        allyWeekly(state, events);
      }
    }
  }
  mechSystem(state, input, TICK_DT, events);
  combatSystem(state, input, TICK_DT, events);
  directorSystem(state, TICK_DT, events);
  enemySystem(state, TICK_DT, events);
  allySystem(state, TICK_DT, events);
  defenseSystem(state, TICK_DT, events);
  turretSystem(state, TICK_DT, events);
  farmSystem(state, TICK_DT, events);
  dawnCleanupSystem(state, TICK_DT, events);
  peopleSystem(state, TICK_DT, events);
  separationSystem(state); // bodies never stack — after every mover has stepped
  // combat-driven hooks
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    if (e.type === 'breachOpen') breachCallout(state, (e as { nodeId?: string }).nodeId ?? '', events);
    else if (e.type === 'pilotKilled') onPilotKilled(state, events);
  }

  state.tick += 1;
  return events;
}

function applyCommands(state: GameState, input: TickInput, events: SimEvent[]): void {
  for (const cmd of input.commands) {
    if (cmd.c === 'sellAll') {
      // validated in commands.ts, executed here to keep economy imports one-way
      if (handleCommand(state, cmd, events) === false) freighterSell(state, events);
      continue;
    }
    if (handleCommand(state, cmd, events)) continue;
    switch (cmd.c) {
      case 'debugSpawn': {
        const c = cmd as { enemy: string; count: number; x: number; z: number };
        for (let i = 0; i < c.count; i++) {
          const ring = 2 + Math.floor(i / 10) * 3;
          const a = (i % 10) * 0.628;
          spawnEnemy(state, c.enemy, c.x + Math.sin(a) * ring, c.z + Math.cos(a) * ring);
        }
        events.push({ type: 'log', msg: `[debug] spawned ${c.count} ${c.enemy}` });
        break;
      }
      case 'debugLoadout': {
        state.mech.loadout = 'combat';
        const sig = SIGNATURE_LOADOUT[state.mech.chassis] ?? { L: 'autocannon', R: 'scatter_cannon', S: 'grenade_pod' };
        state.mech.weapons.L = weaponSlot(sig.L);
        state.mech.weapons.R = weaponSlot(sig.R);
        state.mech.weapons.S = weaponSlot(sig.S);
        events.push({ type: 'log', msg: `[debug] ${state.mech.chassis} signature loadout` });
        break;
      }
      case 'debugFlamer':
        state.mech.weapons.R = weaponSlot('flamer');
        events.push({ type: 'log', msg: '[debug] right arm: flamer' });
        break;
      case 'debugDamage': {
        const c = cmd as unknown as { part: string; amount: number };
        damageMechPart(state, c.part as never, c.amount, events);
        break;
      }
      case 'debugWreck':
        for (const s of state.structures) if (!s.destroyed) damageStructure(state, s, s.hp, events);
        break;
      case 'debugBoom': {
        const m = state.mech, yaw = m.yaw;
        for (let i = 0; i < 6; i++) {
          const d = 12 + i * 9;
          events.push({ type: 'explosion', x: m.pos.x + Math.sin(yaw) * d + ((i % 3) - 1) * 10, z: m.pos.z + Math.cos(yaw) * d, r: 7 });
        }
        break;
      }
      case 'debugCredits':
        state.credits += (cmd as { amount: number }).amount;
        events.push({ type: 'log', msg: `[debug] credits ${state.credits}` });
        break;
      case 'debugTimeSkip': {
        // Advance time by whole ticks so determinism holds (a skip is just fast-forward).
        const seconds = (cmd as { seconds: number }).seconds;
        const ticks = Math.round(seconds / TICK_DT);
        for (let i = 0; i < ticks; i++) timeSystem(state, TICK_DT, events);
        break;
      }
      case 'allyOrder': {
        const c = cmd as unknown as { ally: number | 'all'; order: OrderType; x: number; z: number };
        let x = c.x, z = c.z;
        if (c.order === 'holdNode') {
          let bd = 1e9;
          for (const n of DATA.world.breachNodes) {
            const d = Math.hypot(n.x - c.x, n.z - c.z);
            if (d < bd) { bd = d; x = n.x; z = n.z; }
          }
        }
        giveOrder(state, c.ally, c.order, x, z, events);
        break;
      }
      case 'hotSwap': {
        // §10.5: possess a living allied mech; the vacated mech resumes AI
        const c = cmd as unknown as { ally: number };
        const a = state.allies.find((al) => al.id === c.ally);
        if (!a || !a.pilotAlive || a.mech.destroyed || state.controlling !== 'pilot' || !state.pilot.alive) {
          events.push({ type: 'cmdFail', why: 'no link to that mech' });
          break;
        }
        const own = state.mech;
        state.mech = a.mech;
        a.mech = own;
        state.player.mode = 'mech';
        events.push({ type: 'hotSwap', name: a.name, chassis: state.mech.chassis });
        break;
      }
      case 'claimMech': {
        // §10.3: dead pilot + intact mech → player-claimable
        const c = cmd as unknown as { ally: number };
        const a = state.allies.find((al) => al.id === c.ally);
        if (!a || a.pilotAlive || a.mech.destroyed || a.mechClaimed) {
          events.push({ type: 'cmdFail', why: 'nothing to claim' });
          break;
        }
        a.mechClaimed = true;
        if (!state.ownedChassis.includes(a.mech.chassis)) state.ownedChassis.push(a.mech.chassis);
        if (state.mech.destroyed) {
          state.mech = a.mech;
          events.push({ type: 'mechClaimed', name: a.name, chassis: state.mech.chassis, replaced: true });
        } else {
          events.push({ type: 'mechClaimed', name: a.name, chassis: a.mech.chassis, replaced: false });
        }
        break;
      }
      default:
        break; // later phases handle more commands
    }
  }
}
