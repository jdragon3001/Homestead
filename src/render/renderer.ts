// Render root. Reads GameState; never writes it (PRD §1.2).
import * as THREE from 'three';
import type { GameState } from '../sim/state';
import { buildWorld, buildDome } from './worldView';
import { buildMech, buildPilot, type MechView } from './mechView';
import { Sky } from './sky';
import { CameraRig } from './cameraRig';
import { OutlinePipeline } from './outline';

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  rig: CameraRig;
  sky: Sky;
  mechView: MechView;
  pilotView: ReturnType<typeof buildPilot>;
  private outline: OutlinePipeline;
  private world: THREE.Group;
  private dome: THREE.Mesh;
  private walkPhase = 0;
  private lastPos = { x: 0, z: 0 };
  private clock = new THREE.Clock();

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.rig = new CameraRig(container.clientWidth / container.clientHeight);
    this.sky = new Sky(this.scene);
    this.world = buildWorld();
    this.dome = buildDome();
    this.mechView = buildMech();
    this.pilotView = buildPilot();
    this.scene.add(this.world, this.dome, this.mechView.root, this.pilotView.root);
    this.outline = new OutlinePipeline(this.renderer, this.scene, this.rig.camera);

    window.addEventListener('resize', () => {
      const w = container.clientWidth, h = container.clientHeight;
      this.renderer.setSize(w, h);
      this.rig.camera.aspect = w / h;
      this.rig.camera.updateProjectionMatrix();
      this.outline.setSize(w, h);
    });
  }

  cameraColliders(): THREE.Object3D[] {
    return this.world.children.filter((o) => o !== this.world.children[0]); // skip ground disc
  }

  render(state: GameState, sprinting: boolean, aiming: boolean): void {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    const focus = state.player.mode === 'mech' ? state.mech.pos : state.pilot.pos;

    // walk cycle from actual movement
    const moved = Math.hypot(focus.x - this.lastPos.x, focus.z - this.lastPos.z);
    this.walkPhase += moved * 1.4;
    this.lastPos = { x: focus.x, z: focus.z };

    this.sky.sync(state, focus.x, focus.z);
    const domeMat = this.dome.material as THREE.ShaderMaterial;
    domeMat.uniforms['uTime']!.value = performance.now() / 1000;
    domeMat.uniforms['uNight']!.value = this.sky.nightAmount;

    this.mechView.sync(state, this.walkPhase);
    this.pilotView.sync(state, this.walkPhase);
    this.rig.sync(state, this.cameraColliders(), sprinting, aiming, dt);
    this.outline.render();
  }
}
