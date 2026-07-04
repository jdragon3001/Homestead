import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { newRun, simulate, TICK_DT } from '../src/sim/sim';
import { emptyInput } from '../src/sim/input';
import { hashState } from '../src/core/hash';
import { serializeState, deserializeState, IdbKV, SaveManager } from '../src/core/save';
import { DATA } from '../src/core/data';

describe('save/load integrity', () => {
  it('serialize → deserialize roundtrip preserves the exact state hash', () => {
    const s = newRun('save-test');
    for (let t = 0; t < 5000; t++) simulate(s, emptyInput());
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
  });

  it('a restored run continues identically to the original', () => {
    const a = newRun('save-cont');
    for (let t = 0; t < 3000; t++) simulate(a, emptyInput());
    const b = deserializeState(serializeState(a));
    for (let t = 0; t < 3000; t++) {
      simulate(a, emptyInput());
      simulate(b, emptyInput());
    }
    expect(hashState(b)).toBe(hashState(a));
  });

  it('IndexedDB roundtrip via SaveManager (dawn + dusk + resume rule)', async () => {
    const kv = new IdbKV(indexedDB);
    const mgr = new SaveManager(kv);
    const s = newRun('save-idb');
    // run to dusk (plan rolled), dusk-save
    const dusk = Math.round((DATA.time.dayLengthS - DATA.time.duskLengthS + 1) / TICK_DT);
    for (let t = 0; t < dusk; t++) simulate(s, emptyInput());
    expect(s.nightPlan).not.toBeNull();
    await mgr.saveDusk(s);
    const duskHash = hashState(s);
    // keep playing into night, then "quit" → resume must return the dusk snapshot (criterion 6)
    for (let t = 0; t < 60 * 200; t++) simulate(s, emptyInput());
    expect(s.time.phase).toBe('night');
    const resumed = await mgr.loadResume();
    expect(resumed).toBeDefined();
    expect(hashState(resumed!)).toBe(duskHash);
    expect(resumed!.nightPlan).toEqual(s.nightPlan); // identical forecast
  });

  it('rejects corrupt saves', () => {
    expect(() => deserializeState('{"nope":1}')).toThrow();
  });
});
