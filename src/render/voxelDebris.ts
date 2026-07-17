// Pooled instanced voxel debris: single InstancedMesh, hand-rolled ballistics
// (gravity + terrain bounce), settle-freeze, shrink-fade despawn. This is the
// "voxels explode apart" layer — hundreds of individual cubes per hit for the
// cost of one draw call. Bigger persistent chunks stay in GibSystem (Rapier).
import * as THREE from 'three';
import { toonRamp } from './toon';
import { terrainHeight } from './terrain';
import { voxCells } from './voxel';

const CAP = 3072;
const GRAV = -22;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

class VoxelDebrisPool {
  mesh: InstancedMeshT;
  // SoA state
  private px = new Float32Array(CAP); private py = new Float32Array(CAP); private pz = new Float32Array(CAP);
  private vx = new Float32Array(CAP); private vy = new Float32Array(CAP); private vz = new Float32Array(CAP);
  private ax = new Float32Array(CAP); private ay = new Float32Array(CAP); private az = new Float32Array(CAP); // spin
  private rx = new Float32Array(CAP); private ry = new Float32Array(CAP); private rz = new Float32Array(CAP);
  private size = new Float32Array(CAP);
  private t = new Float32Array(CAP);
  private life = new Float32Array(CAP);
  private state = new Uint8Array(CAP); // 0 free, 1 flying, 2 settled, 3 fading
  private cursor = 0;
  private liveCount = 0;

  constructor(scene: THREE.Scene) {
    const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp() });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, CAP);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false; // debris spans the whole play space; skip per-frame bounds churn
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < CAP; i++) this.mesh.setMatrixAt(i, _m);
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);
  }

  /** One cube. Velocity in m/s. lifeS = seconds until fade once settled. */
  spawn(x: number, y: number, z: number, size: number, color: number, vx: number, vy: number, vz: number, lifeS = 7): void {
    // ponytail: ring-cursor overwrite — oldest debris recycles under sustained fire, no free-list
    let i = this.cursor;
    for (let tries = 0; tries < CAP; tries++) { // prefer a free slot; overwrite oldest otherwise
      if (this.state[(this.cursor + tries) % CAP] === 0) { i = (this.cursor + tries) % CAP; break; }
    }
    this.cursor = (i + 1) % CAP;
    if (this.state[i] === 0) this.liveCount++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.ax[i] = (Math.random() - 0.5) * 12; this.ay[i] = (Math.random() - 0.5) * 12; this.az[i] = (Math.random() - 0.5) * 12;
    this.rx[i] = Math.random() * 6.28; this.ry[i] = Math.random() * 6.28; this.rz[i] = 0;
    this.size[i] = size;
    this.t[i] = 0;
    this.life[i] = lifeS + Math.random() * 3;
    this.state[i] = 1;
    this.mesh.setColorAt(i, _c.setHex(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.06));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.write(i);
  }

  /** Explode a voxel-authored model into its actual voxels at a world transform. */
  burstModel(
    name: string,
    pos: { x: number; y: number; z: number },
    opts: { yaw?: number; scale?: number; max?: number; power?: number; lifeS?: number } = {},
  ): void {
    const data = voxCells(name);
    if (!data) return;
    const { cells, size } = data;
    const sc = opts.scale ?? 1;
    const yaw = opts.yaw ?? 0;
    const max = opts.max ?? 260;
    const power = opts.power ?? 1;
    const step = Math.max(1, Math.ceil(cells.length / max));
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const off = Math.floor(Math.random() * step);
    for (let k = off; k < cells.length; k += step) {
      const c = cells[k]!;
      const lx = (c.x * cy - c.z * sy) * sc, lz = (c.x * sy + c.z * cy) * sc;
      const wx = pos.x + lx, wy = pos.y + c.y * sc, wz = pos.z + lz;
      // outward from model center + up: reads as "blown apart", not dropped
      const d = Math.hypot(lx, lz) || 1;
      const kick = (2.5 + Math.random() * 4.5) * power;
      this.spawn(wx, wy, wz, size * sc, c.color,
        (lx / d) * kick + (Math.random() - 0.5) * 2,
        (2 + Math.random() * 5) * power,
        (lz / d) * kick + (Math.random() - 0.5) * 2,
        opts.lifeS);
    }
  }

  step(dt: number): void {
    if (this.liveCount === 0) return;
    let dirty = false;
    for (let i = 0; i < CAP; i++) {
      const st = this.state[i]!;
      if (st === 0) continue;
      this.t[i] = this.t[i]! + dt;
      if (st === 1) {
        this.vy[i] = this.vy[i]! + GRAV * dt;
        this.px[i] = this.px[i]! + this.vx[i]! * dt;
        this.py[i] = this.py[i]! + this.vy[i]! * dt;
        this.pz[i] = this.pz[i]! + this.vz[i]! * dt;
        this.rx[i] = this.rx[i]! + this.ax[i]! * dt;
        this.ry[i] = this.ry[i]! + this.ay[i]! * dt;
        this.rz[i] = this.rz[i]! + this.az[i]! * dt;
        const ground = terrainHeight(this.px[i]!, this.pz[i]!) + this.size[i]! * 0.5;
        if (this.py[i]! < ground) {
          this.py[i] = ground;
          this.vy[i] = -this.vy[i]! * 0.32;
          this.vx[i] = this.vx[i]! * 0.55; this.vz[i] = this.vz[i]! * 0.55;
          this.ax[i] = this.ax[i]! * 0.4; this.ay[i] = this.ay[i]! * 0.4; this.az[i] = this.az[i]! * 0.4;
          const sp = this.vx[i]! ** 2 + this.vy[i]! ** 2 + this.vz[i]! ** 2;
          if (sp < 0.6) { this.state[i] = 2; this.t[i] = 0; }
        }
        this.write(i);
        dirty = true;
      } else if (st === 2) {
        if (this.t[i]! >= this.life[i]!) { this.state[i] = 3; this.t[i] = 0; }
      } else { // fading: sink + shrink out
        const f = 1 - this.t[i]! / 0.9;
        if (f <= 0) { this.state[i] = 0; this.liveCount--; this.hide(i); }
        else { this.write(i, f); }
        dirty = true;
      }
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }

  private write(i: number, shrink = 1): void {
    const s = this.size[i]! * shrink;
    _q.setFromEuler(_e.set(this.rx[i]!, this.ry[i]!, this.rz[i]!));
    _m.compose(_p.set(this.px[i]!, this.py[i]! - (1 - shrink) * this.size[i]! * 0.4, this.pz[i]!), _q, _s.set(s, s, s));
    this.mesh.setMatrixAt(i, _m);
  }

  private hide(i: number): void {
    _m.makeScale(0, 0, 0);
    this.mesh.setMatrixAt(i, _m);
  }
}

type InstancedMeshT = THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshToonMaterial>;

let pool: VoxelDebrisPool | null = null;
export function initVoxelDebris(scene: THREE.Scene): void {
  if (!pool) pool = new VoxelDebrisPool(scene);
}
export function stepVoxelDebris(dt: number): void {
  pool?.step(dt);
}
export function spawnVoxel(x: number, y: number, z: number, size: number, color: number, vx: number, vy: number, vz: number, lifeS?: number): void {
  pool?.spawn(x, y, z, size, color, vx, vy, vz, lifeS);
}
export function burstModelVoxels(name: string, pos: { x: number; y: number; z: number }, opts?: { yaw?: number; scale?: number; max?: number; power?: number; lifeS?: number }): void {
  pool?.burstModel(name, pos, opts);
}
