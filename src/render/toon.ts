import * as THREE from 'three';

// Shared 3-step gradient ramp for MeshToonMaterial (cel bands).
let ramp: THREE.DataTexture | null = null;
export function toonRamp(): THREE.DataTexture {
  if (!ramp) {
    const data = new Uint8Array([80, 80, 80, 255, 160, 160, 160, 255, 255, 255, 255, 255]);
    ramp = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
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
