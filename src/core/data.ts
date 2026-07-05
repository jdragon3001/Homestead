// Central tuning-data loader + structural schema validation (criterion 7).
// All gameplay numbers come from /data/*.json — never hardcode in sim code.
import timeJson from '../../data/time.json';
import mechsJson from '../../data/mechs.json';
import weaponsJson from '../../data/weapons.json';
import enemiesJson from '../../data/enemies.json';
import cropsJson from '../../data/crops.json';
import economyJson from '../../data/economy.json';
import spawnJson from '../../data/spawn_tables.json';
import turretsJson from '../../data/turrets.json';
import worldJson from '../../data/world.json';
import vfxJson from '../../data/vfx.json';
import alliesJson from '../../data/allies.json';
import metaTreeJson from '../../data/meta_tree.json';
import mechTreesJson from '../../data/mech_trees.json';

type FieldSpec = Record<string, 'number' | 'string' | 'boolean' | 'object' | 'array'>;

class SchemaError extends Error {}

function check(obj: unknown, spec: FieldSpec, ctx: string): void {
  if (typeof obj !== 'object' || obj === null) throw new SchemaError(`${ctx}: not an object`);
  const rec = obj as Record<string, unknown>;
  for (const [key, kind] of Object.entries(spec)) {
    const v = rec[key];
    if (v === undefined) throw new SchemaError(`${ctx}.${key}: missing`);
    const t = Array.isArray(v) ? 'array' : typeof v;
    if (t !== kind) throw new SchemaError(`${ctx}.${key}: expected ${kind}, got ${t}`);
    if (kind === 'number' && !Number.isFinite(v)) throw new SchemaError(`${ctx}.${key}: not finite`);
  }
}

function checkEach(map: Record<string, unknown>, spec: FieldSpec, ctx: string): void {
  for (const [id, entry] of Object.entries(map)) check(entry, spec, `${ctx}.${id}`);
}

export function validateAll(): void {
  check(timeJson, {
    dayLengthS: 'number', duskLengthS: 'number', nightBaseS: 'number', nightPerNightS: 'number',
    nightCapS: 'number', breachOpenJitterS: 'number', daysPerWeek: 'number', harvestDay: 'number',
    freighterDay: 'number', tickHz: 'number',
  }, 'time');
  checkEach(mechsJson, {
    name: 'string', legs: 'number', cabHp: 'number', armHp: 'number', legHp: 'number',
    walkSpeed: 'number', overdriveSpeed: 'number', crawlSpeed: 'number', heatMax: 'number',
    ejectSurvivalBase: 'number', overloadDamage: 'number', overloadRadiusM: 'number',
    turnRateRadS: 'number', radiusM: 'number',
  }, 'mechs');
  checkEach(weaponsJson, {
    name: 'string', slot: 'string', mag: 'number', reserve: 'number', fireRate: 'number',
    price: 'number', reloadS: 'number', heatPerShot: 'number', recoil: 'number',
    hitStopMs: 'number', knockback: 'number',
  }, 'weapons');
  checkEach(enemiesJson, {
    name: 'string', hp: 'number', speed: 'number', crawlSpeed: 'number', radiusM: 'number',
    bounty: 'number', xp: 'number', spawnCost: 'number', firstNight: 'number', legs: 'number',
    legHp: 'number', legsLostToCrawl: 'number', goalReevalS: 'number', corpsePersistS: 'number',
  }, 'enemies');
  checkEach(cropsJson, {
    name: 'string', growNights: 'number', saleValuePerPlot: 'number',
    aggroWeightMult: 'number', foodValueMult: 'number',
  }, 'crops');
  check(economyJson, {
    startingCreditsOptions: 'array', defaultStartingCredits: 'number', fieldPlotPrice: 'number',
    maxPlotsM1: 'number', plantHp: 'number', sprinklerPrice: 'number', sprinklerHp: 'number',
    calfPrice: 'number', cattleSellPrice: 'number', cattleSlaughterFood: 'number',
    foodPerPersonWeek: 'number', saleCrPerFood: 'number', ammoDronePrice: 'number',
    loadoutSwapS: 'number', bunkerDoorHp: 'number', pilotHp: 'number',
  }, 'economy');
  check(spawnJson, { budget: 'object', concurrentCap: 'number', surges: 'array', breachBands: 'array', composition: 'array' }, 'spawn');
  check((spawnJson as { budget: unknown }).budget, { base: 'number', linear: 'number', quad: 'number' }, 'spawn.budget');
  for (const band of spawnJson.breachBands) check(band, { fromNight: 'number', min: 'number', max: 'number' }, 'spawn.breachBands[]');
  for (const comp of spawnJson.composition) check(comp, { fromNight: 'number', weights: 'object' }, 'spawn.composition[]');
  for (const surge of spawnJson.surges) check(surge, { atFrac: 'number', rateMult: 'number' }, 'spawn.surges[]');
  checkEach(turretsJson, { name: 'string', price: 'number', hp: 'number', damage: 'number', fireRate: 'number', rangeM: 'number' }, 'turrets');
  check(worldJson, {
    sizeM: 'number', domeRadiusM: 'number', roadSpeedMult: 'number', depot: 'object',
    farms: 'object', playerFarm: 'object', breachNodes: 'array', goalWeights: 'object', camera: 'object',
  }, 'world');
  if (worldJson.breachNodes.length !== 6) throw new SchemaError('world.breachNodes: exactly 6 required');
  check(vfxJson, { gibCap: 'number', gibFreezeS: 'number', decalCap: 'number', goreSliderDefault: 'number' }, 'vfx');
  check(alliesJson, {
    assistRadiusM: 'number', engageStopM: 'number', retreatCabPct: 'number', stipendPerWeek: 'number',
    fireRangeM: 'number', weaponTiers: 'array', roster: 'array', familySize: 'number',
  }, 'allies');
  if (alliesJson.roster.length !== 3) throw new SchemaError('allies.roster: exactly 3 neighbor pilots (§10.1)');
}

validateAll();

{
  const ids = new Set<string>();
  for (const n of metaTreeJson.nodes) {
    if (ids.has(n.id)) throw new SchemaError(`meta_tree: duplicate node ${n.id}`);
    ids.add(n.id);
  }
  for (const n of metaTreeJson.nodes) {
    const req = (n as { requires?: string }).requires;
    if (req !== undefined && !ids.has(req)) throw new SchemaError(`meta_tree: ${n.id} requires unknown ${req}`);
    if (n.cost <= 0) throw new SchemaError(`meta_tree: ${n.id} cost must be positive`);
  }
  for (const ch of Object.keys(mechTreesJson)) {
    if (!(ch in mechsJson)) throw new SchemaError(`mech_trees: unknown chassis ${ch}`);
  }
}

export const DATA = {
  time: timeJson,
  mechs: mechsJson,
  weapons: weaponsJson,
  enemies: enemiesJson,
  crops: cropsJson,
  economy: economyJson,
  spawn: spawnJson,
  turrets: turretsJson,
  world: worldJson,
  vfx: vfxJson,
  allies: alliesJson,
  metaTree: metaTreeJson,
  mechTrees: mechTreesJson,
} as const;

export type MechDef = (typeof mechsJson)['workhorse'];
export type WeaponDef = (typeof weaponsJson)[keyof typeof weaponsJson];
export type EnemyDef = (typeof enemiesJson)[keyof typeof enemiesJson];
export type CropId = keyof typeof cropsJson;
export type WeaponId = keyof typeof weaponsJson;
export type EnemyId = keyof typeof enemiesJson;
