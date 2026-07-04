// Deterministic seeded PRNG (sfc32). State lives in GameState — serializable, no globals.
export type RngState = [number, number, number, number];

export function seedRng(seed: string): RngState {
  // xmur3 string hash → 4 stream seeds
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  const next = () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
  const s: RngState = [next(), next(), next(), next()];
  // warm up
  for (let i = 0; i < 8; i++) rand(s);
  return s;
}

/** Mutates state in place, returns float in [0,1). */
export function rand(s: RngState): number {
  let [a, b, c, d] = s;
  a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
  const t = (a + b) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  d = (d + 1) | 0;
  const out = (t + d) | 0;
  c = (c + out) | 0;
  s[0] = a; s[1] = b; s[2] = c; s[3] = d;
  return (out >>> 0) / 4294967296;
}

export function randInt(s: RngState, minIncl: number, maxIncl: number): number {
  return minIncl + Math.floor(rand(s) * (maxIncl - minIncl + 1));
}

export function randRange(s: RngState, min: number, max: number): number {
  return min + rand(s) * (max - min);
}

/** Weighted pick from {key: weight}. */
export function randWeighted(s: RngState, weights: Record<string, number>): string {
  const entries = Object.entries(weights);
  let total = 0;
  for (const [, w] of entries) total += w;
  let roll = rand(s) * total;
  for (const [k, w] of entries) {
    roll -= w;
    if (roll <= 0) return k;
  }
  return entries[entries.length - 1]![0];
}
