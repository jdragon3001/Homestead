// Layer-2 testing: accelerated scripted runs in the real browser (?autotest=NAME).
// Prints PASS/FAIL lines to console + page. Scenarios accrue per phase.
import { newRun, simulate, TICK_DT } from './sim/sim';
import { emptyInput } from './sim/input';
import { hashState } from './core/hash';
import { DATA } from './core/data';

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
