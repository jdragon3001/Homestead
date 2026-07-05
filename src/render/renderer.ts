// Render root. Reads GameState; never writes it (PRD §1.2).
import * as THREE from 'three';
import type { GameState } from '../sim/state';
import { buildWorld, buildDome } from './worldView';
import { buildTerrain, terrainHeight } from './terrain';
import { buildMech, buildPilot, type MechView } from './mechView';
import { Sky } from './sky';
import { CameraRig } from './cameraRig';
import { OutlinePipeline } from './outline';
import { EnemyView } from './enemyView';
import { FxView } from './fxView';
import { GibSystem } from './gibs';
import { FarmView } from './farmView';
import type { SimEvent } from '../sim/events';
import { DATA } from '../core/data';

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  rig: CameraRig;
  sky: Sky;
  mechView: MechView;
  pilotView: ReturnType<typeof buildPilot>;
  enemyView: EnemyView;
  farmView: FarmView;
  fx: FxView;
  gibs: GibSystem;
  private crate: THREE.Mesh;
  private outline: OutlinePipeline;
  private world: THREE.Group;
  private terrain: THREE.Mesh;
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
    this.terrain = buildTerrain();
    this.scene.add(this.terrain);
    this.world = buildWorld();
    this.dome = buildDome();
    this.mechView = buildMech();
    this.pilotView = buildPilot();
    this.scene.add(this.world, this.dome, this.mechView.root, this.pilotView.root);
    this.enemyView = new EnemyView(this.scene);
    this.farmView = new FarmView(this.scene);
    this.fx = new FxView(this.scene);
    this.gibs = new GibSystem(this.scene);
    this.crate = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 1.6), new THREE.MeshToonMaterial({ color: 0xd8b04a }));
    this.crate.visible = false;
    this.scene.add(this.crate);
    this.outline = new OutlinePipeline(this.renderer, this.scene, this.rig.camera);

    window.addEventListener('resize', () => {
      const w = container.clientWidth, h = container.clientHeight;
      this.renderer.setSize(w, h);
      this.rig.camera.aspect = w / h;
      this.rig.camera.updateProjectionMatrix();
      this.outline.setSize(w, h);
    });
  }

  private camColliders: THREE.Object3D[] | null = null;
  cameraColliders(): THREE.Object3D[] {
    // tagged buildings only; terrain handled analytically in the rig, trees/rocks skipped
    // (raycasting instanced foliage every frame costs real milliseconds)
    if (!this.camColliders) {
      this.camColliders = [];
      this.world.traverse((o) => { if (o.userData['camCollider']) this.camColliders!.push(o); });
    }
    return this.camColliders;
  }

  /** Route sim events to VFX/feel systems. Called from the tick loop. */
  handleEvents(events: SimEvent[], state: GameState): void {
    const V = DATA.vfx;
    for (const e of events) {
      this.fx.handleEvent(e, state);
      switch (e.type) {
        case 'shot':
          this.rig.addTrauma((e['recoil'] as number) * V.traumaPerShotMult * 3);
          this.mechView.recoil(e['arm'] as string);
          break;
        case 'enemyAttack':
          this.enemyView.attackPulse(e['id'] as number);
          break;
        case 'gib':
          this.gibs.burst(e['x'] as number, e['z'] as number, 'vermin', V.gibsPerLegLoss);
          break;
        case 'enemyKilled':
          this.gibs.burst(e['x'] as number, e['z'] as number, 'vermin', V.gibsPerDeath);
          break;
        case 'mechHit':
          this.rig.addTrauma(V.traumaPerHitTaken * 0.4);
          break;
        case 'mechPartDestroyed':
          this.gibs.burst(state.mech.pos.x, state.mech.pos.z, 'mech', 4);
          this.rig.addTrauma(0.7);
          break;
        case 'mechDestroyed':
          this.gibs.burst(e['x'] as number, e['z'] as number, 'mech', 12);
          this.rig.addTrauma(1);
          break;
        case 'explosion':
        case 'sacDetonate':
          this.rig.addTrauma(V.traumaPerExplosion);
          break;
      }
    }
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

    // breach node telegraphs: red cloud at dusk (planned, sensors ≥T1), bright while open
    const planned = new Set(state.nightPlan?.breaches.map((b) => b.nodeId) ?? []);
    const opened = new Set(state.director.opened);
    const isNight = state.time.phase === 'night';
    for (const node of DATA.world.breachNodes) {
      const cluster = this.world.getObjectByName(`breach-${node.id}`);
      const glow = cluster?.getObjectByName('glow') as THREE.Mesh | undefined;
      if (!glow) continue;
      if (isNight && opened.has(node.id)) {
        glow.visible = true;
        glow.scale.setScalar(2.2 + Math.sin(performance.now() / 120) * 0.4);
      } else if (!isNight && planned.has(node.id) && state.sensorTier >= 1) {
        glow.visible = true;
        glow.scale.setScalar(1 + Math.sin(performance.now() / 300) * 0.3);
      } else {
        glow.visible = false;
      }
    }

    this.mechView.sync(state, this.walkPhase);
    this.pilotView.sync(state, this.walkPhase);
    this.enemyView.sync(state, performance.now() / 1000);
    this.farmView.sync(state);
    this.fx.sync(state, dt);
    this.gibs.step(dt);
    const d = state.drone;
    this.crate.visible = d !== null && d.landed;
    if (d && d.landed) this.crate.position.set(d.crateX, terrainHeight(d.crateX, d.crateZ) + 0.6, d.crateZ);
    this.rig.sync(state, this.cameraColliders(), sprinting, aiming, dt);
    this.outline.render();
  }
}
