// Player economy/farm/barn commands — all serializable (§1.4), validated here.
import { DATA } from '../core/data';
import type { GameState, LoadoutMode } from './state';
import { weaponSlot, mdef, createMech, FIXED_WEAPON } from './state';
import type { SimCommand } from './input';
import type { SimEvent } from './events';
import { soundAlarm } from './people';
import { metaMod, itemUnlocked, chassisTree } from './meta';
import { catalog } from './economy';

const eco = DATA.economy;
const W = DATA.world;

/** Every farm's barn (player + neighbors) — any of them services the mech (repair/reload/equip/swap). */
export function barnPoints(): { x: number; z: number }[] {
  const farms = W.farms as unknown as Record<string, { x: number; z: number }>;
  const barn = (W.farmBuildings as unknown as { name: string; dx: number; dz: number }[]).find((b) => b.name === 'barn')!;
  return Object.values(farms).map((f) => ({ x: f.x + barn.dx, z: f.z + barn.dz }));
}

function nearBarn(state: GameState): boolean {
  const p = state.player.mode === 'mech' ? state.mech.pos : state.pilot.pos;
  return barnPoints().some((b) => Math.hypot(p.x - b.x, p.z - b.z) < 30);
}

function nearDepot(state: GameState): boolean {
  const p = state.player.mode === 'mech' ? state.mech.pos : state.pilot.pos;
  return Math.hypot(p.x - W.depot.x, p.z - W.depot.z) < 30;
}

function fail(events: SimEvent[], why: string): void {
  events.push({ type: 'cmdFail', why });
}

/** Which mech slots a weapon can legally mount on this chassis (physical rules only, ignores ownership). */
export function mountableSlots(weaponId: string, chassis: { shoulderClass: string; exotic?: boolean }): ('L' | 'R' | 'S' | 'B')[] {
  const def = (DATA.weapons as Record<string, { slot: string; mountClass?: string }>)[weaponId];
  if (!def) return [];
  if (def.slot === 'back') return ['B'];
  if (def.slot === 'arm') return ['L', 'R'];
  if (def.slot === 'shoulder') {
    if (def.mountClass === 'exotic') return chassis.exotic ? ['S'] : [];
    const order = ['light', 'medium', 'heavy'];
    if (def.mountClass && order.indexOf(def.mountClass) > order.indexOf(chassis.shoulderClass)) return [];
    return ['S'];
  }
  return []; // sidearm / non-mech
}

