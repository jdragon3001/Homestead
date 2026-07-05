// Procedural Workhorse: chunky welded-plate silhouette (Overview §2), named parts for
// locational damage viz. Articulated hip/knee walk cycle, arm recoil, damage sparks (§4.1).
import * as THREE from 'three';
import type { GameState } from '../sim/state';
import { toon } from './toon';
import { terrainHeight } from './terrain';

export interface MechView {
  root: THREE.Group;
  parts: Record<'cab' | 'lArm' | 'rArm' | 'lLeg' | 'rLeg', THREE.Group>;
  recoil(slot: string): void;
  sync(state: GameState, walkPhase: number): void;
}

function plate(w: number, h: number, d: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(color));
  m.castShadow = true;
  return m;
}

export function buildMech(): MechView {
  const hull = 0xc7873c; // mismatched rust-orange paint
  const dark = 0x5a4632;
  const steel = 0x8d9296;

  const root = new THREE.Group();

  // articulated legs: hip pivot at y≈3.05, knee subgroup pivot below it
  const lLeg = new THREE.Group();
  const rLeg = new THREE.Group();
  const knees: THREE.Group[] = [];
  for (const [leg, side] of [[lLeg, -1], [rLeg, 1]] as const) {
    leg.position.set(side * 1.1, 3.05, 0);
    const hip = plate(1.0, 0.8, 1.0, steel);
    hip.position.y = 0;
    const thigh = plate(0.9, 1.6, 1.1, dark);
    thigh.position.y = -0.85;
    const knee = new THREE.Group();
    knee.position.y = -1.6;
    const shin = plate(0.8, 1.7, 1.4, steel);
    shin.position.y = -0.65;
    const foot = plate(1.3, 0.5, 2.1, dark);
    foot.position.set(0, -1.35, 0.25);
    knee.add(shin, foot);
    knees.push(knee);
    leg.add(hip, thigh, knee);
    root.add(leg);
  }

  const cab = new THREE.Group();
  const chest = plate(3.6, 2.6, 2.6, hull);
  chest.position.y = 4.6;
  const belly = plate(2.6, 1.0, 2.2, dark);
  belly.position.y = 3.2;
  const window = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.0, 0.2), new THREE.MeshBasicMaterial({ color: 0x8fd8e8 }));
  window.position.set(0, 4.9, 1.35);
  const cap = plate(2.8, 0.6, 2.0, dark);
  cap.position.y = 6.1;
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.6, 6), toon(0x3d3d3d));
  exhaust.position.set(-1.4, 6.6, -0.8);
  const exhaust2 = exhaust.clone();
  exhaust2.position.x = -1.0;
  // welded patch plates for the farm-machine look
  const patch1 = plate(1.2, 0.9, 0.12, 0xa8743c);
  patch1.position.set(1.0, 5.2, 1.32);
  const patch2 = plate(0.9, 1.2, 0.12, 0x8a6a3f);
  patch2.position.set(-1.2, 4.2, 1.32);
  cab.add(chest, belly, window, cap, exhaust, exhaust2, patch1, patch2);
  root.add(cab);

  const lArm = new THREE.Group();
  const rArm = new THREE.Group();
  const armInner: Record<string, THREE.Group> = {};
  for (const [arm, side, key] of [[lArm, -1, 'L'], [rArm, 1, 'R']] as const) {
    const inner = new THREE.Group(); // recoil offset target
    const shoulder = plate(1.3, 1.3, 1.5, dark);
    shoulder.position.set(side * 2.5, 5.4, 0);
    const limb = plate(0.9, 0.9, 2.6, hull);
    limb.position.set(side * 2.5, 4.7, 0.6);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.8, 8), toon(0x3d3d3d));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(side * 2.5, 4.7, 2.3);
    barrel.name = 'barrel';
    inner.add(shoulder, limb, barrel);
    arm.add(inner);
    armInner[key] = inner;
    root.add(arm);
  }
  // shoulder mount block (S weapon sits here visually)
  const shoulderMount = plate(1.2, 0.8, 1.6, steel);
  shoulderMount.position.set(0, 6.6, -0.4);
  cab.add(shoulderMount);

  const parts = { cab, lArm, rArm, lLeg, rLeg };

  // per-part material instances so damage tinting is independent
  for (const group of Object.values(parts)) {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = (o.material as THREE.Material).clone();
    });
  }

  // damage sparks: one flicker box per part, shown under 60% HP (§4.1 panels/sparks tier)
  const sparks = new Map<string, THREE.Mesh>();
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd76a });
  const sparkAnchors: Record<string, [number, number, number]> = {
    cab: [0.8, 5.6, 1.0], lArm: [-2.5, 5.0, 1.2], rArm: [2.5, 5.0, 1.2], lLeg: [-1.1, 1.6, 0.6], rLeg: [1.1, 1.6, 0.6],
  };
  for (const [key, [sx, sy, sz]] of Object.entries(sparkAnchors)) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), sparkMat);
    sp.position.set(sx, sy, sz);
    sp.visible = false;
    root.add(sp);
    sparks.set(key, sp);
  }

  const smoke = new THREE.Mesh(
    new THREE.SphereGeometry(0.8, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.5, depthWrite: false }),
  );
  smoke.visible = false;
  root.add(smoke);

  const recoilT: Record<string, number> = { L: 0, R: 0, S: 0 };
  function recoil(slot: string): void {
    if (slot in recoilT) recoilT[slot] = 1;
  }

  const damageTint = new THREE.Color();
  let lastT = performance.now();
  function sync(state: GameState, walkPhase: number): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    const m = state.mech;
    root.position.set(m.pos.x, 0, m.pos.z);
    root.rotation.y = m.yaw;
    const crawling = m.parts.lLeg.hp <= 0 || m.parts.rLeg.hp <= 0;
    // hip swing + knee bend, out of phase per leg
    lLeg.rotation.x = Math.sin(walkPhase) * (crawling ? 0.15 : 0.55);
    rLeg.rotation.x = -Math.sin(walkPhase) * (crawling ? 0.15 : 0.55);
    knees[0]!.rotation.x = crawling ? 0.2 : Math.max(0, -Math.sin(walkPhase - 0.6)) * 0.8;
    knees[1]!.rotation.x = crawling ? 0.2 : Math.max(0, Math.sin(walkPhase - 0.6)) * 0.8;
    root.position.y = terrainHeight(m.pos.x, m.pos.z) + (crawling ? -1.6 : Math.abs(Math.sin(walkPhase)) * 0.14);
    root.rotation.x = crawling ? 0.35 : 0;
    // subtle cab sway with the gait
    cab.rotation.z = crawling ? 0.1 : Math.sin(walkPhase) * 0.03;
    cab.rotation.x = crawling ? 0 : Math.abs(Math.cos(walkPhase)) * 0.02;
    root.visible = !m.destroyed;

    // arm recoil kick
    for (const key of ['L', 'R'] as const) {
      recoilT[key] = Math.max(0, recoilT[key]! - dt * 6);
      const inner = armInner[key]!;
      const k = recoilT[key]!;
      inner.position.z = -k * 0.35;
      inner.rotation.x = -k * 0.06;
    }

    // §4.1 visual damage states at 100/60/25%: tint darkens, sparks below 60, smoke at low cab
    for (const [key, group] of Object.entries(parts)) {
      const p = m.parts[key as keyof typeof m.parts];
      const frac = p.hp / p.max;
      group.visible = p.hp > 0 || key === 'cab';
      const corroded = m.corrode.some((c) => c.part === key);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh && 'color' in o.material) {
          const mat = o.material as THREE.MeshToonMaterial;
          const base = (mat.userData['base'] as THREE.Color | undefined) ?? (mat.userData['base'] = mat.color.clone()) as THREE.Color;
          damageTint.copy(base);
          if (frac < 1) damageTint.multiplyScalar(0.45 + 0.55 * Math.max(0.25, frac));
          if (corroded) damageTint.lerp(new THREE.Color(0x3fae2a), 0.35);
          mat.color.copy(damageTint);
        }
      });
      const spark = sparks.get(key)!;
      spark.visible = p.hp > 0 && frac < 0.6 && Math.sin(now / 47 + key.length * 3) > (frac < 0.25 ? -0.2 : 0.55);
    }
    smoke.visible = m.parts.cab.hp / m.parts.cab.max < 0.6;
    if (smoke.visible) {
      smoke.position.set(0, 6.6 + Math.sin(walkPhase * 2) * 0.2, 0);
      smoke.scale.setScalar(0.8 + (1 - m.parts.cab.hp / m.parts.cab.max));
    }
  }

  return { root, parts, recoil, sync };
}

export function buildPilot(): { root: THREE.Group; sync(state: GameState, walkPhase: number): void } {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.9, 4, 8), toon(0x4a6a8a));
  body.position.y = 0.9;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), toon(0xd8b08a));
  head.position.y = 1.75;
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.12, 10), toon(0x9a7b4f));
  hat.position.y = 1.9;
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.9), toon(0x3d3d3d));
  gun.position.set(0.32, 1.1, 0.4);
  root.add(body, head, hat, gun);
  body.castShadow = true;
  return {
    root,
    sync(state: GameState, walkPhase: number) {
      const p = state.pilot;
      root.visible = state.player.mode === 'foot' && p.alive;
      root.position.set(p.pos.x, terrainHeight(p.pos.x, p.pos.z) + Math.abs(Math.sin(walkPhase * 2)) * 0.06, p.pos.z);
      root.rotation.y = p.yaw;
    },
  };
}
