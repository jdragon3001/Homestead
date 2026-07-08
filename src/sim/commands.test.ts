import { describe, it, expect } from 'vitest';
import { barnPoints } from './commands';
import { DATA } from '../core/data';

describe('barn service points', () => {
  it('exposes every farm barn, not just the player barn', () => {
    const pts = barnPoints();
    // player + three neighbors
    expect(pts.length).toBe(Object.keys(DATA.world.farms).length);
    expect(pts.length).toBeGreaterThanOrEqual(4);
    // the player barn is one of them
    const pb = DATA.world.playerFarm.barn;
    expect(pts.some((b) => Math.hypot(b.x - pb.x, b.z - pb.z) < 1)).toBe(true);
    // …and at least one neighbor barn is far from it (so neighbors really are serviced)
    expect(pts.some((b) => Math.hypot(b.x - pb.x, b.z - pb.z) > 100)).toBe(true);
  });
});
