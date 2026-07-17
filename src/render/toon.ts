import * as THREE from 'three';

// Smooth diffuse ramp shared by every MeshToonMaterial in the game.
// Was a 6-band cel ramp; now a near-linear curve with a soft shadow toe so the same
// materials read as smooth natural diffuse (Teardown-ish), not cel bands. Keeping
// MeshToonMaterial (vs swapping ~40 sites to Lambert) makes this a one-file change.
let ramp: THREE.DataTexture | null = null;
export function toonRamp(): THREE.DataTexture {
  if (!ramp) {
    const N = 64;
    const data = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      // deepened shadow toe: faces away from the sun fall off noticeably darker so
      // every box face reads a different value — "uniform/flat" was ramp too close to linear
      const v = Math.round(Math.pow(t, 1.45) * 255);
      data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; data[i * 4 + 3] = 255;
    }
    ramp = new THREE.DataTexture(data, N, 1, THREE.RGBAFormat);
    ramp.magFilter = THREE.LinearFilter;
    ramp.minFilter = THREE.LinearFilter;
    ramp.needsUpdate = true;
  }
  return ramp;
}

export function toon(color: number | string, opts: { emissive?: number; flat?: boolean } = {}): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: toonRamp() });
  if (opts.emissive !== undefined) m.emissive = new THREE.Color(opts.emissive);
  return m;
}
