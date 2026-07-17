import { describe, it, expect } from 'vitest';
import { newRun, simulate } from '../src/sim/sim';
import { emptyInput, type TickInput } from '../src/sim/input';
import { DATA } from '../src/core/data';
import { spawnEnemy } from '../src/sim/enemyAi';
import { damageEnemy, damageMechPart, spawnAcidPool } from '../src/sim/combat';
import { weaponSlot, createMech, type GameState } from '../src/sim/state';
import type { SimEvent } from '../src/sim/events';

function combatReady(s: GameState): void {
  s.mech.loadout = 'combat';
  s.mech.weapons.R = weaponSlot('scatter_cannon');
  s.mech.weapons.S = weaponSlot('grenade_pod');
}

function run(s: GameState, ticks: number, make?: (t: number) => TickInput): SimEvent[] {
  const all: SimEvent[] = [];
  for (let t = 0; t < ticks; t++) all.push(...simulate(s, make ? make(t) : emptyInput()));
  return all;
}

describe('welded chassis weapon — glass cannon', () => {
  it('jackknife spawns with its beam cannon and cannot unequip it at the barn', () => {
    const s = newRun('jk-weld');
    s.mech = createMech(s.mech.pos, 'jackknife');
    s.mech.loadout = 'combat';
    s.mech.pos = { x: DATA.world.playerFarm.barn.x, z: DATA.world.playerFarm.barn.z };
    expect(s.mech.weapons.R.id).toBe('beam_cannon'); // welded on at spawn
    const i = emptyInput();
    i.commands = [{ c: 'equip', slot: 'R', weapon: null } as never];
    const evs = simulate(s, i);
    expect(s.mech.weapons.R.id).toBe('beam_cannon'); // still welded
    expect(evs.some((e) => e.type === 'cmdFail')).toBe(true);
  });
});

describe('missile detonates and deals damage', () => {
  it('explodes with AoE on impact and hurts the target', () => {
    const s = newRun('miss-boom');
    s.mech.loadout = 'combat';
    s.mech.weapons.S = weaponSlot('missile_rack');
    const e = spawnEnemy(s, 'spitter', s.mech.pos.x, s.mech.pos.z + 40)!;
    const hp0 = e.hp;
    const evs = run(s, 60 * 4, () => {
      const i = emptyInput();
      i.fireS = true; i.aimX = s.mech.pos.x; i.aimZ = s.mech.pos.z + 40; i.aimY = 1.2;
      return i;
    });
    expect(evs.some((x) => x.type === 'explosion')).toBe(true);
    expect(e.hp < hp0 || e.dead).toBe(true);
  });
});

describe('missile rack dumb-fires without a lock', () => {
  it('launches at the crosshair when there is nothing to lock onto', () => {
    const s = newRun('miss-dumb');
    s.mech.loadout = 'combat';
    s.mech.weapons.S = weaponSlot('missile_rack');
    const before = s.mech.weapons.S.mag;
    for (let t = 0; t < 8; t++) {
      const i = emptyInput();
      i.fireS = true; i.aimX = s.mech.pos.x; i.aimZ = s.mech.pos.z + 40; i.aimY = 1.2;
      simulate(s, i);
    }
    expect(s.mech.weapons.S.mag).toBeLessThan(before); // fired despite no target
  });
});

describe('grenade lands on the crosshair', () => {
  it('detonates at the 3D aim point, not a fixed range beyond it', () => {
    const s = newRun('c-nade');
    combatReady(s);
    s.mech.pos = { x: 0, z: 0 }; // open ground, no structures in the way
    const aimX = 0, aimY = 1.2, aimZ = 45; // reticle 45m straight ahead on the ground
    const events = run(s, 200, (t) => (t === 0
      ? { ...emptyInput(), fireS: true, yaw: 0, aimX, aimY, aimZ, aimDist: aimZ }
      : emptyInput()));
    const boom = events.find((e) => e.type === 'explosion') as (SimEvent & { x: number; z: number }) | undefined;
    expect(boom).toBeDefined();
    expect(Math.hypot(boom!.x - aimX, boom!.z - aimZ)).toBeLessThan(4);
  });
});

