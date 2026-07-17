// All run state. Plain JSON-serializable data only (PRD §1.4): no classes, Maps, or object refs.
import type { RngState } from '../core/rng';
import { DATA, type WeaponId } from '../core/data';
import type { Vec2 } from './world';
import { resetStructureColliders } from './world';

export interface Knobs {
  startingCredits: number;
  breachBudgetMult: number; // 0.75 / 1 / 1.25
  aggressionMult: number;   // ±20% goal re-eval & aggro ranges
  metaUnlocked?: string[];  // global-tree snapshot (§12.2)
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
  bigOne?: boolean; // §6: MASSIVE SIGNATURE night
}

export interface PartState { hp: number; max: number }
export type MechPartId = 'cab' | 'lArm' | 'rArm' | 'lLeg' | 'rLeg' | 'lLeg2' | 'rLeg2';

export interface BackSlotState {
  id: string | null;   // ammo_cache | shield_pylon | repair_rig | floodlights
  cooldownT: number;
  activeT: number;     // shield bubble time remaining
  shieldHp: number;
  charges: number;     // repair rig
}

export interface WeaponSlotState {
  id: WeaponId | null;
  mag: number;
  reserve: number;
  reloadT: number;   // >0 while reloading
  cooldownT: number; // time until next shot allowed
  spinup: number;    // minigun barrel spin (0..spinupS)
  lockT: number;     // missile lock progress (0..lockS)
  lockTarget: number | null; // enemy id being locked
}

export type LoadoutMode = 'combat' | 'work';

export interface MechState {
  chassis: string;     // key into data/mechs.json
  pos: Vec2;
  yaw: number;
  aimPitch: number;    // aim elevation radians (render: arm/gun elevation)
  heat: number;
  ventT: number;       // >0 while venting (manual or forced)
  forcedVent: boolean;
  braced: boolean;     // §5.6 anchored stance
  bracePressed: boolean; // interact edge detect for brace toggling
  parts: Partial<Record<MechPartId, PartState>> & Record<'cab' | 'lArm' | 'rArm' | 'lLeg' | 'rLeg', PartState>;
  weapons: { L: WeaponSlotState; R: WeaponSlotState; S: WeaponSlotState };
  back: BackSlotState;
  loadout: LoadoutMode;
  loadoutSwapT: number; // >0 while swapping at barn
  swapTarget: LoadoutMode | null;
  reloadChannelT: number; // mid-night barn reload channel (§5)
  overdriving: boolean;
  destroyed: boolean;
  overloadT: number;   // klaxon countdown once triggered; 0 = idle
  staggerT: number;    // bruiser slam stagger (§6): brief control loss
  corrode: { part: MechPartId; t: number }[]; // CORRODE stacks (P3)
  vel: Vec2;           // smoothed velocity — a 40-ton walker ramps up and coasts down
  push?: Vec2;         // knockback impulse (m/s, exp-decays) — throws slide, never teleport
}

export interface PilotState {
  pos: Vec2;
  yaw: number;
  hp: number;
  weapon: WeaponSlotState;
  repairCharges: number;
  repairPool: number; // HP remaining in the active charge (200/charge)
  alive: boolean;
}

export interface PlayerState {
  mode: 'mech' | 'foot';
  dismountHoldS: number;
  mounting: boolean;
}

export type GoalType = 'cattle' | 'peopleOutside' | 'crops' | 'defenses' | 'bunkerDoor' | 'attackMech';

export interface EnemyState {
  id: number;
  kind: string; // EnemyId
  pos: Vec2;
  yaw: number;
  hp: number;
  legHp: number[];
  legsLost: number;
  crawling: boolean;
  sacHp: number;      // spitter only; 0 after detonation, -1 = n/a
  attackCd: number;
  vel?: Vec2;         // smoothed travel velocity (inertia; ??= guarded for old saves)
  burnT: number;      // flamer afterburn seconds remaining
  goal: { type: GoalType; targetId: number } | null; // targetId -1 = the mech/door
  reevalT: number;
  attached: boolean;  // skitter gnawing on the mech
  attachedPart: MechPartId | null;
  feedT: number;      // stationary feeding (cattle corpse, P5)
  fleeing: boolean;   // dawn cleanup (P4)
  dead: boolean;
  corpseT: number;    // seconds until corpse despawn once dead
  // --- M3 bestiary (§6)
  plateHp: number[];  // armor plates; index 0 = headplate
  chargeT: number;    // >0 while charging (bruiser/big one)
  chargeCd: number;
  chargeDir: { x: number; z: number } | null;
  mouthT: number;     // big one: mouth exposed (×4 crit)
  roarCd: number;
  buffT: number;      // shrieker scream speed buff
  screamCd: number;
  flying: boolean;
  carryId: number;    // -1 none; cattle id (or -3 pilot, npc id) being carried
  carryT: number;     // grab window countdown (§6: 3s to shoot it down)
  burrow: 'none' | 'under' | 'tremor' | 'surfaced';
  burrowT: number;    // state timer
  spawnCd: number;    // broodmother
  spawnedCount: number;
}

