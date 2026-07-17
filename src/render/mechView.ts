// Procedural Workhorse: chunky welded-plate silhouette (Overview §2), named parts for
// locational damage viz. Articulated hip/knee walk cycle, arm recoil, damage sparks (§4.1).
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState, MechState } from '../sim/state';
import { toon } from './toon';
import { terrainHeight } from './terrain';
import { isCrawling } from '../sim/state';
import { loadSkinned, findClip } from './models';
import { buildRig, voxelMaterial, buildMesh } from './voxel';
import { BodyDyn, gaitWave, legPhase } from './gait';
import { spawnVoxel } from './voxelDebris';

function chassisTopSpeed(chassis: string): number {
  return (DATA.mechs as Record<string, { overdriveSpeed?: number }>)[chassis]?.overdriveSpeed ?? 12;
}

/** Footfall dust + listener hook, shared by both rigs. */
function footfall(m: MechState, B: { speedK: number; lowerYaw: number; phase: number }, onStep?: (k: number) => void): void {
  const yaw = m.yaw + B.lowerYaw;
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const side = (Math.floor(B.phase / Math.PI) % 2 === 0 ? 1 : -1) * 1.25;
  const fx = m.pos.x + cy * side + sy * 0.8;
  const fz = m.pos.z - sy * side + cy * 0.8;
  const gy = terrainHeight(fx, fz);
  const n = 2 + Math.round(B.speedK * 3);
  for (let d = 0; d < n; d++) {
    spawnVoxel(
      fx + (Math.random() - 0.5) * 0.9, gy + 0.15, fz + (Math.random() - 0.5) * 0.9,
      0.14 + Math.random() * 0.12, 0x99896a,
      (Math.random() - 0.5) * 1.8, 0.7 + Math.random() * 1.4, (Math.random() - 0.5) * 1.8,
      0.05,
    );
  }
  onStep?.(B.speedK);
}

const CORRODE_TINT = new THREE.Color(0x3fae2a);

export interface MechView {
  root: THREE.Group;
  parts: Record<string, THREE.Group>;
  chassis: string;
  /** Gait phase the view actually rendered (footstep audio sync). */
  walkPhase: number;
  /** Set by the renderer on the player's view — fires on each footfall. */
  onStep?: (speedK: number) => void;
  recoil(slot: string, weapon?: string): void;
  reloadAnim(slot: string, durS: number): void;
  sync(m: MechState): void;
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

// soft-edged chamfered slab — the chunky rounded armor look of the concept art
const slabCache = new Map<string, THREE.BufferGeometry>();
function slabGeo(w: number, h: number, d: number, r?: number): THREE.BufferGeometry {
  const rr = Math.max(0.03, Math.min(r ?? Math.min(w, h, d) * 0.18, w / 2 - 0.02, h / 2 - 0.02, d / 2 - 0.02));
  const key = `${w}|${h}|${d}|${rr.toFixed(3)}`;
  let geo = slabCache.get(key);
  if (!geo) {
    const s = new THREE.Shape();
    const hw = w / 2, hh = h / 2;
    s.moveTo(-hw + rr, -hh);
    s.lineTo(hw - rr, -hh);
    s.absarc(hw - rr, -hh + rr, rr, -Math.PI / 2, 0, false);
    s.lineTo(hw, hh - rr);
    s.absarc(hw - rr, hh - rr, rr, 0, Math.PI / 2, false);
    s.lineTo(-hw + rr, hh);
    s.absarc(-hw + rr, hh - rr, rr, Math.PI / 2, Math.PI, false);
    s.lineTo(-hw, -hh + rr);
    s.absarc(-hw + rr, -hh + rr, rr, Math.PI, Math.PI * 1.5, false);
    geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.02, d - rr * 2), bevelEnabled: true, bevelThickness: rr, bevelSize: rr * 0.92, bevelSegments: 2, steps: 1 });
    geo.translate(0, 0, -Math.max(0.02, d - rr * 2) / 2);
    slabCache.set(key, geo);
  }
  return geo;
}
export function slab(w: number, h: number, d: number, color: number, r?: number): THREE.Mesh {
  const m = new THREE.Mesh(slabGeo(w, h, d, r), toon(color));
  m.castShadow = true;
  return m;
}

