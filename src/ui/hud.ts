// Minimal P2 HUD (clock/credits/heat/mode). Full §14 pilot HUD lands in P7.
import type { GameState } from '../sim/state';
import { DATA } from '../core/data';
import { nightLengthS } from '../sim/time';

export class Hud {
  private root: HTMLDivElement;
  private clock: HTMLDivElement;
  private heat: HTMLDivElement;
  private heatFill: HTMLDivElement;
  private msg: HTMLDivElement;
  private msgT = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;font-family:ui-monospace,monospace;color:#e8e2d0;text-shadow:0 1px 2px #000;';
    this.clock = document.createElement('div');
    this.clock.style.cssText = 'position:absolute;top:10px;left:50%;transform:translateX(-50%);font-size:14px;background:rgba(10,14,18,.55);padding:6px 14px;border-radius:4px;letter-spacing:1px;';
    this.heat = document.createElement('div');
    this.heat.style.cssText = 'position:absolute;bottom:26px;left:50%;transform:translateX(-50%);width:180px;height:8px;background:rgba(0,0,0,.5);border:1px solid #555;border-radius:3px;';
    this.heatFill = document.createElement('div');
    this.heatFill.style.cssText = 'height:100%;width:0%;background:#e8a33c;border-radius:2px;';
    this.heat.appendChild(this.heatFill);
    this.msg = document.createElement('div');
    this.msg.style.cssText = 'position:absolute;bottom:15%;left:50%;transform:translateX(-50%);font-size:15px;color:#cfe3b8;background:rgba(10,14,18,.6);padding:4px 12px;border-radius:4px;display:none;';
    this.root.append(this.clock, this.heat, this.msg);
    parent.appendChild(this.root);
  }

  say(text: string, seconds = 4): void {
    this.msg.textContent = text;
    this.msg.style.display = 'block';
    this.msgT = seconds;
  }

  sync(s: GameState, dt: number): void {
    const ts = s.time;
    let timer: string;
    if (ts.phase === 'day') {
      const left = DATA.time.dayLengthS - ts.tInPhaseS;
      const dusk = left <= DATA.time.duskLengthS;
      timer = dusk ? `DUSK −${Math.ceil(left)}s` : `day ${Math.ceil(left)}s`;
    } else {
      timer = `NIGHT ${ts.nightIndex} — dawn in ${Math.ceil(nightLengthS(ts.nightIndex) - ts.tInPhaseS)}s`;
    }
    this.clock.textContent = `W${ts.week} D${ts.dayOfWeek} · Nights ${ts.nightsSurvived} · ${timer} · ${s.credits} cr · ${s.player.mode.toUpperCase()}`;
    this.heatFill.style.width = `${s.mech.heat}%`;
    this.heatFill.style.background = s.mech.forcedVent ? '#e84c3c' : '#e8a33c';
    this.heat.style.display = s.player.mode === 'mech' ? 'block' : 'none';
    if (this.msgT > 0) {
      this.msgT -= dt;
      if (this.msgT <= 0) this.msg.style.display = 'none';
    }
  }
}
