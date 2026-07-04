// Layer-2 testing: accelerated scripted runs in the real browser (?autotest=NAME).
// Prints PASS/FAIL lines to console + page. Scenarios accrue per phase.
import { newRun, simulate, TICK_DT } from './sim/sim';
import { emptyInput } from './sim/input';
import { hashState } from './core/hash';
import { DATA } from './core/data';
import { rollNightPlan, spawnBudget, nightLengthS } from './sim/time';

type Scenario = () => string[]; // returns failure messages; empty = pass

function runTicks(state: ReturnType<typeof newRun>, seconds: number): void {
  const n = Math.round(seconds / TICK_DT);
  for (let i = 0; i < n; i++) simulate(state, emptyInput());
}

const scenarios: Record<string, Scenario> = {
  smoke() {
    const fails: string[] = [];
    const a = newRun('autotest-smoke');
    const b = newRun('autotest-smoke');
    for (let t = 0; t < 10_000; t++) {
      simulate(a, emptyInput());
      simulate(b, emptyInput());
    }
    if (hashState(a) !== hashState(b)) fails.push('determinism: hashes diverged at 10k ticks');
    const c = newRun('autotest-smoke-2');
    runTicks(c, DATA.time.dayLengthS + 481);
    if (c.time.phase !== 'day' || c.time.nightsSurvived !== 1) fails.push(`calendar: expected day after N1, got ${c.time.phase} nights=${c.time.nightsSurvived}`);
    return fails;
  },
  night21() {
    const fails: string[] = [];
    const s = newRun('autotest-n21');
    // plan check for all 21 nights
    for (let n = 1; n <= 21; n++) {
      const plan = rollNightPlan(s, n);
      const expected = Math.round(40 + 22 * n + 0.9 * n * n);
      console.log(`[autotest] N${n} plan: budget=${plan.budget} breaches=${plan.breaches.map((b) => b.nodeId).join('+')} comp=${JSON.stringify(plan.composition)}`);
      if (plan.budget !== expected) fails.push(`N${n}: budget ${plan.budget} ≠ B(N)=${expected}`);
      if (n >= 10 && n <= 15 && plan.breaches.length !== 2) fails.push(`N${n}: expected exactly 2 breaches, got ${plan.breaches.length}`);
      if (n <= 4 && plan.breaches.length !== 1) fails.push(`N${n}: expected 1 breach, got ${plan.breaches.length}`);
    }
    // live spend for night 1
    const live = newRun('autotest-n21-live');
    {
      const i = emptyInput();
      i.commands.push({ c: 'debugTimeSkip', seconds: DATA.time.dayLengthS + 1 });
      simulate(live, i);
    }
    const budget = live.nightPlan!.budget;
    const ticks = Math.round((nightLengthS(1) + 2) / TICK_DT);
    for (let t = 0; t < ticks; t++) {
      simulate(live, emptyInput());
      if (t % 600 === 0) live.enemies = [];
    }
    if (live.director.spent < budget * 0.9) fails.push(`live N1 spent ${live.director.spent} < 90% of ${budget}`);
    if (spawnBudget(10, 1) !== 350) fails.push('B(10) sanity failed');
    return fails;
  },
  week1() {
    const fails: string[] = [];
    const s = newRun('autotest-week1');
    const skip = (sec: number) => {
      const i = emptyInput();
      i.commands.push({ c: 'debugTimeSkip', seconds: sec });
      simulate(s, i);
    };
    const cmd = (c: Record<string, unknown> & { c: string }) => {
      const i = emptyInput();
      i.commands.push(c as never);
      return simulate(s, i);
    };
    const day = () => {
      skip(DATA.time.dayLengthS - s.time.tInPhaseS + nightLengthS(s.time.nightIndex + 1) + 1);
      s.enemies = [];
    };
    for (let d = 1; d <= 4; d++) day();
    if (s.plots[0]!.stage !== 'mature') fails.push(`wheat not mature by D5 (stage ${s.plots[0]!.stage})`);
    s.mech.pos = { x: s.plots[0]!.x + 15, z: s.plots[0]!.z + 15 };
    cmd({ c: 'harvest', plotId: s.plots[0]!.id });
    for (let t = 0; t < 60 * 40; t++) simulate(s, emptyInput());
    if ((s.granary['dome_wheat'] ?? 0) !== 420) fails.push(`granary ${s.granary['dome_wheat']} ≠ 420`);
    day(); day();
    if (s.time.dayOfWeek !== 7 || !s.freighterPresent) fails.push(`freighter absent on D7 (D${s.time.dayOfWeek})`);
    s.mech.pos = { x: DATA.world.depot.x + 4, z: DATA.world.depot.z };
    const cr0 = s.credits;
    cmd({ c: 'sellAll' });
    if (s.credits <= cr0) fails.push('sale paid nothing');
    cmd({ c: 'order', item: 'scatter_cannon' });
    for (let d = 0; d < 7; d++) day();
    if (!s.ownedWeapons.includes('scatter_cannon')) fails.push('order not delivered next freighter');
    if (s.gameOver) fails.push('unexpected game over');
    return fails;
  },
  night10combat() {
    const fails: string[] = [];
    const s = newRun('autotest-n10');
    // fabricate night 10 dusk honestly: advance calendar 9 nights quickly
    for (let d = 1; d <= 9; d++) {
      const i = emptyInput();
      i.commands.push({ c: 'debugTimeSkip', seconds: DATA.time.dayLengthS - s.time.tInPhaseS + nightLengthS(s.time.nightIndex + 1) + 1 });
      simulate(s, i);
      s.enemies = [];
    }
    {
      const i = emptyInput();
      i.commands.push({ c: 'debugLoadout' });
      i.commands.push({ c: 'debugTimeSkip', seconds: DATA.time.dayLengthS - s.time.tInPhaseS + 1 });
      simulate(s, i);
    }
    if (s.time.nightIndex !== 10) fails.push(`expected N10, got N${s.time.nightIndex}`);
    if ((s.nightPlan?.breaches.length ?? 0) !== 2) fails.push(`N10 must have 2 breaches, got ${s.nightPlan?.breaches.length}`);
    // survive the night stationary near the barn, autocannon tracking fire
    const ticks = Math.round(nightLengthS(10) / TICK_DT) + 120;
    let shots = 0;
    for (let t = 0; t < ticks; t++) {
      const i = emptyInput();
      let best = null;
      let bd = 60;
      for (const e of s.enemies) {
        if (e.dead || e.fleeing) continue;
        const d = Math.hypot(e.pos.x - s.mech.pos.x, e.pos.z - s.mech.pos.z);
        if (d < bd) { bd = d; best = e; }
      }
      if (best && !s.mech.destroyed) {
        i.yaw = Math.atan2(best.pos.x - s.mech.pos.x, best.pos.z - s.mech.pos.z);
        i.fireL = true;
        shots++;
      }
      simulate(s, i);
    }
    if (s.director.spent < (s.nightPlan?.budget ?? 350) * 0.85) fails.push(`director spent ${s.director.spent} < 85% of budget`);
    if (shots === 0) fails.push('never engaged');
    if (s.time.phase !== 'day') fails.push('night never ended');
    console.log(`[autotest] night10: spent=${s.director.spent} kills=${JSON.stringify(s.stats.kills)} mech cab=${s.mech.parts.cab.hp} gameOver=${s.gameOver}`);
    return fails;
  },
};

