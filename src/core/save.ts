// Persistence: IndexedDB wrapper + pure snapshot helpers.
// Slots: 'dawn-a'/'dawn-b' rotating, 'dusk' (night-restart point, §11.5), 'latest' pointer.
import type { GameState } from '../sim/state';

export interface KV {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export function serializeState(state: GameState): string {
  return JSON.stringify(state);
}

export function deserializeState(json: string): GameState {
  const s = JSON.parse(json) as GameState;
  if (typeof s.version !== 'number' || typeof s.seed !== 'string' || !Array.isArray(s.rng)) {
    throw new Error('save corrupt: missing core fields');
  }
  // migrate pre-M2 saves: new fields get safe defaults
  s.mech.chassis ??= 'workhorse';
  s.mech.braced ??= false;
  s.mech.bracePressed ??= false;
  s.mech.back ??= { id: null, cooldownT: 0, activeT: 0, shieldHp: 0, charges: 0 };
  s.mech.staggerT ??= 0;
  s.crewedTurretId ??= null;
  s.siloShells ??= 0;
  s.siloDeployT ??= 0;
  s.siloTarget ??= null;
  s.repairDrone ??= null;
  s.kidDrone ??= null;
  s.prerolledPlan ??= null;
  s.metaUnlocked ??= [];
  s.mechSkills ??= [];
  s.buildingScars ??= 0;
  for (const e of s.enemies) { e.plateHp ??= []; e.burrow ??= 'none'; e.flying ??= false; e.carryId ??= -1; }
  s.backHeld ??= false;
  s.ownedChassis ??= ['workhorse'];
  s.allies ??= [];
  s.shelteredCount ??= 0;
  for (const slot of [s.mech.weapons.L, s.mech.weapons.R, s.mech.weapons.S, s.pilot.weapon]) {
    slot.lockT ??= 0;
    slot.lockTarget ??= null;
  }
  return s;
}

const DB_NAME = 'homestead';
const STORE = 'saves';

export class IdbKV implements KV {
  private dbP: Promise<IDBDatabase>;
  constructor(factory: IDBFactory = indexedDB) {
    this.dbP = new Promise((resolve, reject) => {
      const req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  private async tx(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    const db = await this.dbP;
    return db.transaction(STORE, mode).objectStore(STORE);
  }
  private static wrap<T>(req: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async get(key: string): Promise<string | undefined> {
    const v = await IdbKV.wrap((await this.tx('readonly')).get(key));
    return v === undefined ? undefined : String(v);
  }
  async set(key: string, value: string): Promise<void> {
    await IdbKV.wrap((await this.tx('readwrite')).put(value, key));
  }
  async del(key: string): Promise<void> {
    await IdbKV.wrap((await this.tx('readwrite')).delete(key));
  }
  async keys(): Promise<string[]> {
    const ks = await IdbKV.wrap((await this.tx('readonly')).getAllKeys());
    return ks.map(String);
  }
}

export class SaveManager {
  private dawnFlip = false;
  constructor(private kv: KV, private profile = 'p1') {}
  private k(slot: string): string { return `${this.profile}:${slot}`; }

  async saveDawn(state: GameState): Promise<void> {
    this.dawnFlip = !this.dawnFlip;
    const slot = this.dawnFlip ? 'dawn-a' : 'dawn-b';
    await this.kv.set(this.k(slot), serializeState(state));
    await this.kv.set(this.k('latest'), slot);
  }
  async saveDusk(state: GameState): Promise<void> {
    await this.kv.set(this.k('dusk'), serializeState(state));
    await this.kv.set(this.k('latest'), 'dusk');
  }
  /** Continuous autosave: exact live snapshot so a mid-run quit resumes where you stopped. */
  async saveLive(state: GameState): Promise<void> {
    await this.kv.set(this.k('live'), serializeState(state));
    await this.kv.set(this.k('latest'), 'live');
  }
  /** Drop the live slot (e.g. on game over) so a dead run isn't offered as a resume. */
  async clearLive(): Promise<void> {
    await this.kv.del(this.k('live'));
  }
  async load(slot: string): Promise<GameState | undefined> {
    const json = await this.kv.get(this.k(slot));
    return json === undefined ? undefined : deserializeState(json);
  }
  /** Resume exactly where the player left off (latest write: live autosave, else dusk/dawn). */
  async loadResume(): Promise<GameState | undefined> {
    const latest = await this.kv.get(this.k('latest'));
    if (latest === undefined) return undefined;
    return this.load(latest);
  }
  async saveMeta(xpBank: number, unlocked?: string[]): Promise<void> {
    const prev = await this.loadMeta();
    await this.kv.set(this.k('meta'), JSON.stringify({ xpBank, unlocked: unlocked ?? prev.unlocked }));
  }
  async loadMeta(): Promise<{ xpBank: number; unlocked: string[] }> {
    const json = await this.kv.get(this.k('meta'));
    if (json === undefined) return { xpBank: 0, unlocked: [] };
    const m = JSON.parse(json) as { xpBank: number; unlocked?: string[] };
    return { xpBank: m.xpBank, unlocked: m.unlocked ?? [] };
  }
}
