// Farm & valley-life rendering: instanced crops, cattle, sprinklers, turrets, freighter, family NPCs.
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { toon, toonRamp } from './toon';
import { mergeGeos } from './enemyView';
import { loadSkinned, findClip, type SkinnedModel } from './models';
import { slab } from './mechView';

const MAX_PLANTS = 4 * 8 * 8 + 16;

const CROP_COLORS: Record<string, number> = {
  quickroot: 0xd8843c,
  dome_wheat: 0xe8c86a,
  sugarleaf: 0x8fd44c,
  glasscorn: 0xa8e8e0,
};

// per-crop silhouette via non-uniform scale of the shared cone (wheat tall, quickroot squat, sugarleaf bushy)
const CROP_SHAPE: Record<string, [number, number, number]> = {
  quickroot: [1.25, 0.6, 1.25],
  dome_wheat: [0.6, 1.7, 0.6],
  sugarleaf: [1.15, 1.0, 1.15],
  glasscorn: [0.5, 2.1, 0.5],
};

function cowGeo(): THREE.BufferGeometry {
  // sculpted holstein: body + spots + head + snout + ears + horns + tail + udder, fused
  const parts: THREE.BufferGeometry[] = [];
  const tones: number[] = [];
  const add = (geo: THREE.BufferGeometry, tone: number) => { parts.push(geo); tones.push(tone); };
  const body = new THREE.BoxGeometry(1.5, 1.1, 2.5);
  body.translate(0, 1.25, 0);
  add(body, 0xf2eee6);
  // hide spots: thin dark slabs on the flanks
  for (const [sx, sy, sz, w, hh] of [[-0.76, 1.4, 0.5, 0.02, 0.55], [0.76, 1.2, -0.4, 0.02, 0.7], [-0.76, 1.1, -0.7, 0.02, 0.45], [0.76, 1.5, 0.7, 0.02, 0.4]] as const) {
    const spot = new THREE.BoxGeometry(w, hh, hh * 1.4);
    spot.translate(sx, sy, sz);
    add(spot, 0x2e2a28);
  }
  const back = new THREE.BoxGeometry(1.52, 0.06, 1.1);
  back.translate(0, 1.82, -0.3);
  add(back, 0x2e2a28);
  const head = new THREE.BoxGeometry(0.7, 0.7, 0.8);
  head.translate(0, 1.55, 1.55);
  add(head, 0xf2eee6);
  const snout = new THREE.BoxGeometry(0.5, 0.35, 0.3);
  snout.translate(0, 1.35, 2.0);
  add(snout, 0xe8b8a8);
  for (const es of [-1, 1]) {
    const ear = new THREE.BoxGeometry(0.28, 0.12, 0.2);
    ear.translate(es * 0.48, 1.75, 1.5);
    add(ear, 0xe0d8c8);
    const horn = new THREE.ConeGeometry(0.06, 0.22, 5);
    horn.rotateZ(-es * 0.7);
    horn.translate(es * 0.3, 1.98, 1.45);
    add(horn, 0xe8e0c8);
  }
  const tail = new THREE.CylinderGeometry(0.04, 0.06, 0.9, 4);
  tail.rotateX(0.35);
  tail.translate(0, 1.35, -1.35);
  add(tail, 0xd8d0c0);
  const udder = new THREE.SphereGeometry(0.3, 6, 5);
  udder.translate(0, 0.72, -0.55);
  add(udder, 0xf0c8b8);
  for (const [lx, lz] of [[-0.5, -0.9], [0.5, -0.9], [-0.5, 0.9], [0.5, 0.9]] as const) {
    const hoof = new THREE.BoxGeometry(0.3, 0.18, 0.3);
    hoof.translate(lx, 0.09, lz);
    add(hoof, 0x3a342e);
    const leg = new THREE.BoxGeometry(0.28, 0.8, 0.28);
    leg.translate(lx, 0.4, lz);
    add(leg, 0xf2eee6);
  }
  // manual merge (positions+normals), same trick as enemyView
  return mergeGeos(parts, tones);
}