export interface Projectile {
  id: number;
  weapon: string;    // WeaponId or 'spitter_glob'
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  ttl: number;
  damage: number;
  fromEnemy: boolean;
  arm: 'L' | 'R' | 'S' | null;
  targetId?: number | null; // homing (missile rack)
  byAlly?: boolean; // neighbor-pilot fire: no player hit markers
}

export interface AcidPool { id: number; x: number; z: number; t: number }

export interface AmmoDrone { arriveT: number; crateX: number; crateZ: number; crateT: number; landed: boolean }

export interface Plant { ox: number; oz: number; hp: number; alive: boolean }

export interface FarmPlot {
  id: number;
  x: number; z: number; // corner origin
  crop: string | null;  // CropId
  stage: 'empty' | 'planted' | 'mature' | 'harvested';
  nightsGrown: number;
  plants: Plant[];
  watered: boolean;
}

export interface Sprinkler { id: number; x: number; z: number; hp: number; destroyed: boolean }

export interface CattleState {
  id: number;
  pos: Vec2;
  hp: number;
  ageWeeks: number;
  dead: boolean;
  corpseT: number; // feeding window after death
  fleeing: boolean;
}

export interface TurretState {
  id: number;
  kind: string;
  x: number; z: number;
  hp: number;
  destroyed: boolean; // wreck: repairable at 50% price
  revealed: boolean;  // hay-bale disguise dropped
  cooldownT: number;
}

// §13 destructible structures — barn/farmhouse/silo/waterTower. Take real HP damage
// from explosives, stray fire, and adjacent enemy attacks; collapse into rubble at 0.
export interface StructureState {
  id: number;
  kind: string;      // 'barn' | 'farmhouse' | 'silo' | 'waterTower'
  x: number; z: number;
  w: number; d: number;   // footprint for hit-testing
  hp: number; max: number;
  destroyed: boolean;
}

const STRUCTURE_HP: Record<string, number> = { barn: 700, farmhouse: 550, silo: 500, waterTower: 250 };

/** Visual envelope height per building (walls + roof peak). SHARED by the aim raycast
 *  (cameraRig: aim a wall, not the ground behind) and the bullet roof-cull (combat:
 *  a round in the footprint below this height chips the wall). Must match the cube
 *  shells in voxStructures so "crosshair on the building" always means "shot hits it". */
export const STRUCTURE_HEIGHT: Record<string, number> = { barn: 16, farmhouse: 10, silo: 16, waterTower: 9 };

/** Seed the player homestead's destructible buildings from world data. */
export function seedStructures(startId: number): { structures: StructureState[]; nextId: number } {
  resetStructureColliders(); // fresh world → all buildings block again
  const W = DATA.world;
  const farms = W.farms as unknown as Record<string, { x: number; z: number }>;
  const fb = W.farmBuildings as unknown as { name: string; dx: number; dz: number; w: number; d: number }[];
  let id = startId;
  const structures: StructureState[] = [];
  // every farm (player + all three neighbors) gets destructible barn/farmhouse/silo
  for (const fname of ['player', 'north', 'east', 'west']) {
    const f = farms[fname];
    if (!f) continue;
    for (const b of fb) {
      const max = STRUCTURE_HP[b.name] ?? 800;
      structures.push({ id: id++, kind: b.name, x: f.x + b.dx, z: f.z + b.dz, w: b.w, d: b.d, hp: max, max, destroyed: false });
    }
  }
  for (const b of W.depotColliders) {
    const max = STRUCTURE_HP[b.name] ?? 600;
    structures.push({ id: id++, kind: b.name, x: W.depot.x + b.dx, z: W.depot.z + b.dz, w: b.w, d: b.d, hp: max, max, destroyed: false });
  }
  return { structures, nextId: id };
}

