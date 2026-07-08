import { describe, it, expect } from 'vitest';
import { rayBoxMidChord } from './rayBox';

// A round flies from the muzzle toward the aim point; does its path cross the building footprint?
function muzzleLineCrossesFootprint(mux: number, muz: number, px: number, pz: number, cx: number, cz: number, w: number, d: number): boolean {
  for (let s = 0; s <= 40; s++) {
    const f = s / 40;
    const x = mux + (px - mux) * f, z = muz + (pz - muz) * f;
    if (Math.abs(x - cx) < w / 2 && Math.abs(z - cz) < d / 2) return true;
  }
  return false;
}

describe('rayBoxMidChord aim-assist', () => {
  it('returns an interior point so a parallax-offset muzzle still strikes a narrow building', () => {
    // narrow silo (7.5×7.5, h16) at (-15,310); mech muzzle at (-15,325); camera offset right+up+back.
    const cx = -15, cz = 310, w = 7.5, d = 7.5, hy = 16;
    const mux = -15, muz = 325;
    const cam = { x: mux + 1.8, y: 8, z: muz + 6 }; // over-shoulder parallax
    const aim = { x: -15, y: 6, z: 310 };
    let dx = aim.x - cam.x, dy = aim.y - cam.y, dz = aim.z - cam.z;
    const L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L;
    const t = rayBoxMidChord(cam.x, cam.y, cam.z, dx, dy, dz, cx, cz, w, d, hy);
    expect(t).not.toBeNull();
    const px = cam.x + dx * t!, pz = cam.z + dz * t!;
    // the aim point must be inside the footprint (not on the near face) …
    expect(Math.abs(px - cx)).toBeLessThan(w / 2);
    expect(Math.abs(pz - cz)).toBeLessThan(d / 2);
    // … so the muzzle→point line actually traverses the building.
    expect(muzzleLineCrossesFootprint(mux, muz, px, pz, cx, cz, w, d)).toBe(true);
  });

  it('misses cleanly when the ray does not pass through the box', () => {
    // aim well to the side of the silo
    const t = rayBoxMidChord(0, 8, 340, 0, 0, -1, -15, 310, 7.5, 7.5, 16);
    expect(t).toBeNull();
  });
});