export function handleCommand(state: GameState, cmd: SimCommand, events: SimEvent[]): boolean {
  switch (cmd.c) {
    case 'plant': {
      const { plotId, crop } = cmd as unknown as { plotId: number; crop: string };
      const plot = state.plots.find((p) => p.id === plotId);
      const seedKey = `__seed_${crop}`;
      if (!plot || (plot.stage !== 'empty' && plot.stage !== 'harvested')) return fail(events, 'plot not empty'), true;
      if (state.time.phase !== 'day') return fail(events, 'plant by day'), true;
      if ((state.granary[seedKey] ?? 0) < 1) return fail(events, `no ${crop} seed — order from the freighter`), true;
      state.granary[seedKey] = (state.granary[seedKey] ?? 0) - 1;
      state.job = { type: 'plant', plotId, crop, t: 0, total: eco.planterPassSPerPlot };
      events.push({ type: 'jobStart', job: 'plant', plotId });
      return true;
    }
    case 'harvest': {
      const { plotId } = cmd as unknown as { plotId: number };
      const plot = state.plots.find((p) => p.id === plotId);
      if (!plot || plot.stage !== 'mature') return fail(events, 'nothing mature here'), true;
      if (state.time.phase !== 'day') return fail(events, 'harvest by day'), true;
      state.job = { type: 'harvest', plotId, crop: plot.crop, t: 0, total: eco.combinePassSPerPlot };
      events.push({ type: 'jobStart', job: 'harvest', plotId });
      return true;
    }
    case 'buyPlot': {
      if (state.plots.length >= eco.maxPlotsM1) return fail(events, 'max plots (M1: 4)'), true;
      if (state.credits < eco.fieldPlotPrice) return fail(events, 'not enough credits'), true;
      const origin = W.playerFarm.fieldOrigins[state.plots.length];
      if (!origin) return fail(events, 'no land'), true;
      state.credits -= eco.fieldPlotPrice;
      state.plots.push({ id: state.nextId++, x: origin.x, z: origin.z, crop: null, stage: 'empty', nightsGrown: 0, plants: [], watered: false });
      events.push({ type: 'plotBought', count: state.plots.length });
      return true;
    }
    case 'buySprinkler': {
      const { x, z } = cmd as unknown as { x: number; z: number };
      if (state.credits < eco.sprinklerPrice) return fail(events, 'not enough credits'), true;
      state.credits -= eco.sprinklerPrice;
      state.sprinklers.push({ id: state.nextId++, x, z, hp: eco.sprinklerHp * metaMod(state, 'sprinklerHpMult', 1), destroyed: false });
      events.push({ type: 'sprinklerPlaced', x, z });
      return true;
    }
    case 'placeTurret': {
      const { x, z, kind = 'haybale_nest' } = cmd as unknown as { x: number; z: number; kind?: string };
      const def = DATA.turrets[kind as keyof typeof DATA.turrets];
      if (!def) return fail(events, 'unknown turret'), true;
      if (!itemUnlocked(state, kind)) return fail(events, 'not in the catalog yet (meta tree)'), true;
      const night = state.time.phase === 'night';
      const price = Math.round(def.price * (night ? eco.turretNightPriceMult : 1) * metaMod(state, 'turretPriceMult', 1));
      if (state.credits < price) return fail(events, 'not enough credits'), true;
      state.credits -= price;
      const snap = def.gridSnapM;
      state.turrets.push({
        id: state.nextId++,
        kind,
        x: Math.round(x / snap) * snap,
        z: Math.round(z / snap) * snap,
        hp: def.hp,
        destroyed: false,
        revealed: false,
        cooldownT: night ? eco.turretNightDeliveryS : eco.turretBuildS, // build/delivery delay before first shot
      });
      events.push({ type: 'turretPlaced', x, z, night });
      return true;
    }
    case 'repairTurret': {
      const { id } = cmd as unknown as { id: number };
      const t = state.turrets.find((t) => t.id === id);
      if (!t || !t.destroyed) return fail(events, 'no wreck'), true;
      const def = DATA.turrets[t.kind as keyof typeof DATA.turrets];
      const price = Math.round(def.price * eco.turretRepairPriceShare);
      if (state.credits < price) return fail(events, 'not enough credits'), true;
      state.credits -= price;
      t.destroyed = false;
      t.hp = def.hp;
      t.revealed = false;
      events.push({ type: 'turretRepaired', id });
      return true;
    }
    case 'barnRepair': {
      if (!nearBarn(state)) return fail(events, 'not at the barn'), true;
      if (state.mech.destroyed) return fail(events, 'mech is gone for this run'), true;
      let missing = 0;
      for (const p of Object.values(state.mech.parts)) missing += p.max - p.hp;
      const cost = Math.ceil(missing * eco.mechRepairCrPerHp);
      if (cost === 0) return fail(events, 'no damage'), true;
      if (state.credits < cost) return fail(events, 'not enough credits'), true;
      state.credits -= cost;
      for (const p of Object.values(state.mech.parts)) p.hp = p.max;
      state.mech.corrode = [];
      events.push({ type: 'mechRepaired', cost });
      return true;
    }
    case 'barnReload': {
      if (!nearBarn(state)) return fail(events, 'not at the barn'), true;
      if (state.time.phase === 'day') {
        reloadAll(state);
        events.push({ type: 'barnReloaded', instant: true });
      } else {
        state.mech.reloadChannelT = eco.barnMidnightReloadChannelS;
        events.push({ type: 'barnReloadStart' });
      }
      return true;
    }
    case 'swapLoadout': {
      const { mode } = cmd as unknown as { mode: LoadoutMode };
      if (!nearBarn(state)) return fail(events, 'not at the barn'), true;
      if (state.mech.loadout === mode || state.mech.loadoutSwapT > 0) return true;
      state.mech.loadoutSwapT = eco.loadoutSwapS;
      state.mech.swapTarget = mode;
      events.push({ type: 'loadoutSwapStart', mode, seconds: eco.loadoutSwapS });
      return true;
    }
    case 'equip': {
      const { slot, weapon } = cmd as unknown as { slot: 'L' | 'R' | 'S' | 'B'; weapon: string | null };
      if (!nearBarn(state)) return fail(events, 'not at the barn'), true;
      const welded = FIXED_WEAPON[state.mech.chassis];
      if (welded && slot === welded.slot) return fail(events, `${mdef(state.mech).name}'s ${DATA.weapons[welded.id as keyof typeof DATA.weapons].name} is welded on`), true;
      if (weapon !== null && !state.ownedWeapons.includes(weapon)) return fail(events, 'not owned'), true;
      const wdef = weapon !== null ? (DATA.weapons as Record<string, { slot: string; mountClass?: string; charges?: number }>)[weapon] : null;
      if (slot === 'B') {
        if (wdef && wdef.slot !== 'back') return fail(events, 'wrong slot'), true;
        state.mech.back = { id: weapon, cooldownT: 0, activeT: 0, shieldHp: 0, charges: wdef?.charges ?? 0 };
        events.push({ type: 'equipped', slot, weapon });
        return true;
      }
      if (wdef && ((wdef.slot === 'shoulder') !== (slot === 'S'))) return fail(events, 'wrong slot'), true;
      if (wdef && wdef.slot === 'back') return fail(events, 'wrong slot'), true;
      // shoulder mount class gate (§4/§5): light < medium < heavy; exotic needs an exotic chassis
      if (wdef && slot === 'S' && wdef.mountClass !== undefined) {
        const chassis = mdef(state.mech);
        if (wdef.mountClass === 'exotic') {
          if (!chassis.exotic) return fail(events, `${chassis.name} can't mount exotics`), true;
        } else {
          const order = ['light', 'medium', 'heavy'];
          if (order.indexOf(wdef.mountClass) > order.indexOf(chassis.shoulderClass)) {
            return fail(events, `${chassis.name} shoulder is ${chassis.shoulderClass}-class`), true;
          }
        }
      }
      state.mech.weapons[slot] = weaponSlot(weapon as never, mdef(state.mech).ammoReserveMult);
      events.push({ type: 'equipped', slot, weapon });
      return true;
    }
    case 'adminEquip': {
      // admin/dev free-equip: bypasses ownership + barn-proximity, keeps physical slot rules
      const { slot, weapon } = cmd as unknown as { slot: 'L' | 'R' | 'S' | 'B'; weapon: string | null };
      const wdef = weapon !== null ? (DATA.weapons as Record<string, { charges?: number }>)[weapon] : null;
      if (slot === 'B') {
        state.mech.back = { id: weapon, cooldownT: 0, activeT: 0, shieldHp: 0, charges: wdef?.charges ?? 0 };
      } else {
        state.mech.weapons[slot] = weaponSlot(weapon as never, mdef(state.mech).ammoReserveMult);
      }
      if (weapon !== null && !state.ownedWeapons.includes(weapon)) state.ownedWeapons.push(weapon);
      events.push({ type: 'equipped', slot, weapon });
      return true;
    }
    case 'swapChassis': {
      const { chassis } = cmd as unknown as { chassis: string };
      if (!nearBarn(state)) return fail(events, 'not at the barn'), true;
      if (state.time.phase !== 'day') return fail(events, 'chassis work is a daylight job'), true;
      if (!state.ownedChassis.includes(chassis)) return fail(events, 'not owned'), true;
      if (state.mech.chassis === chassis) return true;
      if (state.mech.destroyed) return fail(events, 'nothing left to rebuild on'), true;
      const pos = { ...state.mech.pos };
      state.mech = createMech(pos, chassis);
      events.push({ type: 'chassisSwapped', chassis });
      return true;
    }
    case 'buyMechSkill': {
      const { id } = cmd as unknown as { id: string };
      const node = chassisTree(state.mech.chassis).find((n) => n.id === id);
      if (!node) return fail(events, 'not on this chassis tree'), true;
      if (state.mechSkills.includes(id)) return fail(events, 'already installed'), true;
      if (state.credits < node.cost) return fail(events, 'not enough credits'), true;
      state.credits -= node.cost;
      state.mechSkills.push(id);
      // HP-mult nodes apply immediately to part maxima (§12.3)
      const hpKey = node.effect === 'armHpMult' ? ['lArm', 'rArm']
        : node.effect === 'legHpMult' ? ['lLeg', 'rLeg', 'lLeg2', 'rLeg2']
        : node.effect === 'cabHpMult' ? ['cab'] : null;
      if (hpKey) {
        for (const k of hpKey) {
          const p = state.mech.parts[k as keyof typeof state.mech.parts];
          if (p) { p.max = Math.round(p.max * node.value); p.hp = Math.round(p.hp * node.value); }
        }
      }
      events.push({ type: 'mechSkillBought', id, name: node.name });
      return true;
    }
    case 'alarm': {
      soundAlarm(state, events);
      return true;
    }
    case 'siloFire': {
      const { x, z } = cmd as unknown as { x: number; z: number };
      if (state.siloShells < 1) return fail(events, 'silo empty (1 shell per night)'), true;
      if (state.siloDeployT > 0 || state.siloTarget) return fail(events, 'silo already deploying'), true;
      state.siloShells -= 1;
      state.siloDeployT = eco.siloDeployS;
      state.siloTarget = { x, z };
      events.push({ type: 'siloDeploy', x, z, seconds: eco.siloDeployS });
      return true;
    }
    case 'callRepairDrone': {
      if (!itemUnlocked(state, 'repair_drone')) return fail(events, 'repair drone not unlocked (meta tree)'), true;
      if (state.repairDrone) return fail(events, 'drone already inbound'), true;
      if (state.credits < eco.repairDronePrice) return fail(events, 'not enough credits'), true;
      state.credits -= eco.repairDronePrice;
      state.repairDrone = { t: eco.repairDroneArriveS };
      events.push({ type: 'repairDroneCalled', seconds: eco.repairDroneArriveS });
      return true;
    }
    case 'kidDrone': {
      if (!state.npcs.some((n) => n.role === 'kid' && n.alive)) return fail(events, 'no kid to fly it'), true;
      if (state.kidDrone?.active) { state.kidDrone.active = false; events.push({ type: 'kidDroneRecalled' }); return true; }
      const rebuild = state.kidDrone !== null && state.kidDrone.hp <= 0;
      if (rebuild) {
        if (state.credits < eco.kidDroneRebuildPrice) return fail(events, 'not enough credits to rebuild'), true;
        state.credits -= eco.kidDroneRebuildPrice;
      }
      state.kidDrone = { active: true, hp: eco.kidDroneHp, pos: { x: W.playerFarm.barn.x, z: W.playerFarm.barn.z }, cd: 0 };
      events.push({ type: 'kidDroneUp' });
      return true;
    }
    case 'crewTurret': {
      const { id } = cmd as unknown as { id: number };
      state.crewedTurretId = state.crewedTurretId === id ? null : id; // toggle; one at a time (§9.1)
      events.push({ type: 'turretCrewed', id: state.crewedTurretId });
      return true;
    }
    case 'order': {
      const { item } = cmd as unknown as { item: string };
      if (!state.freighterPresent || !nearDepot(state)) return fail(events, 'freighter not here'), true;
      const entry = catalog(state).find((e) => e.id === item); // single source, ARSENAL-gated (§12.2)
      if (!entry) return fail(events, 'not in catalog'), true;
      if (state.credits < entry.price) return fail(events, 'not enough credits'), true;
      state.credits -= entry.price;
      state.pendingOrders.push(item);
      events.push({ type: 'ordered', item, price: entry.price });
      return true;
    }
    case 'sellAll':
      if (!state.freighterPresent || !nearDepot(state)) return fail(events, 'freighter not here'), true;
      return false; // handled by economy (needs events order) — see sim.ts
    case 'sellCattle': {
      const { id } = cmd as unknown as { id: number };
      if (!state.freighterPresent || !nearDepot(state)) return fail(events, 'freighter not here'), true;
      const c = state.cattle.find((c) => c.id === id && !c.dead);
      if (!c || c.ageWeeks < eco.cattleMatureWeeks) return fail(events, 'not a mature head'), true;
      state.cattle = state.cattle.filter((x) => x.id !== id);
      state.credits += eco.cattleSellPrice;
      state.stats.creditsEarned += eco.cattleSellPrice;
      events.push({ type: 'cattleSold', id });
      return true;
    }
    case 'repairDoor': {
      if (state.time.phase !== 'day') return fail(events, 'repair the door by day'), true;
      const missing = eco.bunkerDoorHp - state.bunkerDoorHp;
      if (missing <= 0) return fail(events, 'door is fine'), true;
      const afford = Math.min(missing, Math.floor(state.credits / eco.bunkerDoorRepairCrPerHp));
      if (afford <= 0) return fail(events, 'not enough credits'), true;
      state.credits -= afford * eco.bunkerDoorRepairCrPerHp;
      state.bunkerDoorHp += afford;
      events.push({ type: 'doorRepaired', hp: state.bunkerDoorHp });
      return true;
    }
    case 'setNames': {
      const { pilot, spouse } = cmd as unknown as { pilot?: string; spouse?: string };
      if (pilot) state.names.pilot = pilot.slice(0, 16);
      if (spouse) {
        state.names.spouse = spouse.slice(0, 16);
        const sp = state.npcs.find((n) => n.role === 'spouse');
        if (sp) sp.name = state.names.spouse;
      }
      return true;
    }
    case 'slaughter': {
      const { id } = cmd as unknown as { id: number };
      const c = state.cattle.find((c) => c.id === id && !c.dead);
      if (!c || c.ageWeeks < eco.cattleMatureWeeks) return fail(events, 'not a mature head'), true;
      state.cattle = state.cattle.filter((x) => x.id !== id);
      state.meatFood += eco.cattleSlaughterFood;
      events.push({ type: 'slaughtered', id, food: state.meatFood });
      return true;
    }
    default:
      return false;
  }
}

export function reloadAll(state: GameState): void {
  const cacheMult = state.mech.back.id === 'ammo_cache'
    ? ((DATA.weapons as Record<string, { reserveMult?: number }>)['ammo_cache']?.reserveMult ?? 1.5)
    : 1;
  const mult = mdef(state.mech).ammoReserveMult * cacheMult;
  for (const slot of Object.values(state.mech.weapons)) {
    if (slot.id !== null) {
      const def = DATA.weapons[slot.id];
      slot.mag = def.mag;
      slot.reserve = Math.round(def.reserve * mult);
      slot.reloadT = 0;
    }
  }
  const pw = state.pilot.weapon;
  if (pw.id !== null) {
    pw.mag = DATA.weapons[pw.id].mag;
    pw.reserve = DATA.weapons[pw.id].reserve;
  }
  state.pilot.repairCharges = eco.repairCharges;
}
