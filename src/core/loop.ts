// Fixed-timestep driver: sim at DATA.time.tickHz, render decoupled (PRD §1.1).
import { TICK_DT } from '../sim/sim';

export interface LoopHooks {
  tick(): void;            // advance sim exactly one fixed step
  render(alphaS: number): void; // draw; alphaS = time since last sim tick (for interpolation)
}

export class FixedLoop {
  private acc = 0;
  private last = 0;
  private rafId = 0;
  running = false;
  timeScale = 1; // debug fast-forward
  constructor(private hooks: LoopHooks, private maxTicksPerFrame = 30) {}

  start(): void {
    this.running = true;
    this.last = performance.now();
    const frame = (now: number) => {
      if (!this.running) return;
      this.acc += Math.min((now - this.last) / 1000, 0.25) * this.timeScale;
      this.last = now;
      let n = 0;
      while (this.acc >= TICK_DT && n < this.maxTicksPerFrame) {
        this.hooks.tick();
        this.acc -= TICK_DT;
        n++;
      }
      if (n >= this.maxTicksPerFrame) this.acc = 0; // shed backlog rather than spiral
      this.hooks.render(this.acc);
      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }
}
