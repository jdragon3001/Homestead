// Farm & valley-life rendering: instanced crops, cattle, sprinklers, turrets, freighter, family NPCs.
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { toon, toonRamp } from './toon';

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
  // body + head + 4 stub legs fused for instancing
  const parts: THREE.BufferGeometry[] = [];
  const body = new THREE.BoxGeometry(1.5, 1.1, 2.5);
  body.translate(0, 1.25, 0);
  parts.push(body);
  const head = new THREE.BoxGeometry(0.7, 0.7, 0.8);
  head.translate(0, 1.55, 1.55);
  parts.push(head);
  const snout = new THREE.BoxGeometry(0.5, 0.35, 0.3);
  snout.translate(0, 1.35, 2.0);
  parts.push(snout);
  for (const [lx, lz] of [[-0.5, -0.9], [0.5, -0.9], [-0.5, 0.9], [0.5, 0.9]] as const) {
    const leg = new THREE.BoxGeometry(0.28, 0.8, 0.28);
    leg.translate(lx, 0.4, lz);
    parts.push(leg);
  }
  // manual merge (positions+normals), same trick as enemyView
  const nonIdx = parts.map((g) => g.toNonIndexed());
  let total = 0;
  for (const g of nonIdx) total += g.getAttribute('position').count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  let off = 0;
  for (const g of nonIdx) {
    pos.set(g.getAttribute('position').array as Float32Array, off * 3);
    nor.set(g.getAttribute('normal').array as Float32Array, off * 3);
    off += g.getAttribute('position').count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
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

  constructor(private scene: THREE.Scene) {
    const geo = new THREE.ConeGeometry(0.5, 1.6, 5);
    geo.translate(0, 0.8, 0);
    this.plants = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp() }), MAX_PLANTS);
    this.plants.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plants.frustumCulled = false;
    this.plants.count = 0;
    scene.add(this.plants);

    this.cattle = new THREE.InstancedMesh(cowGeo(), new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp() }), 16);
    this.cattle.frustumCulled = false;
    this.cattle.castShadow = true;
    scene.add(this.cattle);

    // freighter: heavy hull hovering over the depot pad on freighter day
    this.freighter = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(22, 8, 14), toon(0x6a7078));
    hull.position.y = 8;
    hull.castShadow = true;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(8, 5, 5), toon(0x7d858e));
    nose.position.set(0, 8, 9);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(6, 2.4, 3), toon(0x9aa3ab));
    bridge.position.set(0, 13, 4);
    const bridgeGlass = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.4), new THREE.MeshBasicMaterial({ color: 0x8fd8e8 }));
    bridgeGlass.position.set(0, 13, 5.55);
    const belly = new THREE.Mesh(new THREE.BoxGeometry(14, 3, 9), toon(0x4a5058));
    belly.position.y = 3.5;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffb02a }));
    beacon.position.set(0, 13, 0);
    beacon.name = 'beacon';
    const thrusterMat = new THREE.MeshBasicMaterial({ color: 0x7ac8ff, transparent: true, opacity: 0.7 });
    for (const [tx, tz] of [[-9, -5], [9, -5], [-9, 5], [9, 5]] as const) {
      const t = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.6, 8), thrusterMat);
      t.rotation.x = Math.PI;
      t.position.set(tx, 3.2, tz);
      t.name = 'thruster';
      this.freighter.add(t);
    }
    // stenciled hull stripe
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(20, 1.6), new THREE.MeshBasicMaterial({ color: 0xd8b04a }));
    stripe.position.set(0, 8, 7.05);
    this.freighter.add(hull, nose, bridge, bridgeGlass, belly, beacon, stripe);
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

    // cattle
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

    // sprinklers
    while (this.sprinklers.length < state.sprinklers.length) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 6), toon(0x8d9296));
      pole.position.y = 0.8;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), toon(0x4a8ad8));
      head.position.y = 1.7;
      g.add(pole, head);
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

    // family NPCs
    for (const npc of state.npcs) {
      let g = this.npcs.get(npc.id);
      if (!g) {
        g = new THREE.Group();
        const h = npc.role === 'kid' ? 1.1 : 1.6;
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, h * 0.55, 4, 8), toon(npc.role === 'spouse' ? 0x8a4a6a : 0x4a7a8a));
        body.position.y = h * 0.55;
        body.castShadow = true;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), toon(0xd8b08a));
        head.position.y = h;
        const hat = npc.role === 'kid'
          ? new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xc85a3c))
          : new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.1, 10), toon(0xd8c090));
        hat.position.y = h + (npc.role === 'kid' ? 0.06 : 0.16);
        g.add(body, head, hat);
        this.scene.add(g);
        this.npcs.set(npc.id, g);
      }
      g.visible = npc.alive && !npc.inBunker;
      const bob = Math.abs(Math.sin(performance.now() / 220 + npc.id)) * 0.05;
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
      }
    } else {
      for (const g of this.sprinklers) {
        const spray = g.getObjectByName('spray');
        if (spray) spray.visible = false;
      }
    }
  }
}
