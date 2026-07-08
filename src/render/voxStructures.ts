// Destructible cube-shell buildings. Each structure is an InstancedMesh grid of ~1m voxel cubes.
// Hits kill cubes in a radius (real holes) and shed a few as Rapier debris; collapse dumps the rest.
// Matched to sim structures by footprint position (no id plumbing needed).
import * as THREE from 'three';
import { toon } from './toon';
import { terrainHeight } from './terrain';
import { DATA } from '../core/data';
import type { GibSystem } from './gibs';

interface Cube { x: number; y: number; z: number; alive: boolean }
interface CubeStruct {
  kind: string; cx: number; cz: number; w: number; d: number; baseY: number;
  mesh: THREE.InstancedMesh; cubes: Cube[]; size: number; collapsed: boolean; revealed: boolean;
}

const COLOR: Record<string, number> = { barn: 0xa83a30, farmhouse: 0xd8c8a4, silo: 0xc2c8ce, waterTower: 0x9aa3ab };
const HEIGHT: Record<string, number> = { barn: 10, farmhouse: 6, silo: 14, waterTower: 8 };
const CS = 1.0; // cube edge (meters)

export class CubeStructures {
  private structs: CubeStruct[] = [];
  private built = false;
  private dummy = new THREE.Object3D();
  /** hideIntact: hide the pretty worldView structure meshes in a footprint when its cube shell reveals. */
  constructor(private scene: THREE.Scene, private gibs: GibSystem, private hideIntact: (cx: number, cz: number, w: number, d: number) => void) {}

  /** Player barn shell visibility (bay showroom hides it). */
  setBarnHidden(hidden: boolean): void {
    for (const s of this.structs) if (s.kind === 'barn' && s.revealed && !s.collapsed) s.mesh.visible = !hidden;
  }

  /** Has the player's own barn cube-swapped? (bay must then stop re-showing its intact shell). */
  playerBarnRevealed(): boolean {
    const b = DATA.world.playerFarm.barn;
    return this.structs.some((s) => s.kind === 'barn' && s.revealed && Math.abs(s.cx - b.x) < 2 && Math.abs(s.cz - b.z) < 2);
  }

  /** Build shells for every sim structure (once). Call each frame; no-op after first build. */
  ensure(structures: { kind: string; x: number; z: number; w: number; d: number }[]): void {
    if (this.built || structures.length === 0) return;
    this.built = true;
    for (const s of structures) this.add(s.kind, s.x, s.z, s.w, s.d);
    for (const s of this.structs) this.reveal(s); // cube shells ARE the buildings from the start — hide the old pretty meshes
  }

