// Voxel model loader: fetches public/voxels.json (greedy-meshed, vertex-colored,
// y-up, floored, +Z facing, pre-scaled) and builds Three.js geometry / rigs.
// Replaces the CC0 GLB pipeline with our own authored voxel art.
import * as THREE from 'three';
import { toonRamp } from './toon';

interface VoxPart {
  name: string;
  pivot: [number, number, number];
  geo: { p: number[]; n: number[]; c: number[]; i: number[] };
  /** Raw sparse voxel grid [x,y,z,colorIdx,...] (authoring space) for per-voxel destruction. */
  vox?: number[];
}
interface VoxModel {
  scale: number;
  parts: VoxPart[];
  /** Only on the synthetic '_pal' entry: shared [r,g,b] palette for vox data. */
  pal?: [number, number, number][];
}

let cache: Record<string, VoxModel> | null = null;
let loading: Promise<Record<string, VoxModel>> | null = null;

export function loadVoxels(): Promise<Record<string, VoxModel>> {
  if (cache) return Promise.resolve(cache);
  if (!loading) {
    loading = fetch('voxels.json')
      .then((r) => {
        if (!r.ok) throw new Error(`voxels.json ${r.status}`);
        return r.json() as Promise<Record<string, VoxModel>>;
      })
      .then((d) => {
        cache = d;
        return d;
      });
  }
  return loading;
}

export function hasModel(name: string): boolean {
  return !!cache && name in cache;
}
export function getModel(name: string): VoxModel | null {
  return cache ? cache[name] ?? null : null;
}

/** Shared palette for raw per-voxel data (colors as 0xRRGGBB ints). */
let palHex: number[] | null = null;
export function voxPalette(): number[] {
  if (!palHex) {
    const pal = cache?.['_pal']?.pal ?? [];
    palHex = pal.map(([r, g, b]) => (r << 16) | (g << 8) | b);
  }
  return palHex;
}

export interface VoxCell { x: number; y: number; z: number; color: number }
/** Raw voxels of a model in LOCAL three space (y-up, +z forward, scaled to meters).
 *  x/y/z are the voxel CENTER; every voxel is an axis-aligned cube of edge = returned size. */
export function voxCells(name: string): { cells: VoxCell[]; size: number } | null {
  const m = getModel(name);
  if (!m) return null;
  const pal = voxPalette();
  const s = m.scale;
  const cells: VoxCell[] = [];
  for (const pt of m.parts) {
    const v = pt.vox;
    if (!v) continue;
    const [px, py, pz] = pt.pivot;
    for (let k = 0; k < v.length; k += 4) {
      // authoring (x,y,z) -> three (-(x+.5), z+.5, y+.5) * scale, + part pivot (already three-space)
      cells.push({
        x: -(v[k]! + 0.5) * s + px,
        y: (v[k + 2]! + 0.5) * s + py,
        z: (v[k + 1]! + 0.5) * s + pz,
        color: pal[v[k + 3]!] ?? 0x888888,
      });
    }
  }
  return cells.length ? { cells, size: s } : null;
}

// Shared toon material with per-vertex color (the voxel palette).
export function voxelMaterial(): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp(), vertexColors: true, side: THREE.DoubleSide });
}

function partGeometry(part: VoxPart, scale: number, addPivot: boolean): THREE.BufferGeometry {
  const src = part.geo;
  const p = Float32Array.from(src.p);
  const [px, py, pz] = part.pivot;
  for (let k = 0; k < p.length; k += 3) {
    let x = p[k]!, y = p[k + 1]!, z = p[k + 2]!;
    if (addPivot) { x += px; y += py; z += pz; }
    p[k] = x * scale; p[k + 1] = y * scale; p[k + 2] = z * scale;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(src.n), 3));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(src.c), 3));
  g.setIndex(src.i);
  return g;
}

/** One merged, vertex-colored geometry — for InstancedMesh / static props. */
export function buildGeo(name: string): THREE.BufferGeometry | null {
  const m = getModel(name);
  if (!m) return null;
  if (m.parts.length === 1) return partGeometry(m.parts[0]!, m.scale, true);
  // concat all parts into one indexed geometry (pivots baked back in)
  let np = 0, ni = 0;
  const geos = m.parts.map((pt) => partGeometry(pt, m.scale, true));
  for (const g of geos) { np += g.getAttribute('position').count; ni += g.getIndex()!.count; }
  const pos = new Float32Array(np * 3), nor = new Float32Array(np * 3), col = new Float32Array(np * 3);
  const idx = new Uint32Array(ni);
  let vo = 0, io = 0;
  for (const g of geos) {
    const pa = g.getAttribute('position').array as Float32Array;
    const na = g.getAttribute('normal').array as Float32Array;
    const ca = g.getAttribute('color').array as Float32Array;
    const ia = g.getIndex()!.array as ArrayLike<number>;
    pos.set(pa, vo * 3); nor.set(na, vo * 3); col.set(ca, vo * 3);
    for (let k = 0; k < ia.length; k++) idx[io + k] = ia[k]! + vo;
    vo += g.getAttribute('position').count; io += ia.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/** A single vertex-colored mesh for a static/mounted model (props, weapons, drone body). */
export function buildMesh(name: string, extraScale = 1): THREE.Mesh | null {
  const geo = buildGeo(name);
  if (!geo) return null;
  if (extraScale !== 1) geo.scale(extraScale, extraScale, extraScale);
  const mesh = new THREE.Mesh(geo, voxelMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface VoxRig {
  root: THREE.Group;
  parts: Record<string, THREE.Mesh>;
  scale: number;
}

/** Articulated rig: each named part is a child mesh whose local origin is its
 * authoring pivot, so rotating the mesh reproduces the authored pivot rotation. */
export function buildRig(name: string, mat?: THREE.Material): VoxRig | null {
  const m = getModel(name);
  if (!m) return null;
  const root = new THREE.Group();
  const parts: Record<string, THREE.Mesh> = {};
  for (const pt of m.parts) {
    const mesh = new THREE.Mesh(partGeometry(pt, m.scale, false), mat ? mat.clone() : voxelMaterial());
    mesh.name = pt.name;
    mesh.position.set(pt.pivot[0] * m.scale, pt.pivot[1] * m.scale, pt.pivot[2] * m.scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    parts[pt.name] = mesh;
  }
  return { root, parts, scale: m.scale };
}
