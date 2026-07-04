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
};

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

    const cowGeo = new THREE.BoxGeometry(1.6, 1.2, 2.6);
    cowGeo.translate(0, 1.1, 0);
    this.cattle = new THREE.InstancedMesh(cowGeo, new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp() }), 16);
    this.cattle.frustumCulled = false;
    scene.add(this.cattle);

    // freighter: heavy hull hovering over the depot pad on freighter day
    this.freighter = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(22, 8, 14), toon(0x6a7078));
    hull.position.y = 8;
    const belly = new THREE.Mesh(new THREE.BoxGeometry(14, 3, 9), toon(0x4a5058));
    belly.position.y = 3.5;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffb02a }));
    beacon.position.set(0, 13, 0);
    this.freighter.add(hull, belly, beacon);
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
        this.dummy.scale.set(s, s * (plot.stage === 'mature' ? 1.15 : 1), s);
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
      this.dummy.position.set(cow.pos.x, cow.dead ? -0.6 : 0, cow.pos.z);
      this.dummy.rotation.set(cow.dead ? 1.2 : 0, (cow.id * 1.7) % 6.28, 0);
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
        const bale = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 2.4, 10), toon(0xd8b04a));
        bale.rotation.z = Math.PI / 2;
        bale.position.y = 1.5;
        bale.name = 'bale';
        const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.2, 8), toon(0x3d3d3d));
        gun.rotation.x = Math.PI / 2;
        gun.position.set(0, 1.9, 1.2);
        gun.name = 'gun';
        g.add(bale, gun);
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
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), toon(0xd8b08a));
        head.position.y = h;
        g.add(body, head);
        this.scene.add(g);
        this.npcs.set(npc.id, g);
      }
      g.visible = npc.alive && !npc.inBunker;
      g.position.set(npc.pos.x, 0, npc.pos.z);
    }

    this.freighter.visible = state.freighterPresent;
    if (state.freighterPresent) this.freighter.position.y = Math.sin(performance.now() / 900) * 0.4;
  }
}
