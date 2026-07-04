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

export class GibSystem {
  private RAPIER: typeof RAPIER_NS | null = null;
  private world: RAPIER_NS.World | null = null;
  private gibs: Gib[] = [];
  private matVermin = toon(0x5a3d6b);
  private matMech = toon(0x8d9296);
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

  burst(x: number, z: number, kind: 'vermin' | 'mech', count: number): void {
    if (!this.RAPIER || !this.world) return;
    const n = Math.round(count * this.goreScale);
    for (let i = 0; i < n; i++) {
      if (this.gibs.filter((g) => g.body !== null).length >= V.gibCap) break;
      const R = this.RAPIER;
      const size = 0.16 + Math.random() * 0.26;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.7, size * 1.3), kind === 'vermin' ? this.matVermin : this.matMech);
      mesh.castShadow = true;
      this.scene.add(mesh);
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(x + (Math.random() - 0.5), 1.2 + Math.random(), z + (Math.random() - 0.5))
          .setLinvel((Math.random() - 0.5) * 12, 5 + Math.random() * 8, (Math.random() - 0.5) * 12)
          .setAngvel({ x: Math.random() * 10, y: Math.random() * 10, z: Math.random() * 10 }),
      );
      this.world.createCollider(R.ColliderDesc.cuboid(size / 2, size / 3, size / 1.6).setRestitution(0.4), body);
      this.gibs.push({ mesh, body, t: 0 });
    }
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
        if (g.t >= V.gibFreezeS) {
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
