import { describe, it, expect } from 'vitest';
import { newRun, simulate, TICK_DT } from '../src/sim/sim';
import { emptyInput } from '../src/sim/input';
import { DATA } from '../src/core/data';
import { spawnEnemy } from '../src/sim/enemyAi';
import { damageMechPart } from '../src/sim/combat';
import type { GameState } from '../src/sim/state';
import type { SimEvent } from '../src/sim/events';

function runTicks(s: GameState, seconds: number, alarmAt = -1): SimEvent[] {
  const out: SimEvent[] = [];
  const ticks = Math.round(seconds / TICK_DT);
  for (let t = 0; t < ticks; t++) {
    const i = emptyInput();
    if (alarmAt >= 0 && t === Math.round(alarmAt / TICK_DT)) i.alarm = true;
    out.push(...simulate(s, i));
  }
  return out;
}

describe('P6 gate — people, alarm, takeover, siege', () => {
  it('early alarm: everyone reaches the bunker safely', () => {
    const s = newRun('alarm-early');
    const events = runTicks(s, 40, 0.5);
    expect(events.some((e) => e.type === 'alarmOn')).toBe(true);
    expect(s.npcs.every((n) => n.inBunker)).toBe(true);
    expect(s.stats.peopleLost).toEqual([]);
  });

  it('LATE alarm with vermin on top of the family kills a named NPC → results (criterion 5)', () => {
    const s = newRun('alarm-late');
    // pack of skitters right on the farmhouse where the family works
    const house = DATA.world.playerFarm.farmhouse;
    for (let i = 0; i < 12; i++) spawnEnemy(s, 'skitter', house.x + 2 + (i % 4), house.z + 2 + Math.floor(i / 4));
    // alarm sounded only after 6 s of chewing
    const events = runTicks(s, 30, 6);
    expect(s.stats.peopleLost.length).toBeGreaterThanOrEqual(1);
    const killed = events.find((e) => e.type === 'npcKilled');
    expect(killed).toBeDefined();
    const name = (killed as Record<string, unknown>)['name'] as string;
    expect(['Rosa', 'June', 'Cole']).toContain(name);
    // permadeath: the NPC is gone for the run
    expect(s.npcs.filter((n) => n.alive).map((n) => n.name)).not.toContain(name);
  });

  it('radio callouts: T1 dusk = direction only; T2 adds count+composition', () => {
    const s1 = newRun('radio-t1');
    const i = emptyInput();
    i.commands.push({ c: 'debugTimeSkip', seconds: 515 });
    const evs1 = simulate(s1, i);
    const radio1 = evs1.filter((e) => e.type === 'radio').map((e) => (e as Record<string, unknown>)['text'] as string);
    expect(radio1.length).toBeGreaterThanOrEqual(1);
    const landmarks = DATA.world.breachNodes.map((n) => n.landmark);
    expect(landmarks.some((lm) => radio1[0]!.includes(lm))).toBe(true);
    expect(radio1[0]).not.toMatch(/\d/); // T1: no counts

    const s2 = newRun('radio-t2');
    s2.sensorTier = 2;
    const j = emptyInput();
    j.commands.push({ c: 'debugTimeSkip', seconds: 515 });
    const evs2 = simulate(s2, j);
    const radio2 = evs2.filter((e) => e.type === 'radio').map((e) => (e as Record<string, unknown>)['text'] as string);
    expect(radio2[0]).toMatch(/\d/); // count estimate present
    // WEAKENED degrades the readout a tier
    const s3 = newRun('radio-weak');
    s3.sensorTier = 2;
    s3.weakenedStacks = 1;
    const k = emptyInput();
    k.commands.push({ c: 'debugTimeSkip', seconds: 515 });
    const evs3 = simulate(s3, k);
    const radio3 = evs3.filter((e) => e.type === 'radio').map((e) => (e as Record<string, unknown>)['text'] as string);
    expect(radio3[0]).not.toMatch(/\d/);
  });

  it('failed ejection kills the pilot on some seeds (60% base survival)', () => {
    let survived = 0;
    let died = 0;
    for (let trial = 0; trial < 30; trial++) {
      const st = newRun(`eject-seed-${trial}`);
      const evs: SimEvent[] = [];
      damageMechPart(st, 'cab', DATA.mechs.workhorse.cabHp, evs);
      if (st.pilot.alive) survived++;
      else died++;
    }
    expect(survived).toBeGreaterThan(5);
    expect(died).toBeGreaterThan(2);
  });

  it('takeover end-to-end through the sim event pipeline', () => {
    // rig: put pilot on foot at 1 hp among skitters → skitter kill → takeoverIncoming → spouse control
    const s = newRun('takeover-e2e');
    s.player.mode = 'foot';
    s.pilot.hp = 1;
    s.pilot.pos = { x: s.mech.pos.x + 40, z: s.mech.pos.z };
    for (let i = 0; i < 6; i++) {
      const e = spawnEnemy(s, 'skitter', s.pilot.pos.x + 1, s.pilot.pos.z + 1)!;
      e.goal = { type: 'peopleOutside', targetId: -3 };
      e.reevalT = 9999;
    }
    const events = runTicks(s, 3);
    expect(events.some((e) => e.type === 'pilotKilled')).toBe(true);
    expect(events.some((e) => e.type === 'takeoverIncoming')).toBe(true);
    expect(s.takeoverT).toBeGreaterThan(0);
    const evs = runTicks(s, 6);
    expect(evs.some((e) => e.type === 'takeover')).toBe(true);
    expect(s.controlling).toBe('spouse');
    expect(s.pilot.alive).toBe(true);
    expect(s.player.mode).toBe('foot');
    expect(s.npcs.some((n) => n.role === 'spouse')).toBe(false); // she's the player now
    expect(s.stats.peopleLost).toContain('Wes');
    expect(s.gameOver).toBe(false);
    // spouse cannot mount: walk to the mech and try
    s.pilot.pos = { x: s.mech.pos.x + 2, z: s.mech.pos.z };
    s.enemies = [];
    runTicks(s, 1);
    const i = emptyInput();
    i.interact = true;
    simulate(s, i);
    expect(s.player.mode).toBe('foot');
  });

  it('spouse death after takeover = game over with results payload (chain exhausted)', () => {
    const s = newRun('gameover');
    s.npcs = s.npcs.filter((n) => n.role !== 'spouse' && n.role !== 'kid'); // spouse + kids already lost
    for (const a of s.allies) { a.pilotAlive = false; a.mech.destroyed = true; } // no neighbors left (§11.3)
    s.player.mode = 'foot';
    s.pilot.hp = 1;
    for (let i = 0; i < 4; i++) {
      const e = spawnEnemy(s, 'skitter', s.pilot.pos.x + 1, s.pilot.pos.z)!;
      e.goal = { type: 'peopleOutside', targetId: -3 };
      e.reevalT = 9999;
    }
    const events = runTicks(s, 4);
    const go = events.find((e) => e.type === 'gameOver');
    expect(go).toBeDefined();
    expect(s.gameOver).toBe(true);
    expect((go as Record<string, unknown>)['nights']).toBe(0);
  });

  it('bunker siege: door falls at night → occupants die on the clock → run can end', () => {
    const s = newRun('siege');
    // night, family sheltered, door destroyed
    const i = emptyInput();
    i.commands.push({ c: 'debugTimeSkip', seconds: DATA.time.dayLengthS + 1 });
    simulate(s, i);
    for (const n of s.npcs) n.inBunker = true;
    s.bunkerDoorHp = 0;
    const perKill = DATA.economy.bunkerKillSPerPerson;
    const events = runTicks(s, perKill * 3 + 2);
    const killed = events.filter((e) => e.type === 'npcKilled');
    expect(killed.length).toBe(3);
    expect(s.npcs.every((n) => !n.alive)).toBe(true);
    // pilot still alive in the mech → not game over yet (playable char remains)
    expect(s.gameOver).toBe(false);
  }, 20_000);

  it('door repairs by day at 2 cr/HP', () => {
    const s = newRun('door');
    s.bunkerDoorHp = 4000;
    s.credits = 10_000;
    const i = emptyInput();
    i.commands.push({ c: 'repairDoor' });
    simulate(s, i);
    expect(s.bunkerDoorHp).toBe(DATA.economy.bunkerDoorHp);
    expect(s.credits).toBe(10_000 - 1000 * DATA.economy.bunkerDoorRepairCrPerHp);
  });
});