describe('locational damage — enemies', () => {
  it('skitter loses 2+ legs → drag-crawl at crawl speed, still alive and biting', () => {
    const s = newRun('c-crawl');
    const e = spawnEnemy(s, 'skitter', s.mech.pos.x + 40, s.mech.pos.z)!;
    const events: SimEvent[] = [];
    damageEnemy(s, e, DATA.enemies.skitter.legHp, 'leg', events, { fromMech: true });
    expect(e.legsLost).toBe(1);
    expect(e.crawling).toBe(false);
    damageEnemy(s, e, DATA.enemies.skitter.legHp, 'leg', events, { fromMech: true });
    expect(e.legsLost).toBe(2);
    expect(e.crawling).toBe(true);
    expect(e.dead).toBe(false);
    expect(events.some((ev) => ev.type === 'enemyCrawl')).toBe(true);
    expect(events.filter((ev) => ev.type === 'gib').length).toBe(2);
    // crawls at crawlSpeed toward the mech (aggro from leg hits)
    const d0 = Math.hypot(e.pos.x - s.mech.pos.x, e.pos.z - s.mech.pos.z);
    run(s, 60);
    const d1 = Math.hypot(e.pos.x - s.mech.pos.x, e.pos.z - s.mech.pos.z);
    expect(d0 - d1).toBeGreaterThan(DATA.enemies.skitter.crawlSpeed * 0.5);
    expect(d0 - d1).toBeLessThan(DATA.enemies.skitter.speed * 0.9);
  });

  it('spitter sac detonation splashes nearby vermin and leaves an acid pool', () => {
    const s = newRun('c-sac');
    const sp = spawnEnemy(s, 'spitter', 100, 100)!;
    const buddy = spawnEnemy(s, 'skitter', 102, 100)!;
    const events: SimEvent[] = [];
    damageEnemy(s, sp, DATA.enemies.spitter.sacHp, 'sac', events);
    expect(events.some((ev) => ev.type === 'sacDetonate')).toBe(true);
    expect(s.acidPools.length).toBeGreaterThan(0);
    expect(buddy.dead).toBe(true); // 120 dmg vs 80 hp
  });

  it('acid pool kills crops (criterion 4 mechanics)', () => {
    const s = newRun('c-acid');
    const plot = s.plots[0]!;
    const alive0 = plot.plants.filter((p) => p.alive).length;
    expect(alive0).toBeGreaterThan(0);
    const events: SimEvent[] = [];
    const target = plot.plants[0]!;
    spawnAcidPool(s, plot.x + target.ox, plot.z + target.oz, events);
    run(s, 60); // 1 s at 80 DPS vs 30 hp
    const alive1 = plot.plants.filter((p) => p.alive).length;
    expect(alive1).toBeLessThan(alive0);
  });
});

describe('locational damage — mech', () => {
  it('left arm destroyed → its weapon cannot fire', () => {
    const s = newRun('c-arm');
    combatReady(s);
    const events: SimEvent[] = [];
    damageMechPart(s, 'lArm', DATA.mechs.workhorse.armHp, events);
    expect(events.some((ev) => ev.type === 'mechPartDestroyed' && ev['part'] === 'lArm')).toBe(true);
    expect(s.mech.parts.lArm.hp).toBe(0);
    const mag0 = s.mech.weapons.L.mag;
    const shots = run(s, 30, () => ({ ...emptyInput(), fireL: true }));
    expect(s.mech.weapons.L.mag).toBe(mag0); // no rounds left the L mag
    expect(shots.filter((ev) => ev.type === 'shot' && ev['arm'] === 'L').length).toBe(0);
    // right arm still fires
    run(s, 5, () => ({ ...emptyInput(), fireR: true }));
    expect(s.mech.weapons.R.mag).toBeLessThan(8);
  });

  it('leg destroyed → mech crawls at 1.5 m/s', () => {
    const s = newRun('c-leg');
    const events: SimEvent[] = [];
    damageMechPart(s, 'lLeg', DATA.mechs.workhorse.legHp, events);
    run(s, 60, () => ({ ...emptyInput(), moveZ: 1 })); // spin up past the accel ramp
    const z0 = s.mech.pos.z;
    run(s, 60, () => ({ ...emptyInput(), moveZ: 1 }));
    expect(Math.abs(s.mech.pos.z - z0)).toBeCloseTo(DATA.mechs.workhorse.crawlSpeed, 1);
  });

  it('cab to 0 → destroyed + eject roll (survivor lands on foot with 40 HP)', () => {
    const s = newRun('c-cab');
    const events: SimEvent[] = [];
    damageMechPart(s, 'cab', DATA.mechs.workhorse.cabHp, events);
    expect(s.mech.destroyed).toBe(true);
    const eject = events.find((ev) => ev.type === 'eject');
    expect(eject).toBeDefined();
    if ((eject as Record<string, unknown>)['survived']) {
      expect(s.player.mode).toBe('foot');
      expect(s.pilot.hp).toBe(DATA.mechs.workhorse.ejectPilotHp);
    } else {
      expect(s.pilot.alive).toBe(false);
    }
  });

  it('reactor overload: hold 3s + 4s klaxon → 30m detonation kills the swarm, mech gone', () => {
    const s = newRun('c-boom');
    for (let i = 0; i < 10; i++) {
      const e = spawnEnemy(s, 'skitter', s.mech.pos.x + 5 + i, s.mech.pos.z)!;
      e.goal = { type: 'attackMech', targetId: -1 }; // pinned aggro so they stay in the blast
      e.reevalT = 9999;
    }
    const events = run(s, 60 * 8, () => ({ ...emptyInput(), overloadHeld: true }));
    expect(events.some((ev) => ev.type === 'klaxon')).toBe(true);
    expect(events.some((ev) => ev.type === 'explosion')).toBe(true);
    expect(s.mech.destroyed).toBe(true);
    const kills = events.filter((ev) => ev.type === 'enemyKilled').length;
    expect(kills).toBeGreaterThanOrEqual(8);
  });
});

