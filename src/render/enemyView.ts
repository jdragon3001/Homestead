// Instanced Vermin rendering (§1.3): one InstancedMesh per kind per pose (walking/crawling),
// per-instance tint for damage state. Dead bodies render via the crawl pose flattened.
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { toonRamp } from './toon';

const BURN_TINT = new THREE.Color(0x1a1208);
import { terrainHeight } from './terrain';
import { loadVoxels, buildGeo } from './voxel';

const MAX = DATA.spawn.concurrentCap + 50;

// CC0 model per kind (public/models, see MODELS.md); heights match the old procedural
// silhouettes so gameplay reads (and DATA hit radii) stay untouched. Procedural geo is
// the instant fallback until the GLB streams in.
const MODEL_LOOK: Record<string, { model: string; height: number; yaw: number; tint?: number; colorScale?: number; pose?: { clip: string; time: number } }> = {
  skitter: { model: 'spider', height: 1.05, yaw: Math.PI, colorScale: 1.55, pose: { clip: 'Spider_Walk', time: 0.25 } },
  spitter: { model: 'spiky_blob', height: 2.0, yaw: Math.PI, pose: { clip: 'Idle', time: 0.4 } },
  bruiser: { model: 'crab_enemy', height: 2.6, yaw: Math.PI, pose: { clip: 'Walk', time: 0.3 } },
  shrieker: { model: 'wasp', height: 1.35, yaw: Math.PI, pose: { clip: 'Wasp_Flying', time: 0.15 } },
  burrower: { model: 'worm', height: 1.7, yaw: Math.PI },
  broodmother: { model: 'spider', height: 4.8, yaw: Math.PI, tint: 0xe8c0e0, colorScale: 1.15, pose: { clip: 'Spider_Attack', time: 0.5 } },
  big_one: { model: 'giant', height: 9.5, yaw: Math.PI, pose: { clip: 'Walk', time: 0.45 } },
};

function legSet(count: number, r: number, y: number, len: number, thick = 0.06): THREE.BufferGeometry[] {
  // splayed stick legs around the body — static geo; the waddle roll sells the walk
  const legs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const t = (Math.floor(i / 2) / Math.max(1, Math.ceil(count / 2) - 1) - 0.5) * 1.4;
    const leg = new THREE.CylinderGeometry(thick, thick * 0.5, len, 4);
    leg.rotateZ(side * 0.9);
    leg.translate(side * (r + len * 0.32), y - len * 0.28, t * r);
    legs.push(leg);
  }
  return legs;
}

function skitterGeo(): THREE.BufferGeometry {
  // chunky beetle: carapace dome over pale belly, mandibles, antennae, bright eyes
  const body = new THREE.SphereGeometry(0.55, 8, 6);
  body.scale(1, 0.62, 1.25);
  body.translate(0, 0.42, 0);
  const shell = new THREE.SphereGeometry(0.58, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  shell.scale(1, 0.66, 1.28);
  shell.translate(0, 0.44, -0.05);
  const head = new THREE.SphereGeometry(0.3, 6, 5);
  head.translate(0, 0.35, 0.62);
  const mandL = new THREE.ConeGeometry(0.07, 0.34, 4);
  mandL.rotateX(Math.PI / 2); mandL.rotateY(-0.35);
  mandL.translate(-0.14, 0.26, 0.92);
  const mandR = mandL.clone(); mandR.rotateY(0.7); mandR.translate(0.28, 0, 0);
  const antL = new THREE.CylinderGeometry(0.02, 0.035, 0.5, 3);
  antL.rotateX(-0.9);
  antL.translate(-0.12, 0.62, 0.75);
  const antR = antL.clone(); antR.translate(0.24, 0, 0);
  const eyeL = new THREE.SphereGeometry(0.075, 5, 4);
  eyeL.translate(-0.13, 0.44, 0.85);
  const eyeR = eyeL.clone(); eyeR.translate(0.26, 0, 0);
  const legs = legSet(6, 0.5, 0.42, 0.55);
  return mergeGeos(
    [body, shell, head, mandL, mandR, antL, antR, eyeL, eyeR, ...legs],
    [0xd8c8e0, 0x9a86a8, 0xb8a8c8, 0x584868, 0x584868, 0x584868, 0x584868, 0xffe08a, 0xffe08a, ...legs.map(() => 0x6a5a78)],
  );
}

function spitterGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.85, 8, 6);
  body.scale(1.05, 0.75, 1.3);
  body.translate(0, 0.65, 0);
  const sac = new THREE.SphereGeometry(0.62, 8, 6);
  sac.translate(0, 1.2, -0.55);
  const sac2 = new THREE.SphereGeometry(0.34, 6, 5);
  sac2.translate(0.35, 1.05, -0.85);
  const neck = new THREE.CylinderGeometry(0.22, 0.3, 0.7, 6);
  neck.rotateX(1.1);
  neck.translate(0, 0.95, 0.95);
  const maw = new THREE.ConeGeometry(0.3, 0.55, 7);
  maw.rotateX(Math.PI / 2 + 0.35);
  maw.translate(0, 1.1, 1.3);
  const spines: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.ConeGeometry(0.08, 0.4, 4);
    sp.rotateX(-0.4);
    sp.translate(0, 1.22, 0.45 - i * 0.4);
    spines.push(sp);
  }
  const eyeL = new THREE.SphereGeometry(0.08, 5, 4);
  eyeL.translate(-0.2, 1.32, 1.05);
  const eyeR = eyeL.clone(); eyeR.translate(0.4, 0, 0);
  const legs = legSet(6, 0.8, 0.65, 0.8, 0.09);
  return mergeGeos(
    [body, sac, sac2, neck, maw, ...spines, eyeL, eyeR, ...legs],
    [0xb8d8a0, 0xe0ffb0, 0xd0f0a0, 0x88a878, 0x486840, ...spines.map(() => 0x587848), 0xffe08a, 0xffe08a, ...legs.map(() => 0x6a8858)],
  );
}

