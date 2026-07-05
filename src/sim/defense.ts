// G7 defense systems (§9): silo cannon, repair drone, kid utility drone, sensor forecast.
import { DATA } from '../core/data';
import { rand } from '../core/rng';
import type { GameState, NightPlan } from './state';
import type { SimEvent } from './events';
import { damageEnemy } from './combat';
import { damageAllyPart } from './allies';
import { damageMechPart } from './combat';
import { effectiveSensorTier } from './people';
import { itemUnlocked } from './meta';
import { scarBuildings } from './world';

const eco = DATA.economy;

export function defenseSystem(state: GameState, dt: number, events: SimEvent[]): void {
  // --- silo cannon (§9.4): deploy delay, then friendly-fire AoE
  if (state.siloDeployT > 0 && state.siloTarget) {
    state.siloDeployT -= dt;
    if (state.siloDeployT <= 0) {
      const { x, z } = state.siloTarget;
      state.siloTarget = null;
      state.siloDeployT = 0;
      events.push({ type: 'siloImpact', x, z, r: eco.siloShellAoeM });
      scarBuildings(state, x, z);
      scarBuildings(state, x, z); // silo shells scar twice — they're 4000-damage artillery
      for (const e of state.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.pos.x - x, e.pos.z - z) <= eco.siloShellAoeM) {
          damageEnemy(state, e, eco.siloShellDamage, 'body', events, { fromMech: true });
        }
      }
      // friendly fire: player mech, allies, crops, turrets
      const m = state.mech;
      if (!m.destroyed && Math.hypot(m.pos.x - x, m.pos.z - z) <= eco.siloShellAoeM) {
        damageMechPart(state, 'cab', eco.siloShellDamage / 4, events);
      }
      for (const a of state.allies) {
        if (!a.mech.destroyed && Math.hypot(a.mech.pos.x - x, a.mech.pos.z - z) <= eco.siloShellAoeM) {
          damageAllyPart(state, a, eco.siloShellDamage / 4, events);
        }
      }
      for (const plot of state.plots) {
        if (Math.hypot(plot.x - x, plot.z - z) <= eco.siloShellAoeM + 4) {
          for (const pl of plot.plants) pl.alive = false;
          if (plot.stage !== 'empty') { plot.stage = 'empty'; plot.crop = null; events.push({ type: 'cropsLost', plotId: plot.id }); }
        }
      }
      for (const t of state.turrets) {
        if (!t.destroyed && Math.hypot(t.x - x, t.z - z) <= eco.siloShellAoeM) { t.hp = 0; t.destroyed = true; }
      }
    }
  }

  // --- repair drone (§9.5): countdown, then channel repair on the lowest part
  if (state.repairDrone) {
    state.repairDrone.t -= dt;
    if (state.repairDrone.t <= 0) {
      state.repairDrone = null;
      let pool = eco.repairDroneRepairHp;
      const parts = Object.values(state.mech.parts).filter((p) => p && p.hp > 0);
      parts.sort((a, b) => a!.hp / a!.max - b!.hp / b!.max);
      for (const p of parts) {
        if (!p || pool <= 0) break;
        const heal = Math.min(pool, p.max - p.hp);
        p.hp += heal;
        pool -= heal;
      }
      events.push({ type: 'repairDroneDone' });
    }
  }

  // --- kid utility drone (§9.5): kid-operated MG orbiter; only while a kid is alive
  const kd = state.kidDrone;
  if (kd?.active) {
    const kidAlive = state.npcs.some((n) => n.role === 'kid' && n.alive);
    if (!kidAlive || kd.hp <= 0) {
      kd.active = false;
      events.push({ type: 'kidDroneDown' });
    } else {
      // orbit the player farm slowly (deterministic: driven by phase time)
      const pf = DATA.world.playerFarm;
      const ang = (state.time.tInPhaseS * 0.25) % (Math.PI * 2);
      kd.pos.x = pf.barn.x + Math.sin(ang) * 26;
      kd.pos.z = pf.barn.z + Math.cos(ang) * 26;
      kd.cd = Math.max(0, kd.cd - dt);
      if (kd.cd <= 0) {
        let target = null;
        let bd = Infinity;
        for (const e of state.enemies) {
          if (e.dead || e.burrow === 'under' || e.burrow === 'tremor') continue;
          const d = Math.hypot(e.pos.x - kd.pos.x, e.pos.z - kd.pos.z);
          if (d <= eco.kidDroneRangeM && d < bd) { bd = d; target = e; }
        }
        if (target) {
          kd.cd = 1 / (eco.kidDroneMgRate * eco.kidDroneEffectiveness);
          damageEnemy(state, target, eco.kidDroneMgDamage * (itemUnlocked(state, 'drone_gun') ? 1.5 : 1), 'body', events);
          events.push({ type: 'droneShot', x: kd.pos.x, z: kd.pos.z, tx: target.pos.x, tz: target.pos.z });
          // spitters answer back sometimes (§9.5: it can be shot down)
          if (target.kind === 'spitter' && rand(state.rng) < 0.02) {
            kd.hp -= 40;
            events.push({ type: 'droneHit', hp: kd.hp });
          }
        }
      }
    }
  }
}

/** Sensor forecast (§9.3): corrupted view of the prerolled next-night plan.
 *  T3 = 70% per-element accuracy, T4 = 90%. Deterministic (consumes run RNG at preroll time). */
export interface Forecast { night: number; nodes: string[]; kinds: string[]; bigOne: boolean }

export function buildForecast(state: GameState, plan: NightPlan): Forecast {
  const tier = effectiveSensorTier(state);
  const acc = tier >= 4 ? 0.9 : 0.7;
  const allNodes = DATA.world.breachNodes.map((n) => n.id);
  const nodes = plan.breaches.map((b) =>
    rand(state.rng) < acc ? b.nodeId : allNodes[Math.floor(rand(state.rng) * allNodes.length)]!);
  const kinds = Object.keys(plan.composition).filter(() => true);
  return { night: plan.night, nodes, kinds, bigOne: plan.bigOne === true && tier >= 3 };
}
