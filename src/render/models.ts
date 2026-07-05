// GLB model pipeline: load CC0 packs (public/models), convert to the game's toon look.
// Two paths:
//  - bakeGeo: flatten a GLB (or a named subtree) into ONE vertex-colored BufferGeometry
//    for InstancedMesh use (enemies, scatter props). Textured materials are sampled
//    per-vertex at UV (low-poly atlases map faces to flat patches, so this is lossless
//    in practice) and multiplied with baseColor into COLOR_0 — no maps at runtime.
//  - loadSkinned: keep the skinned scene + animation clips for low-count actors
//    (cattle, NPCs, pilot), materials converted to MeshToonMaterial.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { toonRamp } from './toon';

const loader = new GLTFLoader();
const gltfCache = new Map<string, Promise<GLTF>>();

function loadGltf(name: string): Promise<GLTF> {
  let p = gltfCache.get(name);
  if (!p) {
    p = loader.loadAsync(`models/${name}.glb`);
    gltfCache.set(name, p);
  }
  return p;
}

// --- texture sampling: read pixels once, sample per vertex UV.
// Uses a WebGL framebuffer readback (NOT canvas2d): Quaternius gradient atlases keep
// meaningful RGB in fully-transparent texels, and canvas2d premultiplies that to black.
const texSamples = new Map<THREE.Texture, { data: Uint8Array | Uint8ClampedArray; w: number; h: number } | null>();

function textureSampler(tex: THREE.Texture): { data: Uint8Array | Uint8ClampedArray; w: number; h: number } | null {
  if (texSamples.has(tex)) return texSamples.get(tex)!;
  let out: { data: Uint8Array | Uint8ClampedArray; w: number; h: number } | null = null;
  const img = tex.image as TexImageSource & { width: number; height: number };
  try {
    const w = img.width, h = img.height;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const gl = cv.getContext('webgl');
    if (!gl) throw new Error('no webgl');
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const data = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    out = { data, w, h };
  } catch {
    // canvas2d fallback (premultiplied — fine for opaque textures)
    try {
      const w = Math.min(256, img.width || 256);
      const h = Math.min(256, img.height || 256);
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
      out = { data: ctx.getImageData(0, 0, w, h).data, w, h };
    } catch {
      out = null; // sampling is cosmetic; fall back to baseColor
    }
  }
  texSamples.set(tex, out);
  return out;
}

