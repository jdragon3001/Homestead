// Procedural CanvasTextures — self-contained art, tuned for the cel look (low contrast,
// big readable shapes). Deterministic per-texture via a tiny local PRNG (cosmetic only).
import * as THREE from 'three';

function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function make(size: number, seed: number, paint: (ctx: CanvasRenderingContext2D, rnd: () => number, s: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  paint(ctx, prng(seed), size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const cache = new Map<string, THREE.CanvasTexture>();
function cached(key: string, f: () => THREE.CanvasTexture): THREE.CanvasTexture {
  let t = cache.get(key);
  if (!t) { t = f(); cache.set(key, t); }
  return t;
}

/** Subtle grass detail: near-white base so vertex colors carry the hue; sparse blade strokes. */
export function grassTexture(): THREE.CanvasTexture {
  return cached('grass', () => {
    const t = make(256, 7, (ctx, rnd, s) => {
      ctx.fillStyle = '#f2f2f2';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) {
        const shade = 225 + Math.floor(rnd() * 30);
        ctx.strokeStyle = `rgb(${shade - 20},${shade},${shade - 25})`;
        ctx.lineWidth = 1;
        const x = rnd() * s, y = rnd() * s, len = 2 + rnd() * 4;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rnd() - 0.5) * 2, y - len);
        ctx.stroke();
      }
    });
    t.repeat.set(90, 90);
    return t;
  });
}

/** Weathered vertical wood planks (barns, fences, posts). Tinted by material color. */
export function plankTexture(): THREE.CanvasTexture {
  return cached('plank', () => make(256, 11, (ctx, rnd, s) => {
    ctx.fillStyle = '#e8e0d4';
    ctx.fillRect(0, 0, s, s);
    const w = s / 8;
    for (let p = 0; p < 8; p++) {
      const shade = 215 + Math.floor(rnd() * 32);
      ctx.fillStyle = `rgb(${shade},${shade - 8},${shade - 22})`;
      ctx.fillRect(p * w + 1, 0, w - 2, s);
      ctx.strokeStyle = 'rgba(60,40,25,0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(p * w + 1, -2, w - 2, s + 4);
      // grain
      ctx.strokeStyle = 'rgba(90,65,40,0.18)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 5; g++) {
        const x = p * w + 3 + rnd() * (w - 6);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + 3, s * 0.3, x - 3, s * 0.6, x + 1, s);
        ctx.stroke();
      }
      // a knot or two
      if (rnd() < 0.5) {
        ctx.fillStyle = 'rgba(80,55,30,0.4)';
        ctx.beginPath();
        ctx.ellipse(p * w + w / 2, rnd() * s, 3, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }));
}

/** Corrugated metal (silo, roofs, water tank). */
export function corrugatedTexture(): THREE.CanvasTexture {
  return cached('corrugated', () => make(256, 13, (ctx, rnd, s) => {
    for (let x = 0; x < s; x += 16) {
      const g = ctx.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, '#c8ccd0');
      g.addColorStop(0.5, '#f0f2f4');
      g.addColorStop(1, '#b6babf');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 16, s);
    }
    // rust streaks
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = `rgba(150,80,40,${0.06 + rnd() * 0.1})`;
      const x = rnd() * s;
      ctx.fillRect(x, rnd() * s * 0.4, 3 + rnd() * 5, s * (0.3 + rnd() * 0.5));
    }
  }));
}

/** Roof shingles. */
export function shingleTexture(): THREE.CanvasTexture {
  return cached('shingle', () => make(256, 17, (ctx, rnd, s) => {
    ctx.fillStyle = '#ddd4cc';
    ctx.fillRect(0, 0, s, s);
    const rh = s / 8;
    for (let row = 0; row < 8; row++) {
      const off = (row % 2) * (s / 12);
      for (let x = -1; x < 7; x++) {
        const shade = 200 + Math.floor(rnd() * 40);
        ctx.fillStyle = `rgb(${shade},${shade - 12},${shade - 20})`;
        ctx.fillRect(x * (s / 6) + off + 1, row * rh + 1, s / 6 - 2, rh - 2);
      }
      ctx.fillStyle = 'rgba(50,35,25,0.35)';
      ctx.fillRect(0, row * rh, s, 2);
    }
  }));
}

/** Packed dirt with stones (roads, paddock). */
export function dirtTexture(): THREE.CanvasTexture {
  return cached('dirt', () => {
    const t = make(256, 23, (ctx, rnd, s) => {
      ctx.fillStyle = '#efe6d8';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 350; i++) {
        const shade = 200 + Math.floor(rnd() * 45);
        ctx.fillStyle = `rgba(${shade},${shade - 15},${shade - 35},0.5)`;
        ctx.beginPath();
        ctx.ellipse(rnd() * s, rnd() * s, 1 + rnd() * 3, 1 + rnd() * 2, rnd() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      // wheel ruts
      ctx.strokeStyle = 'rgba(120,95,65,0.25)';
      ctx.lineWidth = 6;
      for (const x of [s * 0.3, s * 0.7]) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + (rnd() - 0.5) * 8, s);
        ctx.stroke();
      }
    });
    t.repeat.set(1, 10);
    return t;
  });
}

/** Concrete (bunker, pad). */
export function concreteTexture(): THREE.CanvasTexture {
  return cached('concrete', () => make(128, 29, (ctx, rnd, s) => {
    ctx.fillStyle = '#e9e9e6';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 500; i++) {
      const shade = 210 + Math.floor(rnd() * 30);
      ctx.fillStyle = `rgba(${shade},${shade},${shade - 4},0.6)`;
      ctx.fillRect(rnd() * s, rnd() * s, 2, 2);
    }
    ctx.strokeStyle = 'rgba(120,120,115,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.55);
    ctx.lineTo(s * 0.4, s * 0.52);
    ctx.lineTo(s, s * 0.6);
    ctx.stroke();
  }));
}
