// Greenreach Valley static set dressing (§2.1/§2.2 blockout, Overview §2 palette).
import * as THREE from 'three';
import { DATA } from '../core/data';
import { roads } from '../sim/world';
import { toon } from './toon';

const W = DATA.world;

function box(w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

function farmCompound(g: THREE.Group, fx: number, fz: number, interactive: boolean): void {
  // farmhouse: warm cream walls + rust roof
  const house = box(10, 5, 8, 0xe8dcc0, fx + 10, 2.5, fz + 25);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(8, 4, 4), toon(0xa8543a));
  roof.rotation.y = Math.PI / 4;
  roof.position.set(fx + 10, 6.8, fz + 25);
  // barn: big, red, mech-sized door
  const barn = box(16, 10, 14, 0xb03a30, fx - 40, 5, fz);
  const barnRoof = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 16.5, 8, 1, false, 0, Math.PI), toon(0x8a2a24));
  barnRoof.rotation.z = Math.PI / 2;
  barnRoof.rotation.x = 0;
  barnRoof.position.set(fx - 40, 10, fz);
  // silo: pale cylinder + cap
  const silo = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 14, 12), toon(0xc9cfd4));
  silo.position.set(fx - 15, 7, fz - 20);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(3.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), toon(0x9aa3ab));
  cap.position.set(fx - 15, 14, fz - 20);
  // bunker hatch: squat concrete block
  const hatch = box(4, 1.6, 4, 0x8d9296, fx + 25, 0.8, fz + 10);
  hatch.name = interactive ? 'bunkerHatch' : '';
  // paddock fence: four thin rails
  const fence = new THREE.Group();
  const fw = 40, fh = 30;
  const mat = toon(0x9a7b4f);
  for (const [w, d, ox, oz] of [[fw, 0.4, 0, -fh / 2], [fw, 0.4, 0, fh / 2], [0.4, fh, -fw / 2, 0], [0.4, fh, fw / 2, 0]] as const) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), mat);
    rail.position.set(fx + 55 + ox, 0.7, fz - 25 + oz);
    fence.add(rail);
  }
  g.add(house, roof, barn, barnRoof, silo, cap, hatch, fence);
}

export function buildWorld(): THREE.Group {
  const g = new THREE.Group();

  // terrain disc
  const ground = new THREE.Mesh(new THREE.CircleGeometry(W.domeRadiusM + 40, 64), toon(0x6fae5c));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  g.add(ground);

  // dirt roads (flat strips slightly above ground)
  for (const s of roads()) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(W.roadHalfWidthM * 2, len), new THREE.MeshToonMaterial({ color: 0xa98b62 }));
    road.rotation.x = -Math.PI / 2;
    road.position.set((s.ax + s.bx) / 2, 0.05, (s.az + s.bz) / 2);
    road.rotation.z = Math.atan2(s.bx - s.ax, s.bz - s.az);
    g.add(road);
  }

  // north ridge: a few long low hills along the north arc
  for (let i = -3; i <= 3; i++) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(60, 12, 8), toon(0x5d9450));
    hill.scale.set(1.6, 0.28, 0.7);
    const a = Math.PI * 1.5 + i * 0.16;
    hill.position.set(Math.cos(a) * (W.domeRadiusM - 60), -4, Math.sin(a) * (W.domeRadiusM - 60));
    g.add(hill);
  }

  // farms: player (south) interactive; other three set dressing (§16.1)
  farmCompound(g, W.farms.player.x, W.farms.player.z, true);
  farmCompound(g, W.farms.north.x, W.farms.north.z, false);
  farmCompound(g, W.farms.east.x, W.farms.east.z, false);
  farmCompound(g, W.farms.west.x, W.farms.west.z, false);

  // town depot: landing pad + water tower + notice board
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 0.4, 24), toon(0x7d8288));
  pad.position.set(W.depot.x, 0.2, W.depot.z);
  const towerLegs = box(1, 14, 1, 0x8b6f47, W.depot.x + 30, 7, W.depot.z + 8);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 7, 12), toon(0x9fc4d0));
  tank.position.set(W.depot.x + 30, 17, W.depot.z + 8);
  g.add(pad, towerLegs, tank);

  // breach nodes: jagged crystal clusters at the perimeter + red warning light anchor
  for (const node of W.breachNodes) {
    const cluster = new THREE.Group();
    cluster.name = `breach-${node.id}`;
    for (let i = 0; i < 4; i++) {
      const rock = new THREE.Mesh(new THREE.ConeGeometry(2 + i, 7 + i * 2, 5), toon(0x4c5a66));
      rock.position.set(node.x + Math.sin(i * 2.1) * 6, (7 + i * 2) / 2 - 1, node.z + Math.cos(i * 2.4) * 6);
      rock.rotation.z = Math.sin(i) * 0.25;
      cluster.add(rock);
    }
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    glow.name = 'glow';
    glow.visible = false;
    glow.position.set(node.x, 9, node.z);
    cluster.add(glow);
    g.add(cluster);
  }

  return g;
}

export function buildDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(W.domeRadiusM, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vNormal;
      void main() {
        vPos = position;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNight;
      varying vec3 vPos;
      varying vec3 vNormal;
      // hex grid distance
      float hex(vec2 p) {
        p.x *= 0.57735 * 2.0;
        p.y += mod(floor(p.x), 2.0) * 0.5;
        p = abs(mod(p, 1.0) - 0.5);
        return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0);
      }
      void main() {
        float h = hex(vec2(vPos.x + vPos.y * 0.3, vPos.z + vPos.y * 0.3) * 0.06);
        float line = smoothstep(0.08, 0.02, h);
        float pulse = 0.5 + 0.5 * sin(uTime * 0.8 + vPos.y * 0.02);
        vec3 dayCol = vec3(0.55, 0.8, 1.0);
        vec3 nightCol = vec3(0.3, 0.9, 0.6);
        vec3 col = mix(dayCol, nightCol, uNight);
        float alpha = 0.035 + line * (0.05 + 0.05 * pulse) + uNight * 0.05;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'dome';
  return dome;
}