const SRGB_TO_LINEAR = (c: number): number => (c < 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

export interface BakeOpts {
  /** Target height in world units (bbox-normalized). */
  height: number;
  /** Extra yaw (radians) so the model faces +Z (game forward). */
  yaw?: number;
  /** Rest the model on y=0 (default true). */
  floor?: boolean;
  /** Multiply baked colors (mood/tint adjust). */
  tint?: number;
  /** Brighten/darken baked colors. */
  colorScale?: number;
  /** Bake only the named subtree (variant packs ship several props per GLB). */
  node?: string;
  /** Freeze a skinned model at an animation frame (fixes T-pose bind poses). */
  pose?: { clip: string; time: number };
}

export interface BakedModel {
  geo: THREE.BufferGeometry;
  /** Set when the source uses exactly one shared atlas across ALL materials — then the
   *  geometry keeps UVs and small texel details (faces!) survive at full fidelity. */
  map: THREE.Texture | null;
}

/** Flatten a GLB scene into one vertex-colored geometry (world-transformed, normalized). */
export async function bakeGeo(name: string, opts: BakeOpts): Promise<BakedModel> {
  const gltf = await loadGltf(name);
  let scene: THREE.Object3D = gltf.scene;
  if (opts.pose) {
    // clone (cache is shared), drive the skeleton to the requested frame, bake it in
    scene = skeletonClone(gltf.scene);
    const clip = findClip(gltf.animations, opts.pose.clip);
    if (clip) {
      const mixer = new THREE.AnimationMixer(scene);
      mixer.clipAction(clip).play();
      mixer.setTime(opts.pose.time);
      scene.updateWorldMatrix(true, true);
      const v = new THREE.Vector3();
      scene.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) {
          o.geometry = o.geometry.clone();
          const pos = o.geometry.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i);
            o.applyBoneTransform(i, v);
            pos.setXYZ(i, v.x, v.y, v.z);
          }
          pos.needsUpdate = true;
          o.geometry.computeVertexNormals();
        }
      });
    }
  }
  scene.updateWorldMatrix(true, true);
  const rootObj = opts.node ? scene.getObjectByName(opts.node) : scene;
  if (!rootObj) throw new Error(`node ${opts.node} not found in ${name}`);
  const tintC = new THREE.Color(opts.tint ?? 0xffffff);
  if (opts.colorScale) tintC.multiplyScalar(opts.colorScale);

  // single shared atlas? keep the texture instead of sampling it per vertex
  const textures = new Set<THREE.Texture>();
  let untextured = 0;
  rootObj.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      const map = (m as THREE.MeshStandardMaterial).map;
      if (map) textures.add(map);
      else untextured++;
    }
  });
  const atlas = textures.size === 1 && untextured === 0 ? [...textures][0]! : null;

  const geos: THREE.BufferGeometry[] = [];
  rootObj.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const src = o.geometry as THREE.BufferGeometry;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const ni = src.index ? src.toNonIndexed() : src;
    const groups = src.groups.length > 0 ? src.groups : [{ start: 0, count: ni.getAttribute('position').count, materialIndex: 0 }];
    for (const grp of groups) {
      const mat = mats[grp.materialIndex ?? 0] as THREE.MeshStandardMaterial;
      const g = extractGroup(ni, grp.start, grp.count);
      g.applyMatrix4(o.matrixWorld);
      bakeColors(g, mat, tintC, atlas !== null);
      geos.push(g);
    }
  });
  const merged = mergeBaked(geos, atlas !== null);
  if (opts.yaw) merged.rotateY(opts.yaw);
  normalize(merged, opts.height, opts.floor ?? true);
  if (atlas) atlas.colorSpace = THREE.SRGBColorSpace;
  return { geo: merged, map: atlas };
}

