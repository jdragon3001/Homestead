// Cosmetic gib debris via Rapier (render-side only — D-001). Pooled per §1.3:
// cap live bodies, freeze after gibFreezeS, despawn after gibDespawnS.
import * as THREE from 'three';
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { DATA } from '../core/data';
import { toon } from './toon';

const V = DATA.vfx;

// ONE shared unit-cube geometry for every gib — per-spawn BoxGeometry allocations
// leaked GPU buffers every burst and were the main source of long-session lag.
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

interface Gib {
  mesh: THREE.Object3D;
  body: RAPIER_NS.RigidBody | null;
  t: number;
}

export type GibKind = 'vermin' | 'mech' | 'cattle' | 'flesh' | 'debris';

export class GibSystem {
  private RAPIER: typeof RAPIER_NS | null = null;
  private world: RAPIER_NS.World | null = null;
  private gibs: Gib[] = [];
  private mats: Record<string, THREE.MeshToonMaterial> = {
    vermin: toon(0x5a3d6b),
    mech: toon(0x8d9296),
    cattle: toon(0x7a2f2f), // red flesh
    flesh: toon(0x8a3b33),  // people
    debris: toon(0x6b5a44), // building timber/plaster chunks
  };
  goreScale = V.goreSliderDefault;

  constructor(private scene: THREE.Scene) {
    void this.init();
  }

  private async init(): Promise<void> {
    const R = await import('@dimforge/rapier3d-compat');
    await R.init();
    this.RAPIER = R;
    this.world = new R.World({ x: 0, y: -22, z: 0 });
    // ground plane
    this.world.createCollider(R.ColliderDesc.cuboid(1000, 0.1, 1000).setTranslation(0, -0.1, 0));
  }

  burst(x: number, z: number, kind: GibKind, count: number): void {
    if (!this.RAPIER || !this.world) return;
    // gore kinds scale with the slider; structural debris always spawns (not "gore")
    const n = kind === 'debris' ? count : Math.round(count * this.goreScale);
    const big = false; // big boxes read as non-voxel junk — everything stays voxel-sized
    const mat = this.mats[kind] ?? this.mats['vermin']!;
    for (let i = 0; i < n; i++) {
      // cap counts EVERY live mesh (frozen ones included) — each is a draw call + shadow draw
      if (this.gibs.length >= V.gibCap) break;
      const R = this.RAPIER;
      const size = big ? 0.4 + Math.random() * 0.7 : 0.16 + Math.random() * 0.26;
      const spread = big ? 4 : 1;
      const dropH = big ? 2.5 + Math.random() * 5 : 1.2 + Math.random();
      const upV = big ? 3 + Math.random() * 6 : 5 + Math.random() * 8;
      const sideV = big ? 7 : 12;
      const mesh = new THREE.Mesh(UNIT_BOX, mat);
      mesh.scale.set(size, size * (big ? 0.9 : 0.7), size * 1.3);
      mesh.castShadow = true;
      this.scene.add(mesh);
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(x + (Math.random() - 0.5) * spread, dropH, z + (Math.random() - 0.5) * spread)
          .setLinvel((Math.random() - 0.5) * sideV, upV, (Math.random() - 0.5) * sideV)
          .setAngvel({ x: Math.random() * 10, y: Math.random() * 10, z: Math.random() * 10 }),
      );
      this.world.createCollider(R.ColliderDesc.cuboid(size / 2, size / 3, size / 1.6).setRestitution(0.4), body);
      this.gibs.push({ mesh, body, t: 0 });
    }
  }

  /** A detached voxel cluster that falls as ONE rigid piece (Teardown-style chunk):
   *  a mini InstancedMesh of the cluster's actual voxels riding a single Rapier body
   *  (cuboid ≈ cluster AABB). Reuses the normal gib freeze/despawn lifecycle. */
  chunkOfVoxels(cells: { x: number; y: number; z: number; color: number }[], size: number, mat: THREE.Material): void {
    if (!this.RAPIER || !this.world || cells.length === 0) return;
    if (this.gibs.length >= V.gibCap) return;
    const R = this.RAPIER;
    let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1e9, mxy = -1e9, mxz = -1e9;
    for (const c of cells) {
      mnx = Math.min(mnx, c.x); mxx = Math.max(mxx, c.x);
      mny = Math.min(mny, c.y); mxy = Math.max(mxy, c.y);
      mnz = Math.min(mnz, c.z); mxz = Math.max(mxz, c.z);
    }
    const cx = (mnx + mxx) / 2, cy = (mny + mxy) / 2, cz = (mnz + mxz) / 2;
    const mesh = new THREE.InstancedMesh(UNIT_BOX, mat, cells.length); // shared geo; size lives in the matrices
    const d = new THREE.Object3D();
    d.scale.setScalar(size);
    const col = new THREE.Color();
    cells.forEach((c, i) => {
      d.position.set(c.x - cx, c.y - cy, c.z - cz);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      mesh.setColorAt(i, col.setHex(c.color));
    });
    mesh.castShadow = true;
    this.scene.add(mesh);
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(cx, cy, cz)
        .setLinvel((Math.random() - 0.5) * 1.2, -0.5, (Math.random() - 0.5) * 1.2)
        .setAngvel({ x: (Math.random() - 0.5) * 1.5, y: (Math.random() - 0.5) * 1.5, z: (Math.random() - 0.5) * 1.5 }),
    );
    // ponytail: collider = shrunken AABB box (0.6×). Hollow shell chunks (silo ring slices)
    // hover on a full AABB; a slight embed reads natural. Real fix = compound/convex collider.
    this.world.createCollider(
      R.ColliderDesc.cuboid(
        Math.max(size / 2, (mxx - mnx + size) * 0.3),
        Math.max(size / 2, (mxy - mny + size) * 0.3),
        Math.max(size / 2, (mxz - mnz + size) * 0.3),
      ).setRestitution(0.05).setDensity(2),
      body,
    );
    this.gibs.push({ mesh, body, t: 0 });
  }

  step(dt: number): void {
    if (!this.world) return;
    this.world.timestep = Math.min(dt, 0.05);
    this.world.step();
    for (let i = this.gibs.length - 1; i >= 0; i--) {
      const g = this.gibs[i]!;
      g.t += dt;
      if (g.body) {
        const p = g.body.translation();
        const r = g.body.rotation();
        g.mesh.position.set(p.x, p.y, p.z);
        g.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        // freeze only once the chunk has actually settled (Rapier auto-sleeps at rest),
        // with a hard time cap so nothing simulates forever — no mid-air frozen debris
        const v = g.body.linvel();
        const settled = g.body.isSleeping() || (v.x * v.x + v.y * v.y + v.z * v.z) < 0.25;
        if ((g.t >= V.gibFreezeS && settled) || g.t >= V.gibFreezeS * 4) {
          this.world.removeRigidBody(g.body);
          g.body = null; // frozen in place as static junk
        }
      }
      if (g.t >= V.gibDespawnS) {
        this.scene.remove(g.mesh);
        (g.mesh as Partial<THREE.InstancedMesh>).dispose?.(); // frees instance buffers (geometry is shared)
        this.gibs.splice(i, 1);
      }
    }
  }
}
