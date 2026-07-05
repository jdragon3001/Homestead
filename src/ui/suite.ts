// Bunker suite (§9.1): RTS-lite farm map + silo fire + drone dispatch + turret crewing.
// Sim runs at 0.2× while open at night (§9.3) — main.ts reads .open for the time scale.
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import type { InputManager } from './input';
import { effectiveSensorTier } from '../sim/people';

const SIZE = 440;
const VIEW_R = 260; // metres shown

export class Suite {
  open = false;
  private root: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private info: HTMLDivElement;
  private buttons: HTMLDivElement;
  private siloArmed = false;
  forecastText = '';

  constructor(parent: HTMLElement, private input: InputManager, private getState: () => GameState) {
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;background:rgba(4,8,6,.88);display:none;z-index:30;font-family:ui-monospace,monospace;color:#9fdcb0;';
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:flex;gap:16px;padding:18px;border:1px solid #2f5a40;border-radius:8px;background:#08120c;box-shadow:0 0 40px rgba(60,220,120,.15);';
    this.canvas = document.createElement('canvas');
    this.canvas.width = SIZE;
    this.canvas.height = SIZE;
    this.canvas.style.cssText = 'border:1px solid #2f5a40;background:#050c08;cursor:crosshair;';
    const right = document.createElement('div');
    right.style.cssText = 'width:250px;display:flex;flex-direction:column;gap:6px;font-size:12px;';
    const title = document.createElement('div');
    title.textContent = '◤ BUNKER COMMAND SUITE';
    title.style.cssText = 'font-size:14px;letter-spacing:2px;color:#cfe;margin-bottom:4px;';
    this.info = document.createElement('div');
    this.info.style.cssText = 'white-space:pre-wrap;line-height:1.6;flex:1;';
    this.buttons = document.createElement('div');
    this.buttons.style.cssText = 'display:flex;flex-direction:column;gap:5px;';
    right.append(title, this.info, this.buttons);
    box.append(this.canvas, right);
    this.root.appendChild(box);
    parent.appendChild(this.root);

    this.canvas.addEventListener('click', (ev) => {
      if (!this.siloArmed) return;
      const r = this.canvas.getBoundingClientRect();
      const x = ((ev.clientX - r.left) / SIZE - 0.5) * 2 * VIEW_R;
      const z = ((ev.clientY - r.top) / SIZE - 0.5) * 2 * VIEW_R;
      this.input.queueCommand({ c: 'siloFire', x, z } as never);
      this.siloArmed = false;
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.open) this.toggle(false);
    });
  }

  toggle(on?: boolean): void {
    this.open = on ?? !this.open;
    this.root.style.display = this.open ? 'block' : 'none';
    this.siloArmed = false;
    if (this.open) this.rebuildButtons();
  }

  private btn(label: string, fn: (() => void) | null): void {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = `padding:6px 10px;border:1px solid #2f5a40;background:${fn ? '#0c2416' : '#0a1410'};color:${fn ? '#9fdcb0' : '#4a6a55'};font:12px ui-monospace,monospace;cursor:${fn ? 'pointer' : 'default'};text-align:left;border-radius:3px;`;
    if (fn) b.onclick = fn;
    this.buttons.appendChild(b);
  }

  private rebuildButtons(): void {
    const s = this.getState();
    this.buttons.innerHTML = '';
    const q = (c: Record<string, unknown> & { c: string }) => { this.input.queueCommand(c as never); setTimeout(() => this.rebuildButtons(), 80); };
    this.btn(this.siloArmed ? '⦿ CLICK MAP TO FIRE (silo)' : `SILO CANNON — ${s.siloShells} shell${s.siloShells === 1 ? '' : 's'}`,
      s.siloShells > 0 && !this.siloArmed && s.siloDeployT <= 0 ? () => { this.siloArmed = true; this.rebuildButtons(); } : null);
    this.btn(s.alarm ? 'ALARM SOUNDED' : 'SOUND ALARM', s.alarm ? null : () => q({ c: 'alarm' }));
    this.btn(s.kidDrone?.active ? 'RECALL KID DRONE' : 'LAUNCH KID DRONE',
      s.npcs.some((n) => n.role === 'kid' && n.alive) ? () => q({ c: 'kidDrone' }) : null);
    this.btn(`CALL REPAIR DRONE (${DATA.economy.repairDronePrice} cr)`,
      !s.repairDrone && s.credits >= DATA.economy.repairDronePrice ? () => q({ c: 'callRepairDrone' }) : null);
    for (const t of s.turrets) {
      if (t.destroyed) continue;
      const crewed = s.crewedTurretId === t.id;
      const name = (DATA.turrets[t.kind as keyof typeof DATA.turrets] as { name: string }).name;
      this.btn(`${crewed ? '◉' : '○'} CREW: ${name}`, () => q({ c: 'crewTurret', id: t.id }));
    }
    this.btn('CLOSE (Esc)', () => this.toggle(false));
  }

  sync(): void {
    if (!this.open) return;
    const s = this.getState();
    const c = this.ctx ?? (this.ctx = this.canvas.getContext('2d')!);
    const px = (x: number) => (x / VIEW_R) * (SIZE / 2) + SIZE / 2;
    const pz = (z: number) => (z / VIEW_R) * (SIZE / 2) + SIZE / 2;
    c.clearRect(0, 0, SIZE, SIZE);
    // grid
    c.strokeStyle = 'rgba(60,140,90,.15)';
    for (let g = 0; g <= SIZE; g += SIZE / 10) {
      c.beginPath(); c.moveTo(g, 0); c.lineTo(g, SIZE); c.stroke();
      c.beginPath(); c.moveTo(0, g); c.lineTo(SIZE, g); c.stroke();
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
    // contacts (T2+ live positions; T1 just counts)
    const tier = effectiveSensorTier(s);
    if (tier >= 2) {
      for (const e of s.enemies) {
        if (e.dead || e.fleeing) continue;
        const buried = e.burrow === 'under';
        if (buried && tier < 4) continue; // T4 tunnel pre-marks (§9.3)
        c.fillStyle = e.kind === 'big_one' ? '#ff3020' : buried ? '#a06a30' : '#e05540';
        const r = e.kind === 'big_one' ? 6 : 2.5;
        c.beginPath(); c.arc(px(e.pos.x), pz(e.pos.z), r, 0, Math.PI * 2); c.fill();
      }
    }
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

    const alive = s.enemies.filter((e) => !e.dead && !e.fleeing).length;
    this.info.textContent =
      `${s.time.phase === 'night' ? `NIGHT ${s.time.nightIndex}` : 'DAY'} · sensors T${tier}\n`
      + (tier >= 1 ? `contacts: ${alive}\n` : 'sensors dark\n')
      + (s.siloDeployT > 0 ? `SILO DEPLOYING ${s.siloDeployT.toFixed(1)}s\n` : '')
      + (s.repairDrone ? `repair drone: ${Math.ceil(s.repairDrone.t)}s out\n` : '')
      + (s.kidDrone?.active ? `kid drone up (${s.kidDrone.hp} hp)\n` : '')
      + (this.forecastText ? `\n${this.forecastText}` : '')
      + (s.time.phase === 'night' ? '\n\n[time 0.2× while in the suite]' : '');
  }
}