export function buildMech(chassis = 'workhorse'): MechView {
  const rig = buildRig('mech_' + chassis, voxelMaterial());
  if (!rig) return buildMechProcedural(chassis);
  const rigScale = rig.scale;
  const look = CHASSIS_LOOK[chassis] ?? CHASSIS_LOOK['workhorse']!;
  const root = new THREE.Group();

  // wrap each rig part in an animatable group positioned at its pivot
  const groups: Record<string, THREE.Group> = {};
  const armInner: Record<string, THREE.Group> = {};
  for (const [name, mesh] of Object.entries(rig.parts)) {
    const g = new THREE.Group();
    g.position.copy(mesh.position);
    mesh.position.set(0, 0, 0);
    if (name === 'lArm' || name === 'rArm') {
      const inner = new THREE.Group();
      inner.add(mesh);
      g.add(inner);
      armInner[name === 'lArm' ? 'L' : 'R'] = inner;
      // muzzle marker for fxView (front of the weapon arm)
      const barrel = new THREE.Object3D();
      barrel.name = 'barrel';
      barrel.position.set(0, -1.9, 2.7);
      inner.add(barrel);
    } else {
      g.add(mesh);
    }
    root.add(g);
    groups[name] = g;
  }
  const cab = groups['cab']!;
  const legGroups: Record<string, THREE.Group> = {};
  for (const k of ['lLeg', 'rLeg', 'lLeg2', 'rLeg2']) if (groups[k]) legGroups[k] = groups[k]!;
  // lower body: legs pivot toward the direction of travel while the torso holds the aim —
  // without this, strafing looks like the whole mech gliding sideways at an angle
  const lower = new THREE.Group();
  for (const g of Object.values(legGroups)) { root.remove(g); lower.add(g); }
  root.add(lower);
  root.rotation.order = 'YXZ'; // yaw first so lean/bank tilt in the mech's own frame
  const parts: Record<string, THREE.Group> = { cab, lArm: groups['lArm']!, rArm: groups['rArm']!, ...legGroups };

  // night headlamp: warm spot from the cab + a glow puck the bloom catches
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8 });
  lampMat.name = 'headlamp';
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), lampMat);
  lamp.position.set(0, look.cabY + 0.6, 1.6);
  cab.add(lamp);
  const headBeam = new THREE.SpotLight(0xffdf9e, 0, 55, 0.52, 0.45, 1.2);
  headBeam.position.set(0, look.cabY + 0.8, 1.5);
  const headTarget = new THREE.Object3D();
  headTarget.position.set(0, 0.5, 18);
  cab.add(headBeam, headTarget);
  headBeam.target = headTarget;
  const lampBase = new THREE.Color(0xffe2a8);
  function setNight(amount: number): void {
    lampMat.color.copy(lampBase).multiplyScalar(0.55 + amount * 2.6);
    headBeam.intensity = amount * 240;
    headBeam.visible = amount > 0.05;
  }

  // dynamic weapon mounting: the equipped id in each slot becomes a voxel weapon model
  const WEAPON_VOX: Record<string, string> = {
    autocannon: 'machinegun', minigun: 'machinegun', scatter_cannon: 'flak', flamer: 'flamer',
    ripper_saw: 'sword', pilot_shotgun: 'machinegun', grenade_pod: 'grenade',
    missile_rack: 'missilerack', mortar: 'mortar', railgun: 'railgun', shield_pylon: 'shield',
    // signature designed weapons per chassis
    laser: 'laser', arc_sword: 'sword', rocket_pod: 'rocketpod', flak_cannon: 'flak',
    plasma_caster: 'plasma', beam_cannon: 'beamcannon', tesla_coil: 'tesla',
  };
  const shoulderAnchor = new THREE.Group();
  shoulderAnchor.position.set(0, 3.2, -0.6);
  cab.add(shoulderAnchor);
  const slotAnchor: Record<string, THREE.Group | undefined> = { L: armInner['L'], R: armInner['R'], S: shoulderAnchor };
  const slotOffset: Record<string, [number, number, number]> = { L: [0, -2.6, 1.2], R: [0, -2.6, 1.2], S: [0, 0.2, -0.4] };
  const mountedId: Record<string, string | null> = { L: null, R: null, S: null };
  const mountedMesh: Record<string, THREE.Mesh | null> = { L: null, R: null, S: null };
  function updateWeapon(slot: 'L' | 'R' | 'S', id: string | null): void {
    if (mountedId[slot] === id) return;
    mountedId[slot] = id;
    const anchor = slotAnchor[slot];
    if (!anchor) return;
    const prev = mountedMesh[slot];
    if (prev) { anchor.remove(prev); prev.geometry.dispose(); mountedMesh[slot] = null; }
    if (!id) return;
    const vox = WEAPON_VOX[id];
    if (!vox) return;
    const mesh = buildMesh('weapon_' + vox, rigScale);
    if (!mesh) return;
    const off = slotOffset[slot]!;
    mesh.position.set(off[0], off[1], off[2]);
    anchor.add(mesh);
    mountedMesh[slot] = mesh;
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
    if ((weapon === 'ripper_saw' || weapon === 'arc_sword') && slot in sawT) { sawT[slot] = 1; return; }
    if (slot in recoilT) recoilT[slot] = 1;
  }
  function reloadAnim(slot: string, durS: number): void {
    if (slot === 'L' || slot === 'R') reloadAnimT[slot] = { t: durS, max: durS };
  }
  let deathT = -1;
  const damageTint = new THREE.Color();
  const tintCache = new Map<string, number>(); // part → last frac(+corroded flag); traverse only on change
  let lastT = performance.now();
  const dyn = new BodyDyn(chassisTopSpeed(chassis));
  const legBaseY: Record<string, number> = {};
  for (const [k, g] of Object.entries(legGroups)) legBaseY[k] = g.position.y;
  const cabBaseY = cab.position.y;

  function sync(m: MechState): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    root.position.set(m.pos.x, 0, m.pos.z);
    root.rotation.y = m.yaw;
    const crawling = isCrawling(m);
    const B = dyn.update(m.pos.x, m.pos.z, m.yaw, dt);
    const walkPhase = B.phase;
    api.walkPhase = walkPhase;
    lower.rotation.y = B.lowerYaw;
    for (const [key, leg] of Object.entries(legGroups)) {
      const ph = legPhase(key, walkPhase);
      if (crawling) { // surviving leg trails behind, twitching as the hull drags itself
        leg.rotation.x = -0.9 + Math.sin(ph) * 0.12;
        leg.rotation.z = 0;
        leg.position.y = legBaseY[key]!;
        continue;
      }
      // stance/swing stride: foot sweeps back under load, snaps forward with lift
      const { swing, lift } = gaitWave(ph);
      const amp = (0.3 + 0.28 * B.gaitK) * B.gaitK * B.jitter;
      leg.rotation.x = swing * amp * Math.cos(B.sideA);
      leg.rotation.z = swing * amp * Math.sin(B.sideA) * 0.7; // lateral pendulum = the side-step
      leg.position.y = legBaseY[key]! + lift * 0.42 * B.gaitK;
    }
    updateWeapon('L', m.weapons.L.id);
    updateWeapon('R', m.weapons.R.id);
    updateWeapon('S', m.weapons.S.id);
    // crawl: hull rests ON the ground and lurches forward with each drag stroke — no clipping under
    root.position.y = terrainHeight(m.pos.x, m.pos.z) + (crawling ? -1.1 + Math.abs(Math.sin(walkPhase)) * 0.1 : B.bobY);
    root.rotation.x = crawling ? 0.22 : B.leanF + B.slopeP;
    root.rotation.z = crawling ? Math.sin(walkPhase) * 0.05 : -B.leanS + B.slopeR + B.swayZ;
    // torso: counter-twist against the hips + stride sway + idle breathing
    cab.rotation.y = -B.lowerYaw * 0.18 + Math.sin(walkPhase) * 0.02 * B.gaitK;
    cab.rotation.z = crawling ? 0.1 : Math.sin(walkPhase) * 0.03 * B.gaitK;
    cab.rotation.x = crawling ? 0 : Math.abs(Math.cos(walkPhase)) * 0.02 * B.gaitK;
    cab.position.y = cabBaseY + B.breathe * 0.05 * (1 - B.gaitK) * (crawling ? 0 : 1);
    if (B.stepped && !crawling && !m.destroyed && B.speedK > 0.2) footfall(m, B, api.onStep);
    if (m.destroyed) {
      if (deathT < 0) deathT = 0;
      deathT += dt;
      const k = Math.min(1, deathT / 1.1);
      const ease = 1 - (1 - k) * (1 - k);
      root.rotation.z = ease * 1.25;
      root.rotation.x = ease * 0.15;
      root.position.y = terrainHeight(m.pos.x, m.pos.z) + (1 - ease) * 0.1 - ease * 1.1;
      root.visible = true;
      smoke.visible = true;
      smoke.position.set(0, look.cabY + 2, 0);
      smoke.scale.setScalar(1.6);
      return;
    }
    deathT = -1;
    root.visible = true;
    for (const key of ['L', 'R'] as const) {
      recoilT[key] = Math.max(0, recoilT[key]! - dt * 6);
      sawT[key] = Math.max(0, sawT[key]! - dt * 2.2);
      const inner = armInner[key];
      if (!inner) continue;
      const k = recoilT[key]!;
      inner.position.z = -k * 0.35;
      inner.rotation.x = -k * 0.06 - (m.aimPitch ?? 0); // point the gun arm along the firing pitch (up = -rot.x)
      inner.rotation.y = 0;
      const sw = sawT[key]!;
      if (sw > 0) {
        inner.rotation.y = Math.sin((1 - sw) * Math.PI * 2) * 0.45 * sw * (key === 'L' ? 1 : -1);
        inner.position.z = 0.5 * sw;
      }
      const ra = reloadAnimT[key];
      if (ra) {
        ra.t -= dt;
        if (ra.t <= 0) delete reloadAnimT[key];
        else {
          const p = 1 - ra.t / ra.max;
          const dip = Math.sin(p * Math.PI);
          inner.rotation.x += dip * 0.85;
          inner.position.y = -dip * 0.4;
          if (p > 0.68 && p < 0.78) inner.position.z = -0.2;
        }
      } else {
        inner.position.y = 0;
      }
    }
    for (const [key, group] of Object.entries(parts)) {
      const pp = m.parts[key as keyof typeof m.parts];
      if (!pp) continue;
      const frac = pp.hp / pp.max;
      group.visible = pp.hp > 0 || key === 'cab';
      const corroded = m.corrode.some((c) => c.part === key);
      const tintKey = frac + (corroded ? 100 : 0);
      if (tintCache.get(key) === tintKey) continue; // hp unchanged since last frame — skip subtree walk
      tintCache.set(key, tintKey);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh && 'color' in (o.material as THREE.Material) && (o.material as THREE.Material).name !== 'headlamp') {
          const mat = o.material as THREE.MeshToonMaterial;
          const base = (mat.userData['base'] as THREE.Color | undefined) ?? (mat.userData['base'] = new THREE.Color(1, 1, 1)) as THREE.Color;
          damageTint.copy(base);
          if (frac < 1) damageTint.multiplyScalar(0.5 + 0.5 * Math.max(0.25, frac));
          if (corroded) damageTint.lerp(CORRODE_TINT, 0.35);
          mat.color.copy(damageTint);
        }
      });
    }
    smoke.visible = m.parts.cab.hp / m.parts.cab.max < 0.6;
    if (smoke.visible) {
      smoke.position.set(0, look.cabY + 2 + Math.sin(walkPhase * 2) * 0.2, 0);
      smoke.scale.setScalar(0.8 + (1 - m.parts.cab.hp / m.parts.cab.max));
    }
  }

  const api: MechView = { root, parts, chassis, walkPhase: 0, recoil, reloadAnim, sync, setNight };
  return api;
}

