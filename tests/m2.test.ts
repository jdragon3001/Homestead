import { describe, it, expect } from 'vitest';
import { newRun, simulate } from '../src/sim/sim';
import { emptyInput } from '../src/sim/input';
import { DATA } from '../src/core/data';
import { createMech, weaponSlot, isCrawling } from '../src/sim/state';
import { spawnEnemy } from '../src/sim/enemyAi';

function atBarn(s: ReturnType<typeof newRun>): void {
  const b = DATA.world.playerFarm.barn;
  s.mech.pos = { x: b.x + 10, z: b.z + 10 };
}

describe('M2 chassis (§4)', () => {
  it('widow has 4 legs, loses speed per leg, collapses on same-side pair', () => {
    const s = newRun('m2-widow', { breachBudgetMult: 0 });
    s.mech = createMech(s.mech.pos, 'widow');
    expect(s.mech.parts.lLeg2).toBeDefined();
    expect(s.mech.parts.rLeg2).toBeDefined();
    // full speed baseline (spin up past the accel ramp first)
    for (let t = 0; t < 60; t++) { const i = emptyInput(); i.moveZ = 1; simulate(s, i); }
    const z0 = s.mech.pos.z;
    for (let t = 0; t < 60; t++) { const i = emptyInput(); i.moveZ = 1; simulate(s, i); }
    expect(Math.abs(s.mech.pos.z - z0)).toBeCloseTo(DATA.mechs.widow.walkSpeed, 1);
    // one leg gone → −25%, not crawling (settle onto the slower speed first)
    s.mech.parts.lLeg.hp = 0;
    expect(isCrawling(s.mech)).toBe(false);
    for (let t = 0; t < 60; t++) { const i = emptyInput(); i.moveZ = 1; simulate(s, i); }
    const z1 = s.mech.pos.z;
    for (let t = 0; t < 60; t++) { const i = emptyInput(); i.moveZ = 1; simulate(s, i); }
    expect(Math.abs(s.mech.pos.z - z1)).toBeCloseTo(DATA.mechs.widow.walkSpeed * 0.75, 1);
    // same side pair gone → crawl
    s.mech.parts.lLeg2!.hp = 0;
    expect(isCrawling(s.mech)).toBe(true);
  });

  it('chassis swap at the barn by day; exotic railgun gated to Jackknife', () => {
    const s = newRun('m2-swap', { breachBudgetMult: 0 });
    atBarn(s);
    s.ownedChassis.push('jackknife');
    s.ownedWeapons.push('railgun');
    // railgun on the Workhorse must fail
    {
      const i = emptyInput();
      i.commands.push({ c: 'equip', slot: 'S', weapon: 'railgun' });
      const evs = simulate(s, i);
      expect(evs.some((e) => e.type === 'cmdFail')).toBe(true);
      expect(s.mech.weapons.S.id).toBeNull();
    }
    // swap to Jackknife, railgun mounts
    {
      const i = emptyInput();
      i.commands.push({ c: 'swapChassis', chassis: 'jackknife' });
      simulate(s, i);
      expect(s.mech.chassis).toBe('jackknife');
      const i2 = emptyInput();
      i2.commands.push({ c: 'equip', slot: 'S', weapon: 'railgun' });
      simulate(s, i2);
      expect(s.mech.weapons.S.id).toBe('railgun');
    }
  });
});