function bakeColors(g: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, tint: THREE.Color, keepAtlas: boolean): void {
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  const existing = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const base = new THREE.Color(mat?.color ?? 0xffffff).multiply(tint);
  const smp = !keepAtlas && mat?.map && uv ? textureSampler(mat.map) : null;
  // sample at TRIANGLE CENTROIDS (geometry is non-indexed): low-poly atlases map faces
  // to flat patches (centroid = same texel as the corners), while Quaternius foliage
  // spans the whole gradient per face (corner texels are blank — the interior is the
  // real color). Flat per-face color is exactly right for the toon look either way.
  for (let i = 0; i < n; i += 3) {
    let r = base.r, gg = base.g, b = base.b;
    if (smp && uv) {
      const cu = (uv.getX(i) + uv.getX(i + 1) + uv.getX(i + 2)) / 3;
      const cv = (uv.getY(i) + uv.getY(i + 1) + uv.getY(i + 2)) / 3;
      const u = cu - Math.floor(cu);
      const v = cv - Math.floor(cv);
      const px = (Math.min(smp.h - 1, Math.floor(v * smp.h)) * smp.w + Math.min(smp.w - 1, Math.floor(u * smp.w))) * 4;
      r *= SRGB_TO_LINEAR(smp.data[px]! / 255);
      gg *= SRGB_TO_LINEAR(smp.data[px + 1]! / 255);
      b *= SRGB_TO_LINEAR(smp.data[px + 2]! / 255);
    }
    for (let k = 0; k < 3 && i + k < n; k++) {
      let vr = r, vg = gg, vb = b;
      if (existing) {
        vr *= existing.getX(i + k);
        vg *= existing.getY(i + k);
        vb *= existing.getZ(i + k);
      }
      col[(i + k) * 3] = vr;
      col[(i + k) * 3 + 1] = vg;
      col[(i + k) * 3 + 2] = vb;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

/** Sub-range copy of a non-indexed geometry keeping position/normal/uv/color. */
function extractGroup(ni: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry {
  const total = ni.getAttribute('position').count;
  const s = Math.min(start, total);
  const e = Math.min(start + count, total);
  const out = new THREE.BufferGeometry();
  for (const nameAttr of ['position', 'normal', 'uv', 'color'] as const) {
    const a = ni.getAttribute(nameAttr) as THREE.BufferAttribute | undefined;
    if (!a) continue;
    const arr = (a.array as Float32Array).slice(s * a.itemSize, e * a.itemSize);
    out.setAttribute(nameAttr, new THREE.BufferAttribute(arr, a.itemSize));
  }
  return out;
}

function mergeBaked(geos: THREE.BufferGeometry[], keepUv: boolean): THREE.BufferGeometry {
  let total = 0;
  for (const g of geos) total += g.getAttribute('position').count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const uv = keepUv ? new Float32Array(total * 2) : null;
  let off = 0;
  for (const g of geos) {
    const n = g.getAttribute('position').count;
    pos.set(g.getAttribute('position').array as Float32Array, off * 3);
    const na = g.getAttribute('normal');
    if (na) nor.set(na.array as Float32Array, off * 3);
    col.set(g.getAttribute('color').array as Float32Array, off * 3);
    const ua = g.getAttribute('uv');
    if (uv && ua) uv.set(ua.array as Float32Array, off * 2);
    off += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

function normalize(geo: THREE.BufferGeometry, height: number, floor: boolean): void {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const h = Math.max(0.001, bb.max.y - bb.min.y);
  const s = height / h;
  geo.scale(s, s, s);
  geo.computeBoundingBox();
  const b2 = geo.boundingBox!;
  const cx = (b2.min.x + b2.max.x) / 2;
  const cz = (b2.min.z + b2.max.z) / 2;
  geo.translate(-cx, floor ? -b2.min.y : 0, -cz);
}

export interface SkinnedModel {
  /** Clone the template (independent skeleton + mixer-ready). */
  spawn(): { root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: THREE.AnimationClip[] };
  clips: THREE.AnimationClip[];
}

/** Load a skinned GLB, toon-convert materials once; spawn() clones per actor. */
export async function loadSkinned(name: string, opts: { height: number; yaw?: number; tint?: Record<string, number> }): Promise<SkinnedModel> {
  const gltf = await loadGltf(name);
  const template = gltf.scene;
  template.updateWorldMatrix(true, true);
  const bb = new THREE.Box3().setFromObject(template);
  const s = opts.height / Math.max(0.001, bb.max.y - bb.min.y);
  const converted = new Map<THREE.Material, THREE.Material>();
  const convert = (m: THREE.Material): THREE.Material => {
    const prev = converted.get(m);
    if (prev) return prev;
    const std = m as THREE.MeshStandardMaterial;
    const t = new THREE.MeshToonMaterial({
      color: opts.tint?.[m.name] !== undefined ? new THREE.Color(opts.tint[m.name]) : (std.color?.clone() ?? new THREE.Color(0xffffff)),
      gradientMap: toonRamp(),
      map: std.map ?? null,
      vertexColors: std.vertexColors ?? false,
    });
    if (t.map) t.map.colorSpace = THREE.SRGBColorSpace;
    t.name = m.name;
    converted.set(m, t);
    return t;
  };
  template.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.frustumCulled = false; // skinned bounds don't track animation
      o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
    }
  });
  const clips = gltf.animations;
  return {
    clips,
    spawn() {
      const root = skeletonClone(template);
      const holder = new THREE.Group();
      holder.add(root);
      root.scale.setScalar(s);
      if (opts.yaw) root.rotation.y = opts.yaw;
      const mixer = new THREE.AnimationMixer(root);
      return { root: holder, mixer, clips };
    },
  };
}

/** Pick a clip by fuzzy name (Quaternius exports vary: 'Walk' vs 'Armature|Walk'). */
export function findClip(clips: THREE.AnimationClip[], ...names: string[]): THREE.AnimationClip | null {
  for (const want of names) {
    const hit = clips.find((c) => c.name === want) ?? clips.find((c) => c.name.toLowerCase().endsWith(want.toLowerCase()));
    if (hit) return hit;
  }
  return null;
}