interface Actor {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  current: string | null;
  lastX: number;
  lastZ: number;
  dead: boolean;
}

function playAction(a: Actor, name: string, clip: THREE.AnimationClip | null, fade = 0.25, once = false): void {
  if (a.current === name || !clip) return;
  let act = a.actions.get(name);
  if (!act) {
    act = a.mixer.clipAction(clip);
    a.actions.set(name, act);
  }
  if (once) {
    act.setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = true;
  }
  const prev = a.current ? a.actions.get(a.current) : undefined;
  act.reset().fadeIn(fade).play();
  prev?.fadeOut(fade);
  a.current = name;
}

export class FarmView {
  private plants: THREE.InstancedMesh;
  private dirt: THREE.Mesh[] = [];
  private cattle: THREE.InstancedMesh;
  private sprinklers: THREE.Group[] = [];
  private turrets = new Map<number, THREE.Group>();
  private npcs = new Map<number, THREE.Group>();
  private freighter: THREE.Group;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  // skinned CC0 actors (cow/farmer) take over from procedural once loaded
  private cowModel: SkinnedModel | null = null;
  private cowActors = new Map<number, Actor>();
  private npcModel: SkinnedModel | null = null;
  private npcActors = new Map<number, Actor>();
  private lastAnimT = performance.now();

