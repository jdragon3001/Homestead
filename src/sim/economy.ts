// Freighter loop (§7.6, §14), food & WEAKENED, orders arrive next week.
import { DATA } from '../core/data';
import type { GameState } from './state';
import type { SimEvent } from './events';
import { metaMod, itemUnlocked } from './meta';

const eco = DATA.economy;

export interface CatalogItem { id: string; label: string; price: number }

/** M1 freighter catalog (§12.2 first-run set + farm goods). */
export function catalogAll(): CatalogItem[] {
  return [
    { id: 'scatter_cannon', label: 'Scatter Cannon', price: DATA.weapons.scatter_cannon.price },
    { id: 'flamer', label: 'Flamer', price: DATA.weapons.flamer.price },
    { id: 'grenade_pod', label: 'Grenade Pod', price: DATA.weapons.grenade_pod.price },
    { id: 'minigun', label: 'Minigun', price: DATA.weapons.minigun.price },
    { id: 'ripper_saw', label: 'Ripper Saw', price: DATA.weapons.ripper_saw.price },
    { id: 'missile_rack', label: 'Missile Rack', price: DATA.weapons.missile_rack.price },
    { id: 'mortar', label: 'Mortar Tube (heavy shoulder)', price: DATA.weapons.mortar.price },
    { id: 'railgun', label: 'Railgun (Jackknife only)', price: DATA.weapons.railgun.price },
    { id: 'ammo_cache', label: 'Ammo Cache (back)', price: DATA.weapons.ammo_cache.price },
    { id: 'shield_pylon', label: 'Shield Pylon (back)', price: DATA.weapons.shield_pylon.price },
    { id: 'repair_rig', label: 'Repair Rig (back)', price: DATA.weapons.repair_rig.price },
    { id: 'floodlights', label: 'Floodlights (back)', price: DATA.weapons.floodlights.price },
    { id: 'chassis_longstride', label: 'Longstride chassis', price: DATA.mechs.longstride.price },
    { id: 'chassis_widow', label: 'Widow chassis', price: DATA.mechs.widow.price },
    { id: 'chassis_jackknife', label: 'Jackknife chassis', price: DATA.mechs.jackknife.price },
    { id: 'calf', label: 'Calf', price: eco.calfPrice },
    { id: 'seed_quickroot', label: 'Quickroot seed (1 plot)', price: eco.seedPrices.quickroot },
    { id: 'seed_dome_wheat', label: 'Dome Wheat seed (1 plot)', price: eco.seedPrices.dome_wheat },
    { id: 'seed_sugarleaf', label: 'Sugarleaf seed (1 plot)', price: eco.seedPrices.sugarleaf },
    { id: 'sensor_t2', label: 'Sensor suite T2', price: eco.sensorTierPrices['2'] },
    { id: 'sensor_t3', label: 'Sensor suite T3 (70% forecast)', price: eco.sensorTierPrices['3'] },
    { id: 'sensor_t4', label: 'Sensor suite T4 (90% + tunnel marks)', price: eco.sensorTierPrices['4'] },
  ];
}

export function peopleCount(state: GameState): number {
  return (state.pilot.alive ? 1 : 0) + state.npcs.filter((n) => n.alive).length + state.shelteredCount;
}

/** Freighter day dawn: deliver last week's orders, deduct food BEFORE sale (§7.6). */
export function freighterArrive(state: GameState, events: SimEvent[]): void {
  state.freighterPresent = true;
  events.push({ type: 'freighterLanded' });

  // deliveries
  for (const itemId of state.pendingOrders) {
    if (itemId === 'calf') {
      const pf = DATA.world.playerFarm;
      state.cattle.push({ id: state.nextId++, pos: { x: pf.paddock.x, z: pf.paddock.z }, hp: eco.cattleHp, ageWeeks: 0, dead: false, corpseT: 0, fleeing: false });
    } else if (itemId.startsWith('sensor_t')) {
      state.sensorTier = Math.max(state.sensorTier, Number(itemId.slice('sensor_t'.length)));
    } else if (itemId.startsWith('seed_')) {
      // seeds are consumed by the plant command; track as owned "seed credits"
      state.granary[`__${itemId}`] = (state.granary[`__${itemId}`] ?? 0) + 1;
    } else if (itemId.startsWith('chassis_')) {
      const chassis = itemId.slice('chassis_'.length);
      if (!state.ownedChassis.includes(chassis)) state.ownedChassis.push(chassis);
    } else {
      if (!state.ownedWeapons.includes(itemId)) state.ownedWeapons.push(itemId);
    }
    events.push({ type: 'delivered', item: itemId });
  }
  state.pendingOrders = [];

  // cattle age weekly on freighter day
  for (const c of state.cattle) if (!c.dead) c.ageWeeks += 1;

  // food upkeep before sale
  let need = peopleCount(state) * eco.foodPerPersonWeek;
  const meatUsed = Math.min(state.meatFood, need);
  state.meatFood -= meatUsed;
  need -= meatUsed;
  if (need > 0) {
    // convert granary sale value to food, cheapest crop first, Dome Wheat ×1.5 efficiency
    const crops = Object.keys(state.granary).filter((k) => !k.startsWith('__')).sort(
      (a, b) => (state.granary[a] ?? 0) - (state.granary[b] ?? 0),
    );
    for (const crop of crops) {
      if (need <= 0) break;
      const def = DATA.crops[crop as keyof typeof DATA.crops];
      const crPerFood = eco.saleCrPerFood / ((def?.foodValueMult ?? 1) * metaMod(state, 'foodMult', 1));
      const foodAvailable = Math.floor((state.granary[crop] ?? 0) / crPerFood);
      const use = Math.min(foodAvailable, need);
      state.granary[crop] = Math.round((state.granary[crop] ?? 0) - use * crPerFood);
      need -= use;
    }
  }
  if (need > 0) {
    state.weakenedStacks += 1;
    events.push({ type: 'weakened', stacks: state.weakenedStacks, shortBy: need });
  } else if (state.weakenedStacks > 0) {
    state.weakenedStacks -= 1;
    events.push({ type: 'weakenedRecover', stacks: state.weakenedStacks });
  }
}

export function freighterSell(state: GameState, events: SimEvent[]): void {
  if (!state.freighterPresent) return;
  let total = 0;
  for (const [crop, value] of Object.entries(state.granary)) {
    if (crop.startsWith('__')) continue;
    total += value;
    state.granary[crop] = 0;
  }
  state.credits += total;
  state.stats.creditsEarned += total;
  state.stats.cropsShipped += total;
  events.push({ type: 'freighterSold', total });
}

export function freighterDepart(state: GameState, events: SimEvent[]): void {
  if (state.freighterPresent) {
    state.freighterPresent = false;
    events.push({ type: 'freighterLeft' });
  }
}

/** Catalog filtered by ARSENAL unlocks (§12.2). */
export function catalog(state?: GameState): ReturnType<typeof catalogAll> {
  const all = catalogAll();
  if (!state) return all;
  return all.filter((it) => itemUnlocked(state, it.id));
}
