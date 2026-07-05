// Over-the-shoulder boom camera (§3.1): shoulder swap, aim tighten, terrain soft-collision.
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';

const C = DATA.world.camera;

export class CameraRig {
  camera: THREE.PerspectiveCamera;
  yaw = 0;
  pitch = -0.12;
  shoulderRight = true;
  private ray = new THREE.Raycaster();
  private trauma = 0; // screen shake budget (§3.1) fed by combat (P3)
  shakeScale = 1; // user slider (P7 settings)

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(C.fovDeg, aspect, 0.3, 2500);
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  sync(state: GameState, colliders: THREE.Object3D[], sprinting: boolean, aiming: boolean, dt: number): void {
    const mech = state.player.mode === 'mech';
    const target = mech ? state.mech.pos : state.pilot.pos;
    const headY = mech ? 5.2 : 1.6;
    const boom = aiming ? C.boomAimM : mech ? C.boomMechM : C.boomFootM;
    const side = (this.shoulderRight ? 1 : -1) * (mech ? 1.6 : 0.55);

    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw)).multiplyScalar(side); // fwd×up
    // pivot sits beside the shoulder so the hull stays out of screen center
    const head = new THREE.Vector3(target.x, headY + (mech ? 1.2 : 0.2), target.z).add(right);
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
    if (desired.y < 0.4) desired.y = 0.4;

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

    const targetFov = C.fovDeg + (sprinting ? C.fovSprintBonusDeg : 0) - (aiming ? 6 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
    this.camera.updateProjectionMatrix();
  }
}
