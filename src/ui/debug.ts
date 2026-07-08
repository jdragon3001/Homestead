// F8 debug console: FPS overlay, time-skip, credits, spawn, timescale.
import type { InputManager } from './input';
import type { FixedLoop } from '../core/loop';
import type { GameState } from '../sim/state';
import { nightLengthS } from '../sim/time';

export class DebugConsole {
  private panel: HTMLDivElement;
  private fpsEl: HTMLDivElement;
  private fpsEma = 60;
  private lastFrame = performance.now();
  visible = false;

  constructor(parent: HTMLElement, input: InputManager, loop: FixedLoop, getState: () => GameState) {
    this.panel = document.createElement('div');
    this.panel.style.cssText = 'position:absolute;top:10px;right:10px;width:230px;background:rgba(8,10,14,.88);color:#9fe8a0;font:12px ui-monospace,monospace;padding:10px;border:1px solid #2a4;border-radius:4px;display:none;pointer-events:auto;z-index:50;';
    this.fpsEl = document.createElement('div');
    this.fpsEl.style.cssText = 'position:absolute;top:10px;left:10px;color:#9fe8a0;font:13px ui-monospace,monospace;background:rgba(8,10,14,.7);padding:3px 8px;border-radius:3px;pointer-events:none;z-index:50;';
    parent.append(this.panel, this.fpsEl);

    const btn = (label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'margin:2px;background:#1a2a1a;color:#9fe8a0;border:1px solid #2a4;border-radius:3px;cursor:pointer;font:11px ui-monospace,monospace;padding:2px 6px;';
      b.onclick = fn;
      this.panel.appendChild(b);
      return b;
    };
    const line = (html: string) => {
      const d = document.createElement('div');
      d.innerHTML = html;
      d.style.margin = '4px 0 2px';
      this.panel.appendChild(d);
    };

    line('<b>DEBUG (F8)</b>');
    line('time');
    btn('skip 60s', () => input.queueCommand({ c: 'debugTimeSkip', seconds: 60 }));
    btn('to dusk', () => {
      const s = getState();
      if (s.time.phase === 'day') input.queueCommand({ c: 'debugTimeSkip', seconds: Math.max(0, 510 - s.time.tInPhaseS + 0.5) });
    });
    btn('to night', () => {
      const s = getState();
      if (s.time.phase === 'day') input.queueCommand({ c: 'debugTimeSkip', seconds: 600 - s.time.tInPhaseS + 0.5 });
    });
    btn('to dawn', () => {
      const s = getState();
      if (s.time.phase === 'night') {
        input.queueCommand({ c: 'debugTimeSkip', seconds: nightLengthS(s.time.nightIndex) - s.time.tInPhaseS + 0.5 });
      }
    });
    line('speed');
    for (const x of [1, 4, 16, 60]) btn(`×${x}`, () => { loop.timeScale = x; });
    line('cheats');
    btn('+1000 cr', () => input.queueCommand({ c: 'debugCredits', amount: 1000 }));
    btn('wreck buildings', () => input.queueCommand({ c: 'debugWreck' }));
    btn('combat loadout', () => input.queueCommand({ c: 'debugLoadout' }));
    btn('test explosions', () => input.queueCommand({ c: 'debugBoom' }));
    line('spawn at reticle-ish (30m ahead)');
    for (const [label, enemy, count] of [['skitter ×10', 'skitter', 10], ['skitter ×150', 'skitter', 150], ['spitter ×5', 'spitter', 5], ['bruiser ×3', 'bruiser', 3], ['shrieker ×3', 'shrieker', 3], ['burrower ×2', 'burrower', 2], ['broodmother', 'broodmother', 1], ['BIG ONE', 'big_one', 1]] as const) {
      btn(label, () => {
        const s = getState();
        const p = s.player.mode === 'mech' ? s.mech.pos : s.pilot.pos;
        const yaw = s.player.mode === 'mech' ? s.mech.yaw : s.pilot.yaw;
        input.queueCommand({ c: 'debugSpawn', enemy, count, x: p.x + Math.sin(yaw) * 30, z: p.z + Math.cos(yaw) * 30 });
      });
    }

    input.onDebugToggle = () => {
      this.visible = !this.visible;
      this.panel.style.display = this.visible ? 'block' : 'none';
    };
  }

  frame(): number {
    const now = performance.now();
    const dt = now - this.lastFrame;
    this.lastFrame = now;
    const fps = 1000 / Math.max(0.001, dt);
    this.fpsEma = this.fpsEma * 0.95 + fps * 0.05;
    this.fpsEl.textContent = `${this.fpsEma.toFixed(0)} fps`;
    return this.fpsEma;
  }
}