function buildMechProcedural(chassis = 'workhorse'): MechView {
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
      leg.position.set(side * (look.legPairs === 2 ? 1.6 : 1.15), look.hipY, pairZ[pair]!);
      const ls = look.legScaleY;
      // hip: exposed axle drum under a chamfered armor cowl
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.7, 10), toon(0x6a6f74));
      axle.rotation.z = Math.PI / 2;
      const hipCowl = slab(1.25, 1.05, 1.45, look.hull);
      hipCowl.position.y = 0.28;
      const thigh = slab(0.98, 1.95 * ls, 1.3, dark);
      thigh.position.y = -0.9 * ls;
      // twin hydraulic pistons: silver rod inside a dark sleeve, working the knee
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.9 * ls, 6), toon(0x2f3236));
      sleeve.position.set(side * 0.58, -0.45 * ls, 0.5);
      sleeve.rotation.x = 0.3;
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.6 * ls, 6), toon(0xc9ced4));
      piston.position.set(side * 0.58, -0.85 * ls, 0.42);
      piston.rotation.x = 0.3;
      const knee = new THREE.Group();
      knee.position.y = -1.7 * ls;
      const kneeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 1.05, 10), toon(look.accent));
      kneeCap.rotation.z = Math.PI / 2;
      kneeCap.position.set(0, 0.05, 0.2);
      const kneeBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.12, 6), toon(0x2c2f33));
      kneeBolt.rotation.z = Math.PI / 2;
      kneeBolt.position.copy(kneeCap.position);
      const shin = slab(0.92, 1.95 * ls, 1.45, steel);
      shin.position.y = -0.7 * ls;
      const shinGuard = slab(1.08, 1.7 * ls, 0.34, look.hull);
      shinGuard.position.set(0, -0.62 * ls, 0.82);
      shinGuard.rotation.x = -0.08;
      const calf = slab(0.78, 1.15 * ls, 0.6, 0x4a4a4e);
      calf.position.set(0, -0.55 * ls, -0.8);
      // wide stomper foot: chamfered base, split toes, heel spur
      const foot = slab(1.55, 0.55, 2.5, dark);
      foot.position.set(0, -1.45 * ls, 0.3);
      const toeL = slab(0.68, 0.42, 0.85, 0x3a3a3e);
      toeL.position.set(-0.4, -1.52 * ls, 1.55);
      const toeR = slab(0.68, 0.42, 0.85, 0x3a3a3e);
      toeR.position.set(0.4, -1.52 * ls, 1.55);
      const heel = slab(0.8, 0.45, 0.6, 0x3a3a3e);
      heel.position.set(0, -1.5 * ls, -1.0);
      const ankleGuard = slab(0.9, 0.6, 1.2, look.hull);
      ankleGuard.position.set(0, -1.05 * ls, 0.35);
      knee.add(shin, shinGuard, calf, kneeCap, kneeBolt, foot, toeL, toeR, heel, ankleGuard);
      knees.push(knee);
      leg.add(axle, hipCowl, thigh, sleeve, piston, knee);
      legGroups[key] = leg;
      root.add(leg);
    }
  }
  const lLeg = legGroups['lLeg']!;
  const rLeg = legGroups['rLeg']!;
  // lower body yaws toward travel (torso holds the aim) — see the voxel rig for rationale
  const lower = new THREE.Group();
  for (const g of Object.values(legGroups)) { root.remove(g); lower.add(g); }
  root.add(lower);
  root.rotation.order = 'YXZ';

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
  // barrel chest: big chamfered mass w/ layered plates (concept-art silhouette)
  const chest = slab(look.cabW, look.cabH, 2.9, hull);
  chest.position.y = look.cabY;
  const belly = slab(look.cabW * 0.76, 1.15, 2.4, dark);
  belly.position.y = look.cabY - 1.45;
  const bellyGuard = slab(look.cabW * 0.6, 0.9, 0.4, 0x3c4046);
  bellyGuard.position.set(0, look.cabY - 1.5, 1.25);
  // layered front armor: overlay slab + accent trim edge (welded-plate silhouette)
  const chestPlate = slab(look.cabW * 0.9, look.cabH * 0.52, 0.4, 0xffffff);
  (chestPlate.material as THREE.MeshToonMaterial).color.setHex(hull).multiplyScalar(0.82);
  chestPlate.position.set(0, look.cabY - 0.62, 1.42);
  const trimEdge = slab(look.cabW * 0.92, 0.18, 0.34, look.accent, 0.06);
  trimEdge.position.set(0, look.cabY - 0.62 + look.cabH * 0.28, 1.44);
  // cockpit: recessed lit interior behind tinted glass — pilot visible at the controls
  const winFrame = slab(look.cabW * 0.66, 1.5, 0.3, 0x23262b, 0.1);
  winFrame.position.set(0, look.cabY + 0.42, 1.5);
  // unlit interior — reads warm and lived-in through the glass at any sun angle
  const cockpitBack = new THREE.Mesh(new THREE.BoxGeometry(look.cabW * 0.52, 1.24, 0.1), new THREE.MeshBasicMaterial({ color: 0x2c3038 }));
  cockpitBack.position.set(0, look.cabY + 0.42, 1.1);
  const cockpitWallL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.24, 0.55), new THREE.MeshBasicMaterial({ color: 0x232830 }));
  cockpitWallL.position.set(-look.cabW * 0.26, look.cabY + 0.42, 1.35);
  const cockpitWallR = cockpitWallL.clone();
  cockpitWallR.position.x = look.cabW * 0.26;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.7, 0.14), new THREE.MeshBasicMaterial({ color: 0x3a444e }));
  seat.position.set(0, look.cabY + 0.32, 1.18);
  // the pilot: unlit materials so the figure reads through the glass
  const pilotMat = new THREE.MeshBasicMaterial({ color: 0xc8503a });
  const pilotTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 3, 8), pilotMat);
  pilotTorso.position.set(0, look.cabY + 0.28, 1.3);
  const pilotHead = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd8a878 }));
  pilotHead.position.set(0, look.cabY + 0.68, 1.3);
  const pilotCap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7a5a38 }));
  pilotCap.position.set(0, look.cabY + 0.72, 1.3);
  // glowing dashboard strip under the glass (blooms softly at night)
  const dash = new THREE.Mesh(new THREE.BoxGeometry(look.cabW * 0.44, 0.09, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 1.35, 1.4) }));
  dash.position.set(0, look.cabY - 0.12, 1.46);
  const window = new THREE.Mesh(new THREE.BoxGeometry(look.cabW * 0.56, 1.3, 0.06), new THREE.MeshBasicMaterial({ color: 0x9fe0f0, transparent: true, opacity: 0.28, depthWrite: false }));
  window.position.set(0, look.cabY + 0.42, 1.62);
  const cap = slab(look.cabW * 0.82, 0.7, 2.2, dark);
  cap.position.y = look.cabY + 1.55;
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
  cab.add(chest, belly, bellyGuard, chestPlate, trimEdge, winFrame, cockpitBack, cockpitWallL, cockpitWallR, seat, pilotTorso, pilotHead, pilotCap, dash, window, collar, cap, exhaust, exhaust2, patch1, patch2, antenna, antennaTip, beacon, seam1, seam2, hitch, ...vents);
  root.add(cab);

  const lArm = new THREE.Group();
  const rArm = new THREE.Group();
  const armInner: Record<string, THREE.Group> = {};
  for (const [arm, side, key] of [[lArm, -1, 'L'], [rArm, 1, 'R']] as const) {
    const inner = new THREE.Group(); // recoil offset target
    const armX = look.cabW / 2 + 0.95;
    const shoulderY = 5.7 + dy;
    // massive shoulder drum + chamfered pauldron cap (the concept's rounded bulk)
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.55, 12), toon(dark));
    drum.rotation.z = Math.PI / 2;
    drum.position.set(side * armX, shoulderY, 0);
    const pauldron = slab(1.75, 0.75, 1.95, look.hull);
    pauldron.position.set(side * armX, shoulderY + 0.72, 0);
    const stripe = slab(1.79, 0.16, 1.99, look.accent, 0.05);
    stripe.position.set(side * armX, shoulderY + 0.38, 0);
    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), toon(0x55585c));
    joint.position.set(side * (armX - 0.85), shoulderY - 0.1, 0);
    // upper arm drops long — knuckle-dragger stance
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.46, 1.7, 10), toon(0x4a4e52));
    upperArm.position.set(side * armX, shoulderY - 1.05, 0.12);
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), toon(0x3c4046));
    elbow.position.set(side * armX, shoulderY - 1.95, 0.2);
    // forearm weapon pod: chunky chamfered housing slung low and forward
    const podY = shoulderY - 2.35;
    const pod = slab(1.1, 1.1, 2.9, hull);
    pod.position.set(side * armX, podY, 0.85);
    const podPlate = slab(1.2, 0.5, 2.3, dark);
    podPlate.position.set(side * armX, podY + 0.62, 0.8);
    const knuckle = slab(1.2, 1.2, 0.55, dark);
    knuckle.position.set(side * armX, podY, 2.3);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.7, 8), toon(0x3d3d3d));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(side * armX - side * 0.22, podY + 0.05, 2.75);
    barrel.name = 'barrel';
    const barrel2 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.45, 8), toon(0x34363a));
    barrel2.rotation.x = Math.PI / 2;
    barrel2.position.set(side * armX + side * 0.26, podY - 0.18, 2.6);
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.4, 8), toon(0x2a2a2e));
    brake.rotation.x = Math.PI / 2;
    brake.position.set(side * armX - side * 0.22, podY + 0.05, 3.5);
    // elbow piston working the pod
    const armPiston = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 6), toon(0xc9ced4));
    armPiston.position.set(side * (armX + 0.42), shoulderY - 1.5, -0.15);
    armPiston.rotation.x = -0.5;
    inner.add(drum, pauldron, stripe, joint, upperArm, elbow, pod, podPlate, knuckle, barrel, barrel2, brake, armPiston);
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
    if ((weapon === 'ripper_saw' || weapon === 'arc_sword') && slot in sawT) { sawT[slot] = 1; return; } // swing, not kick
    if (slot in recoilT) recoilT[slot] = 1;
  }
  function reloadAnim(slot: string, durS: number): void {
    if (slot === 'L' || slot === 'R') reloadAnimT[slot] = { t: durS, max: durS };
  }
  let deathT = -1; // seconds since destruction; -1 = alive

  const damageTint = new THREE.Color();
  const tintCache = new Map<string, number>(); // part → last frac(+corroded flag); traverse only on change
  let lastT = performance.now();
  const dyn = new BodyDyn(chassisTopSpeed(chassis));
  const legBaseY: Record<string, number> = {};
  for (const [k, g] of Object.entries(legGroups)) legBaseY[k] = g.position.y;
  const cabBaseY = cab.position.y;
  function sync(m: MechState): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    root.position.set(m.pos.x, 0, m.pos.z);
    root.rotation.y = m.yaw;
    const crawling = isCrawling(m);
    const B = dyn.update(m.pos.x, m.pos.z, m.yaw, dt);
    const walkPhase = B.phase;
    api.walkPhase = walkPhase;
    lower.rotation.y = B.lowerYaw;
    // stance/swing stride + knee bend during the swing (pairs offset for the Widow scuttle)
    let li = 0;
    for (const [key, leg] of Object.entries(legGroups)) {
      const ph = legPhase(key, walkPhase);
      if (crawling) { // surviving leg trails behind, twitching as the hull drags itself
        leg.rotation.x = -0.9 + Math.sin(ph) * 0.12;
        leg.rotation.z = 0;
        leg.position.y = legBaseY[key]!;
        knees[li]!.rotation.x = 0.5;
        li++;
        continue;
      }
      const { swing, lift } = gaitWave(ph);
      const amp = (0.3 + 0.3 * B.gaitK) * B.gaitK * B.jitter;
      leg.rotation.x = swing * amp * Math.cos(B.sideA);
      leg.rotation.z = swing * amp * Math.sin(B.sideA) * 0.7;
      leg.position.y = legBaseY[key]! + lift * 0.25 * B.gaitK;
      knees[li]!.rotation.x = lift * 0.85 * Math.max(0.25, B.gaitK);
      li++;
    }
    // crawl: hull rests ON the ground and lurches with each drag stroke — no clipping under
    root.position.y = terrainHeight(m.pos.x, m.pos.z) + (crawling ? -1.1 + Math.abs(Math.sin(walkPhase)) * 0.1 : B.bobY);
    root.rotation.x = crawling ? 0.22 : B.leanF + B.slopeP;
    root.rotation.z = crawling ? Math.sin(walkPhase) * 0.05 : -B.leanS + B.slopeR + B.swayZ;
    // torso: counter-twist against the hips + stride sway + idle breathing
    cab.rotation.y = -B.lowerYaw * 0.18 + Math.sin(walkPhase) * 0.02 * B.gaitK;
    cab.rotation.z = crawling ? 0.1 : Math.sin(walkPhase) * 0.03 * B.gaitK;
    cab.rotation.x = crawling ? 0 : Math.abs(Math.cos(walkPhase)) * 0.02 * B.gaitK;
    cab.position.y = cabBaseY + B.breathe * 0.05 * (1 - B.gaitK) * (crawling ? 0 : 1);
    if (B.stepped && !crawling && !m.destroyed && B.speedK > 0.2) footfall(m, B, api.onStep);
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

    // arm recoil kick / saw swing / reload dip (§13 anim tier)
    for (const key of ['L', 'R'] as const) {
      recoilT[key] = Math.max(0, recoilT[key]! - dt * 6);
      sawT[key] = Math.max(0, sawT[key]! - dt * 2.2);
      const inner = armInner[key]!;
      const k = recoilT[key]!;
      inner.position.z = -k * 0.35;
      inner.rotation.x = -k * 0.06 - (m.aimPitch ?? 0); // point the gun arm along the firing pitch (up = -rot.x)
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
      const tintKey = frac + (corroded ? 100 : 0);
      if (tintCache.get(key) !== tintKey) { // hp unchanged since last frame — skip subtree walk
        tintCache.set(key, tintKey);
        group.traverse((o) => {
          if (o instanceof THREE.Mesh && 'color' in o.material && (o.material as THREE.Material).name !== 'headlamp') {
            const mat = o.material as THREE.MeshToonMaterial;
            const base = (mat.userData['base'] as THREE.Color | undefined) ?? (mat.userData['base'] = mat.color.clone()) as THREE.Color;
            damageTint.copy(base);
            if (frac < 1) damageTint.multiplyScalar(0.45 + 0.55 * Math.max(0.25, frac));
            if (corroded) damageTint.lerp(CORRODE_TINT, 0.35);
            mat.color.copy(damageTint);
          }
        });
      }
      const spark = sparks.get(key);
      if (spark) spark.visible = p.hp > 0 && frac < 0.6 && Math.sin(now / 47 + key.length * 3) > (frac < 0.25 ? -0.2 : 0.55);
    }
    smoke.visible = m.parts.cab.hp / m.parts.cab.max < 0.6;
    if (smoke.visible) {
      smoke.position.set(0, 6.6 + dy + Math.sin(walkPhase * 2) * 0.2, 0);
      smoke.scale.setScalar(0.8 + (1 - m.parts.cab.hp / m.parts.cab.max));
    }
  }

  const api: MechView = { root, parts, chassis, walkPhase: 0, recoil, reloadAnim, sync, setNight };
  return api;
}

