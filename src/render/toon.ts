import * as THREE from 'three';

// Shared 3-step gradient ramp for MeshToonMaterial (cel bands).
let ramp: THREE.DataTexture | null = null;
export function toonRamp(): THREE.DataTexture {
  if (!ramp) {
    // 6 bands with a deeper shadow toe — more form/contrast, less washed-out & flat
    const g = [52, 92, 132, 174, 214, 255];
    const data = new Uint8Array(g.flatMap((v) => [v, v, v, 255]));
    ramp = new THREE.DataTexture(data, g.length, 1, THREE.RGBAFormat);
    ramp.magFilter = THREE.NearestFilter;
    ramp.minFilter = THREE.NearestFilter;
    ramp.needsUpdate = true;
  }
  return ramp;
}

export function toon(color: number | string, opts: { emissive?: number; flat?: boolean } = {}): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: toonRamp() });
  if (opts.emissive !== undefined) m.emissive = new THREE.Color(opts.emissive);
  return m;
}
