import { describe, it, expect, afterEach } from 'vitest';
import { newRun, simulate } from '../src/sim/sim';
import { emptyInput } from '../src/sim/input';
import { DATA } from '../src/core/data';
import { spawnEnemy } from '../src/sim/enemyAi';
import { registerPropCollider, killPropCollider, resetPropColliders } from '../src/sim/world';
import { mdef } from '../src/sim/state';

afterEach(() => resetPropColliders());

describe('body separation', () => {
  it('overlapping vermin push apart; the mech never budges', () => {
    const s = newRun('phys-sep', { breachBudgetMult: 0 });
    const m0 = { ...s.mech.pos };
    spawnEnemy(s, 'skitter', s.mech.pos.x, s.mech.pos.z); // spawned inside the hull
    spawnEnemy(s, 'skitter', s.mech.pos.x + 0.1, s.mech.pos.z);
    for (let t = 0; t < 90; t++) simulate(s, emptyInput());
    const rMech = mdef(s.mech).radiusM;
    const rSk = DATA.enemies.skitter.radiusM;
    for (const e of s.enemies) {
      if (e.attached) continue; // gnawers legitimately ride the hull
      const d = Math.hypot(e.pos.x - s.mech.pos.x, e.pos.z - s.mech.pos.z);
      expect(d).toBeGreaterThan(rMech + rSk - 0.3); // out of the hull (small tolerated overlap)
    }
    expect(s.mech.pos).toEqual(m0); // immovable anchor
    const [a, b] = s.enemies;
    if (a && b && !a.attached && !b.attached) {
      expect(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)).toBeGreaterThan(rSk); // not stacked
    }
  });

  it('skitters can still melee the mech from outside the hull (edge-based reach)', () => {
    const s = newRun('phys-reach', { breachBudgetMult: 0 });
    s.mech.loadout = 'combat';
    const cab0 = Object.values(s.mech.parts).reduce((sum, p) => sum + p.hp, 0);
    const e = spawnEnemy(s, 'skitter', s.mech.pos.x, s.mech.pos.z + 4)!;
    for (let t = 0; t < 60 * 6; t++) {
      e.goal = { type: 'attackMech', targetId: -1 }; // pin the goal — daytime AI wanders otherwise
      e.reevalT = 9;
      simulate(s, emptyInput());
    }
    const cab1 = Object.values(s.mech.parts).reduce((sum, p) => sum + p.hp, 0);
    expect(cab1).toBeLessThan(cab0); // landed hits despite body collision
  });
});

describe('prop colliders', () => {
  it('a registered trunk blocks the mech; a shattered one does not', () => {
    const s = newRun('phys-tree', { breachBudgetMult: 0 });
    const start = { ...s.mech.pos };
    const idx = registerPropCollider(start.x, start.z + 8, 0.8);
    const walk = () => { const i = emptyInput(); i.moveZ = 1; simulate(s, i); };
    for (let t = 0; t < 120; t++) walk();
    // pinned against the trunk: hull edge at trunk edge, not through it
    expect(s.mech.pos.z - start.z).toBeLessThan(8);
    killPropCollider(idx);
    for (let t = 0; t < 120; t++) walk();
    expect(s.mech.pos.z - start.z).toBeGreaterThan(8); // rubble doesn't block
  });
});

describe('knockback impulse', () => {
  it('a push slides the hull over ~half a second instead of teleporting', () => {
    const s = newRun('phys-push', { breachBudgetMult: 0 });
    const z0 = s.mech.pos.z;
    s.mech.push = { x: 0, z: 60 }; // ≈10m total at decay 6/s
    simulate(s, emptyInput());
    const firstTick = s.mech.pos.z - z0;
    expect(firstTick).toBeLessThan(1.5); // no teleport
    for (let t = 0; t < 90; t++) simulate(s, emptyInput());
    const total = s.mech.pos.z - z0;
    expect(total).toBeGreaterThan(7);
    expect(total).toBeLessThan(13);
    expect(Math.hypot(s.mech.push!.x, s.mech.push!.z)).toBeLessThan(0.2); // bled off
  });
});
