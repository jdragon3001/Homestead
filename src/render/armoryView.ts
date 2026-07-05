// Weapon wall inside the player barn: one display model per owned weapon, tag color
// shows equipped state; chassis plaques on the side wall. Render-only, rebuilt on change.
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { toon } from './toon';

const W = DATA.world;

function displayModel(wid: string): THREE.Group {
  const g = new THREE.Group();
  const gun = 0x3d4045, steel = 0x8d9296, wood = 0x9a7448;
  const body = (w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(c));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  const tube = (r: number, len: number, c: number, x = 0, y = 0, z = 0): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), toon(c));
    m.rotation.z = Math.PI / 2; // lies horizontal along x
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  switch (wid) {
    case 'ripper_saw': {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.1, 16), toon(steel));
      disc.rotation.x = Math.PI / 2;
      g.add(disc);
      for (let t = 0; t < 8; t++) {
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 4), toon(0xc9cfd4));
        const a = (t / 8) * Math.PI * 2;
        tooth.position.set(Math.cos(a) * 0.82, Math.sin(a) * 0.82, 0);
        tooth.rotation.z = a - Math.PI / 2;
        g.add(tooth);
      }
      body(0.5, 0.32, 0.24, gun, 0.75, -0.3, 0);
      break;
    }
    case 'missile_rack': {
      for (const my of [-0.18, 0.18]) for (const mx of [-0.35, 0.05, 0.45]) tube(0.13, 0.9, gun, mx, my, 0);
      body(1.5, 0.6, 0.1, 0x5a5e63, 0, 0, -0.12);
      break;
    }
    case 'flamer': {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 10), toon(0xb03a30));
      tank.rotation.z = Math.PI / 2;
      tank.position.x = -0.4;
      g.add(tank);
      tube(0.09, 0.9, gun, 0.5, 0, 0);
      const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 8), toon(steel));
      nozzle.rotation.z = -Math.PI / 2;
      nozzle.position.set(1.05, 0, 0);
      g.add(nozzle);
      break;
    }
    case 'mortar': {
      tube(0.24, 1.3, gun, 0, 0, 0).rotation.z = Math.PI / 2 - 0.5;
      body(0.7, 0.2, 0.5, steel, -0.35, -0.45, 0);
      break;
    }
    case 'grenade_pod': {
      body(1.0, 0.7, 0.4, gun);
      for (const gx of [-0.3, 0, 0.3]) {
        const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 8), toon(0x1a1a1c));
        hole.rotation.x = Math.PI / 2;
        hole.position.set(gx, 0.12, 0.2);
        g.add(hole);
      }
      break;
    }
    case 'rail_lance': {
      tube(0.07, 1.9, 0x8fb8d8, 0, 0, 0);
      for (const rx of [-0.6, 0, 0.6]) body(0.14, 0.4, 0.2, gun, rx, 0, 0);
      break;
    }
    case 'shield_projector': case 'repair_rig': {
      const plateM = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.5, 0.25, 6), toon(wid === 'repair_rig' ? 0xc8a03c : 0x6a9ac8));
      plateM.rotation.x = Math.PI / 2;
      g.add(plateM);
      body(0.4, 0.4, 0.3, gun, 0, 0, -0.2);
      break;
    }
    default: {
      // generic gun: receiver + barrel + mag + stock
      body(0.9, 0.4, 0.3, gun);
      tube(0.09, 1.0, steel, 0.85, 0.05, 0);
      body(0.2, 0.4, 0.24, steel, -0.1, -0.35, 0);
      body(0.4, 0.26, 0.26, wood, -0.6, -0.02, 0);
    }
  }
  return g;
}

export class ArmoryView {
  private group: THREE.Group;
  private sig = '';

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    const b = W.playerFarm.barn;
    this.group.position.set(b.x, 0, b.z);
    scene.add(this.group);
  }

  sync(state: GameState): void {
    const m = state.mech;
    const equipped = [m.weapons.L.id, m.weapons.R.id, m.weapons.S?.id, m.back.id].filter(Boolean) as string[];
    const sig = state.ownedWeapons.join() + '|' + equipped.join() + '|' + state.ownedChassis.join();
    if (sig === this.sig) return;
    this.sig = sig;
    this.group.clear();
    // weapon wall: grid on the pegboard (barn-local: back wall at z −6.5, rows at rail heights)
    state.ownedWeapons.forEach((wid, i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const item = displayModel(wid);
      item.scale.setScalar(0.9);
      item.position.set(-4.8 + col * 3.2, 5.1 - row * 1.7, -6.35);
      this.group.add(item);
      const isEq = equipped.includes(wid);
      const tag = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.3, 0.06),
        new THREE.MeshBasicMaterial({ color: isEq ? 0x7ac86a : 0x6a6258 }),
      );
      tag.position.set(-4.8 + col * 3.2, 4.35 - row * 1.7, -6.4);
      this.group.add(tag);
    });
    // chassis plaques on the left wall
    state.ownedChassis.forEach((cid, i) => {
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.4, 1.8), toon(0x5a4a3a));
      plaque.position.set(-7.7, 3.4, -3 + i * 2.4);
      const sil = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.8, 1.0),
        toon(cid === m.chassis ? 0x7ac86a : 0x8a8577),
      );
      sil.position.set(-7.62, 3.5, -3 + i * 2.4);
      this.group.add(plaque, sil);
    });
  }
}
