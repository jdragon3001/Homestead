// Greenreach Valley heightfield (gentle hills, concave valley bowl, flat farms/roads).
// Render-only: the sim stays planar 2D; every view samples terrainHeight() for y.
import * as THREE from 'three';
import { DATA } from '../core/data';
import { roads } from '../sim/world';

const W = DATA.world;
const R = W.domeRadiusM;

const FLATS: { x: number; z: number; r: number }[] = [
  ...Object.values(W.farms).map((f) => ({ x: f.x, z: f.z, r: 105 })),
  { x: W.depot.x, z: W.depot.z, r: 70 },
  ...W.breachNodes.map((n) => ({ x: n.x, z: n.z, r: 30 })),
];
const ROADS = roads();

function smooth(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function distToSeg(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

/** Height in meters at world (x, z). Deterministic, analytic. */
export function terrainHeight(x: number, z: number): number {
  // bolder interior rolling hills (farms/roads still masked flat below)
  let h =
    2.4 * Math.sin(x * 0.011 + 1.7) * Math.cos(z * 0.009 - 0.6) +
    1.3 * Math.sin((x + z) * 0.017 + 4.0) +
    0.6 * Math.sin(x * 0.031 - z * 0.023);
  // concave valley bowl: floor rises gradually and irregularly toward the dome
  // edge — same gentle dished read as the planted fields, nothing mountainous
  const r = Math.hypot(x, z);
  const th = Math.atan2(z, x);
  const rim = 9 + 4 * Math.sin(th * 3 + 1.1) + 2.5 * Math.sin(th * 7 - 0.5);
  const t = Math.max(0, Math.min(1, (r - 120) / (R - 120)));
  h += rim * t * t;

  // flatten: farms, depot, breach nodes
  let mask = 1;
  for (const f of FLATS) {
    const d = Math.hypot(x - f.x, z - f.z);
    mask = Math.min(mask, smooth((d - f.r) / 60));
  }
  // flatten along roads
  for (const s of ROADS) {
    const d = distToSeg(x, z, s.ax, s.az, s.bx, s.bz);
    mask = Math.min(mask, smooth((d - W.roadHalfWidthM - 2) / 18));
  }
  return h * mask;
}

/** Displaced, vertex-colored terrain mesh replacing the flat disc. */
export function buildTerrain(): THREE.Mesh {
  const size = (R + 60) * 2;
  const seg = 168; // tighter grid → normals track the hills better, less flat cel-banding
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const grass = new THREE.Color(0x6fae5c);
  const dry = new THREE.Color(0x9cb45e);
  const rock = new THREE.Color(0x8a8577);
  const dirt = new THREE.Color(0xa98b62);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    // color: grass → dry patches by noise, faint scree high on the rim, dirt near roads
    const n = 0.5 + 0.5 * Math.sin(x * 0.043 + z * 0.037) * Math.sin(x * 0.019 - z * 0.027);
    c.copy(grass).lerp(dry, n * 0.55);
    if (h > 11) c.lerp(rock, smooth((h - 11) / 12) * 0.5);
    let roadD = 1e9;
    for (const s of ROADS) roadD = Math.min(roadD, distToSeg(x, z, s.ax, s.az, s.bx, s.bz));
    if (roadD < W.roadHalfWidthM + 3) c.lerp(dirt, smooth(1 - (roadD - W.roadHalfWidthM + 1) / 4));
    // twin wheel ruts worn darker into the dirt
    if (Math.abs(roadD - 1.6) < 0.55) c.multiplyScalar(0.88);
    // meadow patches: second octave of hue drift so fields don't read flat
    const n2 = Math.sin(x * 0.0071 + 2.0) * Math.cos(z * 0.0064 - 1.2);
    c.offsetHSL(n2 * 0.012, n2 * 0.05, n2 * 0.02);
    // cheap vertex AO: darken hollows (below their neighbours) so the ground has depth
    const d = 7;
    const hAvg = (terrainHeight(x + d, z) + terrainHeight(x - d, z) + terrainHeight(x, z + d) + terrainHeight(x, z - d)) * 0.25;
    const ao = Math.max(0.74, Math.min(1.05, 1 + (h - hAvg) * 0.16));
    c.multiplyScalar(ao);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  // smooth diffuse ground: no cel banding, no facets → natural rolling field under the toon props
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