export function mergeGeos(geos: THREE.BufferGeometry[], tones?: number[]): THREE.BufferGeometry {
  // minimal merge (positions+normals+optional per-part vertex tint) — no BufferGeometryUtils
  const nonIndexed = geos.map((g) => g.toNonIndexed());
  let total = 0;
  for (const g of nonIndexed) total += g.getAttribute('position').count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const tint = tones ? new Float32Array(total * 3) : null;
  if (tint && tones) {
    let toff = 0;
    const tc = new THREE.Color();
    nonIndexed.forEach((g, gi) => {
      tc.setHex(tones[gi] ?? 0xffffff);
      const n = g.getAttribute('position').count;
      for (let v = 0; v < n; v++) { tint[toff++] = tc.r; tint[toff++] = tc.g; tint[toff++] = tc.b; }
    });
  }
  let off = 0;
  for (const g of nonIndexed) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    pos.set(p.array as Float32Array, off * 3);
    nor.set(n.array as Float32Array, off * 3);
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (tint) out.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  return out;
}

function bruiserGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(1.4, 8, 6);
  body.scale(1.15, 0.8, 1.3);
  body.translate(0, 1.2, 0);
  const head = new THREE.BoxGeometry(1.1, 0.8, 0.9);
  head.translate(0, 1.5, 1.5);
  const brow = new THREE.BoxGeometry(1.3, 0.3, 0.5);
  brow.translate(0, 1.95, 1.55);
  const tuskL = new THREE.ConeGeometry(0.13, 0.7, 5);
  tuskL.rotateX(Math.PI / 2 - 0.35);
  tuskL.translate(-0.45, 1.25, 2.05);
  const tuskR = tuskL.clone(); tuskR.translate(0.9, 0, 0);
  const plateL = new THREE.BoxGeometry(0.3, 1.2, 1.8);
  plateL.translate(-1.4, 1.3, 0);
  const plateR = new THREE.BoxGeometry(0.3, 1.2, 1.8);
  plateR.translate(1.4, 1.3, 0);
  const ridges: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const rg = new THREE.BoxGeometry(0.85 - i * 0.14, 0.45, 0.55);
    rg.rotateX(-0.15);
    rg.translate(0, 2.15, 0.6 - i * 0.85);
    ridges.push(rg);
  }
  const eyeL = new THREE.SphereGeometry(0.1, 5, 4);
  eyeL.translate(-0.3, 1.7, 1.98);
  const eyeR = eyeL.clone(); eyeR.translate(0.6, 0, 0);
  const legs = legSet(4, 1.1, 1.1, 1.3, 0.16);
  return mergeGeos(
    [body, head, brow, tuskL, tuskR, plateL, plateR, ...ridges, eyeL, eyeR, ...legs],
    [0xd8b090, 0xc8a080, 0x9a7a5a, 0xf0e8d0, 0xf0e8d0, 0x8a6a48, 0x8a6a48, ...ridges.map(() => 0x7a5a3c), 0xff9060, 0xff9060, ...legs.map(() => 0xa8825e)],
  );
}

function shriekerGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.55, 8, 6);
  body.scale(1, 0.7, 1.4);
  body.translate(0, 0.4, 0);
  const head = new THREE.ConeGeometry(0.28, 0.7, 6);
  head.rotateX(Math.PI / 2);
  head.translate(0, 0.45, 1.0);
  const wings: THREE.BufferGeometry[] = [];
  for (const sd of [-1, 1]) {
    const inner = new THREE.BoxGeometry(1.3, 0.07, 0.95);
    inner.rotateZ(sd * 0.22);
    inner.translate(sd * 0.85, 0.6, -0.1);
    const outer = new THREE.BoxGeometry(1.2, 0.05, 0.65);
    outer.rotateZ(sd * 0.55);
    outer.translate(sd * 1.95, 0.92, -0.2);
    const claw = new THREE.ConeGeometry(0.06, 0.3, 4);
    claw.rotateZ(sd * 1.9);
    claw.translate(sd * 2.5, 1.15, -0.2);
    wings.push(inner, outer, claw);
  }
  const tail = new THREE.ConeGeometry(0.16, 0.9, 4);
  tail.rotateX(-Math.PI / 2);
  tail.translate(0, 0.4, -1.15);
  const eyeL = new THREE.SphereGeometry(0.07, 5, 4);
  eyeL.translate(-0.14, 0.58, 0.85);
  const eyeR = eyeL.clone(); eyeR.translate(0.28, 0, 0);
  return mergeGeos(
    [body, head, ...wings, tail, eyeL, eyeR],
    [0xd8cca0, 0x9a8850, 0xb8a878, 0x8a7848, 0x685838, 0xb8a878, 0x8a7848, 0x685838, 0xa89868, 0xff8060, 0xff8060],
  );
}

function burrowerGeo(): THREE.BufferGeometry {
  const segs: THREE.BufferGeometry[] = [];
  const segTones: number[] = [];
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.SphereGeometry(0.9 - i * 0.12, 8, 6);
    seg.translate(0, 0.8, -i * 0.9);
    segs.push(seg);
    segTones.push(i % 2 === 0 ? 0xc8a888 : 0xa8886a);
  }
  const drill = new THREE.ConeGeometry(0.55, 1.1, 8);
  drill.rotateX(Math.PI / 2);
  drill.translate(0, 0.75, 1.25);
  const ring1 = new THREE.TorusGeometry(0.5, 0.09, 5, 10);
  ring1.translate(0, 0.75, 0.95);
  const ring2 = new THREE.TorusGeometry(0.38, 0.08, 5, 10);
  ring2.translate(0, 0.75, 1.45);
  const fins: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const fin = new THREE.ConeGeometry(0.12, 0.5, 4);
    fin.rotateX(-0.5);
    fin.translate(0, 1.55 - i * 0.1, -0.3 - i * 0.9);
    fins.push(fin);
  }
  const legs = legSet(6, 0.7, 0.55, 0.6, 0.07);
  return mergeGeos(
    [...segs, drill, ring1, ring2, ...fins, ...legs],
    [...segTones, 0x685048, 0x584438, 0x584438, ...fins.map(() => 0x88684e), ...legs.map(() => 0x907a62)],
  );
}

function broodmotherGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(2.2, 10, 8);
  body.scale(1.1, 0.85, 1.25);
  body.translate(0, 1.9, 0);
  const sac = new THREE.SphereGeometry(1.5, 8, 6);
  sac.translate(0, 2.7, -1.9);
  const pust: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, e = 0.4 + (i % 3) * 0.5;
    const p = new THREE.SphereGeometry(0.32 + (i % 2) * 0.14, 6, 5);
    p.translate(Math.cos(a) * 1.3, 2.7 + Math.sin(e) * 0.9, -1.9 + Math.sin(a) * 1.1);
    pust.push(p);
  }
  const spikes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.ConeGeometry(0.16, 0.9, 5);
    sp.rotateX(-0.3 + i * 0.14);
    sp.translate((i - 2) * 0.6, 3.6, 0.4);
    spikes.push(sp);
  }
  const head = new THREE.SphereGeometry(0.75, 7, 6);
  head.translate(0, 1.8, 2.5);
  const eyeL = new THREE.SphereGeometry(0.14, 5, 4);
  eyeL.translate(-0.3, 2.05, 3.05);
  const eyeR = eyeL.clone(); eyeR.translate(0.6, 0, 0);
  const legs = legSet(6, 2.0, 1.6, 1.8, 0.18);
  return mergeGeos(
    [body, sac, ...pust, ...spikes, head, eyeL, eyeR, ...legs],
    [0xd8a8c8, 0xf0d0e8, ...pust.map((_, i) => (i % 2 ? 0xffe0f0 : 0xe8b8d8)), ...spikes.map(() => 0x7a4868), 0xb888a8, 0xffd070, 0xffd070, ...legs.map(() => 0x9a6a8a)],
  );
}

function bigOneGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(4.0, 10, 8);
  body.scale(1.1, 0.95, 1.3);
  body.translate(0, 4.6, 0);
  const head = new THREE.BoxGeometry(2.6, 2.0, 2.4);
  head.translate(0, 5.2, 4.6);
  const plates: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const p = new THREE.BoxGeometry(1.6, 0.5, 1.8);
    p.translate((i % 2 === 0 ? -1 : 1) * 2.2, 7.2, -2 + Math.floor(i / 2) * 3);
    plates.push(p);
  }
  const legL = new THREE.CylinderGeometry(1.0, 1.3, 4.5, 8);
  legL.translate(-2.4, 2.2, 0);
  const legR = new THREE.CylinderGeometry(1.0, 1.3, 4.5, 8);
  legR.translate(2.4, 2.2, 0);
  const hornL = new THREE.ConeGeometry(0.4, 2.2, 6);
  hornL.rotateZ(0.5); hornL.rotateX(-0.4);
  hornL.translate(-1.5, 6.6, 4.4);
  const hornR = hornL.clone(); hornR.translate(3, 0, 0); (hornR as THREE.BufferGeometry).rotateY(0);
  const teeth: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const t = new THREE.ConeGeometry(0.16, 0.6, 4);
    t.rotateX(Math.PI);
    t.translate((i - 2) * 0.5, 4.35, 5.75);
    teeth.push(t);
  }
  const eyeL = new THREE.SphereGeometry(0.2, 5, 4);
  eyeL.translate(-0.8, 5.7, 5.85);
  const eyeR = eyeL.clone(); eyeR.translate(1.6, 0, 0);
  return mergeGeos(
    [body, head, ...plates, legL, legR, hornL, hornR, ...teeth, eyeL, eyeR],
    [0xa8c0a8, 0x8aa88a, ...plates.map(() => 0x5a785a), 0x88a088, 0x88a088, 0xe8e0c8, 0xe8e0c8, ...teeth.map(() => 0xf0ead0), 0xff6040, 0xff6040],
  );
}

function moundGeo(): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(1.8, 1.1, 10);
  g.translate(0, 0.55, 0);
  return mergeGeos([g], [0xffffff]); // vertexColors material needs the attribute
}

export class EnemyView {
  private meshes: Record<string, THREE.InstancedMesh> = {};
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private pulses = new Map<number, number>(); // id → time the lunge pulse started
  private deaths = new Map<number, number>(); // id → time first seen dead (fall-over anim)
  // per-enemy gait: phase advances with the body's OWN movement — no treadmill
  // bobbing while standing still, cadence tracks actual speed
  private gaits = new Map<number, { x: number; z: number; phase: number; k: number }>();
  private lastT = -1;
  // light species cast multiplying vertex hues; swapped to near-white once a GLB model
  // (which carries its own colors) replaces the procedural geo
  private base: Record<string, number> = { skitter: 0xcabce0, spitter: 0xc8e0b8, bruiser: 0xd8c0a8, shrieker: 0xe0d8b0, burrower: 0xd0c0a8, broodmother: 0xe0c0d8, big_one: 0xc0d0c0 };

  attackPulse(id: number): void {
    this.pulses.set(id, performance.now());
  }

