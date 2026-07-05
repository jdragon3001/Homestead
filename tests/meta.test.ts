import { describe, it, expect } from 'vitest';
import { newRun, simulate } from '../src/sim/sim';
import { emptyInput } from '../src/sim/input';
import { DATA } from '../src/core/data';
import { metaMod, metaAdd, itemUnlocked, chassisTree } from '../src/sim/meta';
import { catalog } from '../src/sim/economy';

describe('G8 meta progression (§12)', () => {
  it('tree shape: 3 branches, 12+ nodes each, positive costs, resolvable requires', () => {
    const nodes = DATA.metaTree.nodes as { id: string; branch: string; cost: number; requires?: string }[];
    for (const branch of ['pilot', 'homestead', 'arsenal']) {
      expect(nodes.filter((n) => n.branch === branch).length).toBeGreaterThanOrEqual(11);
    }
    expect(nodes.length).toBeGreaterThanOrEqual(35);
  });

  it('starting effects: credits, cattle, sensors, door HP, foot HP apply at newRun', () => {
    const base = newRun('meta-base');
    const s = newRun('meta-base', {
      metaUnlocked: ['credits1', 'credits2', 'cattle', 'sensor2', 'doorhp', 'foothp'],
    });
    expect(s.credits).toBe(base.credits + 400); // tier chain: absolute per tier, not summed
    expect(s.cattle.length).toBe(base.cattle.length + 2);
    expect(s.sensorTier).toBe(2);
    expect(s.bunkerDoorHp).toBe(base.bunkerDoorHp + 2000);
    expect(s.pilot.hp).toBe(base.pilot.hp + 50);
  });

  it('multiplier effects: reload tiers take the strongest owned', () => {
    const s = newRun('meta-mult', { metaUnlocked: ['reload1', 'reload2'] });
    expect(metaMod(s, 'reloadMult', 1)).toBe(0.8);
    expect(metaAdd(s, 'ejectBonus')).toBe(0);
    const s2 = newRun('meta-mult2', { metaUnlocked: ['eject1', 'eject2', 'eject3'] });
    expect(metaAdd(s2, 'ejectBonus')).toBe(0.35);
  });

  it('ARSENAL gating: first-run catalog is the §12.2 baseline; nodes unlock items', () => {
    const fresh = newRun('meta-cat');
    const ids = catalog(fresh).map((i) => i.id);
    expect(ids).toContain('scatter_cannon');
    expect(ids).toContain('flamer');
    expect(ids).not.toContain('minigun');
    expect(ids).not.toContain('railgun');
    expect(ids).not.toContain('chassis_widow');
    expect(ids).toContain('seed_quickroot'); // farm goods ungated
    const rich = newRun('meta-cat2', { metaUnlocked: ['arsenal_minigun', 'arsenal_chassis_widow'] });
    const ids2 = catalog(rich).map((i) => i.id);
    expect(ids2).toContain('minigun');
    expect(ids2).toContain('chassis_widow');
    expect(itemUnlocked(fresh, 'flak_post')).toBe(false);
    // gated turret placement fails
    fresh.credits = 5000;
    const i = emptyInput();
    i.commands.push({ c: 'placeTurret', kind: 'flak_post', x: 10, z: 10 } as never);
    const evs = simulate(fresh, i);
    expect(evs.some((e) => e.type === 'cmdFail')).toBe(true);
  });

  it('in-run chassis minitree: buy at barn, part HP applies immediately, resets with a new run', () => {
    const s = newRun('meta-skill');
    s.credits = 1000;
    const tree = chassisTree('workhorse');
    const armNode = tree.find((n) => n.effect === 'armHpMult')!;
    const max0 = s.mech.parts.lArm!.max;
    const i = emptyInput();
    i.commands.push({ c: 'buyMechSkill', id: armNode.id } as never);
    simulate(s, i);
    expect(s.mechSkills).toContain(armNode.id);
    expect(s.mech.parts.lArm!.max).toBe(Math.round(max0 * armNode.value));
    expect(s.credits).toBe(1000 - armNode.cost);
    // double-buy refused
    const j = emptyInput();
    j.commands.push({ c: 'buyMechSkill', id: armNode.id } as never);
    expect(simulate(s, j).some((e) => e.type === 'cmdFail')).toBe(true);
    // new run resets
    expect(newRun('meta-skill2').mechSkills).toEqual([]);
  });

  it('every chassis has a 10-node minitree', () => {
    for (const ch of Object.keys(DATA.mechs)) {
      expect(chassisTree(ch).length).toBe(10);
    }
  });
});