  constructor(private scene: THREE.Scene) {
    loadSkinned('cow_a', { height: 1.9 })
      .then((m) => { this.cowModel = m; })
      .catch((err: unknown) => console.warn('cow model failed, procedural stays', err));
    loadSkinned('farmer', { height: 1.75 })
      .then((m) => { this.npcModel = m; })
      .catch((err: unknown) => console.warn('farmer model failed, procedural stays', err));
    const geo = new THREE.ConeGeometry(0.5, 1.6, 5);
    geo.translate(0, 0.8, 0);
    this.plants = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp() }), MAX_PLANTS);
    this.plants.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plants.frustumCulled = false;
    this.plants.count = 0;
    scene.add(this.plants);

    this.cattle = new THREE.InstancedMesh(cowGeo(), new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp(), vertexColors: true }), 16);
    this.cattle.frustumCulled = false;
    this.cattle.castShadow = true;
    scene.add(this.cattle);

    // freighter: chamfered heavy hauler hovering over the depot pad (same armor
    // language as the mech — rounded slabs, layered plates, visible engine pods)
    this.freighter = new THREE.Group();
    const hull = slab(22, 7.5, 14, 0x6a7078);
    hull.position.y = 8;
    const hullPlate = slab(18, 5.5, 1.2, 0x596068);
    hullPlate.position.set(0, 8, 7.2);
    const nose = slab(9, 5, 6, 0x7d858e);
    nose.position.set(0, 7.6, 10.5);
    const chin = slab(6, 2.2, 3.2, 0x4a5058);
    chin.position.set(0, 5.2, 11.5);
    const bridge = slab(6.5, 2.6, 3.4, 0x9aa3ab);
    bridge.position.set(0, 13, 4);
    const bridgeGlass = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.5), new THREE.MeshBasicMaterial({ color: 0x9fe0f0 }));
    bridgeGlass.position.set(0, 13.1, 5.75);
    const belly = slab(15, 3.2, 9.5, 0x4a5058);
    belly.position.y = 3.6;
    // cargo containers lashed to the rear deck
    for (const [cx, cz, ch, ccol] of [[-4.5, -3.5, 2.2, 0xa8543a], [0, -4.2, 2.6, 0x5a7a52], [4.6, -3.2, 2.0, 0xb08a4a]] as const) {
      const box = slab(4.2, ch, 4.6, ccol);
      box.position.set(cx, 11.75 + ch / 2 + 0.1, cz);
      this.freighter.add(box);
    }
    // engine pods: side drums w/ intake rings
    for (const px of [-12.2, 12.2]) {
      const podGeo = new THREE.CylinderGeometry(2.1, 2.1, 7.5, 12);
      const pod = new THREE.Mesh(podGeo, toon(0x596068));
      pod.rotation.x = Math.PI / 2;
      pod.position.set(px, 7.2, -1);
      pod.castShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.28, 8, 16), toon(0x3c4046));
      ring.position.set(px, 7.2, 2.8);
      const glowCone = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.2, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.3, 2.2), transparent: true, opacity: 0.75 }));
      glowCone.rotation.x = Math.PI / 2;
      glowCone.position.set(px, 7.2, -5.6);
      glowCone.name = 'thruster';
      this.freighter.add(pod, ring, glowCone);
    }
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffb02a }));
    beacon.position.set(0, 14.6, 4);
    beacon.name = 'beacon';
    const thrusterMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.4, 2.4), transparent: true, opacity: 0.7 });
    for (const [tx, tz] of [[-8, -4.5], [8, -4.5], [-8, 4.5], [8, 4.5]] as const) {
      const t = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.6, 8), thrusterMat);
      t.rotation.x = Math.PI;
      t.position.set(tx, 2.6, tz);
      t.name = 'thruster';
      this.freighter.add(t);
    }
    // stenciled hull stripe
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(19, 1.5), new THREE.MeshBasicMaterial({ color: 0xd8b04a }));
    stripe.position.set(0, 8.2, 7.85);
    this.freighter.add(hull, hullPlate, nose, chin, bridge, bridgeGlass, belly, beacon, stripe);
    this.freighter.position.set(DATA.world.depot.x, 0, DATA.world.depot.z);
    this.freighter.visible = false;
    scene.add(this.freighter);
  }

  private plotDirt(state: GameState): void {
    while (this.dirt.length < state.plots.length) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(DATA.economy.plotSizeM, DATA.economy.plotSizeM),
        new THREE.MeshToonMaterial({ color: 0x7a5a3a, gradientMap: toonRamp() }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.03;
      this.scene.add(m);
      this.dirt.push(m);
    }
    for (let i = 0; i < this.dirt.length; i++) {
      const plot = state.plots[i];
      const mesh = this.dirt[i]!;
      mesh.visible = plot !== undefined;
      if (plot) mesh.position.set(plot.x + DATA.economy.plotSizeM / 2, 0.03, plot.z + DATA.economy.plotSizeM / 2);
    }
  }

  sync(state: GameState): void {
    this.plotDirt(state);

    // plants
    let n = 0;
    for (const plot of state.plots) {
      if (plot.crop === null) continue;
      const def = DATA.crops[plot.crop as keyof typeof DATA.crops];
      const growth = plot.stage === 'mature' ? 1 : Math.min(1, plot.nightsGrown / def.growNights);
      for (const pl of plot.plants) {
        if (!pl.alive || n >= MAX_PLANTS) continue;
        this.dummy.position.set(plot.x + pl.ox, 0, plot.z + pl.oz);
        const s = 0.25 + growth * 0.75;
        const shape = CROP_SHAPE[plot.crop] ?? [1, 1, 1];
        const sway = plot.stage === 'mature' ? 1 + Math.sin(performance.now() / 800 + pl.ox + pl.oz) * 0.04 : 1;
        this.dummy.scale.set(s * shape[0], s * shape[1] * (plot.stage === 'mature' ? 1.15 : 1) * sway, s * shape[2]);
        this.dummy.rotation.set(0, (pl.ox * 7 + pl.oz * 13) % 3, 0);
        this.dummy.updateMatrix();
        this.plants.setMatrixAt(n, this.dummy.matrix);
        this.color.set(CROP_COLORS[plot.crop] ?? 0x88c44c);
        if (plot.stage !== 'mature') this.color.lerp(new THREE.Color(0x4a7a3a), 0.5 * (1 - growth));
        this.plants.setColorAt(n, this.color);
        n++;
      }
    }
    this.plants.count = n;
    this.plants.instanceMatrix.needsUpdate = true;
    if (this.plants.instanceColor) this.plants.instanceColor.needsUpdate = true;

    // cattle — skinned animated cows once the model is in; instanced fallback until then
    const animDt = Math.min(0.1, (performance.now() - this.lastAnimT) / 1000);
    this.lastAnimT = performance.now();
    if (this.cowModel) {
      this.cattle.count = 0;
      this.cattle.instanceMatrix.needsUpdate = true;
      const seen = new Set<number>();
      for (const cow of state.cattle) {
        seen.add(cow.id);
        let a = this.cowActors.get(cow.id);
        if (!a) {
          const { root, mixer, clips } = this.cowModel.spawn();
          // herd variety: every other cow gets a cream hide
          if (cow.id % 2 === 0) {
            const hide: Record<string, number> = { Main: 0xcdbfa5, Main_Light: 0xe8e0d0 };
            root.traverse((o) => {
              if (o instanceof THREE.Mesh) {
                const mats = Array.isArray(o.material) ? o.material : [o.material];
                o.material = (Array.isArray(o.material)
                  ? mats.map(recow)
                  : recow(mats[0]!)) as THREE.Material;
                function recow(mm: THREE.Material): THREE.Material {
                  const target = hide[mm.name];
                  if (target === undefined) return mm;
                  const c = (mm as THREE.MeshToonMaterial).clone();
                  c.color.set(target);
                  return c;
                }
              }
            });
          }
          a = { root, mixer, actions: new Map(), current: null, lastX: cow.pos.x, lastZ: cow.pos.z, dead: false };
          this.scene.add(root);
          this.cowActors.set(cow.id, a);
          playAction(a, 'idle', findClip(clips, 'Idle', 'Idle_2'));
        }
        const clips = this.cowModel.clips;
        const grown = 0.5 + 0.5 * Math.min(1, cow.ageWeeks / DATA.economy.cattleMatureWeeks);
        a.root.scale.setScalar(grown);
        a.root.position.set(cow.pos.x, 0, cow.pos.z);
        if (cow.dead) {
          if (!a.dead) {
            a.dead = true;
            playAction(a, 'death', findClip(clips, 'Death'), 0.15, true);
          }
        } else {
          a.root.rotation.y = (cow.id * 1.7) % 6.28;
          const moved = Math.hypot(cow.pos.x - a.lastX, cow.pos.z - a.lastZ);
          if (moved > 0.02) playAction(a, 'walk', findClip(clips, 'Walk'));
          else playAction(a, (cow.id + Math.floor(performance.now() / 9000)) % 3 === 0 ? 'eat' : 'idle',
            (cow.id + Math.floor(performance.now() / 9000)) % 3 === 0 ? findClip(clips, 'Eating') : findClip(clips, 'Idle', 'Idle_2'), 0.6);
        }
        a.lastX = cow.pos.x;
        a.lastZ = cow.pos.z;
        a.mixer.update(animDt);
      }
      for (const [id, a] of this.cowActors) {
        if (!seen.has(id)) {
          this.scene.remove(a.root);
          this.cowActors.delete(id);
        }
      }
    } else {
      let c = 0;
      for (const cow of state.cattle) {
        if (c >= 16) break;
        const graze = cow.dead ? 0 : Math.sin(performance.now() / 1400 + cow.id * 2.3) * 0.05;
        this.dummy.position.set(cow.pos.x, (cow.dead ? -0.6 : 0) + Math.abs(graze), cow.pos.z);
        this.dummy.rotation.set((cow.dead ? 1.2 : 0) + graze, (cow.id * 1.7) % 6.28, 0);
        const grown = 0.5 + 0.5 * Math.min(1, cow.ageWeeks / DATA.economy.cattleMatureWeeks);
        this.dummy.scale.setScalar(grown);
        this.dummy.updateMatrix();
        this.cattle.setMatrixAt(c, this.dummy.matrix);
        this.color.set(cow.dead ? 0x775555 : 0xe8e2d8);
        this.cattle.setColorAt(c, this.color);
        c++;
      }
      this.cattle.count = c;
      this.cattle.instanceMatrix.needsUpdate = true;
      if (this.cattle.instanceColor) this.cattle.instanceColor.needsUpdate = true;
    }

    // sprinklers
    while (this.sprinklers.length < state.sprinklers.length) {
      const g = new THREE.Group();
      // farm impact sprinkler: tripod base, riser pipe, valve wheel, spinning T-head
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.3, 8), toon(0x5a6068));
      base.position.y = 0.15;
      for (let li = 0; li < 3; li++) {
        const legA = (li / 3) * Math.PI * 2;
        const tleg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.9, 5), toon(0x4a5058));
        tleg.position.set(Math.cos(legA) * 0.38, 0.35, Math.sin(legA) * 0.38);
        tleg.rotation.z = Math.cos(legA) * 0.55;
        tleg.rotation.x = -Math.sin(legA) * 0.55;
        g.add(tleg);
      }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.5, 8), toon(0x8d9296));
      pole.position.y = 0.95;
      const valve = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 6, 12), toon(0xb03a30));
      valve.rotation.x = Math.PI / 2;
      valve.position.y = 0.85;
      const headHub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.28, 8), toon(0x4a8ad8));
      headHub.position.y = 1.78;
      const headArms = new THREE.Group();
      headArms.name = 'head';
      const armGeo = new THREE.CylinderGeometry(0.045, 0.045, 1.15, 5);
      armGeo.rotateZ(Math.PI / 2);
      const armMesh = new THREE.Mesh(armGeo, toon(0x4a8ad8));
      const nozL = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 5), toon(0x2f6ea8));
      nozL.rotation.z = -Math.PI / 2;
      nozL.position.set(0.62, 0.06, 0);
      const nozR = nozL.clone();
      nozR.rotation.z = Math.PI / 2;
      nozR.position.x = -0.62;
      headArms.add(armMesh, nozL, nozR);
      headArms.position.y = 1.92;
      g.add(base, pole, valve, headHub, headArms);
      this.scene.add(g);
      this.sprinklers.push(g);
    }
    for (let i = 0; i < this.sprinklers.length; i++) {
      const sp = state.sprinklers[i];
      const g = this.sprinklers[i]!;
      g.visible = sp !== undefined;
      if (sp) {
        g.position.set(sp.x, 0, sp.z);
        g.rotation.z = sp.destroyed ? 1.4 : 0;
      }
    }

    // turrets
    for (const t of state.turrets) {
      let g = this.turrets.get(t.id);
      if (!g) {
        g = new THREE.Group();
        // body varies by kind (§9.2)
        let body: THREE.Mesh;
        if (t.kind === 'water_tank_autocannon') {
          body = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 3.4, 10), toon(0x8a9aa8));
          body.position.y = 1.7;
        } else if (t.kind === 'flak_post') {
          body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 1.8), toon(0x5a6a4a));
          body.position.y = 1.1;
        } else if (t.kind === 'tesla_fence') {
          body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3.2, 6), toon(0x40c8e8));
          body.position.y = 1.6;
        } else {
          body = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 2.4, 10), toon(0xd8b04a));
          body.rotation.z = Math.PI / 2;
          body.position.y = 1.5;
        }
        body.name = 'bale';
        const gunGeo = t.kind === 'flak_post'
          ? new THREE.CylinderGeometry(0.12, 0.15, 2.6, 8)
          : new THREE.CylinderGeometry(0.16, 0.2, 2.2, 8);
        const gun = new THREE.Mesh(gunGeo, toon(0x3d3d3d));
        gun.rotation.x = t.kind === 'flak_post' ? Math.PI / 4 : Math.PI / 2; // flak points skyward
        gun.position.set(0, t.kind === 'flak_post' ? 2.6 : 1.9, 1.2);
        gun.name = 'gun';
        if (t.kind === 'tesla_fence') gun.visible = false;
        g.add(body, gun);
        this.scene.add(g);
        this.turrets.set(t.id, g);
      }
      g.position.set(t.x, 0, t.z);
      const gun = g.getObjectByName('gun')!;
      gun.visible = t.revealed && !t.destroyed;
      g.rotation.z = t.destroyed ? 0.5 : 0;
      g.scale.y = t.destroyed ? 0.5 : 1;
    }
    for (const [id, g] of this.turrets) {
      if (!state.turrets.some((t) => t.id === id)) {
        this.scene.remove(g);
        this.turrets.delete(id);
      }
    }

    // family NPCs — skinned farmers once loaded (per-role clothing tint, kids smaller)
    if (this.npcModel) {
      const seen = new Set<number>();
      for (const npc of state.npcs) {
        seen.add(npc.id);
        let a = this.npcActors.get(npc.id);
        if (!a) {
          const old = this.npcs.get(npc.id);
          if (old) {
            this.scene.remove(old);
            this.npcs.delete(npc.id);
          }
          const { root, mixer, clips } = this.npcModel.spawn();
          const kid = npc.role === 'kid';
          const shirt = npc.role === 'spouse' ? 0x8a4a6a : kid ? 0xc8a03c : 0x4a7a8a;
          root.traverse((o) => {
            if (o instanceof THREE.Mesh) {
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              o.material = (Array.isArray(o.material)
                ? mats.map((m) => retint(m as THREE.MeshToonMaterial))
                : retint(mats[0] as THREE.MeshToonMaterial)) as THREE.Material;
              function retint(m: THREE.MeshToonMaterial): THREE.Material {
                if (m.name !== 'Red') return m;
                const c = m.clone();
                c.color.set(shirt);
                return c;
              }
            }
          });
          if (kid) root.scale.setScalar(0.65);
          a = { root, mixer, actions: new Map(), current: null, lastX: npc.pos.x, lastZ: npc.pos.z, dead: false };
          this.scene.add(root);
          this.npcActors.set(npc.id, a);
          playAction(a, 'idle', findClip(this.npcModel.clips, 'Idle_Neutral', 'Idle'));
        }
        a.root.visible = npc.alive && !npc.inBunker;
        if (a.root.visible) {
          const clips = this.npcModel.clips;
          const moved = Math.hypot(npc.pos.x - a.lastX, npc.pos.z - a.lastZ);
          if (moved > 0.003) {
            playAction(a, 'walk', findClip(clips, 'Walk', 'Run'), 0.2);
            a.root.rotation.y = Math.atan2(npc.pos.x - a.lastX, npc.pos.z - a.lastZ);
          } else {
            playAction(a, 'idle', findClip(clips, 'Idle_Neutral', 'Idle'), 0.4);
          }
          a.root.position.set(npc.pos.x, 0, npc.pos.z);
          a.mixer.update(animDt);
        }
        a.lastX = npc.pos.x;
        a.lastZ = npc.pos.z;
      }
      for (const [id, a] of this.npcActors) {
        if (!seen.has(id)) {
          this.scene.remove(a.root);
          this.npcActors.delete(id);
        }
      }
    } else
    for (const npc of state.npcs) {
      let g = this.npcs.get(npc.id);
      if (!g) {
        // articulated little farmer: legs, overalls torso, shirt arms, head w/ hat variant
        g = new THREE.Group();
        const kid = npc.role === 'kid';
        const h = kid ? 1.1 : 1.6;
        const shirt = npc.role === 'spouse' ? 0x8a4a6a : kid ? 0xc8a03c : 0x4a7a8a;
        const overall = 0x3a5a80;
        const skin = 0xd8b08a;
        for (const lsd of [-1, 1]) {
          const legM = new THREE.Mesh(new THREE.BoxGeometry(0.15, h * 0.42, 0.16), toon(overall));
          legM.position.set(lsd * 0.1, h * 0.21, 0);
          legM.name = lsd < 0 ? 'legL' : 'legR';
          const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.24), toon(0x4a3828));
          boot.position.set(lsd * 0.1, 0.05, 0.03);
          g.add(legM, boot);
        }
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, h * 0.38, 0.26), toon(shirt));
        torso.position.y = h * 0.6;
        torso.castShadow = true;
        const bib = new THREE.Mesh(new THREE.BoxGeometry(0.3, h * 0.3, 0.06), toon(overall));
        bib.position.set(0, h * 0.56, 0.14);
        for (const asd of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.11, h * 0.34, 0.12), toon(shirt));
          arm.position.set(asd * 0.28, h * 0.6, 0);
          arm.name = asd < 0 ? 'armL' : 'armR';
          const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 5, 4), toon(skin));
          hand.position.set(asd * 0.28, h * 0.4, 0);
          g.add(arm, hand);
        }
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), toon(skin));
        head.position.y = h;
        const hat = kid
          ? new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xc85a3c))
          : new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.1, 10), toon(0xd8c090));
        hat.position.y = h + (kid ? 0.06 : 0.16);
        g.add(torso, bib, head, hat);
        if (!kid) {
          const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.16, 8), toon(0xd8c090));
          crown.position.y = h + 0.25;
          g.add(crown);
        } else {
          const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.16), toon(0xc85a3c));
          brim.position.set(0, h + 0.05, 0.22);
          g.add(brim);
        }
        this.scene.add(g);
        this.npcs.set(npc.id, g);
      }
      g.visible = npc.alive && !npc.inBunker;
      const t = performance.now() / 220 + npc.id;
      const bob = Math.abs(Math.sin(t)) * 0.05;
      const sw = Math.sin(t) * 0.3; // limb swing sells the stride
      for (const [nm, ph] of [['legL', 1], ['legR', -1], ['armL', -1], ['armR', 1]] as const) {
        const limb = g.getObjectByName(nm);
        if (limb) limb.rotation.x = sw * ph;
      }
      g.position.set(npc.pos.x, bob, npc.pos.z);
    }

    this.freighter.visible = state.freighterPresent;
    if (state.freighterPresent) {
      this.freighter.position.y = Math.sin(performance.now() / 900) * 0.4;
      const beacon = this.freighter.getObjectByName('beacon') as THREE.Mesh;
      (beacon.material as THREE.MeshBasicMaterial).color.setHex(Math.sin(performance.now() / 300) > 0 ? 0xffb02a : 0x804d10);
      for (const o of this.freighter.children) {
        if (o.name === 'thruster') o.scale.y = 0.85 + Math.sin(performance.now() / 90 + o.position.x) * 0.2;
      }
    }

    // sprinkler spray while plots are watered by day
    if (state.time.phase === 'day') {
      for (let i = 0; i < this.sprinklers.length; i++) {
        const g = this.sprinklers[i]!;
        const sp = state.sprinklers[i];
        let spray = g.getObjectByName('spray') as THREE.Mesh | undefined;
        if (!spray) {
          spray = new THREE.Mesh(
            new THREE.ConeGeometry(1.6, 0.5, 10, 1, true),
            new THREE.MeshBasicMaterial({ color: 0x9ad8f0, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
          );
          spray.name = 'spray';
          spray.position.y = 1.75;
          g.add(spray);
        }
        spray.visible = !!sp && !sp.destroyed;
        spray.rotation.y = performance.now() / 400;
        const head = g.getObjectByName('head');
        if (head) head.rotation.y = spray.visible ? performance.now() / 400 : 0;
      }
    } else {
      for (const g of this.sprinklers) {
        const spray = g.getObjectByName('spray');
        if (spray) spray.visible = false;
      }
    }
  }
}