  constructor(scene: THREE.Scene) {
    const mk = (geo: THREE.BufferGeometry, color: number): THREE.InstancedMesh => {
      const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp(), vertexColors: true });
      const m = new THREE.InstancedMesh(geo, mat, MAX);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      m.castShadow = true;
      m.frustumCulled = false;
      this.color.set(color);
      for (let i = 0; i < MAX; i++) m.setColorAt(i, this.color);
      scene.add(m);
      return m;
    };
    this.meshes['skitter'] = mk(skitterGeo(), 0xcabce0);
    this.meshes['spitter'] = mk(spitterGeo(), 0xc8e0b8);
    this.meshes['bruiser'] = mk(bruiserGeo(), 0xd8c0a8);
    this.meshes['shrieker'] = mk(shriekerGeo(), 0xe0d8b0);
    this.meshes['burrower'] = mk(burrowerGeo(), 0xd0c0a8);
    this.meshes['broodmother'] = mk(broodmotherGeo(), 0xe0c0d8);
    this.meshes['big_one'] = mk(bigOneGeo(), 0xc0d0c0);
    this.meshes['__mound'] = mk(moundGeo(), 0x7a5a3a);

    // swap in our authored voxel geometry (owns its palette) — replaces the CC0 GLBs
    loadVoxels()
      .then(() => {
        for (const kind of Object.keys(this.meshes)) {
          if (kind === '__mound') continue;
          const geo = buildGeo(kind);
          if (!geo) continue;
          const mesh = this.meshes[kind];
          if (!mesh) continue;
          mesh.geometry.dispose();
          mesh.geometry = geo;
          this.base[kind] = 0xffffff; // voxel owns its palette; white keeps damage-flash headroom
        }
      })
      .catch((err: unknown) => console.warn('voxel enemy geo failed, procedural fallback stays', err));
  }

  sync(state: GameState, timeS: number): void {
    // prune expired pulses up-front — entries for enemies removed mid-pulse leaked forever
    const nowMs = performance.now();
    for (const [id, t0] of this.pulses) if (nowMs - t0 > 220) this.pulses.delete(id);
    const dt = this.lastT < 0 ? 0 : Math.min(0.1, timeS - this.lastT);
    this.lastT = timeS;
    const counts: Record<string, number> = { skitter: 0, spitter: 0, bruiser: 0, shrieker: 0, burrower: 0, broodmother: 0, big_one: 0, __mound: 0 };
    const base = this.base;
    for (const e of state.enemies) {
      // buried burrowers render only as a tremor mound
      if (e.kind === 'burrower' && (e.burrow === 'under' || e.burrow === 'tremor')) {
        if (e.burrow === 'tremor') {
          const mm = this.meshes['__mound']!;
          const mi = counts['__mound']!;
          if (mi < MAX) {
            counts['__mound'] = mi + 1;
            this.dummy.position.set(e.pos.x, terrainHeight(e.pos.x, e.pos.z), e.pos.z);
            this.dummy.rotation.set(0, 0, 0);
            this.dummy.scale.setScalar(1 + Math.sin(timeS * 20) * 0.12);
            this.dummy.updateMatrix();
            mm.setMatrixAt(mi, this.dummy.matrix);
            this.color.set(0x7a5a3a);
            mm.setColorAt(mi, this.color);
          }
        }
        continue;
      }
      const mesh = this.meshes[e.kind];
      if (!mesh) continue;
      const i = counts[e.kind]!;
      if (i >= MAX) continue;
      counts[e.kind] = i + 1;
      const def = DATA.enemies[e.kind as keyof typeof DATA.enemies];
      const groundY = terrainHeight(e.pos.x, e.pos.z);
      this.dummy.position.set(e.pos.x, groundY, e.pos.z);
      this.dummy.rotation.set(0, e.yaw, 0);
      if (e.dead) {
        // fall-over death (§13): tip sideways with an ease-out, slight bounce, settle low
        let t0 = this.deaths.get(e.id);
        if (t0 === undefined) { t0 = performance.now(); this.deaths.set(e.id, t0); }
        const k = Math.min(1, (performance.now() - t0) / 480);
        const ease = 1 - (1 - k) * (1 - k);
        const dir = (e.id % 2 === 0 ? 1 : -1);
        this.dummy.rotation.z = dir * 1.45 * ease;
        this.dummy.rotation.x = 0.12 * ease;
        this.dummy.position.y = groundY + Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.35 * (1 - k) - ease * 0.15;
        this.dummy.scale.set(1, Math.max(0.75, 1 - ease * 0.25), 1);
      } else if (e.crawling) {
        this.dummy.scale.set(1, 0.55, 1); // dragging low
        this.dummy.position.y = groundY + Math.sin(timeS * 6 + e.id) * 0.05;
      } else {
        // gait phase from the body's own travel; stride scales with size, cadence with speed
        let gs = this.gaits.get(e.id);
        if (!gs) { gs = { x: e.pos.x, z: e.pos.z, phase: (e.id % 7) * 0.9, k: 0 }; this.gaits.set(e.id, gs); }
        let spd = dt > 0.001 ? Math.hypot(e.pos.x - gs.x, e.pos.z - gs.z) / dt : 0;
        if (spd > 20) spd = 0; // teleport (burrow hop, carry drop) — don't whip the gait
        gs.x = e.pos.x; gs.z = e.pos.z;
        const stride = def.radiusM * (1.1 + ((e.id % 5) * 0.09)); // per-critter cadence variation
        gs.phase += (spd / stride) * Math.PI * dt * 2;
        gs.k += (Math.min(1, spd / Math.max(1, def.speed)) - gs.k) * Math.min(1, dt * 8);
        const skitterScale = e.kind === 'skitter' ? 1 : e.kind === 'spitter' ? 1.4 : 1;
        const walking = e.kind !== 'shrieker';
        const bob = walking ? Math.abs(Math.sin(gs.phase)) * 0.08 * gs.k : 0;
        this.dummy.scale.setScalar(skitterScale);
        this.dummy.position.y = groundY + bob;
        // waddle roll rocks with the gait; settles out when the body stops
        if (walking) this.dummy.rotation.z = Math.sin(gs.phase) * (e.kind === 'big_one' ? 0.035 : 0.09) * gs.k;
        // idle life: a faint breath so parked vermin aren't statues
        if (walking && gs.k < 0.15) this.dummy.position.y = groundY + Math.abs(Math.sin(timeS * 1.1 + e.id * 2.3)) * 0.02;
        // shriekers fly (§6) — wing crash puts them on the deck
        if (e.kind === 'shrieker' && e.flying) {
          this.dummy.position.y = groundY + 7 + Math.sin(timeS * 2.2 + e.id) * 0.8;
          this.dummy.rotation.z = Math.sin(timeS * 9 + e.id) * 0.25; // wing beat
        }
        if (e.kind === 'big_one' && e.mouthT > 0) this.dummy.rotation.x = -0.18; // rearing, mouth open
        // spitter sac breathing
        if (e.kind === 'spitter' && e.sacHp > 0) {
          const breathe = 1 + Math.sin(timeS * 2.4 + e.id) * 0.05;
          this.dummy.scale.y *= breathe;
        }
        // lunge pulse: rear up + stretch for 220ms after an attack
        const p0 = this.pulses.get(e.id);
        if (p0 !== undefined) {
          const k = 1 - (performance.now() - p0) / 220;
          if (k <= 0) this.pulses.delete(e.id);
          else {
            this.dummy.scale.z *= 1 + k * 0.5;
            this.dummy.rotation.x = -k * 0.5;
            this.dummy.position.y += k * 0.3;
          }
        }
      }
      if (e.attached) {
        this.dummy.position.y = terrainHeight(state.mech.pos.x, state.mech.pos.z) + 2.2 + Math.sin(e.id) * 1.2; // clinging to the hull
        this.dummy.rotation.x = -0.8;
      }
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
      // tint: darker as hp drops; burned = charred; dead = grey-green
      const hpFrac = Math.max(0, e.hp / def.hp);
      this.color.set(base[e.kind]!);
      if (e.dead) this.color.multiplyScalar(0.35);
      else {
        this.color.multiplyScalar(0.55 + 0.45 * hpFrac);
        if (e.burnT > 0) this.color.lerp(BURN_TINT, 0.5);
        if (e.kind === 'spitter' && e.sacHp === 0) this.color.multiplyScalar(0.7);
      }
      mesh.setColorAt(i, this.color);
    }
    if (this.deaths.size > 0 || this.gaits.size > state.enemies.length) {
      const liveIds = new Set(state.enemies.map((e) => e.id));
      for (const id of this.deaths.keys()) if (!liveIds.has(id)) this.deaths.delete(id);
      for (const id of this.gaits.keys()) if (!liveIds.has(id)) this.gaits.delete(id);
    }
    for (const [kind, mesh] of Object.entries(this.meshes)) {
      mesh.count = counts[kind]!;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
