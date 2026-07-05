import { describe, it, expect } from 'vitest';
import { newRun, simulate, TICK_DT } from '../src/sim/sim';
import { emptyInput } from '../src/sim/input';
import { DATA } from '../src/core/data';
import { nightLengthS, spawnBudget, rollNightPlan } from '../src/sim/time';
import type { GameState } from '../src/sim/state';

function skipTo(s: GameState, seconds: number): void {
  const i = emptyInput();
  i.commands.push({ c: 'debugTimeSkip', seconds });
  simulate(s, i);
}

function band(night: number): { min: number; max: number } {
  let b = DATA.spawn.breachBands[0]!;
  for (const bb of DATA.spawn.breachBands) if (night >= bb.fromNight) b = bb;
  return b;
}

describe('spawn director (§8.3)', () => {
  it('N1–21 plans match B(N)=40+22N+0.9N² and breach-count bands (plan log)', () => {
    const s = newRun('dir-plans');
    for (let n = 1; n <= 21; n++) {
      const plan = rollNightPlan(s, n);
      expect(plan.budget).toBe(spawnBudget(n, 1));
      expect(plan.budget).toBe(Math.round(40 + 22 * n + 0.9 * n * n));
      const b = band(n);
      expect(plan.breaches.length).toBeGreaterThanOrEqual(b.min);
      expect(plan.breaches.length).toBeLessThanOrEqual(b.max);
      // first breach always opens at night start ±jitter; extras may stagger mid-night from N16 (§8.4)
      expect(Math.abs(plan.breaches[0]!.openAtS)).toBeLessThanOrEqual(DATA.time.breachOpenJitterS);
      const stag = DATA.spawn.staggeredBreaches;
      for (const br of plan.breaches) {
        const cap = n >= stag.fromNight ? nightLengthS(n) * stag.maxOpenFrac : DATA.time.breachOpenJitterS;
        expect(br.openAtS).toBeLessThanOrEqual(cap + 0.01);
        expect(br.openAtS).toBeGreaterThanOrEqual(-DATA.time.breachOpenJitterS);
      }
      // composition matches the night band (spitters only from N4)
      if (n < DATA.enemies.spitter.firstNight) expect(plan.composition['spitter']).toBeUndefined();
      else expect(plan.composition['spitter']).toBeGreaterThan(0);
    }
  });

  it('2 simultaneous breaches by N10 (band says exactly 2 for N10–15)', () => {
    const s = newRun('dir-n10');
    for (let trial = 0; trial < 5; trial++) {
      const plan = rollNightPlan(s, 10 + trial);
      expect(plan.breaches.length).toBe(2);
    }
  });

  it('spends ≈ the full budget over a live night (N1) through open breach nodes', () => {
    const s = newRun('dir-spend');
    skipTo(s, DATA.time.dayLengthS + 1); // into night 1
    expect(s.time.phase).toBe('night');
    const budget = s.nightPlan!.budget;
    const ticks = Math.round(nightLengthS(1) / TICK_DT) + 60;
    for (let t = 0; t < ticks; t++) {
      simulate(s, emptyInput());
      // keep the arena cheap: cull corpses & live enemies so the cap never defers spend
      if (t % 600 === 0) s.enemies = [];
    }
    expect(s.time.phase).toBe('day'); // dawn rolled
    expect(s.director.spent).toBeGreaterThanOrEqual(budget * 0.9);
    expect(s.director.spent).toBeLessThanOrEqual(budget + 10);
    expect(s.director.opened.length).toBe(s.nightPlan?.breaches.length ?? 1);
  }, 30_000);

  it('dawn cleanup: leftover vermin flee to nodes and stragglers die at sunrise', () => {
    const s = newRun('dir-dawn');
    s.bunkerDoorHp = 1e9; // keep the horde parked at the door so the idle pilot survives to dawn
    s.mech.pos = { x: 200, z: -200 };
    skipTo(s, DATA.time.dayLengthS + 1);
    // run most of the night
    const ticks = Math.round((nightLengthS(1) + 2) / TICK_DT);
    for (let t = 0; t < ticks; t++) simulate(s, emptyInput());
    expect(s.time.phase).toBe('day');
    // some spawned enemies exist and are fleeing or already gone
    for (let t = 0; t < Math.round(50 / TICK_DT); t++) simulate(s, emptyInput());
    expect(s.enemies.filter((e) => !e.dead).length).toBe(0);
  }, 30_000);

  it('breach budget knob scales the plan (criterion 7 adjacency)', () => {
    const hard = newRun('dir-knob', { breachBudgetMult: 1.25 });
    const easy = newRun('dir-knob', { breachBudgetMult: 0.75 });
    expect(rollNightPlan(hard, 5).budget).toBe(Math.round(spawnBudget(5, 1.25)));
    expect(rollNightPlan(easy, 5).budget).toBe(Math.round(spawnBudget(5, 0.75)));
  });
});
