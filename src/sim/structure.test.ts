import { describe, it, expect } from 'vitest';
import { seedStructures, STRUCTURE_HEIGHT } from './state';
import { damageStructure, damageStructuresInRadius } from './combat';
import type { GameState } from './state';
import type { SimEvent } from './events';

describe('destructible structures', () => {
  it('seeds the homestead buildings with full HP', () => {
    const { structures, nextId } = seedStructures(100);
    const kinds = structures.map((s) => s.kind);
    expect(kinds).toContain('barn');
    expect(kinds).toContain('farmhouse');
    expect(kinds).toContain('silo');
    expect(nextId).toBe(100 + structures.length);
    for (const s of structures) {
      expect(s.hp).toBe(s.max);
      expect(s.destroyed).toBe(false);
      expect(s.w).toBeGreaterThan(0);
    }
  });

  it('collapses a structure at 0 hp and emits events', () => {
    const { structures } = seedStructures(1);
    const barn = structures.find((s) => s.kind === 'barn')!;
    const state = { structures } as unknown as GameState;
    const events: SimEvent[] = [];
    damageStructure(state, barn, barn.max - 10, events);
    expect(barn.destroyed).toBe(false);
    expect(events.some((e) => e.type === 'structureHit')).toBe(true);
    damageStructure(state, barn, 50, events);
    expect(barn.destroyed).toBe(true);
    expect(barn.hp).toBe(0);
    expect(events.some((e) => e.type === 'structureDestroyed')).toBe(true);
    // a destroyed structure absorbs no further damage / re-emits nothing
    const before = events.length;
    damageStructure(state, barn, 100, events);
    expect(events.length).toBe(before);
  });

  it('building envelope clears the visible roofs (aim/roof-cull regression)', () => {
    // A round in the footprint below STRUCTURE_HEIGHT chips the wall; the aim raycast uses
    // the same table. The old 11/7/15 values were shorter than the cube shells, so shots at
    // the upper wall/roof fell through to the ground behind. Guard against regressing them.
    expect(STRUCTURE_HEIGHT.barn).toBeGreaterThanOrEqual(15);
    expect(STRUCTURE_HEIGHT.farmhouse).toBeGreaterThanOrEqual(9);
    expect(STRUCTURE_HEIGHT.silo).toBeGreaterThanOrEqual(16);
  });

  it('applies radial splash with distance falloff', () => {
    const { structures } = seedStructures(1);
    const barn = structures.find((s) => s.kind === 'barn')!;
    const state = { structures } as unknown as GameState;
    // blast dead-centre on the barn: full amount at the footprint (d≈0)
    damageStructuresInRadius(state, barn.x, barn.z, 20, 500, [] as SimEvent[]);
    expect(barn.max - barn.hp).toBeGreaterThan(0);
    // far outside every footprint: no damage
    const silo = structures.find((s) => s.kind === 'silo')!;
    const hpBefore = silo.hp;
    damageStructuresInRadius(state, silo.x + 9999, silo.z + 9999, 20, 500, [] as SimEvent[]);
    expect(silo.hp).toBe(hpBefore);
  });
});