export interface NpcState {
  id: number;
  name: string;
  role: 'spouse' | 'kid';
  pos: Vec2;
  hp: number;
  alive: boolean;
  inBunker: boolean;
  task: string; // day chore label
}

export interface AllyState {
  id: number;
  name: string;
  farm: string; // 'north' | 'east' | 'west'
  aggression: number; // 0..1 (§10.1)
  discipline: number; // 0..1
  mech: MechState;
  pilotAlive: boolean;
  order: { type: string; x?: number; z?: number } | null;
  weaponTier: number;   // stipend economy level (§10.2)
  fireCd: number;
  familySheltered: boolean;
  mechClaimed: boolean;
}

export interface RunStats {
  kills: Record<string, number>;
  creditsEarned: number;
  cropsShipped: number;
  peopleLost: string[];
  mechsLost: number;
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
  nextId: number;
  enemies: EnemyState[];
  projectiles: Projectile[];
  acidPools: AcidPool[];
  drone: AmmoDrone | null;
  overloadHoldS: number;
  backHeld: boolean; // edge detect for the back-slot key
  stats: RunStats;
  plots: FarmPlot[];
  sprinklers: Sprinkler[];
  cattle: CattleState[];
  turrets: TurretState[];
  structures: StructureState[];
  npcs: NpcState[];
  granary: Record<string, number>; // cropId → plots-worth of sale value pending
  meatFood: number;
  weakenedStacks: number;
  sensorTier: number;
  bunkerDoorHp: number;
  director: { spendCredit: number; spent: number; spawned: Record<string, number>; opened: string[]; lastBigOneNight?: number; bigOneSpawned?: boolean };
  dawnCleanupT: number;
  job: { type: 'plant' | 'harvest'; plotId: number; crop: string | null; t: number; total: number } | null;
  controlling: 'pilot' | 'spouse' | 'kid' | string; // 'ally:N' after the full §11.3 chain
  names: { pilot: string; spouse: string };
  takeoverT: number;
  siegeT: number;
  allies: AllyState[];
  shelteredCount: number;
  // --- G7 defense (§9)
  crewedTurretId: number | null;
  siloShells: number;
  siloDeployT: number;           // >0 while the shell is deploying
  siloTarget: { x: number; z: number } | null;
  repairDrone: { t: number } | null; // arrival countdown
  kidDrone: { active: boolean; hp: number; pos: Vec2; cd: number } | null;
  prerolledPlan: NightPlan | null;   // next-night plan, rolled early so T3/T4 can forecast it
  // --- G8 meta (§12)
  metaUnlocked: string[];  // global-tree node ids, snapshotted at newRun
  mechSkills: string[];    // in-run chassis minitree purchases (reset each run)
  buildingScars: number;   // cosmetic damage accumulator for barn/farmhouse (§13) // neighbor family members in the player bunker (§10.3 food headcount)
  ownedWeapons: string[];
  ownedChassis: string[];
  pendingOrders: string[]; // delivered next freighter (§10 "delayed gratification is sacred")
  freighterPresent: boolean;
}

export function weaponSlot(id: WeaponId | null, reserveMult = 1): WeaponSlotState {
  if (id === null) return { id: null, mag: 0, reserve: 0, reloadT: 0, cooldownT: 0, spinup: 0, lockT: 0, lockTarget: null };
  const def = DATA.weapons[id];
  return { id, mag: def.mag, reserve: Math.round(def.reserve * reserveMult), reloadT: 0, cooldownT: 0, spinup: 0, lockT: 0, lockTarget: null };
}

/** Chassis def for the current mech. */
export function mdef(mech: { chassis: string }): (typeof DATA.mechs)['workhorse'] {
  return (DATA.mechs as Record<string, (typeof DATA.mechs)['workhorse']>)[mech.chassis] ?? DATA.mechs.workhorse;
}

/** All leg part ids present on a mech. */
export function legParts(mech: MechState): MechPartId[] {
  return (['lLeg', 'rLeg', 'lLeg2', 'rLeg2'] as MechPartId[]).filter((k) => mech.parts[k] !== undefined);
}

/** Per-chassis collapse rule (§4.1): biped = any leg gone; Widow = both legs on one side. */
export function isCrawling(mech: MechState): boolean {
  const p = mech.parts;
  if (p.lLeg2 !== undefined && p.rLeg2 !== undefined) {
    return (p.lLeg.hp <= 0 && p.lLeg2.hp <= 0) || (p.rLeg.hp <= 0 && p.rLeg2.hp <= 0);
  }
  return p.lLeg.hp <= 0 || p.rLeg.hp <= 0;
}

