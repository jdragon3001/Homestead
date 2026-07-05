// Minimap (§14): sensor-tier-gated intel. T1: hot breach nodes; T2: + live contact count.
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { effectiveSensorTier } from '../sim/people';

const SIZE = 150;

export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private label: HTMLDivElement;

  constructor(parent: HTMLElement) {
    const wrap = document.createElement('div');
    wrap.style.cssText = `position:absolute;bottom:24px;right:24px;width:${SIZE}px;pointer-events:none;`;
    this.canvas = document.createElement('canvas');
    this.canvas.width = SIZE;
    this.canvas.height = SIZE;
    this.canvas.style.cssText = 'border-radius:50%;border:1px solid #4a5a3a;background:rgba(8,12,8,.75);display:block;';
    this.label = document.createElement('div');
    this.label.style.cssText = 'text-align:center;font:10px ui-monospace,monospace;color:#98b888;margin-top:3px;text-shadow:0 1px 2px #000;';
    wrap.append(this.canvas, this.label);
    parent.appendChild(wrap);
    this.ctx = this.canvas.getContext('2d')!;
  }

  sync(s: GameState): void {
    const c = this.ctx;
    const R = DATA.world.domeRadiusM;
    const px = (x: number) => (x / R) * (SIZE / 2 - 4) + SIZE / 2;
    const pz = (z: number) => (z / R) * (SIZE / 2 - 4) + SIZE / 2;
    c.clearRect(0, 0, SIZE, SIZE);
    // dome ring
    c.strokeStyle = '#3a5a4a';
    c.beginPath();
    c.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 4, 0, Math.PI * 2);
    c.stroke();
    // roads
    c.strokeStyle = '#4a4234';
    for (const f of Object.values(DATA.world.farms)) {
      c.beginPath();
      c.moveTo(px(0), pz(0));
      c.lineTo(px(f.x), pz(f.z));
      c.stroke();
    }
    // farms + depot
    c.fillStyle = '#8a7a5a';
    for (const f of Object.values(DATA.world.farms)) c.fillRect(px(f.x) - 2, pz(f.z) - 2, 4, 4);
    c.fillStyle = '#9aa3ab';
    c.fillRect(px(0) - 2, pz(0) - 2, 4, 4);
    // breach nodes: hot = red (T1+ intel), open = bright
    const tier = effectiveSensorTier(s);
    const planned = new Set(s.nightPlan?.breaches.map((b) => b.nodeId) ?? []);
    const opened = new Set(s.director.opened.filter(() => s.time.phase === 'night'));
    for (const n of DATA.world.breachNodes) {
      const hot = tier >= 1 && planned.has(n.id);
      const open = opened.has(n.id);
      c.fillStyle = open ? '#ff4030' : hot ? '#a03830' : '#425058';
      c.beginPath();
      c.arc(px(n.x), pz(n.z), open ? 4 : 3, 0, Math.PI * 2);
      c.fill();
    }
    // neighbor mechs (§10)
    c.fillStyle = '#6ab0e0';
    for (const a of s.allies) {
      if (!a.pilotAlive || a.mech.destroyed) continue;
      c.fillRect(px(a.mech.pos.x) - 2, pz(a.mech.pos.z) - 2, 4, 4);
    }
    // cattle
    c.fillStyle = '#d8d2c8';
    for (const cow of s.cattle) if (!cow.dead) c.fillRect(px(cow.pos.x) - 1, pz(cow.pos.z) - 1, 2, 2);
    // player
    const p = s.player.mode === 'mech' ? s.mech.pos : s.pilot.pos;
    c.fillStyle = '#7ac86a';
    c.beginPath();
    c.arc(px(p.x), pz(p.z), 3.5, 0, Math.PI * 2);
    c.fill();

    // label: sensor-tier intel + day info
    if (s.time.phase === 'night' && tier >= 2) {
      this.label.textContent = `T${tier} · contacts: ${s.enemies.filter((e) => !e.dead && !e.fleeing).length}`;
    } else if (s.time.phase === 'day') {
      const granary = Object.entries(s.granary).filter(([k, v]) => !k.startsWith('__') && v > 0).reduce((a, [, v]) => a + v, 0);
      const toFreighter = (DATA.time.freighterDay - s.time.dayOfWeek + 7) % 7;
      this.label.textContent = `granary ${granary}cr · food ${s.meatFood} · freighter ${toFreighter === 0 ? (s.freighterPresent ? 'HERE' : 'gone') : `${toFreighter}d`}`;
    } else {
      this.label.textContent = `sensors T${tier}`;
    }
  }
}
