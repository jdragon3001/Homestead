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

// Static building colliders (AABBs) from data — same footprints the render blockout uses.
interface Box { minX: number; maxX: number; minZ: number; maxZ: number }
const staticBoxes: Box[] = (() => {
  const boxes: Box[] = [];
  for (const f of Object.values(W.farms)) {
    for (const b of W.farmBuildings) {
      boxes.push({
        minX: f.x + b.dx - b.w / 2, maxX: f.x + b.dx + b.w / 2,
        minZ: f.z + b.dz - b.d / 2, maxZ: f.z + b.dz + b.d / 2,
      });
    }
  }
  for (const b of W.depotColliders) {
    boxes.push({
      minX: W.depot.x + b.dx - b.w / 2, maxX: W.depot.x + b.dx + b.w / 2,
      minZ: W.depot.z + b.dz - b.d / 2, maxZ: W.depot.z + b.dz + b.d / 2,
    });
  }
  return boxes;
})();

// A wrecked building stops blocking movement — walk through its rubble.
const boxDead: boolean[] = staticBoxes.map(() => false);
export function resetStructureColliders(): void { boxDead.fill(false); }
export function killStructureCollider(x: number, z: number): void {
  for (let i = 0; i < staticBoxes.length; i++) {
    const b = staticBoxes[i]!;
    if (Math.abs((b.minX + b.maxX) / 2 - x) < 2 && Math.abs((b.minZ + b.maxZ) / 2 - z) < 2) boxDead[i] = true;
  }
}

// Scatter colliders (tree trunks, rocks): the render layer owns placement and
// registers each blocking prop here, so entities stop clipping through them.
// Sim-only runs (tests) simply have none registered — behavior unchanged.
interface PropCol { x: number; z: number; r: number; dead: boolean }
const propCols: PropCol[] = [];
export function registerPropCollider(x: number, z: number, r: number): number {
  propCols.push({ x, z, r, dead: false });
  return propCols.length - 1;
}
export function killPropCollider(idx: number): void {
  const c = propCols[idx];
  if (c) c.dead = true;
}
export function resetPropColliders(): void { propCols.length = 0; }

/** Push a circle out of building AABBs (cheapest-axis resolution). Wrecked buildings don't block. */
export function resolveStatics(p: Vec2, radius: number): void {
  for (const c of propCols) {
    if (c.dead) continue;
    const dx = p.x - c.x, dz = p.z - c.z;
    const rr = c.r + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2);
    if (d < 0.001) { p.x = c.x + rr; continue; } // dead-center: deterministic +x pushout
    p.x = c.x + (dx / d) * rr;
    p.z = c.z + (dz / d) * rr;
  }
  for (let i = 0; i < staticBoxes.length; i++) {
    if (boxDead[i]) continue;
    const b = staticBoxes[i]!;
    if (p.x <= b.minX - radius || p.x >= b.maxX + radius || p.z <= b.minZ - radius || p.z >= b.maxZ + radius) continue;
    const pushLeft = p.x - (b.minX - radius);
    const pushRight = (b.maxX + radius) - p.x;
    const pushUp = p.z - (b.minZ - radius);
    const pushDown = (b.maxZ + radius) - p.z;
    const min = Math.min(pushLeft, pushRight, pushUp, pushDown);
    if (min === pushLeft) p.x = b.minX - radius;
    else if (min === pushRight) p.x = b.maxX + radius;
    else if (min === pushUp) p.z = b.minZ - radius;
    else p.z = b.maxZ + radius;
  }
}

/** Anchor points (§2.2/§5.6): heavy posts + scarecrow per farm. */
export function anchors(): Vec2[] {
  const out: Vec2[] = [];
  for (const f of Object.values(W.farms)) {
    for (const [dx, dz] of W.anchorOffsets) out.push({ x: f.x + (dx as number), z: f.z + (dz as number) });
  }
  return out;
}

export function nearAnchor(p: Vec2): boolean {
  return anchors().some((a) => Math.hypot(p.x - a.x, p.z - a.z) < W.anchorRadiusM);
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

/** §13 cosmetic damage: blasts near the homestead scar the barn/farmhouse render state. */
export function scarBuildings(state: { buildingScars: number }, x: number, z: number): void {
  const pf = DATA.world.playerFarm;
  for (const b of [pf.barn, pf.farmhouse]) {
    if (Math.hypot(b.x - x, b.z - z) < 26) {
      state.buildingScars += 1;
      return;
    }
  }
}