// Each chassis's designed signature weapons (respecting shoulder mount-class gating).
// Applied by the barn "combat loadout" quick-equip, not forced on spawn.
export const SIGNATURE_LOADOUT: Record<string, { L: WeaponId; R: WeaponId | null; S: WeaponId | null }> = {
  workhorse: { L: 'laser', R: 'autocannon', S: 'missile_rack' },
  longstride: { L: 'arc_sword', R: 'minigun', S: 'grenade_pod' },
  widow: { L: 'rocket_pod', R: 'flak_cannon', S: 'mortar' },
  jackknife: { L: 'plasma_caster', R: 'beam_cannon', S: 'tesla_coil' },
};

// Weapons welded to a chassis: spawned equipped and NOT removable (they define the mech).
// The Jackknife glass cannon's whole identity is the huge right-arm beam cannon.
export const FIXED_WEAPON: Record<string, { slot: 'L' | 'R' | 'S'; id: WeaponId }> = {
  jackknife: { slot: 'R', id: 'beam_cannon' },
};

export function createMech(pos: Vec2, chassis = 'workhorse'): MechState {
  const def = (DATA.mechs as Record<string, (typeof DATA.mechs)['workhorse']>)[chassis] ?? DATA.mechs.workhorse;
  const parts: MechState['parts'] = {
    cab: { hp: def.cabHp, max: def.cabHp },
    lArm: { hp: def.armHp, max: def.armHp },
    rArm: { hp: def.armHp, max: def.armHp },
    lLeg: { hp: def.legHp, max: def.legHp },
    rLeg: { hp: def.legHp, max: def.legHp },
  };
  if (def.legs === 4) {
    parts.lLeg2 = { hp: def.legHp, max: def.legHp };
    parts.rLeg2 = { hp: def.legHp, max: def.legHp };
  }
  const weapons = {
    L: weaponSlot('autocannon', def.ammoReserveMult),
    R: weaponSlot(null),
    S: weaponSlot(null),
  };
  const fixed = FIXED_WEAPON[chassis]; // welded signature weapon (e.g. Jackknife's beam cannon)
  if (fixed) weapons[fixed.slot] = weaponSlot(fixed.id, def.ammoReserveMult);
  return {
    chassis,
    pos: { ...pos },
    yaw: 0,
    aimPitch: 0,
    heat: 0,
    ventT: 0,
    forcedVent: false,
    braced: false,
    bracePressed: false,
    parts,
    weapons,
    back: { id: null, cooldownT: 0, activeT: 0, shieldHp: 0, charges: 0 },
    loadout: 'work',
    loadoutSwapT: 0,
    swapTarget: null,
    reloadChannelT: 0,
    overdriving: false,
    destroyed: false,
    overloadT: 0,
    staggerT: 0,
    corrode: [],
    vel: { x: 0, z: 0 },
  };
}

export function makePlot(id: number, x: number, z: number, crop: string | null): FarmPlot {
  const eco = DATA.economy;
  const n = eco.plantsPerPlotSide;
  const spacing = eco.plotSizeM / n;
  const plants: Plant[] = [];
  if (crop !== null) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        plants.push({ ox: (i + 0.5) * spacing, oz: (j + 0.5) * spacing, hp: eco.plantHp, alive: true });
      }
    }
  }
  return { id, x, z, crop, stage: crop ? 'planted' : 'empty', nightsGrown: 0, plants, watered: true };
}

