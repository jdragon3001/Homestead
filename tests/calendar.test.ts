import { describe, it, expect } from 'vitest';
import { newRun, simulate, TICK_DT } from '../src/sim/sim';
import { emptyInput } from '../src/sim/input';
import { nightLengthS, spawnBudget } from '../src/sim/time';
import { DATA } from '../src/core/data';
import type { SimEvent } from '../src/sim/events';

function runFor(state: ReturnType<typeof newRun>, seconds: number): SimEvent[] {
  const all: SimEvent[] = [];
  const ticks = Math.round(seconds / TICK_DT);
  for (let t = 0; t < ticks; t++) all.push(...simulate(state, emptyInput()));
  return all;
}

describe('calendar & phase rolls (day → dusk → night → dawn)', () => {
  it('rolls through dusk, night start, and dawn with correct ordering', () => {
    const s = newRun('cal-test', { breachBudgetMult: 0 }); // time-only test: no spawns
    const t = DATA.time;
    const events = runFor(s, t.dayLengthS + nightLengthS(1) + 5);
    const types = events.map((e) => e.type);
    const duskIdx = types.indexOf('dusk');
    const nightIdx = types.indexOf('nightStart');
    const dawnIdx = types.indexOf('dawn');
    expect(duskIdx).toBeGreaterThanOrEqual(0);
    expect(nightIdx).toBeGreaterThan(duskIdx);
    expect(dawnIdx).toBeGreaterThan(nightIdx);
    expect(s.time.phase).toBe('day');
    expect(s.time.nightsSurvived).toBe(1);
    expect(s.time.dayOfWeek).toBe(2);
  });

  it('dusk is the last 90s of day and rolls the night plan once', () => {
    const s = newRun('cal-dusk');
    runFor(s, DATA.time.dayLengthS - DATA.time.duskLengthS - 1);
    expect(s.nightPlan).toBeNull();
    runFor(s, 2);
    expect(s.nightPlan).not.toBeNull();
    expect(s.nightPlan!.night).toBe(1);
    expect(s.nightPlan!.breaches.length).toBeGreaterThanOrEqual(1);
    expect(s.time.phase).toBe('day');
  });

  it('night length scales +6s/night and caps at 720', () => {
    expect(nightLengthS(1)).toBe(480);
    expect(nightLengthS(2)).toBe(486);
    expect(nightLengthS(41)).toBe(720);
    expect(nightLengthS(100)).toBe(720);
  });

  it('week rolls over after day 7 and spawn budget follows B(N)=40+22N+0.9N²', () => {
    expect(spawnBudget(1, 1)).toBe(Math.round(40 + 22 + 0.9));
    expect(spawnBudget(10, 1)).toBe(40 + 220 + 90);
    expect(spawnBudget(10, 1.25)).toBe(Math.round(350 * 1.25));
    const s = newRun('cal-week', { breachBudgetMult: 0 });
    for (let d = 0; d < 7; d++) runFor(s, DATA.time.dayLengthS + nightLengthS(d + 1) + 1);
    expect(s.time.week).toBe(2);
    expect(s.time.dayOfWeek).toBe(1);
  });

  it('breach plan node ids are distinct and from the 6 world nodes', () => {
    const s = newRun('cal-nodes');
    runFor(s, DATA.time.dayLengthS - 1);
    const ids = s.nightPlan!.breaches.map((b) => b.nodeId);
    expect(new Set(ids).size).toBe(ids.length);
    const valid = DATA.world.breachNodes.map((n) => n.id);
    for (const id of ids) expect(valid).toContain(id);
  });
});
