// Destructible buildings, Teardown-style: each structure IS its authored voxel
// model (~0.25m voxels) rendered as one InstancedMesh. Hits carve noisy holes,
// weaken/char surviving voxels (per-voxel HP + darkening), and blast the carved
// voxels out through the instanced debris pool. A flood fill from the ground
// anchor layer detaches unsupported chunks so overhangs crumble for real.
import * as THREE from 'three';
import { toonRamp } from './toon';
import { terrainHeight } from './terrain';
import { DATA } from '../core/data';
import type { GibSystem } from './gibs';
import { getModel, hasModel, voxPalette } from './voxel';
import { spawnVoxel } from './voxelDebris';

interface Cube {
  ix: number; iy: number; iz: number;   // authoring grid (z = up)
  wx: number; wy: number; wz: number;   // world center
  color: number;                        // current hex (darkens with damage)
  base: number;                         // pristine hex
  hp: number; maxHp: number;
  alive: boolean;
}
interface VoxStruct {
  kind: string; cx: number; cz: number; w: number; d: number; baseY: number;
  yaw: number; size: number;
  mesh: THREE.InstancedMesh; cubes: Cube[]; grid: Map<number, number>;
  collapsed: boolean; revealed: boolean; connDirty: boolean; connCd: number;
  /** Player barn: never carves or collapses — it hosts the armory bay interior,
   *  and exposing that set-dressing shell reads broken. */
  invulnerable: boolean;
}

const MODEL: Record<string, string> = { barn: 'barn', farmhouse: 'farmhouse', silo: 'silo', waterTower: 'water_tank' };
const HP: Record<string, number> = { barn: 2, farmhouse: 2, silo: 3, waterTower: 3 }; // wood chews faster than steel
const CHAR = new THREE.Color(0x201712);
const KEY_OFF = 512;
const key = (x: number, y: number, z: number): number => (x + KEY_OFF) + (y + KEY_OFF) * 4096 + (z + KEY_OFF) * 4096 * 4096;

const _dummy = new THREE.Object3D();
const _c = new THREE.Color();
const _c2 = new THREE.Color();