export function registerScenario(name: string, fn: Scenario): void {
  scenarios[name] = fn;
}

export function maybeRunAutotest(): boolean {
  const name = new URLSearchParams(location.search).get('autotest');
  if (!name) return false;
  const el = document.createElement('pre');
  el.style.cssText = 'position:absolute;inset:0;background:#0a0d12;color:#9fe8a0;font:14px ui-monospace,monospace;padding:20px;margin:0;z-index:100;overflow:auto;';
  document.getElementById('app')!.appendChild(el);
  const log = (s: string) => {
    el.textContent += s + '\n';
    console.log(s);
  };
  const names = name === 'all' ? Object.keys(scenarios) : [name];
  let anyFail = false;
  for (const n of names) {
    const fn = scenarios[n];
    if (!fn) {
      log(`FAIL ${n}: unknown scenario (have: ${Object.keys(scenarios).join(', ')})`);
      anyFail = true;
      continue;
    }
    const t0 = performance.now();
    try {
      const fails = fn();
      const ms = (performance.now() - t0).toFixed(0);
      if (fails.length === 0) log(`PASS ${n} (${ms}ms)`);
      else {
        anyFail = true;
        log(`FAIL ${n} (${ms}ms)`);
        for (const f of fails) log(`  - ${f}`);
      }
    } catch (err) {
      anyFail = true;
      log(`FAIL ${n}: threw ${String(err)}`);
    }
  }
  log(anyFail ? 'AUTOTEST RESULT: FAIL' : 'AUTOTEST RESULT: PASS');
  return true;
}
