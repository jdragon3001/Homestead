// Cosmetic gib debris via Rapier (render-side only — D-001). Pooled per §1.3:
// cap live bodies, freeze after gibFreezeS, despawn after gibDespawnS.
import * as THREE from 'three';
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { DATA } from '../core/data';
import { toon } from './toon';

const V = DATA.vfx;

interface Gib {
  mesh: THREE.Mesh;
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
    const big = kind === 'debris';
    const mat = this.mats[kind] ?? this.mats['vermin']!;
    for (let i = 0; i < n; i++) {
      if (this.gibs.filter((g) => g.body !== null).length >= V.gibCap) break;
      const R = this.RAPIER;
      const size = big ? 0.4 + Math.random() * 0.7 : 0.16 + Math.random() * 0.26;
      const spread = big ? 4 : 1;
      const dropH = big ? 2.5 + Math.random() * 5 : 1.2 + Math.random();
      const upV = big ? 3 + Math.random() * 6 : 5 + Math.random() * 8;
      const sideV = big ? 7 : 12;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size * (big ? 0.9 : 0.7), size * 1.3), mat);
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

  private chunkMats: Record<string, THREE.MeshToonMaterial> = {
    barn: toon(0xa83a30), farmhouse: toon(0xdccaa8), silo: toon(0xbfc6cc), waterTower: toon(0x9aa3ab),
  };
  private chunkHeights: Record<string, number> = { barn: 9, farmhouse: 6, silo: 13, waterTower: 8 };
  /** Big structural chunks (roof/wall pieces) that topple from a collapsing building — reads as
   *  falling apart, not a particle puff. Sized to the footprint, thrown outward from centre. */
  chunkBurst(x: number, z: number, w: number, d: number, kind: string): void {
    if (!this.RAPIER || !this.world) return;
    const R = this.RAPIER;
    const mat = this.chunkMats[kind] ?? this.mats['debris']!;
    const H = this.chunkHeights[kind] ?? 6;
    const n = 10;
    for (let i = 0; i < n; i++) {
      if (this.gibs.filter((g) => g.body !== null).length >= V.gibCap) break;
      const size = 1.3 + Math.random() * 2.3;                       // 1.3–3.6m building pieces
      const px = x + (Math.random() - 0.5) * w, pz = z + (Math.random() - 0.5) * d;
      const py = 1 + Math.random() * H * 0.8;
      const ox = px - x, oz = pz - z, ol = Math.hypot(ox, oz) || 1; // shove outward from centre
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size * (0.6 + Math.random() * 0.5), size * (0.7 + Math.random() * 0.6)), mat);
      mesh.castShadow = true;
      this.scene.add(mesh);
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(px, py, pz)
          .setLinvel((ox / ol) * (2 + Math.random() * 5), 2 + Math.random() * 5, (oz / ol) * (2 + Math.random() * 5))
          .setAngvel({ x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 6 }),
      );
      this.world.createCollider(R.ColliderDesc.cuboid(size / 2, size / 3, size / 1.6).setRestitution(0.2), body);
      this.gibs.push({ mesh, body, t: 0 });
    }
  }

  private shedMats = new Map<number, THREE.MeshToonMaterial>();
  /** One voxel cube knocked out of a structure — falls with a little outward toss. Used by CubeStructures. */
  shedCube(x: number, y: number, z: number, size: number, color: number): void {
    if (!this.RAPIER || !this.world) return;
    if (this.gibs.filter((g) => g.body !== null).length >= V.gibCap) return;
    const R = this.RAPIER;
    let mat = this.shedMats.get(color);
    if (!mat) { mat = toon(color); this.shedMats.set(color, mat); }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), mat);
    mesh.castShadow = true;
    this.scene.add(mesh);
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setLinvel((Math.random() - 0.5) * 3.5, 0.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3.5)
        .setAngvel({ x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 6 }),
    );
    this.world.createCollider(R.ColliderDesc.cuboid(size / 2, size / 2, size / 2).setRestitution(0.15), body);
    this.gibs.push({ mesh, body, t: 0 });
  }

  private chipCd = 0;
  /** A single building-colored shard knocked off the wall where a round hit — flies back at the shooter.
   *  Throttled so autofire/pellet spreads don't flood the pool. */
  chip(x: number, y: number, z: number, vx: number, vz: number, kind: string): void {
    if (!this.RAPIER || !this.world || this.chipCd > 0) return;
    if (this.gibs.filter((g) => g.body !== null).length >= V.gibCap) return;
    this.chipCd = 0.05;
    const R = this.RAPIER;
    const mat = this.chunkMats[kind] ?? this.mats['debris']!;
    const size = 0.35 + Math.random() * 0.6;
    const l = Math.hypot(vx, vz) || 1;
    const bx = -vx / l, bz = -vz / l; // ricochet back toward the shooter
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size * (0.7 + Math.random() * 0.5)), mat);
    mesh.castShadow = true;
    this.scene.add(mesh);
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setLinvel(bx * (2 + Math.random() * 4), 2 + Math.random() * 4, bz * (2 + Math.random() * 4))
        .setAngvel({ x: (Math.random() - 0.5) * 9, y: (Math.random() - 0.5) * 9, z: (Math.random() - 0.5) * 9 }),
    );
    this.world.createCollider(R.ColliderDesc.cuboid(size / 2, size / 2, size / 2).setRestitution(0.3), body);
    this.gibs.push({ mesh, body, t: 0 });
  }

  step(dt: number): void {
    this.chipCd -= dt;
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
        this.gibs.splice(i, 1);
      }
    }
  }
}
