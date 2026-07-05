// Procedural Workhorse: chunky welded-plate silhouette (Overview §2), named parts for
// locational damage viz. Articulated hip/knee walk cycle, arm recoil, damage sparks (§4.1).
import * as THREE from 'three';
import type { GameState, MechState } from '../sim/state';
import { toon } from './toon';
import { terrainHeight } from './terrain';
import { isCrawling } from '../sim/state';
import { loadSkinned, findClip } from './models';

export interface MechView {
  root: THREE.Group;
  parts: Record<string, THREE.Group>;
  chassis: string;
  recoil(slot: string, weapon?: string): void;
  reloadAnim(slot: string, durS: number): void;
  sync(m: MechState, walkPhase: number): void;
  /** 0=day 1=night — drives headlamp glow + spot beam. */
  setNight(amount: number): void;
}

// per-chassis silhouette knobs (§4 roster)
const CHASSIS_LOOK: Record<string, { hull: number; dark: number; accent: number; hipY: number; legScaleY: number; cabW: number; cabH: number; legPairs: number; cabY: number }> = {
  workhorse:  { hull: 0xc7873c, dark: 0x5a4632, accent: 0xd8b04a, hipY: 3.05, legScaleY: 1.0,  cabW: 3.6, cabH: 2.6, legPairs: 1, cabY: 4.6 },
  longstride: { hull: 0x9ab04f, dark: 0x4f5a38, accent: 0xd8e0a0, hipY: 4.3,  legScaleY: 1.42, cabW: 2.9, cabH: 2.2, legPairs: 1, cabY: 5.7 },
  widow:      { hull: 0x5f7a8e, dark: 0x3a4a56, accent: 0x9fd0e0, hipY: 2.5,  legScaleY: 0.82, cabW: 4.6, cabH: 2.1, legPairs: 2, cabY: 3.9 },
  jackknife:  { hull: 0xa8524a, dark: 0x54383a, accent: 0xe8a060, hipY: 3.2,  legScaleY: 1.05, cabW: 2.7, cabH: 2.4, legPairs: 1, cabY: 4.7 },
};

function plate(w: number, h: number, d: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(color));
  m.castShadow = true;
  return m;
}

