import { describe, it, expect } from 'vitest';
import { newRun, simulate, TICK_DT } from '../src/sim/sim';
import { emptyInput, type SimCommand } from '../src/sim/input';
import { DATA } from '../src/core/data';
import { spawnEnemy } from '../src/sim/enemyAi';
import type { GameState } from '../src/sim/state';
import type { SimEvent } from '../src/sim/events';
import { nightLengthS } from '../src/sim/time';

const eco = DATA.economy;

function cmd(s: GameState, c: SimCommand): SimEvent[] {
  const i = emptyInput();
  i.commands.push(c);
  return simulate(s, i);
}

function skip(s: GameState, seconds: number): void {
  cmd(s, { c: 'debugTimeSkip', seconds });
}

function runTicks(s: GameState, seconds: number): SimEvent[] {
  const out: SimEvent[] = [];
  for (let t = 0; t < Math.round(seconds / TICK_DT); t++) out.push(...simulate(s, emptyInput()));
  return out;
}

/** Fast-forward a full day+night without director load (clears enemies periodically). */
function nextDay(s: GameState): SimEvent[] {
  const out: SimEvent[] = [];
  const total = DATA.time.dayLengthS - s.time.tInPhaseS + nightLengthS(s.time.nightIndex + 1) + 1;
  const i = emptyInput();
  i.commands.push({ c: 'debugTimeSkip', seconds: total });
  out.push(...simulate(s, i));
  s.enemies = [];
  return out;
}

function atBarn(s: GameState): void {
  s.mech.pos = { ...DATA.world.playerFarm.barn };
  s.mech.pos.x += 5;
}