describe('weapons & ammo economy', () => {
  it('weapons fire independently with separate mags and reloads', () => {
    const s = newRun('c-weapons');
    combatReady(s);
    run(s, 60, () => ({ ...emptyInput(), fireL: true, fireR: true }));
    const ac = DATA.weapons.autocannon;
    expect(ac.mag - s.mech.weapons.L.mag).toBeGreaterThanOrEqual(Math.floor(ac.fireRate)); // ~8 rounds/s
    expect(ac.mag - s.mech.weapons.L.mag).toBeLessThanOrEqual(Math.ceil(ac.fireRate) + 1);
    expect(s.mech.weapons.R.mag).toBeLessThan(DATA.weapons.scatter_cannon.mag);
    // reload only R (empty it first)
    s.mech.weapons.R.mag = 0;
    run(s, 1, () => ({ ...emptyInput(), reload: true }));
    expect(s.mech.weapons.R.reloadT).toBeGreaterThan(0);
    run(s, Math.ceil(DATA.weapons.scatter_cannon.reloadS * 60) + 2);
    expect(s.mech.weapons.R.mag).toBe(DATA.weapons.scatter_cannon.mag);
    expect(s.mech.weapons.R.reserve).toBe(DATA.weapons.scatter_cannon.reserve - DATA.weapons.scatter_cannon.mag);
  });

  it('projectiles kill a skitter downrange and pay the bounty', () => {
    const s = newRun('c-shoot');
    combatReady(s);
    spawnEnemy(s, 'skitter', s.mech.pos.x, s.mech.pos.z + 25); // straight ahead at yaw 0
    const cr0 = s.credits;
    const events = run(s, 60 * 4, () => ({ ...emptyInput(), fireL: true }));
    expect(events.some((ev) => ev.type === 'enemyKilled')).toBe(true);
    expect(s.credits).toBe(cr0 + DATA.enemies.skitter.bounty);
    expect(s.xpBank).toBe(DATA.enemies.skitter.xp);
  });

  it('ammo drone: 80cr, 25s arrival, refill within 8m', () => {
    const s = newRun('c-drone');
    combatReady(s);
    s.mech.weapons.L.reserve = 0;
    const cr0 = s.credits;
    const events = run(s, 1, () => ({ ...emptyInput(), callDrone: true }));
    expect(events.some((ev) => ev.type === 'droneCalled')).toBe(true);
    expect(s.credits).toBe(cr0 - DATA.economy.ammoDronePrice);
    const evs = run(s, Math.ceil(DATA.economy.ammoDroneArrivalS * 60) + 60);
    expect(evs.some((ev) => ev.type === 'droneLanded')).toBe(true);
    expect(evs.some((ev) => ev.type === 'ammoRefill')).toBe(true); // crate lands 5.6m away → auto-pickup
    expect(s.mech.weapons.L.reserve).toBe(DATA.weapons.autocannon.reserve);
  });

  it('spitter globs corrode mech parts and pools damage mech legs', () => {
    const s = newRun('c-spit');
    const e = spawnEnemy(s, 'spitter', s.mech.pos.x, s.mech.pos.z + 30)!;
    e.goal = { type: 'attackMech', targetId: -1 };
    e.reevalT = 999;
    const hp0 = Object.fromEntries(Object.entries(s.mech.parts).map(([k, v]) => [k, v.hp]));
    const events = run(s, 60 * 12);
    expect(events.some((ev) => ev.type === 'spit')).toBe(true);
    const anyDamaged = Object.entries(s.mech.parts).some(([k, v]) => v.hp < hp0[k]!);
    expect(anyDamaged).toBe(true);
  });

  it('gnaw-attach: skitters latch on and chew a part; overdrive shakes them off', () => {
    const s = newRun('c-gnaw');
    for (let i = 0; i < 6; i++) {
      const e = spawnEnemy(s, 'skitter', s.mech.pos.x + 2, s.mech.pos.z + 2)!;
      e.goal = { type: 'attackMech', targetId: -1 };
      e.reevalT = 9999;
    }
    const events = run(s, 60 * 5);
    expect(events.some((ev) => ev.type === 'gnawAttach')).toBe(true);
    expect(s.enemies.some((e) => e.attached)).toBe(true);
    const evs = run(s, 60 * 6, () => ({ ...emptyInput(), moveZ: 1, sprint: true }));
    expect(evs.some((ev) => ev.type === 'gnawShaken')).toBe(true);
  });
});
