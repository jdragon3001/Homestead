// Render root. Reads GameState; never writes it (PRD §1.2).
import * as THREE from 'three';
import type { GameState } from '../sim/state';
import { buildWorld, buildDome, syncWorldDamage } from './worldView';
import { buildTerrain, terrainHeight } from './terrain';
import { buildMech, buildPilot, type MechView } from './mechView';
import { Sky } from './sky';
import { CameraRig } from './cameraRig';
import { OutlinePipeline } from './outline';
import { EnemyView } from './enemyView';
import { FxView } from './fxView';
import { GibSystem } from './gibs';
import { FarmView } from './farmView';
import { ArmoryView } from './armoryView';
import type { SimEvent } from '../sim/events';
import { DATA } from '../core/data';
import { toonRamp } from './toon';

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  rig: CameraRig;
  sky: Sky;
  mechView: MechView;
  pilotView: ReturnType<typeof buildPilot>;
  enemyView: EnemyView;
  farmView: FarmView;
  armory: ArmoryView;
  fx: FxView;
  gibs: GibSystem;
  private crate: THREE.Mesh;
  private shield: THREE.Mesh;
  private rail: THREE.Mesh;
  private railT = 0;
  private droneMesh: THREE.Group | null = null;
  private outline: OutlinePipeline;
  private world: THREE.Group;
  private terrain: THREE.Mesh;
  private dome: THREE.Mesh;
  walkPhase = 0; // exposed for footstep audio sync (G12c)
  private allyViews = new Map<number, MechView>();
  private lastPos = { x: 0, z: 0 };
  private millFans: THREE.Object3D[] | null = null;
  private clock = new THREE.Clock();

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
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
    this.armory = new ArmoryView(this.scene);
    this.fx = new FxView(this.scene);
    this.gibs = new GibSystem(this.scene);
    this.crate = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 1.6), new THREE.MeshToonMaterial({ color: 0xd8b04a }));
    this.crate.visible = false;
    this.scene.add(this.crate);
    this.shield = new THREE.Mesh(
      new THREE.SphereGeometry(5.2, 20, 12),
      new THREE.MeshBasicMaterial({ color: 0x7ac8ff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.shield.visible = false;
    this.scene.add(this.shield);
    this.rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.16, 1),
      new THREE.MeshBasicMaterial({ color: 0xbfe8ff }),
    );
    this.rail.visible = false;
    this.scene.add(this.rail);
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

  /** Barn armory showroom: dolly inside while the barn menu is open nearby. */
  private armoryLight: THREE.PointLight | null = null;
  setArmoryShowroom(menuOpen: boolean, px: number, pz: number): void {
    const b = DATA.world.playerFarm.barn;
    const near = menuOpen && Math.hypot(px - b.x, pz - b.z) < 30;
    this.rig.showroom = near
      ? { pos: new THREE.Vector3(b.x + 1.5, 4.6, b.z + 4.8), look: new THREE.Vector3(b.x, 3.6, b.z - 6.5) }
      : null;
    if (near && !this.armoryLight) {
      this.armoryLight = new THREE.PointLight(0xffd8a0, 60, 30, 1.6);
      this.armoryLight.position.set(b.x, 6.8, b.z - 2);
      this.scene.add(this.armoryLight);
    }
    if (this.armoryLight) this.armoryLight.visible = near;
  }

  /** Route sim events to VFX/feel systems. Called from the tick loop. */
  handleEvents(events: SimEvent[], state: GameState): void {
    const V = DATA.vfx;
    for (const e of events) {
      this.fx.handleEvent(e, state);
      switch (e.type) {
        case 'shot':
          this.rig.addTrauma((e['recoil'] as number) * V.traumaPerShotMult * 3);
          this.mechView.recoil(e['arm'] as string, e['weapon'] as string);
          break;
        case 'reloadStart': {
          const slot = e['slot'] as string;
          const wid = slot === 'L' ? state.mech.weapons.L.id : slot === 'R' ? state.mech.weapons.R.id : null;
          if (wid) {
            const def = DATA.weapons[wid as keyof typeof DATA.weapons] as { reloadS?: number };
            this.mechView.reloadAnim(slot, def.reloadS ?? 2);
          }
          break;
        }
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
        case 'siloImpact':
          this.gibs.burst(e['x'] as number, e['z'] as number, 'mech', 16);
          this.rig.addTrauma(1);
          break;
        case 'emerge':
          this.gibs.burst(e['x'] as number, e['z'] as number, 'vermin', 8);
          this.rig.addTrauma(0.3);
          break;
        case 'stomp':
        case 'grabThrow':
          this.rig.addTrauma(0.8);
          break;
        case 'roar':
          this.rig.addTrauma(0.6);
          break;
        case 'railBeam': {
          const x = e['x'] as number, z = e['z'] as number, yaw = e['yaw'] as number, range = e['range'] as number;
          this.rail.scale.set(1, 1, range);
          this.rail.position.set(x + Math.sin(yaw) * range * 0.5, terrainHeight(x, z) + 4.7, z + Math.cos(yaw) * range * 0.5);
          this.rail.rotation.y = yaw;
          this.rail.visible = true;
          this.railT = 0.09;
          this.rig.addTrauma(0.55);
          break;
        }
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
    this.armory.sync(state);
    // windmill fans idle in the breeze (render-only)
    if (!this.millFans) {
      this.millFans = [];
      this.world.traverse((o) => { if (o.name === 'millFan') this.millFans!.push(o); });
    }
    for (const f of this.millFans) f.rotation.z += 0.014; // ~0.85 rad/s at 60fps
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
      // rift ring: torn open while the breach feeds, breathing slowly
      const rift = this.world.getObjectByName(`rift-${node.id}`);
      if (rift) {
        const open = isNight && opened.has(node.id);
        rift.visible = open;
        if (open) {
          const t = performance.now() / 1000;
          rift.scale.setScalar(1 + Math.sin(t * 0.9 + node.x * 0.01) * 0.06);
          const streaks = rift.getObjectByName('riftStreaks');
          if (streaks) streaks.rotation.z = t * 0.35;
        }
      }
    }

    if (this.mechView.chassis !== state.mech.chassis) {
      this.scene.remove(this.mechView.root);
      this.mechView = buildMech(state.mech.chassis);
      this.scene.add(this.mechView.root);
    }
    this.mechView.sync(state.mech, this.walkPhase);
    this.mechView.setNight(state.player.mode === 'mech' && !state.mech.destroyed ? this.sky.nightAmount : 0);
    this.pilotView.sync(state, this.walkPhase);
    this.enemyView.sync(state, performance.now() / 1000);
    // kid utility drone (§9.5) — CC-BY quadcopter model streams in over the placeholder
    if (!this.droneMesh) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.9), new THREE.MeshToonMaterial({ color: 0xd8d0b8 }));
      for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 8), new THREE.MeshToonMaterial({ color: 0x333333 }));
        rotor.position.set(dx!, 0.18, dz!);
        g.add(rotor);
      }
      g.add(body);
      this.droneMesh = g;
      this.scene.add(g);
      import('./models').then(({ bakeGeo }) => bakeGeo('drone_a', { height: 0.55, colorScale: 1.15 })).then(({ geo, map }) => {
        const dm = this.droneMesh;
        if (!dm) return;
        dm.clear();
        const mesh = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp(), vertexColors: true, map }));
        mesh.castShadow = true;
        mesh.position.y = -0.3;
        dm.add(mesh);
      }).catch(() => { /* placeholder stays */ });
    }
    const kd = state.kidDrone;
    this.droneMesh.visible = kd?.active === true;
    if (kd?.active) {
      const t = performance.now();
      this.droneMesh.position.set(kd.pos.x, terrainHeight(kd.pos.x, kd.pos.z) + 9 + Math.sin(t / 400) * 0.4, kd.pos.z);
      this.droneMesh.rotation.y = t / 1600; // lazy survey turn, not a spinning top
      this.droneMesh.rotation.z = Math.sin(t / 700) * 0.06;
    }
    this.farmView.sync(state);
    syncWorldDamage(state);
    // neighbor mechs (§10)
    for (const a of state.allies) {
      let v = this.allyViews.get(a.id);
      if (!v || v.chassis !== a.mech.chassis) {
        if (v) this.scene.remove(v.root);
        v = buildMech(a.mech.chassis);
        this.scene.add(v.root);
        this.allyViews.set(a.id, v);
      }
      v.sync(a.mech, performance.now() / 180 + a.id);
      v.setNight(a.mech.destroyed ? 0 : this.sky.nightAmount);
    }
    this.fx.sync(state, dt);
    this.gibs.step(dt);
    // shield bubble + rail beam flash
    this.shield.visible = state.mech.back.activeT > 0 && !state.mech.destroyed;
    if (this.shield.visible) {
      this.shield.position.set(state.mech.pos.x, terrainHeight(state.mech.pos.x, state.mech.pos.z) + 4.2, state.mech.pos.z);
      (this.shield.material as THREE.MeshBasicMaterial).opacity = 0.1 + 0.08 * Math.sin(performance.now() / 120) + 0.1 * (state.mech.back.shieldHp / 800);
    }
    if (this.railT > 0) {
      this.railT -= dt;
      if (this.railT <= 0) this.rail.visible = false;
    }

    const d = state.drone;
    this.crate.visible = d !== null && d.landed;
    if (d && d.landed) this.crate.position.set(d.crateX, terrainHeight(d.crateX, d.crateZ) + 0.6, d.crateZ);
    this.rig.sync(state, this.cameraColliders(), sprinting, aiming, dt);
    this.outline.render();
  }
}
