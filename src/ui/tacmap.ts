// Shared tactical map draw (§9.1 suite + M fullscreen overlay). Tier-gated intel.
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { effectiveSensorTier } from '../sim/people';

export function drawTacMap(c: CanvasRenderingContext2D, size: number, viewR: number, s: GameState): void {
  const px = (x: number) => (x / viewR) * (size / 2) + size / 2;
  const pz = (z: number) => (z / viewR) * (size / 2) + size / 2;
  c.clearRect(0, 0, size, size);
  c.strokeStyle = 'rgba(60,140,90,.15)';
  for (let g = 0; g <= size; g += size / 10) {
    c.beginPath(); c.moveTo(g, 0); c.lineTo(g, size); c.stroke();
    c.beginPath(); c.moveTo(0, g); c.lineTo(size, g); c.stroke();
  }
  // dome ring
  c.strokeStyle = '#3a5a4a';
  c.beginPath();
  c.arc(px(0), pz(0), (DATA.world.domeRadiusM / viewR) * (size / 2), 0, Math.PI * 2);
  c.stroke();
  // roads
  c.strokeStyle = 'rgba(120,100,70,.5)';
  for (const f of Object.values(DATA.world.farms)) {
    c.beginPath(); c.moveTo(px(0), pz(0)); c.lineTo(px(f.x), pz(f.z)); c.stroke();
  }
  // farms/depot/plots/turrets
  c.fillStyle = '#4a7a5a';
  for (const f of Object.values(DATA.world.farms)) c.fillRect(px(f.x) - 3, pz(f.z) - 3, 6, 6);
  c.fillStyle = '#7a8a9a';
  c.fillRect(px(0) - 3, pz(0) - 3, 6, 6);
  c.fillStyle = '#3a6a3a';
  for (const p of s.plots) c.fillRect(px(p.x) - 4, pz(p.z) - 4, 8, 8);
  for (const t of s.turrets) {
    c.fillStyle = t.destroyed ? '#5a3a2a' : s.crewedTurretId === t.id ? '#e8e070' : '#70b880';
    c.beginPath(); c.arc(px(t.x), pz(t.z), 3, 0, Math.PI * 2); c.fill();
  }
  // breach nodes
  const planned = new Set(s.nightPlan?.breaches.map((b) => b.nodeId) ?? []);
  const tier = effectiveSensorTier(s);
  for (const n of DATA.world.breachNodes) {
    const open = s.director.opened.includes(n.id) && s.time.phase === 'night';
    const hot = tier >= 1 && planned.has(n.id);
    c.fillStyle = open ? '#ff4030' : hot ? '#a03830' : '#425058';
    c.beginPath(); c.arc(px(n.x), pz(n.z), open ? 5 : 3.5, 0, Math.PI * 2); c.fill();
  }
  // contacts (T2+ live positions; T4 sees buried burrowers)
  if (tier >= 2) {
    for (const e of s.enemies) {
      if (e.dead || e.fleeing) continue;
      const buried = e.burrow === 'under';
      if (buried && tier < 4) continue;
      c.fillStyle = e.kind === 'big_one' ? '#ff3020' : buried ? '#a06a30' : '#e05540';
      const r = e.kind === 'big_one' ? 6 : 2.5;
      c.beginPath(); c.arc(px(e.pos.x), pz(e.pos.z), r, 0, Math.PI * 2); c.fill();
    }
  }
  // cattle + people
  c.fillStyle = '#d8d2c8';
  for (const cow of s.cattle) if (!cow.dead) c.fillRect(px(cow.pos.x) - 1.5, pz(cow.pos.z) - 1.5, 3, 3);
  // player + allies
  c.fillStyle = '#e8e2d0';
  c.fillRect(px(s.mech.pos.x) - 3, pz(s.mech.pos.z) - 3, 6, 6);
  c.fillStyle = '#6ab0e0';
  for (const a of s.allies) if (a.pilotAlive && !a.mech.destroyed) c.fillRect(px(a.mech.pos.x) - 2, pz(a.mech.pos.z) - 2, 5, 5);
  // silo pending
  if (s.siloTarget) {
    c.strokeStyle = '#ffd040';
    c.beginPath(); c.arc(px(s.siloTarget.x), pz(s.siloTarget.z), 10, 0, Math.PI * 2); c.stroke();
  }
}

/** M key: fullscreen informational map (no controls — those live in the bunker suite §9.1). */
export class MapOverlay {
  open = false;
  private root: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private static SIZE = 560;

  constructor(parent: HTMLElement, private getState: () => GameState) {
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;background:rgba(4,8,6,.8);display:none;z-index:28;pointer-events:none;';
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);text-align:center;';
    this.canvas = document.createElement('canvas');
    this.canvas.width = MapOverlay.SIZE;
    this.canvas.height = MapOverlay.SIZE;
    this.canvas.style.cssText = 'border:1px solid #2f5a40;background:#050c08;border-radius:4px;';
    const label = document.createElement('div');
    label.textContent = 'GREENREACH VALLEY — M to close · full control from the bunker suite';
    label.style.cssText = 'font:11px ui-monospace,monospace;color:#88a878;margin-top:6px;letter-spacing:1px;';
    box.append(this.canvas, label);
    this.root.appendChild(box);
    parent.appendChild(this.root);
    this.ctx = this.canvas.getContext('2d')!;
  }

  toggle(): void {
    this.open = !this.open;
    this.root.style.display = this.open ? 'block' : 'none';
  }

  sync(): void {
    if (!this.open) return;
    drawTacMap(this.ctx, MapOverlay.SIZE, DATA.world.domeRadiusM, this.getState());
  }
}
