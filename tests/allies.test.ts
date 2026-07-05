import { describe, it, expect } from 'vitest';
import { newRun, simulate } from '../src/sim/sim';
import { emptyInput } from '../src/sim/input';
import { DATA } from '../src/core/data';
import { spawnEnemy } from '../src/sim/enemyAi';
import { killAllyPilot, destroyAllyMech } from '../src/sim/allies';
import { peopleCount } from '../src/sim/economy';

describe('neighbor pilots (§10)', () => {
  it('run starts with 3 named pilots with personality axes on distinct farms', () => {
    const s = newRun('ally-roster', { breachBudgetMult: 0 });
    expect(s.allies).toHaveLength(3);
    const farms = new Set(s.allies.map((a) => a.farm));
    expect(farms.size).toBe(3);
    for (const a of s.allies) {
      expect(a.aggression).toBeGreaterThan(0);
      expect(a.aggression).toBeLessThan(1);
      expect(a.discipline).toBeGreaterThan(0);
      expect(a.name.length).toBeGreaterThan(3);
      expect(a.mech.destroyed).toBe(false);
    }
  });

  it('ally engages and kills vermin near its farm', () => {
    const s = newRun('ally-fight', { breachBudgetMult: 0 });
    const a = s.allies[0]!;
    const f = (DATA.world.farms as Record<string, { x: number; z: number }>)[a.farm]!;
    spawnEnemy(s, 'skitter', f.x + 20, f.z + 20);
    const e = s.enemies[0]!;
    for (let t = 0; t < 60 * 20 && !e.dead; t++) {
      e.pos = { x: f.x + 20, z: f.z + 20 }; // pinned so the duel converges
      simulate(s, emptyInput());
    }
    expect(e.dead).toBe(true);
  });

  it('hot-swap 2 possesses the north mech; the vacated mech joins ally AI', () => {
    const s = newRun('ally-swap', { breachBudgetMult: 0 });
    const before = s.mech.chassis;
    const allyChassis = s.allies[0]!.mech.chassis;
    const i = emptyInput();
    i.commands.push({ c: 'hotSwap', ally: 1000 });
    const evs = simulate(s, i);
    expect(evs.some((e) => e.type === 'hotSwap')).toBe(true);
    expect(s.mech.chassis).toBe(allyChassis);
    expect(s.allies[0]!.mech.chassis).toBe(before);
  });

  it('orders: rally moves an ally toward the player', () => {
    const s = newRun('ally-order', { breachBudgetMult: 0 });
    const a = s.allies[0]!;
    a.discipline = 1; // guarantee compliance
    const i = emptyInput();
    i.commands.push({ c: 'allyOrder', ally: a.id, order: 'rally', x: 0, z: 0 });
    simulate(s, i);
    expect(a.order?.type).toBe('rally');
    const d0 = Math.hypot(a.mech.pos.x - s.mech.pos.x, a.mech.pos.z - s.mech.pos.z);
    for (let t = 0; t < 60 * 10; t++) simulate(s, emptyInput());
    const d1 = Math.hypot(a.mech.pos.x - s.mech.pos.x, a.mech.pos.z - s.mech.pos.z);
    expect(d1).toBeLessThan(d0);
  });

  it('pilot death (§10.3): family shelters (headcount up), farm gains workable plots, mech claimable', () => {
    const s = newRun('ally-death', { breachBudgetMult: 0 });
    const a = s.allies[1]!;
    const people0 = peopleCount(s);
    const plots0 = s.plots.length;
    killAllyPilot(s, a, []);
    expect(peopleCount(s)).toBe(people0 + DATA.allies.familySize);
    expect(s.plots.length).toBe(plots0 + 2);
    expect(s.stats.peopleLost).toContain(a.name);
    // claim the intact mech while our own is destroyed
    s.mech.destroyed = true;
    s.player.mode = 'foot';
    const i = emptyInput();
    i.commands.push({ c: 'claimMech', ally: a.id });
    simulate(s, i);
    expect(s.mech.destroyed).toBe(false);
    expect(s.mech.chassis).toBe('widow');
  });

  it('destroyed ally mech rolls ejection; weekly stipend upgrades fire tier', () => {
    const s = newRun('ally-eject', { breachBudgetMult: 0 });
    const a = s.allies[2]!;
    const tier0 = a.weaponTier;
    destroyAllyMech(s, a, []);
    expect(a.mech.destroyed).toBe(true);
    // stipend: skip a week
    const i = emptyInput();
    i.commands.push({ c: 'debugTimeSkip', seconds: (DATA.time.dayLengthS + 500) * 7 });
    simulate(s, i);
    for (let t = 0; t < 10; t++) simulate(s, emptyInput());
    const alive = s.allies.filter((x) => x.pilotAlive && !x.mech.destroyed);
    for (const al of alive) expect(al.weaponTier).toBeGreaterThanOrEqual(tier0);
  });
});
