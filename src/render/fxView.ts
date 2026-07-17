// Pooled combat VFX: tracers, muzzle flashes, explosions, acid pools, ichor decals, flame cone.
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { terrainHeight } from './terrain';
import { toonRamp } from './toon';
import { buildMesh, loadVoxels } from './voxel';
import { spawnVoxel } from './voxelDebris';

// Shared unit geometries for transient FX (tracers/flashes/booms): allocating a fresh
// geometry per shot leaks GPU buffers — long sessions bogged down from exactly this.
const FX_BOX = new THREE.BoxGeometry(1, 1, 1);
const FX_SPHERE = new THREE.SphereGeometry(1, 6, 6);
const FX_BOOM = new THREE.SphereGeometry(1, 12, 10);
import type { SimEvent } from '../sim/events';

const V = DATA.vfx;
const UP = new THREE.Vector3(0, 1, 0);

interface Timed { mesh: THREE.Object3D; t: number; max: number }

export class FxView {
  goreScale = V.goreSliderDefault;
  private tracers: Timed[] = [];
  private flashes: Timed[] = [];
  private booms: Timed[] = [];
  private decalMesh: THREE.InstancedMesh; // ALL ground splats in one draw call (was decalCap meshes)
  private decalIdx = 0;
  private decalDummy = new THREE.Object3D();
  private decalColor = new THREE.Color();
  private craterDiscs: THREE.Mesh[] = [];
  private craterCubes: THREE.InstancedMesh; // all crater ejecta cubes in one draw call
  private craterIdx = 0;
  private holeMat = new THREE.MeshBasicMaterial({ color: 0x120d09 }); // punched bullet hole on a wall
  private holes: THREE.Mesh[] = [];
  private holeIdx = 0;
  private readonly holeCap = 70;
  private acidMeshes = new Map<number, THREE.Mesh>();
  private acidLight: THREE.PointLight;
  private flame: THREE.Mesh;
  private flameT = 0;
  private tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  private teslaMat = new THREE.MeshBasicMaterial({ color: 0x8ad8ff });
  private acidMat = new THREE.MeshBasicMaterial({ color: 0x59e84c, transparent: true, opacity: 0.5, depthWrite: false });
  private projMesh: THREE.InstancedMesh;
  private projColor = new THREE.Color();
  private projDummy = new THREE.Object3D();
  private muzzleLight: THREE.PointLight;
  private muzzleT = 0;
  private missiles: THREE.Group[] = []; // dedicated missile bodies (grey rocket + exhaust flame)
  private _mTarget = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    // decal pool (§1.3 cap, oldest-first reuse) — one InstancedMesh: 400 splats = 1 draw call
    this.decalMesh = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.6, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }),
      V.decalCap,
    );
    this.decalMesh.renderOrder = 1;
    this.decalMesh.frustumCulled = false; // splats spread map-wide; skip bounding-sphere churn
    this.decalDummy.scale.setScalar(0); // unused slots collapse to nothing
    this.decalDummy.updateMatrix();
    for (let i = 0; i < V.decalCap; i++) {
      this.decalMesh.setMatrixAt(i, this.decalDummy.matrix);
      this.decalMesh.setColorAt(i, this.decalColor.setHex(0xffffff));
    }
    scene.add(this.decalMesh);
    // crater pool: a charred disc + a ring of dirt CUBES flung on the ground (terrain is
    // non-deformable, so a crater = scorched center + embedded voxel ejecta, not a floating dish).
    // Ejecta cubes live in ONE InstancedMesh (was 20×14 individual shadow-casting meshes).
    const dirtMat = new THREE.MeshToonMaterial({ color: 0x5a4028, gradientMap: toonRamp() });
    const charMat = new THREE.MeshToonMaterial({ color: 0x241a12, gradientMap: toonRamp() });
    this.craterCubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), dirtMat, 20 * 14);
    this.craterCubes.castShadow = true;
    this.craterCubes.frustumCulled = false;
    for (let i = 0; i < 20 * 14; i++) this.craterCubes.setMatrixAt(i, this.decalDummy.matrix);
    scene.add(this.craterCubes);
    for (let i = 0; i < 20; i++) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 20), charMat);
      disc.rotation.x = -Math.PI / 2;
      disc.visible = false;
      scene.add(disc);
      this.craterDiscs.push(disc);
    }
    this.acidLight = new THREE.PointLight(0x4cff3c, 0, 26);
    scene.add(this.acidLight);
    this.flame = new THREE.Mesh(
      new THREE.ConeGeometry(3.2, 14, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff8c2a, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.flame.visible = false;
    scene.add(this.flame);
    // in-flight ordnance (grenades, globs, missiles, mortar shells) — §13 'visible ordnance'
    this.projMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.34, 0.34, 0.34), // voxel ordnance, not smooth spheres
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      160,
    );
    this.projMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.projMesh.count = 0;
    this.projMesh.frustumCulled = false;
    scene.add(this.projMesh);
    this.muzzleLight = new THREE.PointLight(0xffc26a, 0, 30);
    scene.add(this.muzzleLight);
    // missile bodies: a small pool of grey rockets w/ nose cone + orange exhaust flame (nose = +z)
    const bodyMat = new THREE.MeshToonMaterial({ color: 0x9aa1aa, gradientMap: toonRamp() });
    const noseMat = new THREE.MeshToonMaterial({ color: 0xc23a30, gradientMap: toonRamp() });
    const exhaustMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9, depthWrite: false });
    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 1.7, 8), bodyMat);
      body.rotation.x = Math.PI / 2; // length along +z
      body.name = 'phBody';
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.6, 8), noseMat);
      nose.rotation.x = Math.PI / 2; nose.position.z = 1.15;
      nose.name = 'phBody';
      for (let f = 0; f < 4; f++) { // tail fins
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.5), bodyMat);
        fin.position.z = -0.7; fin.rotation.z = (f / 4) * Math.PI * 2;
        fin.position.x = Math.cos((f / 4) * Math.PI * 2) * 0.28; fin.position.y = Math.sin((f / 4) * Math.PI * 2) * 0.28;
        fin.name = 'phBody';
        g.add(fin);
      }
      const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.1, 8), exhaustMat);
      exhaust.rotation.x = -Math.PI / 2; exhaust.position.z = -1.35; exhaust.name = 'exhaust';
      g.add(body, nose, exhaust);
      g.visible = false;
      scene.add(g);
      this.missiles.push(g);
    }
    // swap the lathe placeholders for the authored voxel missile once voxels.json lands
    void loadVoxels().then(() => {
      for (const g of this.missiles) {
        const vox = buildMesh('missile', 3.2); // ~2.4m long, chunky voxel ordnance
        if (!vox) return;
        const b = new THREE.Box3().setFromObject(vox);
        vox.position.set(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
        for (const ph of [...g.children]) if (ph.name === 'phBody') g.remove(ph);
        g.add(vox);
      }
    });
  }

  handleEvent(e: SimEvent, state: GameState): void {
    switch (e.type) {
      case 'shot': {
        const weapon = e['weapon'] as string;
        if (weapon === 'flamer') break;
        const wd = (DATA.weapons as Record<string, { fx?: string; pellets?: number; pierce?: boolean; melee?: boolean; impactAoe?: boolean; spreadDeg?: number; rangeM?: number }>)[weapon];
        const yaw = e['yaw'] as number;
        const x = e['x'] as number, z = e['z'] as number;
        const arm = e['arm'] as string;
        const sideM = arm === 'L' ? -1.9 : arm === 'R' ? 1.9 : 0;
        const muzzleY = terrainHeight(x, z) + (arm === 'P' ? 1.5 : arm === 'S' ? 6.6 : 4.7);
        const mx = x + Math.sin(yaw) * 0.4 - Math.cos(yaw) * sideM;
        const mz = z + Math.cos(yaw) * 0.4 + Math.sin(yaw) * sideM;
        const from = new THREE.Vector3(mx, muzzleY, mz);
        // beams (laser/beamcannon) draw via railBeam; arcs/rockets/plasma/guided draw their own flying mesh;
        // tesla/melee have no muzzle line. Only true hitscan bullets + scatter fans get straight tracers.
        const isMelee = wd?.melee === true, isTesla = wd?.fx === 'tesla';
        const drawsOwnMesh = wd?.pierce === true || wd?.impactAoe === true || wd?.fx === 'rocket' || wd?.fx === 'plasma'
          || weapon === 'grenade_pod' || weapon === 'mortar' || weapon === 'missile_rack';
        // muzzle flash + light (skip for melee swings and lightning)
        if (!isMelee && !isTesla) {
          const fl = new THREE.Mesh(FX_SPHERE, this.tracerMat);
          fl.scale.setScalar(wd?.pierce ? 0.55 : 0.4);
          fl.position.copy(from);
          this.scene.add(fl);
          this.flashes.push({ mesh: fl, t: V.muzzleFlashS, max: V.muzzleFlashS });
          this.muzzleLight.position.copy(fl.position);
          this.muzzleT = 0.06;
        }
        if (isMelee || isTesla || drawsOwnMesh) break; // no straight tracer for these
        // hitscan bullet(s): single tracer, or a spread fan for scatter/flak.
        // Aim the tracer at the true 3D reticle point so it follows pitch (up / at a wall);
        // fall back to a flat ground point for shooters with no 3D aim (allies).
        const aimX = e['aimX'] as number | undefined;
        const pellets = Math.min(wd?.pellets ?? 1, 9);
        const halfSpread = ((wd?.spreadDeg ?? 0) * Math.PI) / 180;
        let baseTo: THREE.Vector3;
        if (aimX !== undefined) {
          baseTo = new THREE.Vector3(aimX, e['aimY'] as number, e['aimZ'] as number);
        } else {
          const dist = Math.max(8, Math.min(wd?.rangeM ?? 150, (e['aimDist'] as number | undefined) ?? 40));
          baseTo = new THREE.Vector3(x + Math.sin(yaw) * dist, terrainHeight(x, z) + 1.2, z + Math.cos(yaw) * dist);
        }
        for (let p = 0; p < pellets; p++) {
          const spread = pellets > 1 ? (p / (pellets - 1) - 0.5) * 2 * (halfSpread + 0.04) : 0;
          const to = spread === 0 ? baseTo : baseTo.clone().sub(from).applyAxisAngle(UP, spread).add(from);
          const len = from.distanceTo(to);
          const tr = new THREE.Mesh(FX_BOX, this.tracerMat);
          tr.scale.set(0.07, 0.07, len);
          tr.position.copy(from).add(to).multiplyScalar(0.5);
          tr.lookAt(to);
          this.scene.add(tr);
          this.tracers.push({ mesh: tr, t: V.tracerS, max: V.tracerS });
        }
        break;
      }
      case 'teslaArc': {
        // bright electric-blue bolt between two chained vermin (or muzzle → first hit)
        const x0 = e['x0'] as number, z0 = e['z0'] as number, x1 = e['x1'] as number, z1 = e['z1'] as number;
        const from = new THREE.Vector3(x0, terrainHeight(x0, z0) + 2.2, z0);
        const to = new THREE.Vector3(x1, terrainHeight(x1, z1) + 1.4, z1);
        const len = from.distanceTo(to);
        const bolt = new THREE.Mesh(FX_BOX, this.teslaMat);
        bolt.scale.set(0.16, 0.16, len);
        bolt.position.copy(from).add(to).multiplyScalar(0.5);
        bolt.lookAt(to);
        this.scene.add(bolt);
        this.tracers.push({ mesh: bolt, t: 0.09, max: 0.09 });
        break;
      }
      case 'flame': {
        this.flameT = 0.12;
        const yaw = e['yaw'] as number;
        const fx = e['x'] as number, fz = e['z'] as number;
        // cone centred halfway down the flamer's reach, spraying out along the barrel from muzzle height
        const reach = 7;
        this.flame.position.set(fx + Math.sin(yaw) * reach, terrainHeight(fx, fz) + 4.7, fz + Math.cos(yaw) * reach);
        this.flame.rotation.set(Math.PI / 2, 0, -yaw, 'YXZ');
        this.flame.scale.set(0.85 + Math.random() * 0.4, 1, 0.9 + Math.random() * 0.25); // lick/flicker
        break;
      }
      case 'ichor': {
        if (Math.random() > this.goreScale) break; // cosmetic-only rng is fine render-side
        this.stampDecal((e['x'] as number) + (Math.random() - 0.5) * 1.4, (e['z'] as number) + (Math.random() - 0.5) * 1.4, 0.6 + Math.random() * 1.2, 0x3f7a2a);
        break;
      }
      case 'explosion':
      case 'sacDetonate': {
        const r = (e['r'] as number) ?? 4;
        const bx = e['x'] as number, bz = e['z'] as number;
        const by = terrainHeight(bx, bz);
        const b = new THREE.Mesh(
          FX_BOOM,
          new THREE.MeshBasicMaterial({ color: e.type === 'explosion' ? 0xffa93c : 0x6cff4c, transparent: true, opacity: 0.7, depthWrite: false }),
        );
        b.position.set(bx, by + 2, bz);
        b.userData['r'] = r;
        this.scene.add(b);
        this.booms.push({ mesh: b, t: 0.28, max: 0.28 });
        // chunky fire/ember voxels riding the blast — the fireball reads voxel-native, not a smooth dome
        const emberCols = e.type === 'explosion' ? [0xffc873, 0xff8a3c, 0xe25428, 0x35281c] : [0x9cff6c, 0x6cd44c, 0x35401c];
        const n = Math.min(34, 10 + Math.round(r * 4));
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 4 + Math.random() * (r * 1.6);
          spawnVoxel(bx, by + 1 + Math.random() * 1.5, bz,
            0.2 + Math.random() * 0.3, emberCols[Math.floor(Math.random() * emberCols.length)]!,
            Math.cos(a) * sp, 3 + Math.random() * (r * 1.3), Math.sin(a) * sp, 1.2);
        }
        // scorch decal
        this.stampDecal(e['x'] as number, e['z'] as number, r * 0.8, 0x1c1a14);
        // carved crater pit for real explosions (skip tiny sac pops)
        if (r >= 3) this.placeCrater(e['x'] as number, e['z'] as number, r);
        break;
      }
      case 'acidPool': break; // pools tracked from state each frame
    }
    void state;
  }

  /** A dark bullet hole punched into a wall where a round hit, facing back at the shooter.
   *  Holes accumulate (recycled pool) so a wall visibly fills with holes as you keep firing. */
  structureHole(x: number, y: number, z: number, vx: number, vz: number): void {
    let h: THREE.Mesh;
    if (this.holes.length < this.holeCap) {
      h = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), this.holeMat);
      h.renderOrder = 2;
      this.scene.add(h);
      this.holes.push(h);
    } else {
      h = this.holes[this.holeIdx]!;
      this.holeIdx = (this.holeIdx + 1) % this.holeCap;
    }
    const l = Math.hypot(vx, vz) || 1;
    const nx = -vx / l, nz = -vz / l; // outward surface normal ≈ back toward the shooter
    h.position.set(x + nx * 0.18, y + (Math.random() - 0.5) * 0.5, z + nz * 0.18);
    h.rotation.set(0, Math.atan2(nx, nz), 0);
    h.scale.setScalar(0.6 + Math.random() * 0.8);
    h.visible = true;
  }

  /** Wipe holes inside a collapsed building's footprint so they don't hang in mid-air. */
  clearHolesNear(x: number, z: number, r: number): void {
    for (const h of this.holes) {
      if (Math.abs(h.position.x - x) <= r && Math.abs(h.position.z - z) <= r) h.visible = false;
    }
  }

  private scorchCd = 0;
  /** Small ground scorch where the player's rounds land — throttled so autofire won't churn the pool. */
  bulletGroundHit(x: number, z: number): void {
    if (this.scorchCd > 0) return;
    this.scorchCd = 0.09;
    this.stampDecal(x + (Math.random() - 0.5) * 1.2, z + (Math.random() - 0.5) * 1.2, 0.35 + Math.random() * 0.35, 0x1c1a14);
  }

  /** Red blood splatter decals for cattle/people deaths (bugs bleed green via 'ichor'). */
  bloodSplat(x: number, z: number, n = 3): void {
    for (let i = 0; i < n; i++) {
      if (Math.random() > this.goreScale) continue;
      this.stampDecal(x + (Math.random() - 0.5) * 2.4, z + (Math.random() - 0.5) * 2.4, 0.7 + Math.random() * 1.3, 0x6a1414);
    }
  }

  /** Write one ground splat into the shared instanced decal pool (oldest slot reused). */
  private stampDecal(x: number, z: number, scale: number, color: number): void {
    const i = this.decalIdx;
    this.decalIdx = (this.decalIdx + 1) % V.decalCap;
    this.decalDummy.position.set(x, terrainHeight(x, z) + 0.02 + i * 0.00001, z); // tiny y-stagger avoids z-fighting
    this.decalDummy.rotation.set(-Math.PI / 2, 0, 0);
    this.decalDummy.scale.setScalar(scale);
    this.decalDummy.updateMatrix();
    this.decalMesh.setMatrixAt(i, this.decalDummy.matrix);
    this.decalMesh.setColorAt(i, this.decalColor.setHex(color));
    this.decalMesh.instanceMatrix.needsUpdate = true;
    if (this.decalMesh.instanceColor) this.decalMesh.instanceColor.needsUpdate = true;
  }

  /** Scorched disc + a ring of dirt-cube ejecta thrown on the ground (terrain is non-deformable). */
  private placeCrater(x: number, z: number, r: number): void {
    const i = this.craterIdx;
    this.craterIdx = (this.craterIdx + 1) % this.craterDiscs.length;
    const rad = Math.min(7, r * 0.85);
    const gy = terrainHeight(x, z);
    const disc = this.craterDiscs[i]!;
    disc.position.set(x, gy + 0.04, z);
    disc.scale.setScalar(rad);
    disc.visible = true;
    for (let k = 0; k < 14; k++) { // this crater's 14 ejecta slots in the shared instanced pool
      const ang = Math.random() * Math.PI * 2;
      const dist = rad * (0.35 + Math.random() * 0.7);
      const cs = 0.4 + Math.random() * 1.0;
      this.decalDummy.position.set(x + Math.cos(ang) * dist, gy + cs * 0.3, z + Math.sin(ang) * dist);
      this.decalDummy.rotation.set(0, Math.random() * Math.PI, 0);
      this.decalDummy.scale.set(cs, cs * (0.5 + Math.random() * 0.5), cs);
      this.decalDummy.updateMatrix();
      this.craterCubes.setMatrixAt(i * 14 + k, this.decalDummy.matrix);
    }
    this.craterCubes.instanceMatrix.needsUpdate = true;
  }

  sync(state: GameState, dt: number): void {
    this.scorchCd -= dt;
    for (const pool of [this.tracers, this.flashes, this.booms]) {
      for (let i = pool.length - 1; i >= 0; i--) {
        const it = pool[i]!;
        it.t -= dt;
        if (it.t <= 0) {
          this.scene.remove(it.mesh);
          if (pool === this.booms) ((it.mesh as THREE.Mesh).material as THREE.Material).dispose(); // per-boom material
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
    this.muzzleT -= dt;
    this.muzzleLight.intensity = this.muzzleT > 0 ? 60 : 0;

    // mirror live projectiles (grenade/glob/missile/mortar have real flight time)
    let pi = 0;
    for (const pr of state.projectiles) {
      if (pi >= 160) break;
      const w = pr.weapon;
      // hitscan-style rounds already show as tracers; missiles get their own rocket body below
      if (w === 'autocannon' || w === 'minigun' || w === 'pilot_shotgun' || w === 'scatter_cannon' || w === 'flak_cannon' || w === 'missile_rack') continue;
      this.projDummy.position.set(pr.x, pr.y, pr.z);
      const big = w === 'mortar' || w === 'missile_rack' || w === 'rocket_pod' || w === 'plasma_caster';
      this.projDummy.scale.setScalar(big ? 1.5 : 1);
      this.projDummy.updateMatrix();
      this.projMesh.setMatrixAt(pi, this.projDummy.matrix);
      this.projColor.set(
        w === 'spitter_glob' ? 0x6cff4c
        : w === 'plasma_caster' ? 0x66ffb0
        : w === 'rocket_pod' ? 0xff8a3a
        : w === 'missile_rack' ? 0xffd27a
        : w === 'mortar' ? 0x8a8a8a
        : 0x4a4a3a); // grenades
      this.projMesh.setColorAt(pi, this.projColor);
      pi++;
    }
    this.projMesh.count = pi;
    this.projMesh.instanceMatrix.needsUpdate = true;
    if (this.projMesh.instanceColor) this.projMesh.instanceColor.needsUpdate = true;

    // missile bodies: place one rocket per live missile, nosed along its velocity, exhaust flickering
    let mi = 0;
    for (const pr of state.projectiles) {
      if (pr.weapon !== 'missile_rack' || mi >= this.missiles.length) continue;
      const g = this.missiles[mi++]!;
      g.visible = true;
      g.position.set(pr.x, pr.y, pr.z);
      const sp = Math.hypot(pr.vx, pr.vy, pr.vz) || 1;
      g.lookAt(this._mTarget.set(pr.x + pr.vx / sp, pr.y + pr.vy / sp, pr.z + pr.vz / sp));
      const ex = g.getObjectByName('exhaust');
      if (ex) ex.scale.set(1, 1, 0.7 + Math.random() * 0.7); // flame lick
    }
    for (let k = mi; k < this.missiles.length; k++) this.missiles[k]!.visible = false;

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
