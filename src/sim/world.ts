// Static world queries (roads, bounds). Geometry from data/world.json.
import { DATA } from '../core/data';

export interface Vec2 { x: number; z: number }

const W = DATA.world;

interface Seg { ax: number; az: number; bx: number; bz: number }
const roadSegs: Seg[] = Object.values(W.farms).map((f) => ({
  ax: W.depot.x, az: W.depot.z, bx: f.x, bz: f.z,
}));

export function distToSeg(px: number, pz: number, s: Seg): number {
  const dx = s.bx - s.ax, dz = s.bz - s.az;
  const len2 = dx * dx + dz * dz;
  let t = len2 === 0 ? 0 : ((px - s.ax) * dx + (pz - s.az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = s.ax + t * dx, cz = s.az + t * dz;
  return Math.hypot(px - cx, pz - cz);
}

export function isOnRoad(x: number, z: number): boolean {
  for (const s of roadSegs) if (distToSeg(x, z, s) <= W.roadHalfWidthM) return true;
  return false;
}

export function roads(): Seg[] {
  return roadSegs;
}

/** Clamp position inside the dome. */
export function clampToDome(p: Vec2): void {
  const r = Math.hypot(p.x, p.z);
  const max = W.domeRadiusM - 2;
  if (r > max) {
    const f = max / r;
    p.x *= f;
    p.z *= f;
  }
}
