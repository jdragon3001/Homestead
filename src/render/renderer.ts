// Render root. Reads GameState; never writes it (PRD §1.2).
import * as THREE from 'three';
import type { GameState } from '../sim/state';
import { buildWorld, buildDome, syncWorldDamage, destroyScatterInRadius, destroyScatterAlong, breakPropsInRadius, hideStructureBodies } from './worldView';
import { CubeStructures } from './voxStructures';
import { buildTerrain, terrainHeight } from './terrain';
import { buildGeo, buildMesh, loadVoxels, voxelMaterial } from './voxel';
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
import { burstModelVoxels, initVoxelDebris, spawnVoxel, stepVoxelDebris } from './voxelDebris';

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
  private cubeStructs: CubeStructures;
  private crate: THREE.Mesh;
  private shield: THREE.Mesh;
  private rail: THREE.Mesh;
  private railT = 0;
  private _railA = new THREE.Vector3();
  private _railB = new THREE.Vector3();
  private droneMesh: THREE.Group | null = null;
  private outline: OutlinePipeline;
  private world: THREE.Group;
  private terrain: THREE.Mesh;
  private dome: THREE.Mesh;
  walkPhase = 0; // exposed for footstep audio sync (G12c)
  // player footfalls: a low rumble pulse, heavier at speed (trauma² keeps it subtle)
  private playerStep = (speedK: number): void => { this.rig.addTrauma(0.02 + 0.05 * speedK); };
  private allyViews = new Map<number, MechView>();
  private lastPos = { x: 0, z: 0 };
  private millFans: THREE.Object3D[] | null = null;
  private breachCache: Map<string, { glow: THREE.Mesh | undefined; rift: THREE.Object3D | undefined; streaks: THREE.Object3D | undefined }> | null = null;
  private clock = new THREE.Clock();

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.AgXToneMapping; // filmic desaturating rolloff — kills the clipped plastic look
    this.renderer.toneMappingExposure = 1.42;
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
    initVoxelDebris(this.scene);
    this.cubeStructs = new CubeStructures(this.scene, this.gibs, hideStructureBodies);
    this.crate = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 1.6), new THREE.MeshToonMaterial({ color: 0xd8b04a, gradientMap: toonRamp() }));
    this.crate.visible = false;
    this.scene.add(this.crate);
    void loadVoxels().then(() => { // swap in the authored voxel crate once models land
      const geo = buildGeo('crate');
      if (!geo) return;
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      geo.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -(bb.min.z + bb.max.z) / 2);
      geo.scale(1.5, 1.5, 1.5);
      this.crate.geometry.dispose();
      this.crate.geometry = geo;
      this.crate.material = voxelMaterial();
    });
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

  /** Barn armory showroom: the mech is drawn on the bay pad while the barn menu is open nearby. */
  private armoryLight: THREE.PointLight | null = null;
  private armoryFill: THREE.SpotLight | null = null;
  private showroomBarn: { x: number; z: number } | null = null;
  private barnShell: THREE.Object3D | null = null;
  setArmoryShowroom(menuOpen: boolean, px: number, pz: number): void {
    const b = DATA.world.playerFarm.barn;
    const near = menuOpen && Math.hypot(px - b.x, pz - b.z) < 30;
    // pull the mech onto the bay pad (applied after sync in render()) so it reads as a service bay
    this.showroomBarn = near ? { x: b.x, z: b.z } : null;
    // hide the barn shell so the armory reads as an open-fronted diorama; frame the mech front-3/4
    if (!this.barnShell) this.barnShell = this.world.getObjectByName('playerBarnShell') ?? null;
    if (this.barnShell && !this.cubeStructs.playerBarnRevealed()) this.barnShell.visible = !near;
    this.cubeStructs.setBarnHidden(near); // hide the cube-barn too if it's been revealed
    this.rig.showroom = near
      ? { pos: new THREE.Vector3(b.x - 8.5, 6.9, b.z + 11.5), look: new THREE.Vector3(b.x, 4.7, b.z - 1.5) }
      : null;
    if (near && !this.armoryLight) {
      this.armoryLight = new THREE.PointLight(0xffe8c4, 75, 60, 1.4); // warm key on the mech
      this.armoryLight.position.set(b.x - 2, 8, b.z + 4);
      this.scene.add(this.armoryLight);
      this.armoryFill = new THREE.SpotLight(0xcfe0ff, 12, 40, 1.2, 0.6, 1.4); // broad soft cool fill from above-back
      this.armoryFill.position.set(b.x, 9.2, b.z - 3);
      const ft = new THREE.Object3D(); ft.position.set(b.x, 3.5, b.z); this.scene.add(ft);
      this.armoryFill.target = ft;
      this.scene.add(this.armoryFill);
    }
    if (this.armoryLight) this.armoryLight.visible = near;
    if (this.armoryFill) this.armoryFill.visible = near;
  }

  /** Route sim events to VFX/feel systems. Called from the tick loop. */
  handleEvents(events: SimEvent[], state: GameState): void {
    const V = DATA.vfx;
    for (const e of events) {
      this.fx.handleEvent(e, state);
      switch (e.type) {
        case 'shot': {
          this.rig.addTrauma((e['recoil'] as number) * V.traumaPerShotMult * 3);
          this.mechView.recoil(e['arm'] as string, e['weapon'] as string);
          // rounds hit whatever is under the crosshair: destroy trees/rocks + mark the ground
          const ad = e['aimDist'] as number | undefined;
          if (ad !== undefined && e['arm'] !== null) {
            const yaw = e['yaw'] as number;
            // the reticle's 3D point (falls back to a flat point along yaw for shooters w/o 3D aim)
            const ax = (e['aimX'] as number | undefined) ?? state.mech.pos.x + Math.sin(yaw) * ad;
            const az = (e['aimZ'] as number | undefined) ?? state.mech.pos.z + Math.cos(yaw) * ad;
            const ay = (e['aimY'] as number | undefined) ?? 0;
            // rocks/trees/props aren't sim colliders, so the aim ray sails past them and lands
            // on the terrain behind — sweep the WHOLE bullet path (one segment-distance pass)
            const mx = state.mech.pos.x, mz = state.mech.pos.z;
            destroyScatterAlong(mx + Math.sin(yaw) * 4, mz + Math.cos(yaw) * 4, ax, az, 1.9);
            breakPropsInRadius(ax, az, 2.6);
            // only scorch the dirt when the round actually lands on the ground — not when aiming up or at a wall
            if (ay < 1.8) this.fx.bulletGroundHit(ax, az);
          }
          break;
        }
        case 'bulletImpact': {
          const ix = e['x'] as number, iy = e['y'] as number, iz = e['z'] as number;
          if (e['surface'] === 'structure') { // carve real voxels out of the wall
            this.cubeStructs.damageAt(ix, iy, iz, 1.05); // head-sized bite per round; explosions carve big
          } else {
            for (let k = 0; k < 3; k++) { // small dirt chips, not big gib boxes
              spawnVoxel(ix, iy + 0.2, iz, 0.16 + Math.random() * 0.1, 0x6b5a44,
                (Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4, 2);
            }
          }
          break;
        }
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
        case 'enemyKilled': {
          const ex = e['x'] as number, ez = e['z'] as number;
          this.gibs.burst(ex, ez, 'vermin', V.gibsPerDeath);
          // the body itself blows apart into its authored voxels (gore-slider scaled)
          const kind = e['kind'] as string | undefined;
          const vn = Math.round(110 * this.gibs.goreScale);
          if (kind && vn > 0) {
            burstModelVoxels(kind, { x: ex, y: terrainHeight(ex, ez), z: ez },
              { yaw: Math.random() * Math.PI * 2, max: kind === 'big_one' || kind === 'broodmother' ? vn * 3 : vn, power: 1.1, lifeS: 5 });
          }
          break;
        }
        case 'cattleKilled': {
          const c = state.cattle.find((v) => v.id === e['id']);
          const cx = (e['x'] as number | undefined) ?? c?.pos.x;
          const cz = (e['z'] as number | undefined) ?? c?.pos.z;
          if (cx !== undefined && cz !== undefined) { this.gibs.burst(cx, cz, 'cattle', V.gibsPerDeath); this.fx.bloodSplat(cx, cz, 4); }
          break;
        }
        case 'npcKilled': {
          const n = state.npcs.find((v) => v.name === e['name']);
          if (n) { this.gibs.burst(n.pos.x, n.pos.z, 'flesh', V.gibsPerDeath); this.fx.bloodSplat(n.pos.x, n.pos.z, 4); }
          break;
        }
        case 'pilotKilled':
          this.gibs.burst(state.pilot.pos.x, state.pilot.pos.z, 'flesh', V.gibsPerDeath);
          this.fx.bloodSplat(state.pilot.pos.x, state.pilot.pos.z, 4);
          break;
        case 'structureDestroyed':
          this.cubeStructs.collapseAt(e['x'] as number, e['z'] as number); // dump remaining voxels
          this.rig.addTrauma(1);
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
        case 'sacDetonate': {
          this.rig.addTrauma(V.traumaPerExplosion);
          const r = (e['r'] as number) ?? 4;
          const exX = e['x'] as number, exZ = e['z'] as number;
          this.cubeStructs.damageAt(exX, terrainHeight(exX, exZ) + 1.5, exZ, Math.min(r, 5)); // blast carves real holes
          destroyScatterInRadius(exX, exZ, r * 1.15); // props shatter into their own voxels
          breakPropsInRadius(exX, exZ, r * 1.15);
          break;
        }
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
          const w = e['weapon'] as string | undefined;
          (this.rail.material as THREE.MeshBasicMaterial).color.setHex((e['color'] as number | undefined) ?? 0xbfe8ff);
          const width = w === 'beam_cannon' ? 2.6 : w === 'railgun' ? 1.5 : 1.0; // heavy beams read thicker
          const A = this._railA.set(e['x'] as number, e['y'] as number, e['z'] as number);
          const B = this._railB.set(e['x2'] as number, e['y2'] as number, e['z2'] as number);
          const len = A.distanceTo(B);
          this.rail.scale.set(width, width, len);
          this.rail.position.copy(A).add(B).multiplyScalar(0.5);
          this.rail.lookAt(B); // beam runs muzzle → reticle point, tilted with aim
          this.rail.visible = true;
          this.railT = 0.09;
          this.rig.addTrauma(w === 'railgun' ? 0.55 : 0.1); // rapid laser/beam don't jackhammer the camera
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
    if (!this.breachCache) { // getObjectByName is a full-graph string search — do it once, not per frame
      this.breachCache = new Map();
      for (const node of DATA.world.breachNodes) {
        const rift = this.world.getObjectByName(`rift-${node.id}`);
        this.breachCache.set(node.id, {
          glow: this.world.getObjectByName(`breach-${node.id}`)?.getObjectByName('glow') as THREE.Mesh | undefined,
          rift,
          streaks: rift?.getObjectByName('riftStreaks'),
        });
      }
    }
    for (const node of DATA.world.breachNodes) {
      const cached = this.breachCache.get(node.id);
      const glow = cached?.glow;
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
      const rift = cached?.rift;
      if (rift) {
        const open = isNight && opened.has(node.id);
        rift.visible = open;
        if (open) {
          const t = performance.now() / 1000;
          rift.scale.setScalar(1 + Math.sin(t * 0.9 + node.x * 0.01) * 0.06);
          const streaks = cached?.streaks;
          if (streaks) streaks.rotation.z = t * 0.35;
        }
      }
    }

    if (this.mechView.chassis !== state.mech.chassis) {
      this.scene.remove(this.mechView.root);
      this.mechView = buildMech(state.mech.chassis);
      this.scene.add(this.mechView.root);
      this.mechView.onStep = this.playerStep;
    }
    this.mechView.onStep ??= this.playerStep;
    this.mechView.sync(state.mech);
    // footstep audio follows the feet the player actually sees
    if (state.player.mode === 'mech') this.walkPhase = this.mechView.walkPhase;
    if (this.showroomBarn) { // stand the mech on the bay pad, 3/4 turn, no walk bob
      const b = this.showroomBarn;
      this.mechView.root.position.set(b.x, terrainHeight(b.x, b.z) + 0.3, b.z); // on the pad
      this.mechView.root.rotation.set(0, -0.3, 0); // slight 3/4 toward the door
    }
    this.mechView.setNight(state.player.mode === 'mech' && !state.mech.destroyed ? this.sky.nightAmount : 0);
    this.pilotView.sync(state, this.walkPhase);
    this.enemyView.sync(state, performance.now() / 1000);
    // kid utility drone (§9.5) — CC-BY quadcopter model streams in over the placeholder
    if (!this.droneMesh) {
      const g = new THREE.Group();
      const body = buildMesh('drone');
      if (body) {
        body.position.y = -0.4;
        g.add(body);
      } else {
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.9), new THREE.MeshToonMaterial({ color: 0xd8d0b8, gradientMap: toonRamp() })));
      }
      // single spinning tic-tac-toe (#) main rotor
      const rotor = new THREE.Group();
      rotor.name = 'rotor';
      const barMat = new THREE.MeshToonMaterial({ color: 0xc4c9d0, gradientMap: toonRamp() });
      for (const off of [-0.2, 0.2]) {
        const bx = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.1), barMat);
        bx.position.set(0, 0.55, off);
        const bz = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 1.7), barMat);
        bz.position.set(off, 0.55, 0);
        rotor.add(bx, bz);
      }
      g.add(rotor);
      this.droneMesh = g;
      this.scene.add(g);
    }
    const kd = state.kidDrone;
    this.droneMesh.visible = kd?.active === true;
    if (kd?.active) {
      const t = performance.now();
      this.droneMesh.position.set(kd.pos.x, terrainHeight(kd.pos.x, kd.pos.z) + 9 + Math.sin(t / 400) * 0.4, kd.pos.z);
      this.droneMesh.rotation.y = t / 1600; // lazy survey turn
      const rot = this.droneMesh.getObjectByName('rotor'); if (rot) rot.rotation.y = t / 45; // fast main rotor
      this.droneMesh.rotation.z = Math.sin(t / 700) * 0.06;
    }
    this.farmView.sync(state);
    syncWorldDamage(state);
    this.cubeStructs.ensure(state.structures); // build destructible cube shells once structures exist
    // neighbor mechs (§10)
    for (const a of state.allies) {
      let v = this.allyViews.get(a.id);
      if (!v || v.chassis !== a.mech.chassis) {
        if (v) this.scene.remove(v.root);
        v = buildMech(a.mech.chassis);
        this.scene.add(v.root);
        this.allyViews.set(a.id, v);
      }
      v.sync(a.mech); // gait phase is view-owned — allies animate from their own movement
      v.setNight(a.mech.destroyed ? 0 : this.sky.nightAmount);
    }
    this.fx.sync(state, dt);
    this.gibs.step(dt);
    stepVoxelDebris(dt);
    this.cubeStructs.step(dt); // detach unsupported voxel chunks (amortized flood fill)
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
