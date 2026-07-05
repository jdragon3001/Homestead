// Procedural Workhorse: chunky welded-plate silhouette (Overview §2), named parts for
// locational damage viz (P3 swaps tints / detaches parts).
import * as THREE from 'three';
import type { GameState } from '../sim/state';
import { toon } from './toon';
import { terrainHeight } from './terrain';

export interface MechView {
  root: THREE.Group;
  parts: Record<'cab' | 'lArm' | 'rArm' | 'lLeg' | 'rLeg', THREE.Group>;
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

  const lLeg = new THREE.Group();
  const rLeg = new THREE.Group();
  for (const [leg, side] of [[lLeg, -1], [rLeg, 1]] as const) {
    const thigh = plate(0.9, 1.6, 1.1, dark);
    thigh.position.y = 2.2;
    const shin = plate(0.8, 1.7, 1.4, steel);
    shin.position.y = 0.9;
    const foot = plate(1.2, 0.5, 2.0, dark);
    foot.position.set(0, 0.25, 0.2);
    leg.add(thigh, shin, foot);
    leg.position.set(side * 1.1, 0, 0);
    root.add(leg);
  }

  const cab = new THREE.Group();
  const chest = plate(3.6, 2.6, 2.6, hull);
  chest.position.y = 4.6;
  const window = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.0, 0.2), new THREE.MeshBasicMaterial({ color: 0x8fd8e8 }));
  window.position.set(0, 4.9, 1.35);
  const cap = plate(2.8, 0.6, 2.0, dark);
  cap.position.y = 6.1;
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.6, 6), toon(0x3d3d3d));
  exhaust.position.set(-1.4, 6.6, -0.8);
  cab.add(chest, window, cap, exhaust);
  root.add(cab);

  const lArm = new THREE.Group();
  const rArm = new THREE.Group();
  for (const [arm, side] of [[lArm, -1], [rArm, 1]] as const) {
    const shoulder = plate(1.3, 1.3, 1.5, dark);
    shoulder.position.set(side * 2.5, 5.4, 0);
    const limb = plate(0.9, 0.9, 2.6, hull);
    limb.position.set(side * 2.5, 4.7, 0.6);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.8, 8), toon(0x3d3d3d));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(side * 2.5, 4.7, 2.3);
    barrel.name = 'barrel';
    arm.add(shoulder, limb, barrel);
    root.add(arm);
  }

  const parts = { cab, lArm, rArm, lLeg, rLeg };

  // per-part material instances so damage tinting is independent
  for (const group of Object.values(parts)) {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = (o.material as THREE.Material).clone();
    });
  }

  const smoke = new THREE.Mesh(
    new THREE.SphereGeometry(0.8, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.5, depthWrite: false }),
  );
  smoke.visible = false;
  root.add(smoke);

  const damageTint = new THREE.Color();
  function sync(state: GameState, walkPhase: number): void {
    const m = state.mech;
    root.position.set(m.pos.x, 0, m.pos.z);
    root.rotation.y = m.yaw;
    const crawling = m.parts.lLeg.hp <= 0 || m.parts.rLeg.hp <= 0;
    // walk cycle: leg swing + body bob (dragging when crawling)
    lLeg.rotation.x = Math.sin(walkPhase) * (crawling ? 0.15 : 0.5);
    rLeg.rotation.x = -Math.sin(walkPhase) * (crawling ? 0.15 : 0.5);
    root.position.y = terrainHeight(m.pos.x, m.pos.z) + (crawling ? -1.6 : Math.abs(Math.sin(walkPhase)) * 0.12);
    root.rotation.x = crawling ? 0.35 : 0;
    root.visible = !m.destroyed;

    // §4.1 visual damage states at 100/60/25%: tint darkens, smoke at low cab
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
    }
    smoke.visible = m.parts.cab.hp / m.parts.cab.max < 0.6;
    if (smoke.visible) {
      smoke.position.set(0, 6.6 + Math.sin(walkPhase * 2) * 0.2, 0);
      smoke.scale.setScalar(0.8 + (1 - m.parts.cab.hp / m.parts.cab.max));
    }
  }

  return { root, parts, sync };
}

export function buildPilot(): { root: THREE.Group; sync(state: GameState, walkPhase: number): void } {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.9, 4, 8), toon(0x4a6a8a));
  body.position.y = 0.9;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), toon(0xd8b08a));
  head.position.y = 1.75;
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.12, 10), toon(0x9a7b4f));
  hat.position.y = 1.9;
  root.add(body, head, hat);
  return {
    root,
    sync(state: GameState) {
      const p = state.pilot;
      root.visible = state.player.mode === 'foot' && p.alive;
      root.position.set(p.pos.x, terrainHeight(p.pos.x, p.pos.z), p.pos.z);
      root.rotation.y = p.yaw;
    },
  };
}
