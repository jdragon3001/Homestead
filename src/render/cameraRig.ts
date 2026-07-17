// Over-the-shoulder boom camera (§3.1): shoulder swap, aim tighten, terrain soft-collision.
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { STRUCTURE_HEIGHT } from '../sim/state';
import { terrainHeight } from './terrain';
import { rayBoxMidChord } from './rayBox';
import { aimBlockT } from './worldView';

const C = DATA.world.camera;

export class CameraRig {
  camera: THREE.PerspectiveCamera;
  baseFov = C.fovDeg; // settings FOV slider overrides (§14 expectation)
  private mountT = 0; // >0: cockpit-climb camera swoop (G12b)

  mountBeat(): void { this.mountT = 0.7; }
  yaw = 0;
  pitch = -0.12;
  shoulderRight = true;
  /** Death-cam: slow orbit around the wreck while the results screen waits. */
  cinematic = false;
  lastAimDist = 40; // meters to the reticle ground point (mortar input)
  lastAim = new THREE.Vector3(0, 1.2, 40); // 3D world point under the reticle (rounds aim here)
  private ray = new THREE.Raycaster();
  private trauma = 0; // screen shake budget (§3.1) fed by combat (P3)
  shakeScale = 1; // user slider (P7 settings)

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(C.fovDeg, aspect, 0.3, 2500);
  }

  /** Parallax fix: shots must land under the reticle. Intersect the camera-center ray
   *  with the combat plane and return the yaw from the shooter to that point. */
  aimYawFor(state: GameState): number {
    const p = state.player.mode === 'mech' ? state.mech.pos : state.pilot.pos;
    const o = this.camera.position;
    if (o.lengthSq() < 1) return this.yaw; // camera not synced yet (first ticks)
    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      -Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    // base aim: a FAR point along the crosshair ray so distant shots stay parallel to the
    // reticle instead of drifting sideways. Nearer ground / structure / enemy hits override it.
    let t = 320;
    if (dir.y < -0.02) { // ray descends → converge on the ground hit (4 passes for slopes)
      for (let pass = 0; pass < 4; pass++) {
        const gx = o.x + dir.x * t, gz = o.z + dir.z * t;
        const planeY = terrainHeight(gx, gz) + 1.2;
        t = Math.max(6, Math.min(320, (planeY - o.y) / dir.y));
      }
    }
    for (const s of state.structures) { // a cube-building face beats the ground behind it
      if (s.destroyed) continue;
      const st = rayBoxMidChord(o.x, o.y, o.z, dir.x, dir.y, dir.z, s.x, s.z, s.w, s.d, STRUCTURE_HEIGHT[s.kind] ?? 8);
      if (st !== null && st < t) t = st;
    }
    // trees/rocks/posts under the reticle block the ray too (they aren't sim colliders)
    t = aimBlockT(o.x, o.y, o.z, dir.x, dir.y, dir.z, t);
    let tx = o.x + dir.x * t, tz = o.z + dir.z * t, ty = o.y + dir.y * t; // 3D reticle point (rises when aiming up)
    // enemy-aware snap: if a live enemy sits under the reticle ray, aim at IT, not the
    // ground behind it — this is what makes rounds land exactly on the target under the dot.
    const hyp = Math.hypot(dir.x, dir.z) || 1;
    const rx = dir.x / hyp, rz = dir.z / hyp;
    let bestPerp = Infinity;
    for (const e of state.enemies) {
      if (e.dead || e.burrow === 'under' || e.burrow === 'tremor') continue;
      const relx = e.pos.x - o.x, relz = e.pos.z - o.z;
      const along = relx * rx + relz * rz;
      if (along < 6 || along > t + 30) continue;                 // in front, near the aim depth
      const perp = Math.abs(relx * rz - relz * rx);              // ⟂ distance to the ray
      const edef = DATA.enemies[e.kind as keyof typeof DATA.enemies] as { radiusM?: number };
      if (perp > (edef?.radiusM ?? 1) + 2) continue;             // must be under the crosshair
      if (perp < bestPerp) { bestPerp = perp; tx = e.pos.x; tz = e.pos.z; ty = 1.6; }
    }
    // ally mechs under the reticle: aim at the hull, not the ground behind it
    for (const a of state.allies) {
      if (a.mech.destroyed) continue;
      const relx = a.mech.pos.x - o.x, relz = a.mech.pos.z - o.z;
      const along = relx * rx + relz * rz;
      if (along < 6 || along > t + 30) continue;
      const perp = Math.abs(relx * rz - relz * rx);
      if (perp > 3.2) continue;
      if (perp < bestPerp) { bestPerp = perp; tx = a.mech.pos.x; tz = a.mech.pos.z; ty = 3.2; }
    }
    this.lastAim.set(tx, ty, tz);
    this.lastAimDist = Math.hypot(tx - p.x, tz - p.z);
    if (this.lastAimDist < 4) return this.yaw; // aiming at own feet: keep camera yaw
    return Math.atan2(tx - p.x, tz - p.z);
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** When set, the camera dollies to this interior shot (barn armory) and ignores collision. */
  showroom: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;

  sync(state: GameState, colliders: THREE.Object3D[], sprinting: boolean, aiming: boolean, dt: number): void {
    if (this.showroom) {
      this.camera.position.lerp(this.showroom.pos, 1 - Math.exp(-dt * 9));
      this.camera.lookAt(this.showroom.look);
      return;
    }
    if (this.cinematic) {
      this.yaw += dt * 0.35;
      this.pitch = 0.32;
    }
    const mech = state.player.mode === 'mech';
    const target = mech ? state.mech.pos : state.pilot.pos;
    const headY = mech ? 5.2 : 1.6;
    let boom = this.cinematic ? 26 : aiming ? C.boomAimM : mech ? C.boomMechM : C.boomFootM;
    if (this.mountT > 0) {
      this.mountT = Math.max(0, this.mountT - dt);
      const k = this.mountT / 0.7; // 1 → 0
      boom *= 1 - 0.72 * k * k;    // start tight on the cockpit, ease back out
    }
    // true OTS: hull in the off-third; aim mode pushes further over the shoulder + up
    const side = (this.shoulderRight ? 1 : -1) * (mech ? C.shoulderMechM * (aiming ? 1.35 : 1) : C.shoulderFootM);

    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw)).multiplyScalar(side); // fwd×up
    // pivot sits beside the shoulder so the hull stays out of screen center
    const groundY = terrainHeight(target.x, target.z);
    const head = new THREE.Vector3(target.x, groundY + headY + (mech ? (aiming ? 2.0 : 1.2) : 0.2), target.z).add(right);
    const back = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      -Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    ).multiplyScalar(-boom);
    let desired = head.clone().add(back);

    // soft collision: shorten boom if blocked
    const dir = desired.clone().sub(head);
    const dist = dir.length();
    dir.normalize();
    this.ray.set(head, dir);
    this.ray.far = dist;
    const hits = this.ray.intersectObjects(colliders, true);
    if (hits.length > 0 && hits[0]!.distance < dist) {
      desired = head.clone().add(dir.multiplyScalar(Math.max(0.4, hits[0]!.distance - 0.3)));
    }
    const floorY = terrainHeight(desired.x, desired.z) + 0.5;
    if (desired.y < floorY) desired.y = floorY;

    // trauma shake
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const sh = this.trauma * this.trauma * this.shakeScale;
    const t = performance.now() / 1000;
    desired.x += Math.sin(t * 91) * 0.25 * sh;
    desired.y += Math.cos(t * 83) * 0.22 * sh;

    this.camera.position.copy(desired);
    const look = head.clone().add(new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      -Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    ).multiplyScalar(10));
    this.camera.lookAt(look);
    this.camera.rotation.z += (Math.sin(t * 77) * 0.02) * sh;

    const targetFov = this.baseFov + (sprinting ? C.fovSprintBonusDeg : 0) - (aiming ? 6 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
    this.camera.updateProjectionMatrix();
  }
}
