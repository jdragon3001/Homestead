// Instanced Vermin rendering (§1.3): one InstancedMesh per kind per pose (walking/crawling),
// per-instance tint for damage state. Dead bodies render via the crawl pose flattened.
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { toonRamp } from './toon';
import { terrainHeight } from './terrain';

const MAX = DATA.spawn.concurrentCap + 50;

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
  // chunky beetle: body + head lump + six stick legs fused for instancing
  const body = new THREE.SphereGeometry(0.55, 8, 6);
  body.scale(1, 0.62, 1.25);
  body.translate(0, 0.42, 0);
  const head = new THREE.SphereGeometry(0.3, 6, 5);
  head.translate(0, 0.35, 0.62);
  return mergeGeos([body, head, ...legSet(6, 0.5, 0.42, 0.55)]);
}

function spitterGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.85, 8, 6);
  body.scale(1.05, 0.75, 1.3);
  body.translate(0, 0.65, 0);
  const sac = new THREE.SphereGeometry(0.55, 8, 6);
  sac.translate(0, 1.15, -0.55);
  return mergeGeos([body, sac, ...legSet(6, 0.8, 0.65, 0.8, 0.09)]);
}

export function mergeGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // minimal merge (positions+normals) to avoid importing BufferGeometryUtils
  const nonIndexed = geos.map((g) => g.toNonIndexed());
  let total = 0;
  for (const g of nonIndexed) total += g.getAttribute('position').count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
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
  return out;
}

function bruiserGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(1.4, 8, 6);
  body.scale(1.15, 0.8, 1.3);
  body.translate(0, 1.2, 0);
  const head = new THREE.BoxGeometry(1.1, 0.8, 0.9);
  head.translate(0, 1.5, 1.5);
  const plateL = new THREE.BoxGeometry(0.3, 1.2, 1.8);
  plateL.translate(-1.4, 1.3, 0);
  const plateR = new THREE.BoxGeometry(0.3, 1.2, 1.8);
  plateR.translate(1.4, 1.3, 0);
  return mergeGeos([body, head, plateL, plateR, ...legSet(4, 1.1, 1.1, 1.3, 0.16)]);
}

function shriekerGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.55, 8, 6);
  body.scale(1, 0.7, 1.4);
  body.translate(0, 0.4, 0);
  const wingL = new THREE.BoxGeometry(2.2, 0.08, 0.9);
  wingL.translate(-1.3, 0.55, -0.1);
  const wingR = new THREE.BoxGeometry(2.2, 0.08, 0.9);
  wingR.translate(1.3, 0.55, -0.1);
  return mergeGeos([body, wingL, wingR]);
}

function burrowerGeo(): THREE.BufferGeometry {
  const segs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.SphereGeometry(0.9 - i * 0.12, 8, 6);
    seg.translate(0, 0.8, -i * 0.9);
    segs.push(seg);
  }
  return mergeGeos([...segs, ...legSet(6, 0.7, 0.55, 0.6, 0.07)]);
}

function broodmotherGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(2.2, 10, 8);
  body.scale(1.1, 0.85, 1.25);
  body.translate(0, 1.9, 0);
  const sac = new THREE.SphereGeometry(1.4, 8, 6);
  sac.translate(0, 2.6, -1.8);
  return mergeGeos([body, sac, ...legSet(6, 2.0, 1.6, 1.8, 0.18)]);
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
  return mergeGeos([body, head, ...plates, legL, legR]);
}

function moundGeo(): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(1.8, 1.1, 10);
  g.translate(0, 0.55, 0);
  return g;
}

export class EnemyView {
  private meshes: Record<string, THREE.InstancedMesh> = {};
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private pulses = new Map<number, number>(); // id → time the lunge pulse started
  private deaths = new Map<number, number>(); // id → time first seen dead (fall-over anim)

  attackPulse(id: number): void {
    this.pulses.set(id, performance.now());
  }

  constructor(scene: THREE.Scene) {
    const mk = (geo: THREE.BufferGeometry, color: number): THREE.InstancedMesh => {
      const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp() });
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
    this.meshes['skitter'] = mk(skitterGeo(), 0x7a4f8e);
    this.meshes['spitter'] = mk(spitterGeo(), 0x5e8e4f);
    this.meshes['bruiser'] = mk(bruiserGeo(), 0x8e5a3f);
    this.meshes['shrieker'] = mk(shriekerGeo(), 0x9e8e4f);
    this.meshes['burrower'] = mk(burrowerGeo(), 0x6f5a4a);
    this.meshes['broodmother'] = mk(broodmotherGeo(), 0x9e4f7a);
    this.meshes['big_one'] = mk(bigOneGeo(), 0x5a6e5a);
    this.meshes['__mound'] = mk(moundGeo(), 0x7a5a3a);
  }

  sync(state: GameState, timeS: number): void {
    const counts: Record<string, number> = { skitter: 0, spitter: 0, bruiser: 0, shrieker: 0, burrower: 0, broodmother: 0, big_one: 0, __mound: 0 };
    const base: Record<string, number> = { skitter: 0x7a4f8e, spitter: 0x5e8e4f, bruiser: 0x8e5a3f, shrieker: 0x9e8e4f, burrower: 0x6f5a4a, broodmother: 0x9e4f7a, big_one: 0x5a6e5a };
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
        const skitterScale = e.kind === 'skitter' ? 1 : e.kind === 'spitter' ? 1.4 : 1;
        const gaitHz = e.kind === 'skitter' ? 14 : e.kind === 'shrieker' ? 0 : 6;
        const bob = Math.abs(Math.sin(timeS * gaitHz + e.id * 1.7)) * 0.08;
        this.dummy.scale.setScalar(skitterScale);
        this.dummy.position.y = groundY + bob;
        // waddle roll: rocks side to side with the gait — reads as legs working
        if (gaitHz > 0) this.dummy.rotation.z = Math.sin(timeS * gaitHz + e.id * 1.7) * (e.kind === 'big_one' ? 0.03 : 0.09);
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
        if (e.burnT > 0) this.color.lerp(new THREE.Color(0x1a1208), 0.5);
        if (e.kind === 'spitter' && e.sacHp === 0) this.color.multiplyScalar(0.7);
      }
      mesh.setColorAt(i, this.color);
    }
    if (this.deaths.size > 0) {
      const liveIds = new Set(state.enemies.map((e) => e.id));
      for (const id of this.deaths.keys()) if (!liveIds.has(id)) this.deaths.delete(id);
    }
    for (const [kind, mesh] of Object.entries(this.meshes)) {
      mesh.count = counts[kind]!;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