  private add(kind: string, cx: number, cz: number, w: number, d: number): void {
    const h = HEIGHT[kind] ?? 8;
    const baseY = terrainHeight(cx, cz);
    const cubes = layout(kind, w, d, h);
    if (cubes.length === 0) return;
    const geo = new THREE.BoxGeometry(CS, CS, CS);
    const mesh = new THREE.InstancedMesh(geo, toon(COLOR[kind] ?? 0x999999), cubes.length);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData['camCollider'] = true;
    const col = new THREE.Color();
    for (let i = 0; i < cubes.length; i++) {
      const c = cubes[i]!;
      this.dummy.position.set(cx + c.x, baseY + c.y, cz + c.z);
      this.dummy.rotation.set(0, 0, 0); this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
      col.setHex(COLOR[kind] ?? 0x999999).offsetHSL(0, 0, (Math.random() - 0.5) * 0.09);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.visible = false; // hidden until the pretty structure takes its first hit, then we swap
    this.scene.add(mesh);
    this.structs.push({ kind, cx, cz, w, d, baseY, mesh, cubes, size: CS, collapsed: false, revealed: false });
  }

  /** Swap the pretty intact structure for its cube shell on first damage. */
  private reveal(s: CubeStruct): void {
    if (s.revealed) return;
    s.revealed = true;
    s.mesh.visible = true;
    this.hideIntact(s.cx, s.cz, s.w, s.d);
  }

  /** Carve cubes out of the wall at a world impact point + shed a few as falling debris. */
  damageAt(wx: number, wy: number, wz: number, radius: number): void {
    const s = this.find(wx, wz);
    if (!s || s.collapsed) return;
    this.reveal(s);
    const lx = wx - s.cx, ly = wy - s.baseY, lz = wz - s.cz;
    const r2 = radius * radius;
    let shed = 0;
    for (let i = 0; i < s.cubes.length; i++) {
      const c = s.cubes[i]!;
      if (!c.alive) continue;
      const dx = c.x - lx, dy = c.y - ly, dz = c.z - lz;
      if (dx * dx + dy * dy + dz * dz > r2) continue;
      c.alive = false;
      this.hideCube(s, i);
      if (shed < 4) { this.gibs.shedCube(s.cx + c.x, s.baseY + c.y, s.cz + c.z, s.size, COLOR[s.kind] ?? 0x999999); shed++; }
    }
  }

  /** Collapse: shed a cap of remaining cubes as debris, hide the shell. */
  collapseAt(wx: number, wz: number): void {
    const s = this.find(wx, wz);
    if (!s || s.collapsed) return;
    this.reveal(s);
    s.collapsed = true;
    let n = 0;
    for (const c of s.cubes) {
      if (c.alive && n < 46) { this.gibs.shedCube(s.cx + c.x, s.baseY + c.y, s.cz + c.z, s.size, COLOR[s.kind] ?? 0x999999); n++; }
      c.alive = false;
    }
    this.scene.remove(s.mesh);
  }

  private hideCube(s: CubeStruct, i: number): void {
    this.dummy.position.set(0, -9999, 0); this.dummy.scale.setScalar(0.0001); this.dummy.rotation.set(0, 0, 0);
    this.dummy.updateMatrix();
    s.mesh.setMatrixAt(i, this.dummy.matrix);
    s.mesh.instanceMatrix.needsUpdate = true;
  }

  private find(wx: number, wz: number): CubeStruct | undefined {
    return this.structs.find((s) => !s.collapsed && Math.abs(wx - s.cx) <= s.w / 2 + 1.2 && Math.abs(wz - s.cz) <= s.d / 2 + 1.2);
  }
}

/** Local cube centers for a structure kind (x,z centered on 0; y from 0 upward). */
function layout(kind: string, w: number, d: number, h: number): Cube[] {
  const cubes: Cube[] = [];
  const push = (x: number, y: number, z: number): void => { cubes.push({ x, y, z, alive: true }); };
  if (kind === 'silo' || kind === 'waterTower') {
    const R = Math.max(1, w / 2 - CS / 2);
    const nA = Math.max(10, Math.round((2 * Math.PI * R) / CS));
    for (let y = 0; y <= h; y += CS) for (let a = 0; a < nA; a++) { const t = (a / nA) * Math.PI * 2; push(Math.cos(t) * R, y, Math.sin(t) * R); }
    // domed cap (shrinking rings)
    for (let ring = 1; ring <= 3; ring++) {
      const rr = R * (1 - ring / 4), y = h + ring * CS * 0.7;
      const na = Math.max(6, Math.round((2 * Math.PI * rr) / CS));
      for (let a = 0; a < na; a++) { const t = (a / na) * Math.PI * 2; push(Math.cos(t) * rr, y, Math.sin(t) * rr); }
    }
    push(0, h + 3 * CS * 0.7, 0);
    return cubes;
  }
  // box building: hollow perimeter walls + gable roof (+ mech door gap on the barn front)
  const hw = w / 2 - CS / 2, hd = d / 2 - CS / 2;
  for (let y = 0; y <= h; y += CS) {
    for (let x = -hw; x <= hw; x += CS) {
      const doorGap = kind === 'barn' && Math.abs(x) < 3.2 && y < h * 0.72; // open doorway on +z
      if (!doorGap) push(x, y, hd);
      push(x, y, -hd);
    }
    for (let z = -hd + CS; z <= hd - CS; z += CS) { push(-hw, y, z); push(hw, y, z); }
  }
  const slope = 0.72;
  for (let x = -hw; x <= hw; x += CS) {
    const ry = h + (hw - Math.abs(x)) * slope; // gable peaks along x=0, ridge runs in z
    for (let z = -hd; z <= hd; z += CS) push(x, ry, z);
  }
  return cubes;
}
