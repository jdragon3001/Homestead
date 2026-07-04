// All run state. Plain JSON-serializable data only (PRD §1.4): no classes, Maps, or object refs.
import type { RngState } from '../core/rng';
import { DATA, type WeaponId } from '../core/data';
import type { Vec2 } from './world';

export interface Knobs {
  startingCredits: number;
  breachBudgetMult: number; // 0.75 / 1 / 1.25
  aggressionMult: number;   // ±20% goal re-eval & aggro ranges
}

export type Phase = 'day' | 'night';

export interface TimeState {
  phase: Phase;
  dayOfWeek: number;   // 1..7
  week: number;        // 1..
  nightIndex: number;  // N of the current/most recent night; 0 before first night
  nightsSurvived: number; // dawns reached — the score
  tInPhaseS: number;
  duskPlanRolled: boolean;
}

export interface BreachPlan {
  nodeId: string;
  openAtS: number; // offset from night start (±jitter)
}

export interface NightPlan {
  night: number;
  budget: number;
  breaches: BreachPlan[];
  composition: Record<string, number>;
}

export interface PartState { hp: number; max: number }
export type MechPartId = 'cab' | 'lArm' | 'rArm' | 'lLeg' | 'rLeg';

export interface WeaponSlotState {
  id: WeaponId | null;
  mag: number;
  reserve: number;
  reloadT: number;   // >0 while reloading
  cooldownT: number; // time until next shot allowed
  spinup: number;    // reserved (minigun is M2)
}

export type LoadoutMode = 'combat' | 'work';

export interface MechState {
  pos: Vec2;
  yaw: number;
  heat: number;
  ventT: number;       // >0 while venting (manual or forced)
  forcedVent: boolean;
  parts: Record<MechPartId, PartState>;
  weapons: { L: WeaponSlotState; R: WeaponSlotState; S: WeaponSlotState };
  loadout: LoadoutMode;
  loadoutSwapT: number; // >0 while swapping at barn
  destroyed: boolean;
  overloadT: number;   // klaxon countdown once triggered; 0 = idle
  corrode: { part: MechPartId; t: number }[]; // CORRODE stacks (P3)
}

export interface PilotState {
  pos: Vec2;
  yaw: number;
  hp: number;
  weapon: WeaponSlotState;
  repairCharges: number;
  alive: boolean;
}

export interface PlayerState {
  mode: 'mech' | 'foot';
  dismountHoldS: number;
  mounting: boolean;
}

export interface GameState {
  version: number;
  seed: string;
  tick: number;
  rng: RngState;
  knobs: Knobs;
  time: TimeState;
  credits: number;
  xpBank: number; // meta XP awarded + banked (spend UI stubbed, §16.2)
  nightPlan: NightPlan | null;
  alarm: boolean;
  gameOver: boolean;
  player: PlayerState;
  mech: MechState;
  pilot: PilotState;
}

export function weaponSlot(id: WeaponId | null, reserveMult = 1): WeaponSlotState {
  if (id === null) return { id: null, mag: 0, reserve: 0, reloadT: 0, cooldownT: 0, spinup: 0 };
  const def = DATA.weapons[id];
  return { id, mag: def.mag, reserve: Math.round(def.reserve * reserveMult), reloadT: 0, cooldownT: 0, spinup: 0 };
}

export function createMech(pos: Vec2): MechState {
  const def = DATA.mechs.workhorse;
  return {
    pos: { ...pos },
    yaw: 0,
    heat: 0,
    ventT: 0,
    forcedVent: false,
    parts: {
      cab: { hp: def.cabHp, max: def.cabHp },
      lArm: { hp: def.armHp, max: def.armHp },
      rArm: { hp: def.armHp, max: def.armHp },
      lLeg: { hp: def.legHp, max: def.legHp },
      rLeg: { hp: def.legHp, max: def.legHp },
    },
    weapons: {
      L: weaponSlot('autocannon', def.ammoReserveMult),
      R: weaponSlot(null),
      S: weaponSlot(null),
    },
    loadout: 'work',
    loadoutSwapT: 0,
    destroyed: false,
    overloadT: 0,
    corrode: [],
  };
}

export function createRun(seed: string, knobs: Knobs, rng: RngState, startCredits: number): GameState {
  const barn = DATA.world.playerFarm.barn;
  return {
    version: 1,
    seed,
    tick: 0,
    rng,
    knobs,
    time: {
      phase: 'day',
      dayOfWeek: 1,
      week: 1,
      nightIndex: 0,
      nightsSurvived: 0,
      tInPhaseS: 0,
      duskPlanRolled: false,
    },
    credits: startCredits,
    xpBank: 0,
    nightPlan: null,
    alarm: false,
    gameOver: false,
    player: { mode: 'mech', dismountHoldS: 0, mounting: false },
    mech: createMech({ x: barn.x + 22, z: barn.z + 14 }),
    pilot: {
      pos: { x: barn.x + 22, z: barn.z + 14 },
      yaw: 0,
      hp: DATA.economy.pilotHp,
      weapon: weaponSlot('pilot_shotgun'),
      repairCharges: DATA.economy.repairCharges,
      alive: true,
    },
  };
}
