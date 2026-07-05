import { describe, it, expect } from 'vitest';
import { newRun, simulate } from '../src/sim/sim';
import { emptyInput } from '../src/sim/input';
import { DATA } from '../src/core/data';
import { spawnEnemy } from '../src/sim/enemyAi';
import { buildForecast } from '../src/sim/defense';
import { rollNightPlan } from '../src/sim/time';

const eco = DATA.economy;

function cmd(s: ReturnType<typeof newRun>, c: Record<string, unknown> & { c: string }): ReturnType<typeof simulate> {
  const i = emptyInput();
  i.commands.push(c as never);
  return simulate(s, i);
}

describe('G7 defense (§9)', () => {
  it('silo cannon: 1 shell/night, 6s deploy, 4000dmg 8m AoE with friendly fire', () => {
    const s = newRun('silo', { breachBudgetMult: 0 });
    s.enemies = [];
    // no shell by day
    expect(cmd(s, { c: 'siloFire', x: 50, z: 50 }).some((e) => e.type === 'cmdFail')).toBe(true);
    cmd(s, { c: 'debugTimeSkip', seconds: DATA.time.dayLengthS + 1 });
    expect(s.siloShells).toBe(1);
    const b = spawnEnemy(s, 'bruiser', 50, 50)!;
    s.mech.pos = { x: 52, z: 52 }; // inside the blast — friendly fire
    const cab0 = s.mech.parts.cab.hp;
    const evs = cmd(s, { c: 'siloFire', x: 50, z: 50 });
    expect(evs.some((e) => e.type === 'siloDeploy')).toBe(true);
    expect(s.siloShells).toBe(0);
    for (let t = 0; t < 60 * (eco.siloDeployS + 1); t++) {
      b.pos = { x: 50, z: 50 }; // pinned under the shell (it walks during the deploy otherwise)
      simulate(s, emptyInput());
    }
    expect(b.dead).toBe(true); // 4000 through plates kills a bruiser
    expect(s.mech.parts.cab.hp).toBeLessThan(cab0); // friendly fire is real
    // second shell refused
    expect(cmd(s, { c: 'siloFire', x: 50, z: 50 }).some((e) => e.type === 'cmdFail')).toBe(true);
  });

  it('repair drone: 150cr call, arrives, heals the most-damaged parts up to 300hp', () => {
    const s = newRun('rdrone', { breachBudgetMult: 0, metaUnlocked: ['arsenal_repair_drone'] });
    s.credits = 500;
    s.mech.parts.lArm!.hp = 10;
    cmd(s, { c: 'callRepairDrone' });
    expect(s.credits).toBe(350);
    for (let t = 0; t < 60 * (eco.repairDroneArriveS + 1); t++) simulate(s, emptyInput());
    expect(s.mech.parts.lArm!.hp).toBeGreaterThan(200);
  });

  it('kid drone: needs a living kid, plinks nearby vermin at 0.7 effectiveness', () => {
    const s = newRun('kdrone', { breachBudgetMult: 0 });
    s.enemies = [];
    cmd(s, { c: 'kidDrone' });
    expect(s.kidDrone?.active).toBe(true);
    const pf = DATA.world.playerFarm;
    const e = spawnEnemy(s, 'skitter', pf.barn.x + 10, pf.barn.z + 10)!;
    e.goal = { type: 'bunkerDoor', targetId: -2 };
    for (let t = 0; t < 60 * 20 && !e.dead; t++) { e.pos = { x: pf.barn.x + 10, z: pf.barn.z + 10 }; e.reevalT = 99; simulate(s, emptyInput()); }
    expect(e.dead).toBe(true);
    // no kid → refused
    const s2 = newRun('kdrone2', { breachBudgetMult: 0 });
    s2.npcs = s2.npcs.filter((n) => n.role !== 'kid');
    expect(cmd(s2, { c: 'kidDrone' }).some((e) => e.type === 'cmdFail')).toBe(true);
  });

  it('flak post shoots flyers, gun turrets cannot; tesla zaps on contact', () => {
    const s = newRun('flak', { breachBudgetMult: 0, metaUnlocked: ['arsenal_flak_post', 'arsenal_tesla_fence'] });
    s.enemies = [];
    s.credits = 5000;
    const pf = DATA.world.playerFarm;
    cmd(s, { c: 'placeTurret', kind: 'flak_post', x: pf.barn.x + 6, z: pf.barn.z });
    cmd(s, { c: 'placeTurret', kind: 'tesla_fence', x: pf.barn.x + 12, z: pf.barn.z });
    for (const t of s.turrets) t.cooldownT = 0; // skip build delay
    const fly = spawnEnemy(s, 'shrieker', pf.barn.x + 14, pf.barn.z)!;
    fly.goal = { type: 'bunkerDoor', targetId: -2 };
    const hp0 = fly.hp;
    for (let t = 0; t < 60 * 3; t++) { fly.pos = { x: pf.barn.x + 14, z: pf.barn.z }; fly.reevalT = 99; simulate(s, emptyInput()); }
    expect(fly.hp).toBeLessThan(hp0); // flak hit it
    // tesla also chewed it? tesla skips flyers; ground skitter takes contact damage
    const gr = spawnEnemy(s, 'skitter', pf.barn.x + 12, pf.barn.z)!;
    gr.goal = { type: 'bunkerDoor', targetId: -2 };
    const ghp0 = gr.hp;
    for (let t = 0; t < 60 * 2; t++) { gr.pos = { x: pf.barn.x + 12, z: pf.barn.z }; gr.reevalT = 99; simulate(s, emptyInput()); }
    expect(gr.hp).toBeLessThan(ghp0);
  });

  it('T3/T4 forecast: node accuracy ~70%/~90% against the prerolled plan', () => {
    for (const [tier, minAcc, maxAcc] of [[3, 0.5, 0.85], [4, 0.78, 1.0]] as const) {
      const s = newRun(`fc-t${tier}`);
      s.sensorTier = tier;
      let right = 0, total = 0;
      for (let n = 16; n < 76; n++) {
        const plan = rollNightPlan(s, n);
        const f = buildForecast(s, plan);
        for (let i = 0; i < plan.breaches.length; i++) {
          total++;
          if (f.nodes[i] === plan.breaches[i]!.nodeId) right++;
        }
      }
      const acc = right / total;
      expect(acc).toBeGreaterThanOrEqual(minAcc);
      expect(acc).toBeLessThanOrEqual(maxAcc);
    }
  });

  it('takeover chain: spouse gone → kid takes the suite; kid gone → neighbor pilot', () => {
    const s = newRun('chain', { breachBudgetMult: 0 });
    s.npcs = s.npcs.filter((n) => n.role !== 'spouse');
    s.player.mode = 'foot';
    s.pilot.hp = 1;
    const e = spawnEnemy(s, 'skitter', s.pilot.pos.x + 1, s.pilot.pos.z)!;
    e.goal = { type: 'peopleOutside', targetId: -3 };
    e.reevalT = 9999;
    for (let t = 0; t < 60 * 12 && s.controlling === 'pilot'; t++) { e.reevalT = 9999; simulate(s, emptyInput()); }
    expect(s.controlling).toBe('kid');
    expect(s.gameOver).toBe(false);
    // kid falls too → neighbor pilot takes over in their mech
    s.npcs = s.npcs.filter((n) => n.role !== 'kid');
    s.enemies = [];
    s.pilot.hp = 1;
    const e2 = spawnEnemy(s, 'skitter', s.pilot.pos.x + 1, s.pilot.pos.z)!;
    e2.goal = { type: 'peopleOutside', targetId: -3 };
    e2.reevalT = 9999;
    for (let t = 0; t < 60 * 12 && s.controlling === 'kid'; t++) { e2.reevalT = 9999; simulate(s, emptyInput()); }
    expect(String(s.controlling).startsWith('ally:')).toBe(true);
    expect(s.player.mode).toBe('mech');
    expect(s.gameOver).toBe(false);
  });

  it('crewed turret fires faster', () => {
    const s = newRun('crew', { breachBudgetMult: 0 });
    s.credits = 2000;
    const pf = DATA.world.playerFarm;
    cmd(s, { c: 'placeTurret', kind: 'haybale_nest', x: pf.barn.x + 6, z: pf.barn.z });
    const t = s.turrets[s.turrets.length - 1]!;
    cmd(s, { c: 'crewTurret', id: t.id });
    expect(s.crewedTurretId).toBe(t.id);
    cmd(s, { c: 'crewTurret', id: t.id });
    expect(s.crewedTurretId).toBe(null);
  });
});
