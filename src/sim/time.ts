import { DATA } from '../core/data';
import { randInt, randRange, randWeighted } from '../core/rng';
import type { GameState, NightPlan, BreachPlan } from './state';
import type { SimEvent } from './events';

export function nightLengthS(night: number): number {
  const t = DATA.time;
  return Math.min(t.nightBaseS + t.nightPerNightS * (night - 1), t.nightCapS);
}

export function isDusk(state: GameState): boolean {
  const t = DATA.time;
  return state.time.phase === 'day' && state.time.tInPhaseS >= t.dayLengthS - t.duskLengthS;
}

export function spawnBudget(night: number, breachBudgetMult: number): number {
  const b = DATA.spawn.budget;
  return Math.round((b.base + b.linear * night + b.quad * night * night) * breachBudgetMult);
}

function breachBand(night: number): { min: number; max: number } {
  let band = DATA.spawn.breachBands[0]!;
  for (const b of DATA.spawn.breachBands) if (night >= b.fromNight) band = b;
  return band;
}

function compositionFor(night: number): Record<string, number> {
  let comp = DATA.spawn.composition[0]!;
  for (const c of DATA.spawn.composition) if (night >= c.fromNight) comp = c;
  const weights: Record<string, number> = {};
  for (const [k, w] of Object.entries(comp.weights)) if (typeof w === 'number') weights[k] = w;
  return weights;
}

/** Rolled once, at dusk. Stored in state so a dusk save reloads to an identical forecast (criterion 6). */
export function rollNightPlan(state: GameState, night: number): NightPlan {
  const t = DATA.time;
  const band = breachBand(night);
  const count = randInt(state.rng, band.min, band.max);
  const nodes = DATA.world.breachNodes.map((n) => n.id);
  const breaches: BreachPlan[] = [];
  for (let i = 0; i < count; i++) {
    const remaining: Record<string, number> = {};
    for (const id of nodes) if (!breaches.some((b) => b.nodeId === id)) remaining[id] = 1;
    breaches.push({
      nodeId: randWeighted(state.rng, remaining),
      openAtS: Math.round(randRange(state.rng, -t.breachOpenJitterS, t.breachOpenJitterS) * 10) / 10,
    });
  }
  return {
    night,
    budget: spawnBudget(night, state.knobs.breachBudgetMult),
    breaches,
    composition: compositionFor(night),
  };
}

export function timeSystem(state: GameState, dt: number, events: SimEvent[]): void {
  const t = DATA.time;
  const ts = state.time;
  ts.tInPhaseS += dt;

  if (ts.phase === 'day') {
    if (!ts.duskPlanRolled && ts.tInPhaseS >= t.dayLengthS - t.duskLengthS) {
      ts.duskPlanRolled = true;
      const upcoming = ts.nightIndex + 1;
      state.nightPlan = rollNightPlan(state, upcoming);
      events.push({ type: 'dusk', night: upcoming });
      events.push({
        type: 'log',
        msg: `[director] N${upcoming} plan: budget=${state.nightPlan.budget} breaches=${state.nightPlan.breaches.map((b) => `${b.nodeId}@${b.openAtS}s`).join(',')} comp=${JSON.stringify(state.nightPlan.composition)}`,
      });
    }
    if (ts.tInPhaseS >= t.dayLengthS) {
      ts.phase = 'night';
      ts.tInPhaseS = 0;
      ts.nightIndex += 1;
      events.push({ type: 'nightStart', night: ts.nightIndex });
    }
  } else {
    if (ts.tInPhaseS >= nightLengthS(ts.nightIndex)) {
      ts.phase = 'day';
      ts.tInPhaseS = 0;
      ts.duskPlanRolled = false;
      ts.nightsSurvived += 1;
      state.nightPlan = null;
      state.alarm = false;
      ts.dayOfWeek += 1;
      if (ts.dayOfWeek > t.daysPerWeek) {
        ts.dayOfWeek = 1;
        ts.week += 1;
        events.push({ type: 'newWeek', week: ts.week });
      }
      events.push({ type: 'dawn', nightsSurvived: ts.nightsSurvived });
      events.push({ type: 'newDay', week: ts.week, dayOfWeek: ts.dayOfWeek });
    }
  }
}