export function buildPilot(): { root: THREE.Group; sync(state: GameState, walkPhase: number): void } {
  const root = new THREE.Group();
  const rig = buildRig('person_pilot');
  const parts: Record<string, THREE.Mesh> = rig ? rig.parts : {};
  if (rig) {
    root.add(rig.root);
  } else {
    // primitive fallback if the voxel model is unavailable
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.9, 4, 8), toon(0x4a6a8a));
    body.position.y = 0.9; body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), toon(0xd8b08a));
    head.position.y = 1.75;
    root.add(body, head);
  }
  let lastPhase = 0;
  return {
    root,
    sync(state: GameState, walkPhase: number) {
      const p = state.pilot;
      root.visible = state.player.mode === 'foot' && p.alive;
      if (!root.visible) return;
      root.position.set(p.pos.x, terrainHeight(p.pos.x, p.pos.z), p.pos.z);
      root.rotation.y = p.yaw;
      const moving = walkPhase !== lastPhase;
      lastPhase = walkPhase;
      const sw = moving ? Math.sin(walkPhase * 2) * 0.6 : 0;
      if (parts['legL']) parts['legL'].rotation.x = sw;
      if (parts['legR']) parts['legR'].rotation.x = -sw;
      if (parts['armL']) parts['armL'].rotation.x = -sw;
      if (parts['armR']) parts['armR'].rotation.x = sw;
    },
  };
}
