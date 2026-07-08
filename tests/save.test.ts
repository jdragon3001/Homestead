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

  it('live autosave mid-night resumes to the exact spot, not the dusk restart', async () => {
    const kv = new IdbKV(indexedDB);
    const mgr = new SaveManager(kv, 'live-test');
    const s = newRun('save-idb');
    // run to dusk (plan rolled), dusk-save
    const dusk = Math.round((DATA.time.dayLengthS - DATA.time.duskLengthS + 1) / TICK_DT);
    for (let t = 0; t < dusk; t++) simulate(s, emptyInput());
    await mgr.saveDusk(s);
    const duskHash = hashState(s);
    // play into the night, autosave, then "quit" → resume must return THIS night moment
    for (let t = 0; t < 60 * 200; t++) simulate(s, emptyInput());
    expect(s.time.phase).toBe('night');
    await mgr.saveLive(s);
    const nightHash = hashState(s);
    const resumed = await mgr.loadResume();
    expect(resumed).toBeDefined();
    expect(hashState(resumed!)).toBe(nightHash);
    expect(hashState(resumed!)).not.toBe(duskHash);
    // game over drops the live slot so a dead run isn't offered back
    await mgr.clearLive();
    expect(await mgr.loadResume()).toBeUndefined();
  });

  it('rejects corrupt saves', () => {
    expect(() => deserializeState('{"nope":1}')).toThrow();
  });
});