export function buildMech(chassis = 'workhorse'): MechView {
  const look = CHASSIS_LOOK[chassis] ?? CHASSIS_LOOK['workhorse']!;
  const hull = look.hull;
  const dark = look.dark;
  const steel = 0x8d9296;

  const root = new THREE.Group();

  // articulated legs: hip pivot, knee subgroup pivot below it; Widow gets two pairs
  const legGroups: Record<string, THREE.Group> = {};
  const knees: THREE.Group[] = [];
  const pairZ = look.legPairs === 2 ? [0.95, -0.95] : [0];
  for (let pair = 0; pair < look.legPairs; pair++) {
    for (const side of [-1, 1] as const) {
      const leg = new THREE.Group();
      const key = (side < 0 ? 'lLeg' : 'rLeg') + (pair === 0 ? '' : '2');
      leg.position.set(side * (look.legPairs === 2 ? 1.6 : 1.1), look.hipY, pairZ[pair]!);
      const hip = plate(1.0, 0.8, 1.0, steel);
      const thigh = plate(0.9, 1.6 * look.legScaleY, 1.1, dark);
      thigh.position.y = -0.85 * look.legScaleY;
      const knee = new THREE.Group();
      knee.position.y = -1.6 * look.legScaleY;
      const shin = plate(0.8, 1.7 * look.legScaleY, 1.4, steel);
      shin.position.y = -0.65 * look.legScaleY;
      const foot = plate(1.3, 0.5, 2.1, dark);
      foot.position.set(0, -1.35 * look.legScaleY, 0.25);
      // hydraulic piston + toe cleats (G12e greebles)
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.5 * look.legScaleY, 5), toon(0xb8b8c0));
      piston.position.set(side * 0.52, -0.8 * look.legScaleY, 0.45);
      piston.rotation.x = 0.28;
      const cleat = plate(1.3, 0.16, 0.3, 0x2d2d2d);
      cleat.position.set(0, -1.55 * look.legScaleY, 1.1);
      // sculpt: hip axle, knee cap disc, shin guard, calf block, toe split
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 1.5, 8), toon(0x6a6f74));
      axle.rotation.z = Math.PI / 2;
      const kneeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.95, 8), toon(look.accent));
      kneeCap.rotation.z = Math.PI / 2;
      kneeCap.position.set(0, 0.05, 0.25);
      const shinGuard = plate(0.95, 1.5 * look.legScaleY, 0.22, look.hull);
      shinGuard.position.set(0, -0.6 * look.legScaleY, 0.78);
      shinGuard.rotation.x = -0.08;
      const calf = plate(0.7, 1.0 * look.legScaleY, 0.5, 0x4a4a4e);
      calf.position.set(0, -0.5 * look.legScaleY, -0.75);
      const toe = plate(1.34, 0.28, 0.7, 0x3a3a3e);
      toe.position.set(0, -1.46 * look.legScaleY, 1.35);
      knee.add(shin, foot, cleat, kneeCap, shinGuard, calf, toe);
      knees.push(knee);
      leg.add(hip, thigh, piston, axle, knee);
      legGroups[key] = leg;
      root.add(leg);
    }
  }
  const lLeg = legGroups['lLeg']!;
  const rLeg = legGroups['rLeg']!;

  const cab = new THREE.Group();
  // headlights: warm lamps + a real spot beam, faded in by the renderer at night
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8 });
  lampMat.name = 'headlamp';
  for (const lx of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.14, 8), lampMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(lx * look.cabW * 0.32, look.cabY + 1.28, 1.42);
    cab.add(lamp);
    const rim = plate(0.46, 0.46, 0.1, 0x2a2a2e);
    rim.position.set(lx * look.cabW * 0.32, look.cabY + 1.28, 1.34);
    cab.add(rim);
  }
  const headBeam = new THREE.SpotLight(0xffdf9e, 0, 55, 0.52, 0.45, 1.2);
  headBeam.position.set(0, look.cabY + 1.3, 1.4);
  const headTarget = new THREE.Object3D();
  headTarget.position.set(0, 0.5, 18);
  cab.add(headBeam, headTarget);
  headBeam.target = headTarget;
  const chest = plate(look.cabW, look.cabH, 2.6, hull);
  chest.position.y = look.cabY;
  const belly = plate(look.cabW * 0.72, 1.0, 2.2, dark);
  belly.position.y = look.cabY - 1.4;
  // layered front armor: overlay slab + accent trim edge (welded-plate silhouette)
  const chestPlate = plate(look.cabW * 0.86, look.cabH * 0.62, 0.26, 0x000000);
  (chestPlate.material as THREE.MeshToonMaterial).color.setHex(hull).multiplyScalar(0.82);
  chestPlate.position.set(0, look.cabY - 0.45, 1.38);
  const trimEdge = plate(look.cabW * 0.9, 0.16, 0.3, look.accent);
  trimEdge.position.set(0, look.cabY - 1.05 + look.cabH * 0.31, 1.4);
  // cockpit: framed glass + dark interior + seat silhouette behind it
  const window = new THREE.Mesh(new THREE.BoxGeometry(look.cabW * 0.55, 1.0, 0.2), new THREE.MeshBasicMaterial({ color: 0x8fd8e8 }));
  window.position.set(0, look.cabY + 0.3, 1.35);
  const winFrame = plate(look.cabW * 0.63, 1.2, 0.1, 0x2e2e32);
  winFrame.position.set(0, look.cabY + 0.3, 1.32);
  const cockpitBack = plate(look.cabW * 0.5, 0.92, 0.1, 0x14181c);
  cockpitBack.position.set(0, look.cabY + 0.3, 1.15);
  const seat = plate(0.5, 0.6, 0.12, 0x2a3038);
  seat.position.set(0, look.cabY + 0.15, 1.22);
  const cap = plate(look.cabW * 0.78, 0.6, 2.0, dark);
  cap.position.y = look.cabY + 1.5;
  // collar ring + pelvis drum tie the cab to the legs
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(look.cabW * 0.32, look.cabW * 0.38, 0.5, 10), toon(0x55585c));
  collar.position.y = look.cabY - 2.05;
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, look.legPairs === 2 ? 3.4 : 2.6, 8), toon(0x4a4e52));
  pelvis.rotation.z = Math.PI / 2;
  pelvis.position.y = look.hipY;
  root.add(pelvis);
  // side skirt plates
  for (const sk of [-1, 1]) {
    const skirt = plate(0.24, look.cabH * 0.7, 2.2, dark);
    skirt.position.set(sk * (look.cabW / 2 + 0.13), look.cabY - 0.2, -0.1);
    cab.add(skirt);
  }
  // workhorse roll cage; longstride sensor mast; jackknife blade wedge (identity)
  if (chassis === 'workhorse') {
    for (const cx of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 6), toon(0x3a3f44));
      bar.position.set(cx * look.cabW * 0.3, look.cabY + 2.05, 0.4);
      bar.rotation.x = Math.PI / 2 - 0.5;
      cab.add(bar);
    }
    const barTop = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, look.cabW * 0.6, 6), toon(0x3a3f44));
    barTop.rotation.z = Math.PI / 2;
    barTop.position.set(0, look.cabY + 2.5, 0.9);
    cab.add(barTop);
  } else if (chassis === 'longstride') {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.2, 5), toon(0x2d2d2d));
    mast.position.set(-look.cabW / 2 + 0.25, look.cabY + 2.9, -0.4);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xc9cfd4));
    dish.position.set(-look.cabW / 2 + 0.25, look.cabY + 4.4, -0.4);
    dish.rotation.x = 0.6;
    cab.add(mast, dish);
  } else if (chassis === 'jackknife') {
    const wedge = new THREE.Mesh(new THREE.ConeGeometry(look.cabW * 0.4, 1.2, 4), toon(look.accent));
    wedge.rotation.x = Math.PI / 2;
    wedge.rotation.y = Math.PI / 4;
    wedge.position.set(0, look.cabY - 1.2, 1.7);
    cab.add(wedge);
  } else if (chassis === 'widow') {
    // sensor eye cluster
    for (let e = 0; e < 4; e++) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffd060 }));
      eye.position.set((e - 1.5) * 0.42, look.cabY + 0.95, 1.36);
      cab.add(eye);
    }
  }
  const dy = look.cabY - 4.6; // vertical offset vs the Workhorse reference layout
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.6, 6), toon(0x3d3d3d));
  exhaust.position.set(-1.4, 6.6 + dy, -0.8);
  const exhaust2 = exhaust.clone();
  exhaust2.position.x = -1.0;
  // welded patch plates for the farm-machine look
  const patch1 = plate(1.2, 0.9, 0.12, 0xa8743c);
  patch1.position.set(1.0, 5.2 + dy, 1.32);
  const patch2 = plate(0.9, 1.2, 0.12, 0x8a6a3f);
  patch2.position.set(-1.2, 4.2 + dy, 1.32);
  // greebles (G12e): antenna, vents, panel lines, beacon, hitch — the farm-machine dressing
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 2.2, 5), toon(0x2d2d2d));
  antenna.position.set(look.cabW / 2 - 0.3, look.cabY + 2.4, -0.6);
  const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 5, 4), new THREE.MeshBasicMaterial({ color: 0xd84a3a }));
  antennaTip.position.set(look.cabW / 2 - 0.3, look.cabY + 3.5, -0.6);
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.28, 8), new THREE.MeshBasicMaterial({ color: 0xe8a33c }));
  beacon.position.set(0, look.cabY + 1.9, -0.5);
  const vents: THREE.Mesh[] = [];
  for (let vi = 0; vi < 3; vi++) {
    const v = plate(0.5, 0.14, 0.1, 0x2a2a2a);
    v.position.set(look.cabW / 2 + 0.01, look.cabY + 0.6 - vi * 0.32, -0.4);
    v.rotation.y = Math.PI / 2;
    vents.push(v);
  }
  const seam1 = plate(0.06, look.cabH * 0.9, 0.05, 0x4a3a28);
  seam1.position.set(-look.cabW * 0.22, look.cabY, 1.31);
  const seam2 = plate(look.cabW * 0.9, 0.06, 0.05, 0x4a3a28);
  seam2.position.set(0, look.cabY - 0.75, 1.31);
  const hitch = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.09, 6, 10), toon(0x555555));
  hitch.position.set(0, look.cabY - 1.6, -1.5);
  cab.add(chest, belly, chestPlate, trimEdge, window, winFrame, cockpitBack, seat, collar, cap, exhaust, exhaust2, patch1, patch2, antenna, antennaTip, beacon, seam1, seam2, hitch, ...vents);
  root.add(cab);

  const lArm = new THREE.Group();
  const rArm = new THREE.Group();
  const armInner: Record<string, THREE.Group> = {};
  for (const [arm, side, key] of [[lArm, -1, 'L'], [rArm, 1, 'R']] as const) {
    const inner = new THREE.Group(); // recoil offset target
    const armX = look.cabW / 2 + 0.7;
    const shoulder = plate(1.3, 1.3, 1.5, dark);
    shoulder.position.set(side * armX, 5.4 + dy, 0);
    // pauldron overlay + accent stripe + ball joint + elbow ring
    const pauldron = plate(1.5, 0.55, 1.7, look.hull);
    pauldron.position.set(side * armX, 6.05 + dy, 0);
    const stripe = plate(1.54, 0.14, 1.74, look.accent);
    stripe.position.set(side * armX, 5.78 + dy, 0);
    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), toon(0x55585c));
    joint.position.set(side * (armX - 0.75), 5.35 + dy, 0);
    const limb = plate(0.9, 0.9, 2.6, hull);
    limb.position.set(side * armX, 4.7 + dy, 0.6);
    const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.0, 8), toon(0x4a4e52));
    elbow.rotation.z = Math.PI / 2;
    elbow.position.set(side * armX, 4.7 + dy, -0.35);
    const knuckle = plate(1.0, 1.0, 0.4, dark);
    knuckle.position.set(side * armX, 4.7 + dy, 1.95);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.8, 8), toon(0x3d3d3d));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(side * armX, 4.7 + dy, 2.3);
    barrel.name = 'barrel';
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.35, 8), toon(0x2a2a2e));
    brake.rotation.x = Math.PI / 2;
    brake.position.set(side * armX, 4.7 + dy, 3.05);
    inner.add(shoulder, pauldron, stripe, joint, limb, elbow, knuckle, barrel, brake);
    arm.add(inner);
    armInner[key] = inner;
    root.add(arm);
  }
  // shoulder mount block (S weapon sits here visually)
  const shoulderMount = plate(1.2, 0.8, 1.6, steel);
  shoulderMount.position.set(0, 6.6 + dy, -0.4);
  cab.add(shoulderMount);

  const parts: Record<string, THREE.Group> = { cab, lArm, rArm, ...legGroups };

  // per-part material instances so damage tinting is independent
  for (const group of Object.values(parts)) {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = (o.material as THREE.Material).clone();
    });
  }
  // headlamp glow state (found post-clone; excluded from damage tint)
  const lampMats: THREE.MeshBasicMaterial[] = [];
  cab.traverse((o) => {
    if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === 'headlamp') lampMats.push(o.material as THREE.MeshBasicMaterial);
  });
  const lampBase = new THREE.Color(0xffe2a8);
  function setNight(amount: number): void {
    const glow = 0.55 + amount * 2.6; // >1 = HDR push so the bloom pass catches it
    for (const lm of lampMats) lm.color.copy(lampBase).multiplyScalar(glow);
    headBeam.intensity = amount * 260;
    headBeam.visible = amount > 0.05;
  }

  // damage sparks: one flicker box per part, shown under 60% HP (§4.1 panels/sparks tier)
  const sparks = new Map<string, THREE.Mesh>();
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd76a });
  const sparkAnchors: Record<string, [number, number, number]> = {
    cab: [0.8, 5.6 + dy, 1.0], lArm: [-look.cabW / 2 - 0.7, 5.0 + dy, 1.2], rArm: [look.cabW / 2 + 0.7, 5.0 + dy, 1.2], lLeg: [-1.1, 1.6, 0.6], rLeg: [1.1, 1.6, 0.6],
  };
  for (const legKey of Object.keys(legGroups)) sparkAnchors[legKey] ??= [legKey.startsWith('l') ? -1.1 : 1.1, 1.6, -0.8]; // widow rear legs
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
  const sawT: Record<string, number> = { L: 0, R: 0 };
  const reloadAnimT: Record<string, { t: number; max: number }> = {};
  function recoil(slot: string, weapon?: string): void {
    if (weapon === 'ripper_saw' && slot in sawT) { sawT[slot] = 1; return; } // swing, not kick
    if (slot in recoilT) recoilT[slot] = 1;
  }
  function reloadAnim(slot: string, durS: number): void {
    if (slot === 'L' || slot === 'R') reloadAnimT[slot] = { t: durS, max: durS };
  }
  let deathT = -1; // seconds since destruction; -1 = alive

  const damageTint = new THREE.Color();
  let lastT = performance.now();
  function sync(m: MechState, walkPhase: number): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    root.position.set(m.pos.x, 0, m.pos.z);
    root.rotation.y = m.yaw;
    const crawling = isCrawling(m);
    // hip swing + knee bend, out of phase per leg (pairs offset for the Widow scuttle)
    let li = 0;
    for (const [key, leg] of Object.entries(legGroups)) {
      const phase = walkPhase + (key.endsWith('2') ? Math.PI / 2 : 0);
      const dir = key.startsWith('l') ? 1 : -1;
      leg.rotation.x = Math.sin(phase) * dir * (crawling ? 0.15 : 0.55);
      knees[li]!.rotation.x = crawling ? 0.2 : Math.max(0, -Math.sin(phase - 0.6) * dir) * 0.8;
      li++;
    }
    root.position.y = terrainHeight(m.pos.x, m.pos.z) + (crawling ? -1.6 : Math.abs(Math.sin(walkPhase)) * 0.14);
    root.rotation.x = crawling ? 0.35 : 0;
    // subtle cab sway with the gait
    cab.rotation.z = crawling ? 0.1 : Math.sin(walkPhase) * 0.03;
    cab.rotation.x = crawling ? 0 : Math.abs(Math.cos(walkPhase)) * 0.02;
    if (m.destroyed) {
      if (deathT < 0) deathT = 0;
      deathT += dt;
      const k = Math.min(1, deathT / 1.1);
      const ease = 1 - (1 - k) * (1 - k); // ease-out fall
      root.rotation.z = ease * 1.25;
      root.rotation.x = ease * 0.15;
      root.position.y = terrainHeight(m.pos.x, m.pos.z) + (1 - ease) * 0.1 - ease * 1.1;
      root.visible = true;
      smoke.visible = true;
      smoke.position.set(0, 6.6 + dy, 0);
      smoke.scale.setScalar(1.6);
      return; // frozen wreck — skip gait/recoil overrides
    }
    deathT = -1;
    root.visible = true;
    root.rotation.z = 0; // clear any wreck tilt after a claim/rebuild revival

    // arm recoil kick / saw swing / reload dip (§13 anim tier)
    for (const key of ['L', 'R'] as const) {
      recoilT[key] = Math.max(0, recoilT[key]! - dt * 6);
      sawT[key] = Math.max(0, sawT[key]! - dt * 2.2);
      const inner = armInner[key]!;
      const k = recoilT[key]!;
      inner.position.z = -k * 0.35;
      inner.rotation.x = -k * 0.06;
      inner.rotation.y = 0;
      const sw = sawT[key]!;
      if (sw > 0) {
        // horizontal rip: arm sweeps across while the saw bites
        inner.rotation.y = Math.sin((1 - sw) * Math.PI * 2) * 0.45 * sw * (key === 'L' ? 1 : -1);
        inner.position.z = 0.5 * sw; // lunge the saw forward
      }
      const ra = reloadAnimT[key];
      if (ra) {
        ra.t -= dt;
        if (ra.t <= 0) delete reloadAnimT[key];
        else {
          const p = 1 - ra.t / ra.max; // 0..1 over the reload
          const dip = Math.sin(p * Math.PI); // down and back up
          inner.rotation.x += dip * 0.85;    // barrel drops toward the ground
          inner.position.y = -dip * 0.4;
          // mag-slap beat at 70%
          if (p > 0.68 && p < 0.78) inner.position.z = -0.2;
        }
      } else {
        inner.position.y = 0;
      }
    }

    // §4.1 visual damage states at 100/60/25%: tint darkens, sparks below 60, smoke at low cab
    for (const [key, group] of Object.entries(parts)) {
      const p = m.parts[key as keyof typeof m.parts];
      if (!p) continue;
      const frac = p.hp / p.max;
      group.visible = p.hp > 0 || key === 'cab';
      const corroded = m.corrode.some((c) => c.part === key);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh && 'color' in o.material && (o.material as THREE.Material).name !== 'headlamp') {
          const mat = o.material as THREE.MeshToonMaterial;
          const base = (mat.userData['base'] as THREE.Color | undefined) ?? (mat.userData['base'] = mat.color.clone()) as THREE.Color;
          damageTint.copy(base);
          if (frac < 1) damageTint.multiplyScalar(0.45 + 0.55 * Math.max(0.25, frac));
          if (corroded) damageTint.lerp(new THREE.Color(0x3fae2a), 0.35);
          mat.color.copy(damageTint);
        }
      });
      const spark = sparks.get(key);
      if (spark) spark.visible = p.hp > 0 && frac < 0.6 && Math.sin(now / 47 + key.length * 3) > (frac < 0.25 ? -0.2 : 0.55);
    }
    smoke.visible = m.parts.cab.hp / m.parts.cab.max < 0.6;
    if (smoke.visible) {
      smoke.position.set(0, 6.6 + dy + Math.sin(walkPhase * 2) * 0.2, 0);
      smoke.scale.setScalar(0.8 + (1 - m.parts.cab.hp / m.parts.cab.max));
    }
  }

  return { root, parts, chassis, recoil, reloadAnim, sync, setNight };
}