export class CubeStructures {
  private structs: VoxStruct[] = [];
  private built = false;
  private chunkMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp() });
  constructor(private scene: THREE.Scene, private gibs: GibSystem, private hideIntact: (cx: number, cz: number, w: number, d: number) => void) {}

  setBarnHidden(hidden: boolean): void {
    for (const s of this.structs) if (s.kind === 'barn' && !s.collapsed) s.mesh.visible = !hidden;
  }

  playerBarnRevealed(): boolean {
    const b = DATA.world.playerFarm.barn;
    return this.structs.some((s) => s.kind === 'barn' && s.revealed && Math.abs(s.cx - b.x) < 2 && Math.abs(s.cz - b.z) < 2);
  }

  /** Build voxel shells for every sim structure once the models stream in. */
  ensure(structures: { kind: string; x: number; z: number; w: number; d: number }[]): void {
    if (this.built || structures.length === 0) return;
    if (!structures.every((s) => hasModel(MODEL[s.kind] ?? 'barn'))) return; // voxels.json still loading
    this.built = true;
    for (const s of structures) this.add(s.kind, s.x, s.z, s.w, s.d);
    for (const s of this.structs) this.reveal(s); // voxel shells ARE the buildings — hide the old meshes
  }

  private add(kind: string, cx: number, cz: number, w: number, d: number): void {
    const model = getModel(MODEL[kind] ?? 'barn');
    const vox = model?.parts[0]?.vox;
    if (!model || !vox) return;
    const pal = voxPalette();
    const baseY = terrainHeight(cx, cz);
    // model native footprint (authoring: x wide, y deep) vs sim footprint — yaw 90° if aspect mismatches
    let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9;
    for (let k = 0; k < vox.length; k += 4) {
      mnx = Math.min(mnx, vox[k]!); mxx = Math.max(mxx, vox[k]!);
      mny = Math.min(mny, vox[k + 1]!); mxy = Math.max(mxy, vox[k + 1]!);
    }
    const nativeW = (mxx - mnx + 1) * model.scale, nativeD = (mxy - mny + 1) * model.scale;
    const yaw = (w >= d) === (nativeW >= nativeD) ? 0 : Math.PI / 2;
    // scale the model to FILL its sim footprint — at native scale the barn renders
    // half-size and floats inside its own armory bay like a dollhouse
    const [fw, fd] = yaw === 0 ? [w, d] : [d, w];
    const sf = Math.min(3, Math.max(0.8, Math.min(fw / nativeW, fd / nativeD)));
    const size = model.scale * sf;
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    // center the footprint on (cx, cz)
    const ox = (mnx + mxx + 1) / 2, oy = (mny + mxy + 1) / 2;

    const n = vox.length / 4;
    const geo = new THREE.BoxGeometry(size, size, size);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp() }), n);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData['camCollider'] = true;
    const cubes: Cube[] = [];
    const grid = new Map<number, number>();
    const occupied = new Set<number>();
    for (let k = 0; k < vox.length; k += 4) occupied.add(key(vox[k]!, vox[k + 1]!, vox[k + 2]!));
    const maxHp = HP[kind] ?? 2;
    for (let k = 0; k < vox.length; k += 4) {
      const ix = vox[k]!, iy = vox[k + 1]!, iz = vox[k + 2]!;
      // authoring -> local three: (-(x+.5), z+.5, y+.5)*s, then yaw about Y
      const lx = -(ix + 0.5 - ox) * size, lz = (iy + 0.5 - oy) * size;
      const wx = cx + lx * cyaw - lz * syaw;
      const wz = cz + lx * syaw + lz * cyaw;
      const wy = baseY + (iz + 0.5) * size;
      // buried-ness AO baked into the instance tint + per-voxel jitter (Teardown surface variance)
      let buried = 0;
      if (occupied.has(key(ix + 1, iy, iz))) buried++;
      if (occupied.has(key(ix - 1, iy, iz))) buried++;
      if (occupied.has(key(ix, iy + 1, iz))) buried++;
      if (occupied.has(key(ix, iy - 1, iz))) buried++;
      if (occupied.has(key(ix, iy, iz + 1))) buried++;
      if (occupied.has(key(ix, iy, iz - 1))) buried++;
      _c.setHex(pal[vox[k + 3]!] ?? 0x888888)
        .offsetHSL(0, 0, (Math.random() - 0.5) * 0.05)
        .multiplyScalar(1 - buried * 0.03);
      const i = cubes.length;
      _dummy.position.set(wx, wy, wz);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
      mesh.setColorAt(i, _c);
      cubes.push({ ix, iy, iz, wx, wy, wz, color: _c.getHex(), base: _c.getHex(), hp: maxHp, maxHp, alive: true });
      grid.set(key(ix, iy, iz), i);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.visible = false;
    this.scene.add(mesh);
    const pb = DATA.world.playerFarm.barn;
    const invulnerable = kind === 'barn' && Math.abs(cx - pb.x) < 2 && Math.abs(cz - pb.z) < 2;
    this.structs.push({ kind, cx, cz, w, d, baseY, yaw, size, mesh, cubes, grid, collapsed: false, revealed: false, connDirty: false, connCd: 0, invulnerable });
  }

  private reveal(s: VoxStruct): void {
    if (s.revealed) return;
    s.revealed = true;
    s.mesh.visible = true;
    this.hideIntact(s.cx, s.cz, s.w, s.d);
  }

  /** Carve a noisy hole at a world impact point; weaken + char the rim. */
  damageAt(wx: number, wy: number, wz: number, radius: number): void {
    const s = this.find(wx, wz);
    if (!s || s.collapsed || s.invulnerable) return;
    this.reveal(s);
    // Snap the carve center onto the actual wall: the sim reports impacts on the
    // footprint AABB, which can sit ~1m outside the voxel surface — unsnapped, the
    // kill zone misses and shots only char the rim without breaking anything off.
    let best = -1, bestD = 9;
    for (let i = 0; i < s.cubes.length; i++) {
      const c = s.cubes[i]!;
      if (!c.alive) continue;
      const d = (c.wx - wx) ** 2 + (c.wy - wy) ** 2 + (c.wz - wz) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) {
      const c = s.cubes[best]!;
      wx = c.wx; wy = c.wy; wz = c.wz;
    }
    const r = radius / s.size; // in voxels
    const rimR = r * 1.55;
    const rim2 = rimR * rimR;
    let shed = 0;
    for (let i = 0; i < s.cubes.length; i++) {
      const c = s.cubes[i]!;
      if (!c.alive) continue;
      const dx = c.wx - wx, dy = c.wy - wy, dz = c.wz - wz;
      const d2 = (dx * dx + dy * dy + dz * dz) / (s.size * s.size);
      if (d2 > rim2) continue;
      const noisy = r * (0.75 + Math.random() * 0.4);
      if (d2 <= noisy * noisy) {
        this.kill(s, i, shed < 200 ? { ox: wx, oy: wy, oz: wz } : null);
        shed++;
      } else {
        // rim: weaken + darken toward char — visible damage before break
        c.hp -= 1;
        if (c.hp <= 0) { this.kill(s, i, shed < 200 ? { ox: wx, oy: wy, oz: wz } : null); shed++; continue; }
        _c2.setHex(c.base).lerp(CHAR, 1 - c.hp / c.maxHp);
        c.color = _c2.getHex();
        s.mesh.setColorAt(i, _c2);
      }
    }
    if (shed > 0) {
      s.connDirty = true;
      s.mesh.instanceMatrix.needsUpdate = true;
    }
    if (s.mesh.instanceColor) s.mesh.instanceColor.needsUpdate = true;
  }

  /** Structure death: blow every remaining voxel out. */
  collapseAt(wx: number, wz: number): void {
    const s = this.find(wx, wz);
    if (!s || s.collapsed || s.invulnerable) return;
    this.reveal(s);
    s.collapsed = true;
    const alive = s.cubes.filter((c) => c.alive);
    const step = Math.max(1, Math.ceil(alive.length / 600)); // cap the burst, sample evenly
    for (let k = 0; k < alive.length; k++) {
      const c = alive[k]!;
      c.alive = false;
      if (k % step !== 0) continue;
      const ox = c.wx - s.cx, oz = c.wz - s.cz, l = Math.hypot(ox, oz) || 1;
      spawnVoxel(c.wx, c.wy, c.wz, s.size, c.color,
        (ox / l) * (2 + Math.random() * 5), 1 + Math.random() * 5, (oz / l) * (2 + Math.random() * 5));
    }
    this.scene.remove(s.mesh);
    s.mesh.geometry.dispose();
    (s.mesh.material as THREE.Material).dispose();
    s.mesh.dispose();
    s.cubes.length = 0;
    s.grid.clear();
  }

  /** Amortized support check: detach chunks no longer connected to the ground layer. */
  step(dt: number): void {
    for (const s of this.structs) {
      if (s.collapsed) continue;
      s.connCd -= dt;
      if (!s.connDirty || s.connCd > 0) continue;
      s.connDirty = false;
      s.connCd = 0.12;
      this.dropUnsupported(s);
    }
  }

  private dropUnsupported(s: VoxStruct): void {
    const seen = new Uint8Array(s.cubes.length);
    const queue: number[] = [];
    for (let i = 0; i < s.cubes.length; i++) {
      const c = s.cubes[i]!;
      if (c.alive && c.iz <= 1) { seen[i] = 1; queue.push(i); } // ground anchor layer
    }
    while (queue.length) {
      const i = queue.pop()!;
      const c = s.cubes[i]!;
      for (const [dx, dy, dz] of NB6) {
        const j = s.grid.get(key(c.ix + dx, c.iy + dy, c.iz + dz));
        if (j === undefined || seen[j]) continue;
        if (!s.cubes[j]!.alive) continue;
        seen[j] = 1; queue.push(j);
      }
    }
    // group the unsupported cells into connected components: big ones fall as ONE
    // rigid voxel chunk (Teardown-style), small ones crumble as loose voxels
    const grouped = new Uint8Array(s.cubes.length);
    let dropped = 0;
    for (let i = 0; i < s.cubes.length; i++) {
      const c0 = s.cubes[i]!;
      if (!c0.alive || seen[i] || grouped[i]) continue;
      const comp: number[] = [i];
      grouped[i] = 1;
      const q = [i];
      while (q.length) {
        const j = q.pop()!;
        const cj = s.cubes[j]!;
        for (const [dx, dy, dz] of NB6) {
          const k = s.grid.get(key(cj.ix + dx, cj.iy + dy, cj.iz + dz));
          if (k === undefined || grouped[k] || seen[k] || !s.cubes[k]!.alive) continue;
          grouped[k] = 1; comp.push(k); q.push(k);
        }
      }
      if (comp.length >= 24) {
        this.gibs.chunkOfVoxels(
          comp.map((k) => { const c = s.cubes[k]!; return { x: c.wx, y: c.wy, z: c.wz, color: c.color }; }),
          s.size, this.chunkMat,
        );
        dropped += comp.length;
      } else {
        for (const k of comp) {
          const c = s.cubes[k]!;
          if (dropped < 400) {
            spawnVoxel(c.wx, c.wy, c.wz, s.size, c.color,
              (Math.random() - 0.5) * 1.5, -0.5 - Math.random(), (Math.random() - 0.5) * 1.5, 9);
            dropped++;
          }
        }
      }
      for (const k of comp) { s.cubes[k]!.alive = false; this.hideCube(s, k); }
    }
    if (dropped > 0) s.mesh.instanceMatrix.needsUpdate = true;
  }

  private kill(s: VoxStruct, i: number, impact: { ox: number; oy: number; oz: number } | null): void {
    const c = s.cubes[i]!;
    c.alive = false;
    this.hideCube(s, i);
    if (impact) {
      // blast direction: away from the impact point — voxels explode outward
      let dx = c.wx - impact.ox, dy = c.wy - impact.oy, dz = c.wz - impact.oz;
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      const v = 4 + Math.random() * 7;
      spawnVoxel(c.wx, c.wy, c.wz, s.size, c.color,
        dx * v + (Math.random() - 0.5) * 2, dy * v + 2 + Math.random() * 3, dz * v + (Math.random() - 0.5) * 2);
    }
  }

  private hideCube(s: VoxStruct, i: number): void {
    _dummy.position.set(0, -9999, 0); _dummy.scale.setScalar(0.0001); _dummy.rotation.set(0, 0, 0);
    _dummy.updateMatrix();
    s.mesh.setMatrixAt(i, _dummy.matrix);
    s.mesh.instanceMatrix.needsUpdate = true;
  }

  private find(wx: number, wz: number): VoxStruct | undefined {
    return this.structs.find((s) => !s.collapsed && Math.abs(wx - s.cx) <= s.w / 2 + 1.2 && Math.abs(wz - s.cz) <= s.d / 2 + 1.2);
  }
}

const NB6: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
