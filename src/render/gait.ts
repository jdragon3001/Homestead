// Procedural gait + body dynamics shared by both mech rigs (voxel + fallback).
// Stance/swing shaped stride (feet sweep back slowly under load, snap forward with
// lift), footfall events, accel-driven lean, terrain slope alignment, per-step jitter.
import { terrainHeight } from './terrain';

/** Shaped walk wave. Stance (60%): foot sweeps back linearly — ground speed constant,
 *  no windshield-wiper skate. Swing (40%): eased return with a lift arc. */
export function gaitWave(phase: number): { swing: number; lift: number } {
  const TAU = Math.PI * 2;
  const t = ((phase % TAU) + TAU) % TAU / TAU;
  const duty = 0.6;
  if (t < duty) {
    return { swing: 1 - 2 * (t / duty), lift: 0 }; // strike (+1) → liftoff (−1)
  }
  const k = (t - duty) / (1 - duty);
  const ease = k * k * (3 - 2 * k);
  return { swing: -1 + 2 * ease, lift: Math.sin(k * Math.PI) };
}

export interface BodyFrame {
  fw: number; sd: number;      // frame-local velocity (m/s)
  speed: number; speedK: number;
  gaitK: number;               // stride amplitude ramp (0 = standing)
  sideA: number;               // residual travel angle for side-stepping
  lowerYaw: number;            // hip yaw toward travel
  leanF: number; leanS: number;// body pitch/bank incl. acceleration lean
  slopeP: number; slopeR: number; // terrain-follow pitch/roll
  bobY: number;                // step-synced vertical bob (dips at footfall)
  swayZ: number;               // weight-shift roll
  stepped: boolean;            // a foot struck the ground this frame
  jitter: number;              // per-step amplitude variation (~0.85..1.15)
  breathe: number;             // non-periodic idle motion (-1..1)
  phase: number;               // gait phase (owned here: stride lengthens with speed)
}

export class BodyDyn {
  private lastX = NaN; private lastZ = NaN;
  private fw = 0; private sd = 0;
  private accF = 0; private accS = 0;
  private gaitK = 0; private lowerYaw = 0;
  private leanF = 0; private leanS = 0;
  private slopeP = 0; private slopeR = 0;
  private lastStepIdx = 0; private stepSeed = 0;
  private jitter = 1;
  phase = 0;

  constructor(private topSpeed: number, private strideBase = 1.6, private strideGain = 1.4) {}

  update(x: number, z: number, yaw: number, dt: number): BodyFrame {
    let vx = 0, vz = 0;
    if (Number.isFinite(this.lastX) && dt > 0.001) {
      vx = (x - this.lastX) / dt;
      vz = (z - this.lastZ) / dt;
      const vmag = Math.hypot(vx, vz);
      if (vmag > 30) { vx *= 30 / vmag; vz *= 30 / vmag; } // teleport spike guard
    }
    this.lastX = x; this.lastZ = z;
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const fwRaw = vx * sy + vz * cy;
    const sdRaw = vx * cy - vz * sy;
    const prevFw = this.fw, prevSd = this.sd;
    const vk = Math.min(1, dt * 8);
    this.fw += (fwRaw - this.fw) * vk;
    this.sd += (sdRaw - this.sd) * vk;
    // smoothed acceleration → anticipation lean (lean INTO throttle, rock back on brake)
    const invDt = 1 / Math.max(dt, 0.001);
    const ak = Math.min(1, dt * 5);
    this.accF += ((this.fw - prevFw) * invDt - this.accF) * ak;
    this.accS += ((this.sd - prevSd) * invDt - this.accS) * ak;

    const speed = Math.hypot(this.fw, this.sd);
    const speedK = Math.min(1, speed / this.topSpeed);
    this.gaitK += (speedK - this.gaitK) * Math.min(1, dt * 6);
    const gaitK = this.gaitK;

    // cadence: stride LENGTHENS with speed (real gait), so fast ≠ sped-up-VHS walk
    const stride = this.strideBase + this.strideGain * speedK;
    this.phase += (speed * dt / stride) * Math.PI; // π per step, 2 steps per cycle
    const phase = this.phase;

    // travel angle in the body frame; backward travel folds ±180° (backpedal, don't spin)
    let a = speedK > 0.05 ? Math.atan2(this.sd, this.fw) : 0;
    if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI;
    const hipT = speedK > 0.05 ? Math.max(-0.35, Math.min(0.35, a)) : 0;
    this.lowerYaw += (hipT - this.lowerYaw) * Math.min(1, dt * 8);
    const sideA = (speedK > 0.05 ? a : 0) - this.lowerYaw;

    const clamp = (v: number, m: number): number => Math.max(-m, Math.min(m, v));
    const leanFT = clamp((this.fw / this.topSpeed) * 0.055 + (this.accF / this.topSpeed) * 0.05, 0.16);
    const leanST = clamp((this.sd / this.topSpeed) * 0.045 + (this.accS / this.topSpeed) * 0.04, 0.14);
    this.leanF += (leanFT - this.leanF) * Math.min(1, dt * 5);
    this.leanS += (leanST - this.leanS) * Math.min(1, dt * 5);

    // terrain-follow: sample the slope under the feet, tilt the hull with it
    const hF = terrainHeight(x + sy * 2.5, z + cy * 2.5);
    const hB = terrainHeight(x - sy * 2.5, z - cy * 2.5);
    const hL = terrainHeight(x - cy * 2.5, z + sy * 2.5);
    const hR = terrainHeight(x + cy * 2.5, z - sy * 2.5);
    const sk = Math.min(1, dt * 4);
    this.slopeP += (Math.atan2(hB - hF, 5) * 0.55 - this.slopeP) * sk;
    this.slopeR += (Math.atan2(hR - hL, 5) * 0.55 - this.slopeR) * sk;

    // footfalls: two per cycle (each leg strikes at its phase = 0 mod 2π; legs offset π)
    const stepIdx = Math.floor(phase / Math.PI);
    let stepped = false;
    if (stepIdx !== this.lastStepIdx && gaitK > 0.25) {
      stepped = true;
      this.stepSeed = (this.stepSeed * 1664525 + 1013904223) >>> 0;
      this.jitter = 0.85 + (this.stepSeed / 0xffffffff) * 0.3;
    }
    this.lastStepIdx = stepIdx;

    // bob dips at each strike, vaults mid-stance; two beats per cycle
    const s = Math.sin(phase);
    const bobY = (0.05 + 0.1 * speedK) * gaitK * s * s * this.jitter;
    const swayZ = Math.sin(phase) * 0.024 * gaitK;
    // idle life: two incommensurate sines never repeat visibly
    const t = performance.now() / 1000;
    const breathe = (Math.sin(t * 0.9) + 0.6 * Math.sin(t * 1.53 + 2.1)) / 1.6;

    return {
      fw: this.fw, sd: this.sd, speed, speedK, gaitK, sideA,
      lowerYaw: this.lowerYaw, leanF: this.leanF, leanS: this.leanS,
      slopeP: this.slopeP, slopeR: this.slopeR,
      bobY, swayZ, stepped, jitter: this.jitter, breathe, phase,
    };
  }
}

/** Per-leg phase offsets: biped antiphase; quad rear pair lags π/2 → 4-beat scuttle. */
export function legPhase(key: string, walkPhase: number): number {
  return walkPhase + (key.startsWith('l') ? 0 : Math.PI) + (key.endsWith('2') ? Math.PI / 2 : 0);
}
