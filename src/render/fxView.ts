// Pooled combat VFX: tracers, muzzle flashes, explosions, acid pools, ichor decals, flame cone.
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { terrainHeight } from './terrain';
import type { SimEvent } from '../sim/events';

const V = DATA.vfx;

interface Timed { mesh: THREE.Object3D; t: number; max: number }

export class FxView {
  goreScale = V.goreSliderDefault;
  private tracers: Timed[] = [];
  private flashes: Timed[] = [];
  private booms: Timed[] = [];
  private decals: THREE.Mesh[] = [];
  private decalIdx = 0;
  private acidMeshes = new Map<number, THREE.Mesh>();
  private acidLight: THREE.PointLight;
  private flame: THREE.Mesh;
  private flameT = 0;
  private tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  private ichorMat = new THREE.MeshBasicMaterial({ color: 0x3f7a2a, transparent: true, opacity: 0.85, depthWrite: false });
  private acidMat = new THREE.MeshBasicMaterial({ color: 0x59e84c, transparent: true, opacity: 0.5, depthWrite: false });

  constructor(private scene: THREE.Scene) {
    // decal pool (§1.3 cap, oldest-first reuse)
    const geo = new THREE.CircleGeometry(0.6, 8);
    for (let i = 0; i < V.decalCap; i++) {
      const d = new THREE.Mesh(geo, this.ichorMat);
      d.rotation.x = -Math.PI / 2;
      d.visible = false;
      d.renderOrder = 1;
      scene.add(d);
      this.decals.push(d);
    }
    this.acidLight = new THREE.PointLight(0x4cff3c, 0, 26);
    scene.add(this.acidLight);
    this.flame = new THREE.Mesh(
      new THREE.ConeGeometry(3.2, 14, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff8c2a, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.flame.visible = false;
    scene.add(this.flame);
  }

  handleEvent(e: SimEvent, state: GameState): void {
    switch (e.type) {
      case 'shot': {
        if (e['weapon'] === 'flamer') break;
        const yaw = e['yaw'] as number;
        const x = e['x'] as number, z = e['z'] as number;
        const len = 30;
        const tr = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len), this.tracerMat);
        tr.position.set(x + Math.sin(yaw) * len * 0.5, terrainHeight(x, z) + 4.5, z + Math.cos(yaw) * len * 0.5);
        tr.rotation.y = yaw;
        this.scene.add(tr);
        this.tracers.push({ mesh: tr, t: V.tracerS, max: V.tracerS });
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 6), this.tracerMat);
        fl.position.set(x + Math.sin(yaw) * 2, terrainHeight(x, z) + 4.5, z + Math.cos(yaw) * 2);
        this.scene.add(fl);
        this.flashes.push({ mesh: fl, t: V.muzzleFlashS, max: V.muzzleFlashS });
        break;
      }
      case 'flame': {
        this.flameT = 0.12;
        const yaw = e['yaw'] as number;
        this.flame.position.set((e['x'] as number) + Math.sin(yaw) * 8, terrainHeight(e['x'] as number, e['z'] as number) + 4.2, (e['z'] as number) + Math.cos(yaw) * 8);
        this.flame.rotation.set(Math.PI / 2, 0, -yaw, 'YXZ');
        break;
      }
      case 'ichor': {
        if (Math.random() > this.goreScale) break; // cosmetic-only rng is fine render-side
        const d = this.decals[this.decalIdx]!;
        this.decalIdx = (this.decalIdx + 1) % V.decalCap;
        d.material = this.ichorMat;
        d.visible = true;
        d.position.set((e['x'] as number) + (Math.random() - 0.5) * 1.4, terrainHeight(e['x'] as number, e['z'] as number) + 0.02 + this.decalIdx * 0.00001, (e['z'] as number) + (Math.random() - 0.5) * 1.4);
        d.scale.setScalar(0.6 + Math.random() * 1.2);
        break;
      }
      case 'explosion':
      case 'sacDetonate': {
        const r = (e['r'] as number) ?? 4;
        const b = new THREE.Mesh(
          new THREE.SphereGeometry(1, 12, 10),
          new THREE.MeshBasicMaterial({ color: e.type === 'explosion' ? 0xffa93c : 0x6cff4c, transparent: true, opacity: 0.8, depthWrite: false }),
        );
        b.position.set(e['x'] as number, terrainHeight(e['x'] as number, e['z'] as number) + 2, e['z'] as number);
        b.userData['r'] = r;
        this.scene.add(b);
        this.booms.push({ mesh: b, t: 0.35, max: 0.35 });
        // scorch decal
        const d = this.decals[this.decalIdx]!;
        this.decalIdx = (this.decalIdx + 1) % V.decalCap;
        d.material = new THREE.MeshBasicMaterial({ color: 0x1c1a14, transparent: true, opacity: 0.7, depthWrite: false });
        d.visible = true;
        d.position.set(e['x'] as number, terrainHeight(e['x'] as number, e['z'] as number) + 0.02, e['z'] as number);
        d.scale.setScalar(r * 0.8);
        break;
      }
      case 'acidPool': break; // pools tracked from state each frame
    }
    void state;
  }

  sync(state: GameState, dt: number): void {
    for (const pool of [this.tracers, this.flashes, this.booms]) {
      for (let i = pool.length - 1; i >= 0; i--) {
        const it = pool[i]!;
        it.t -= dt;
        if (it.t <= 0) {
          this.scene.remove(it.mesh);
          pool.splice(i, 1);
        } else if (pool === this.booms) {
          const k = 1 - it.t / it.max;
          it.mesh.scale.setScalar(1 + k * (it.mesh.userData['r'] as number));
          (it.mesh as THREE.Mesh).material = (it.mesh as THREE.Mesh).material; // keep ts happy
          ((it.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
        }
      }
    }
    this.flameT -= dt;
    this.flame.visible = this.flameT > 0;

    // acid pools mirror sim state
    const seen = new Set<number>();
    let lightX = 0, lightZ = 0, lightOn = false;
    for (const pool of state.acidPools) {
      seen.add(pool.id);
      let m = this.acidMeshes.get(pool.id);
      if (!m) {
        m = new THREE.Mesh(new THREE.CircleGeometry(DATA.enemies.spitter.acidPoolRadiusM, 14), this.acidMat.clone());
        m.rotation.x = -Math.PI / 2;
        m.position.set(pool.x, terrainHeight(pool.x, pool.z) + 0.04, pool.z);
        m.renderOrder = 2;
        this.scene.add(m);
        this.acidMeshes.set(pool.id, m);
      }
      const frac = pool.t / DATA.enemies.spitter.acidPoolS;
      (m.material as THREE.MeshBasicMaterial).opacity = 0.15 + 0.4 * frac;
      m.scale.setScalar(0.6 + 0.4 * (1 - frac * frac));
      lightX = pool.x; lightZ = pool.z; lightOn = true;
    }
    for (const [id, m] of this.acidMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(m);
        this.acidMeshes.delete(id);
      }
    }
    this.acidLight.intensity = lightOn ? 40 : 0;
    if (lightOn) this.acidLight.position.set(lightX, terrainHeight(lightX, lightZ) + 1.5, lightZ);
  }
}