export function createRun(seed: string, knobs: Knobs, rng: RngState, startCredits: number): GameState {
  const barn = DATA.world.playerFarm.barn;
  const pf = DATA.world.playerFarm;
  const f0 = pf.fieldOrigins[0]!;
  const f1 = pf.fieldOrigins[1]!;
  let nextId = 1;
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
    mech: createMech({ x: barn.x + 16, z: barn.z + 12 }),
    pilot: {
      pos: { x: barn.x + 16, z: barn.z + 12 },
      yaw: 0,
      hp: DATA.economy.pilotHp,
      weapon: weaponSlot('pilot_shotgun'),
      repairCharges: DATA.economy.repairCharges,
      repairPool: 0,
      alive: true,
    },
    enemies: [],
    projectiles: [],
    acidPools: [],
    drone: null,
    overloadHoldS: 0,
    backHeld: false,
    stats: { kills: {}, creditsEarned: 0, cropsShipped: 0, peopleLost: [], mechsLost: 0 },
    // §11.2 start state: 2 plots (1 pre-planted Dome Wheat), 2 sprinklers, 3 cattle, T1, no turrets
    plots: [makePlot(nextId++, f0.x, f0.z, 'dome_wheat'), makePlot(nextId++, f1.x, f1.z, null)],
    sprinklers: [
      { id: nextId++, x: f0.x + 15, z: f0.z + 15, hp: DATA.economy.sprinklerHp, destroyed: false },
      { id: nextId++, x: f1.x + 15, z: f1.z + 15, hp: DATA.economy.sprinklerHp, destroyed: false },
    ],
    cattle: Array.from({ length: 3 }, () => ({
      id: nextId++,
      pos: { x: pf.paddock.x + (nextId % 3) * 6 - 6, z: pf.paddock.z + (nextId % 2) * 5 },
      hp: DATA.economy.cattleHp,
      ageWeeks: 3, // start mature
      dead: false,
      corpseT: 0,
      fleeing: false,
    })),
    turrets: [],
    structures: (() => { const r = seedStructures(nextId); nextId = r.nextId; return r.structures; })(),
    npcs: [
      { id: nextId++, name: 'Rosa', role: 'spouse', pos: { x: pf.farmhouse.x + 4, z: pf.farmhouse.z - 3 }, hp: 100, alive: true, inBunker: false, task: 'suite' },
      { id: nextId++, name: 'June', role: 'kid', pos: { x: pf.farmhouse.x - 5, z: pf.farmhouse.z + 2 }, hp: 60, alive: true, inBunker: false, task: 'chores' },
      { id: nextId++, name: 'Cole', role: 'kid', pos: { x: pf.farmhouse.x + 8, z: pf.farmhouse.z + 5 }, hp: 60, alive: true, inBunker: false, task: 'chores' },
    ],
    granary: {},
    meatFood: 0,
    weakenedStacks: 0,
    sensorTier: 1,
    bunkerDoorHp: DATA.economy.bunkerDoorHp,
    director: { spendCredit: 0, spent: 0, spawned: {}, opened: [] },
    dawnCleanupT: 0,
    job: null,
    controlling: 'pilot',
    names: { pilot: 'Wes', spouse: 'Rosa' },
    takeoverT: 0,
    siegeT: 0,
    allies: [],
    shelteredCount: 0,
    crewedTurretId: null,
    siloShells: 0,
    siloDeployT: 0,
    siloTarget: null,
    repairDrone: null,
    kidDrone: null,
    prerolledPlan: null,
    metaUnlocked: [],
    mechSkills: [],
    buildingScars: 0,
    ownedWeapons: ['autocannon', 'laser', 'arc_sword', 'rocket_pod', 'flak_cannon', 'plasma_caster', 'beam_cannon', 'tesla_coil', 'minigun', 'missile_rack', 'grenade_pod', 'mortar'],
    ownedChassis: ['workhorse'],
    pendingOrders: [],
    freighterPresent: true, // day-1 landing: starter shopping before the first night
    nextId,
  };
}

export function createEnemy(id: number, kind: string, x: number, z: number, def: { hp: number; legs: number; legHp: number; sacHp?: number; plates?: number; plateHp?: number; flying?: boolean }): EnemyState {
  return {
    id,
    kind,
    pos: { x, z },
    yaw: 0,
    hp: def.hp,
    legHp: Array.from({ length: def.legs }, () => def.legHp),
    legsLost: 0,
    crawling: false,
    sacHp: def.sacHp ?? -1,
    attackCd: 0,
    vel: { x: 0, z: 0 },
    burnT: 0,
    goal: null,
    reevalT: 0,
    attached: false,
    attachedPart: null,
    feedT: 0,
    fleeing: false,
    dead: false,
    corpseT: 0,
    plateHp: Array.from({ length: def.plates ?? 0 }, () => def.plateHp ?? 0),
    chargeT: 0,
    chargeCd: 0,
    chargeDir: null,
    mouthT: 0,
    roarCd: 0,
    buffT: 0,
    screamCd: 0,
    flying: def.flying === true,
    carryId: -1,
    carryT: 0,
    burrow: kind === 'burrower' ? 'under' : 'none',
    burrowT: 0,
    spawnCd: 0,
    spawnedCount: 0,
  };
}