describe('P5 gate — scripted week end-to-end', () => {
  it('grow → mature → combine harvest → freighter sale → order arrives next week', () => {
    const s = newRun('week-e2e');
    const wheatPlot = s.plots[0]!;
    expect(wheatPlot.crop).toBe('dome_wheat');
    // D1..D4 nights pass; dome wheat (4 nights) matures at D5 dawn
    const events: SimEvent[] = [];
    for (let d = 1; d <= 4; d++) events.push(...nextDay(s));
    expect(wheatPlot.stage).toBe('mature');
    expect(events.some((e) => e.type === 'cropMature')).toBe(true);

    // D5: drive the mech to the plot and run the combine pass
    s.mech.pos = { x: wheatPlot.x + 15, z: wheatPlot.z + 15 };
    expect(s.mech.loadout).toBe('work');
    cmd(s, { c: 'harvest', plotId: wheatPlot.id });
    const harvestEvents = runTicks(s, eco.combinePassSPerPlot); // chore speed 1.3× finishes early
    const h = harvestEvents.find((e) => e.type === 'harvested');
    expect(h).toBeDefined();
    expect((h as Record<string, unknown>)['value']).toBe(DATA.crops.dome_wheat.saleValuePerPlot); // untouched crop = full value
    expect(s.granary['dome_wheat']).toBe(420);

    // to D7 (freighter day)
    nextDay(s); // D5 → D6
    nextDay(s); // D6 → D7
    expect(s.time.dayOfWeek).toBe(7);
    expect(s.freighterPresent).toBe(true);

    // food deducted BEFORE sale: 4 people, wheat converts at 100/1.5 cr per food
    const wheatAfterFood = 420 - Math.round(4 * (eco.saleCrPerFood / DATA.crops.dome_wheat.foodValueMult));
    expect(s.granary['dome_wheat']).toBe(wheatAfterFood);
    expect(s.weakenedStacks).toBe(0);

    // sell + order a scatter cannon and quickroot seed for next week
    s.mech.pos = { x: DATA.world.depot.x + 5, z: DATA.world.depot.z };
    const cr0 = s.credits;
    const sellEvents = cmd(s, { c: 'sellAll' });
    expect(sellEvents.some((e) => e.type === 'freighterSold')).toBe(true);
    expect(s.credits).toBe(cr0 + wheatAfterFood);
    cmd(s, { c: 'order', item: 'scatter_cannon' });
    cmd(s, { c: 'order', item: 'seed_quickroot' });
    expect(s.pendingOrders).toEqual(['scatter_cannon', 'seed_quickroot']);
    expect(s.ownedWeapons).not.toContain('scatter_cannon');

    // next freighter day: delivery
    for (let d = 0; d < 7; d++) nextDay(s);
    expect(s.time.dayOfWeek).toBe(7);
    expect(s.ownedWeapons).toContain('scatter_cannon');
    expect(s.granary['__seed_quickroot']).toBe(1);
  }, 30_000);

  it('ignored Spitter measurably lowers the freighter sale (criterion 4)', () => {
    const mkRun = (withSpitter: boolean): number => {
      const s = newRun('spitter-econ');
      const plot = s.plots[0]!;
      // mature the wheat over 4 day/night cycles; spitter shells the field meanwhile
      for (let d = 1; d <= 4; d++) {
        skip(s, DATA.time.dayLengthS - s.time.tInPhaseS + 1);
        if (withSpitter) {
          const sp = spawnEnemy(s, 'spitter', plot.x - 18, plot.z - 18)!;
          sp.goal = null; // let the scorer pick — crops are the nearest fat target
          runTicks(s, 60); // one minute of unanswered artillery per night
          s.enemies = [];
        }
        skip(s, nightLengthS(s.time.nightIndex) + 1);
      }
      s.mech.pos = { x: plot.x + 15, z: plot.z + 15 };
      const i = emptyInput();
      i.commands.push({ c: 'harvest', plotId: plot.id });
      simulate(s, i);
      const evs = runTicks(s, eco.combinePassSPerPlot + 5);
      const h = evs.find((e) => e.type === 'harvested');
      return ((h as Record<string, unknown> | undefined)?.['value'] as number) ?? -1;
    };
    const clean = mkRun(false);
    const shelled = mkRun(true);
    expect(clean).toBe(DATA.crops.dome_wheat.saleValuePerPlot);
    expect(shelled).toBeGreaterThanOrEqual(0);
    expect(shelled).toBeLessThan(clean * 0.8); // measurably lower
  }, 30_000);

  it('WEAKENED: food shortfall stacks, slows chores, recovers when fed', () => {
    const s = newRun('weakened');
    s.granary = {};
    s.meatFood = 0;
    // hit freighter day with no food at all
    for (let d = 1; d <= 6; d++) skip(s, DATA.time.dayLengthS + nightLengthS(Math.max(1, s.time.nightIndex + 1)) + 1);
    expect(s.time.dayOfWeek).toBe(7);
    expect(s.weakenedStacks).toBe(1);
    // chore speed multiplier applies
    const plot = s.plots[1]!;
    s.granary['__seed_quickroot'] = 1;
    s.mech.pos = { x: plot.x + 15, z: plot.z + 15 };
    const i = emptyInput();
    i.commands.push({ c: 'plant', plotId: plot.id, crop: 'quickroot' } as SimCommand);
    simulate(s, i);
    const normalTicks = eco.planterPassSPerPlot / (DATA.mechs.workhorse.lifterEfficiency);
    runTicks(s, normalTicks + 1);
    expect(s.job).not.toBeNull(); // still working — 30% slower
    runTicks(s, normalTicks * 0.5);
    expect(s.job).toBeNull();
    // slaughtering cattle → meat food → recovery next week
    const mature = s.cattle.find((c) => c.ageWeeks >= eco.cattleMatureWeeks)!;
    const j = emptyInput();
    j.commands.push({ c: 'slaughter', id: mature.id } as SimCommand);
    simulate(s, j);
    expect(s.meatFood).toBe(eco.cattleSlaughterFood);
    for (let d = 1; d <= 7; d++) skip(s, DATA.time.dayLengthS - s.time.tInPhaseS + nightLengthS(s.time.nightIndex + 1) + 1);
    expect(s.weakenedStacks).toBe(0);
  }, 30_000);

  it('hay-bale turret: place, fires from disguise, wreck repairs at 50%', () => {
    const s = newRun('turret');
    atBarn(s);
    const t0 = s.credits;
    cmd(s, { c: 'placeTurret', kind: 'haybale_nest', x: s.mech.pos.x + 10, z: s.mech.pos.z } as SimCommand);
    expect(s.credits).toBe(t0 - DATA.turrets.haybale_nest.price);
    const t = s.turrets[0]!;
    expect(t.revealed).toBe(false);
    const e = spawnEnemy(s, 'skitter', t.x + 15, t.z)!;
    e.goal = { type: 'defenses', targetId: t.id };
    e.reevalT = 9999;
    const evs = runTicks(s, eco.turretBuildS + 3);
    expect(evs.some((ev) => ev.type === 'turretRevealed')).toBe(true);
    expect(evs.some((ev) => ev.type === 'turretShot')).toBe(true);
    // wreck + repair
    t.hp = 0;
    t.destroyed = true;
    const cr = s.credits;
    cmd(s, { c: 'repairTurret', id: t.id });
    expect(s.credits).toBe(cr - DATA.turrets.haybale_nest.price * eco.turretRepairPriceShare);
    expect(s.turrets[0]!.destroyed).toBe(false);
  });

  it('barn: repair costs credits, 20s loadout swap, night reload channels 6s', () => {
    const s = newRun('barn');
    atBarn(s);
    s.mech.parts.lArm.hp = 100;
    const cr0 = s.credits;
    cmd(s, { c: 'barnRepair' });
    expect(s.mech.parts.lArm.hp).toBe(300);
    expect(s.credits).toBe(cr0 - Math.ceil(200 * eco.mechRepairCrPerHp));
    // loadout swap 20 s
    cmd(s, { c: 'swapLoadout', mode: 'combat' } as SimCommand);
    expect(s.mech.loadout).toBe('work');
    runTicks(s, eco.loadoutSwapS - 1);
    expect(s.mech.loadout).toBe('work');
    runTicks(s, 2);
    expect(s.mech.loadout).toBe('combat');
    // night barn reload channels
    skip(s, DATA.time.dayLengthS - s.time.tInPhaseS + 5);
    expect(s.time.phase).toBe('night');
    s.mech.weapons.L.reserve = 0;
    atBarn(s);
    cmd(s, { c: 'barnReload' });
    expect(s.mech.weapons.L.reserve).toBe(0);
    runTicks(s, eco.barnMidnightReloadChannelS + 1);
    expect(s.mech.weapons.L.reserve).toBe(DATA.weapons.autocannon.reserve);
  });

  it('cattle: calf order matures in 3 weeks; mature sells for 500', () => {
    const s = newRun('cattle');
    const start = s.cattle.length;
    s.credits = 5000;
    // jump to freighter day and order a calf
    for (let d = 1; d <= 6; d++) skip(s, DATA.time.dayLengthS - s.time.tInPhaseS + nightLengthS(s.time.nightIndex + 1) + 1);
    s.mech.pos = { ...DATA.world.depot };
    cmd(s, { c: 'order', item: 'calf' });
    for (let d = 0; d < 7; d++) skip(s, DATA.time.dayLengthS - s.time.tInPhaseS + nightLengthS(s.time.nightIndex + 1) + 1);
    expect(s.cattle.length).toBe(start + 1);
    const calf = s.cattle[s.cattle.length - 1]!;
    expect(calf.ageWeeks).toBeLessThan(eco.cattleMatureWeeks);
    for (let w = 0; w < 3; w++) for (let d = 0; d < 7; d++) skip(s, DATA.time.dayLengthS - s.time.tInPhaseS + nightLengthS(s.time.nightIndex + 1) + 1);
    expect(calf.ageWeeks).toBeGreaterThanOrEqual(eco.cattleMatureWeeks);
    const cr = s.credits;
    s.mech.pos = { ...DATA.world.depot };
    cmd(s, { c: 'sellCattle', id: calf.id });
    expect(s.credits).toBe(cr + eco.cattleSellPrice);
  }, 30_000);
});