describe('M2 weapons (§5)', () => {
  function combatReady(seed: string): ReturnType<typeof newRun> {
    const s = newRun(seed, { breachBudgetMult: 0 });
    s.mech.loadout = 'combat';
    s.enemies = [];
    return s;
  }

  it('minigun fires nothing until spun up, then streams', () => {
    const s = combatReady('m2-minigun');
    s.mech.weapons.L = weaponSlot('minigun');
    spawnEnemy(s, 'skitter', s.mech.pos.x, s.mech.pos.z + 12);
    const e = s.enemies[0]!;
    // hold fire 0.5s: still spinning, no damage
    for (let t = 0; t < 30; t++) { const i = emptyInput(); i.fireL = true; e.pos = { x: s.mech.pos.x, z: s.mech.pos.z + 12 }; simulate(s, i); }
    expect(e.hp).toBe(DATA.enemies.skitter.hp);
    // 1 more second: spun up, rounds land
    for (let t = 0; t < 60; t++) { const i = emptyInput(); i.fireL = true; e.pos = { x: s.mech.pos.x, z: s.mech.pos.z + 12 }; simulate(s, i); }
    expect(e.hp).toBeLessThan(DATA.enemies.skitter.hp);
  });

  it('railgun pierces a line of vermin in one shot', () => {
    const s = combatReady('m2-rail');
    s.mech = createMech(s.mech.pos, 'jackknife');
    s.mech.loadout = 'combat';
    s.mech.weapons.S = weaponSlot('railgun');
    for (const d of [15, 30, 45]) spawnEnemy(s, 'skitter', s.mech.pos.x, s.mech.pos.z + d);
    const i = emptyInput();
    i.fireS = true;
    simulate(s, i);
    expect(s.enemies.every((e) => e.dead)).toBe(true);
    expect(s.mech.weapons.S.mag).toBe(0);
  });

  it('ripper saw shakes gnawers off (PRD-canon melee counter)', () => {
    const s = combatReady('m2-saw');
    s.mech.weapons.L = weaponSlot('ripper_saw');
    spawnEnemy(s, 'skitter', s.mech.pos.x + 1, s.mech.pos.z);
    const e = s.enemies[0]!;
    e.attached = true;
    for (let t = 0; t < 30 && e.attached; t++) { const i = emptyInput(); i.fireL = true; simulate(s, i); }
    expect(e.attached).toBe(false);
  });

  it('shield pylon soaks damage then expires', () => {
    const s = combatReady('m2-shield');
    s.mech.back = { id: 'shield_pylon', cooldownT: 0, activeT: 0, shieldHp: 0, charges: 0 };
    { const i = emptyInput(); i.fireB = true; simulate(s, i); }
    expect(s.mech.back.shieldHp).toBe(800);
    const cabBefore = s.mech.parts.cab.hp;
    // 500 damage goes to the bubble, not the cab
    const evs: import('../src/sim/events').SimEvent[] = [];
    void evs;
    // use spitter glob path indirectly: direct part damage via debugDamage command if present — simpler: import damageMechPart
    return import('../src/sim/combat').then(({ damageMechPart }) => {
      damageMechPart(s, 'cab', 500, []);
      expect(s.mech.parts.cab.hp).toBe(cabBefore);
      expect(s.mech.back.shieldHp).toBe(300);
      damageMechPart(s, 'cab', 500, []);
      expect(s.mech.back.shieldHp).toBe(0);
      expect(s.mech.parts.cab.hp).toBe(cabBefore - 200); // overflow past the bubble
    });
  });

  it('mortar shell lands near the reticle distance and craters vermin', () => {
    const s = combatReady('m2-mortar');
    s.mech = createMech(s.mech.pos, 'widow'); // heavy shoulder
    s.mech.loadout = 'combat';
    s.mech.weapons.S = weaponSlot('mortar');
    spawnEnemy(s, 'spitter', s.mech.pos.x, s.mech.pos.z + 50);
    const e = s.enemies[0]!;
    const fire = emptyInput();
    fire.fireS = true;
    fire.aimDist = 50;
    simulate(s, fire);
    expect(s.projectiles.length).toBe(1);
    for (let t = 0; t < 60 * 4 && !e.dead; t++) {
      e.pos = { x: s.mech.pos.x, z: s.mech.pos.z + 50 };
      simulate(s, emptyInput());
    }
    expect(e.hp).toBeLessThan(DATA.enemies.spitter.hp); // 500 dmg in a 6m AoE
  });

  it('missile rack locks on then homes to the kill', () => {
    const s = combatReady('m2-missile');
    s.mech.weapons.S = weaponSlot('missile_rack');
    spawnEnemy(s, 'spitter', s.mech.pos.x, s.mech.pos.z + 40);
    const e = s.enemies[0]!;
    let launched = false;
    for (let t = 0; t < 60 * 6 && !e.dead; t++) {
      const i = emptyInput();
      i.fireS = true; // hold: lock 1.2s then launch
      e.pos = { x: s.mech.pos.x + Math.sin(t * 0.05) * 6, z: s.mech.pos.z + 40 }; // strafing target
      simulate(s, i);
      if (s.mech.weapons.S.mag < 4) launched = true;
    }
    expect(launched).toBe(true);
    expect(e.dead).toBe(true);
  });
});

describe('brace (§5.6)', () => {
  it('anchored mech cannot move and turns at 20% rate', () => {
    const s = newRun('m2-brace', { breachBudgetMult: 0 });
    const f = DATA.world.farms.player;
    s.mech.pos = { x: f.x - 5, z: f.z - 35 }; // anchor post
    { const i = emptyInput(); i.interact = true; simulate(s, i); }
    expect(s.mech.braced).toBe(true);
    const p0 = { ...s.mech.pos };
    for (let t = 0; t < 60; t++) { const i = emptyInput(); i.moveZ = 1; i.yaw = 2.0; simulate(s, i); }
    expect(s.mech.pos).toEqual(p0);
    expect(Math.abs(s.mech.yaw)).toBeLessThan(2.0); // slew-limited toward 2.0, not snapped
    // toggle off
    { const i = emptyInput(); simulate(s, i); }
    { const i = emptyInput(); i.interact = true; simulate(s, i); }
    expect(s.mech.braced).toBe(false);
  });
});