export function buildPilot(): { root: THREE.Group; sync(state: GameState, walkPhase: number): void } {
  const root = new THREE.Group();
  const fallback = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.9, 4, 8), toon(0x4a6a8a));
  body.position.y = 0.9;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), toon(0xd8b08a));
  head.position.y = 1.75;
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.12, 10), toon(0x9a7b4f));
  hat.position.y = 1.9;
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.9), toon(0x3d3d3d));
  gun.position.set(0.32, 1.1, 0.4);
  fallback.add(body, head, hat, gun);
  root.add(fallback);
  body.castShadow = true;

  // CC0 farmer takes over when loaded — rifle-idle + run cycle sell the on-foot fantasy
  let mixer: THREE.AnimationMixer | null = null;
  let clips: THREE.AnimationClip[] = [];
  let current: THREE.AnimationAction | null = null;
  let currentName = '';
  const play = (name: string, prefer: string[]): void => {
    if (!mixer || currentName === name) return;
    const clip = findClip(clips, ...prefer);
    if (!clip) return;
    const next = mixer.clipAction(clip);
    next.reset().fadeIn(0.15).play();
    current?.fadeOut(0.15);
    current = next;
    currentName = name;
  };
  loadSkinned('farmer', { height: 1.75 })
    .then((m) => {
      const spawned = m.spawn();
      clips = spawned.clips;
      mixer = spawned.mixer;
      root.add(spawned.root);
      fallback.visible = false;
      play('idle', ['Idle_Gun', 'Idle_Neutral', 'Idle']);
    })
    .catch((err: unknown) => console.warn('pilot model failed, procedural stays', err));

  let lastPhase = 0;
  let lastT = performance.now();
  return {
    root,
    sync(state: GameState, walkPhase: number) {
      const p = state.pilot;
      root.visible = state.player.mode === 'foot' && p.alive;
      root.position.set(p.pos.x, terrainHeight(p.pos.x, p.pos.z) + (mixer ? 0 : Math.abs(Math.sin(walkPhase * 2)) * 0.06), p.pos.z);
      root.rotation.y = p.yaw;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      if (mixer && root.visible) {
        const moving = walkPhase !== lastPhase;
        play(moving ? 'run' : 'idle', moving ? ['Run', 'Walk'] : ['Idle_Gun', 'Idle_Neutral', 'Idle']);
        mixer.update(dt);
      }
      lastPhase = walkPhase;
    },
  };
}
