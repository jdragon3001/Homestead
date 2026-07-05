// Command wheel (§10.4): hold Tab → orders panel. Per-pilot or ALL; ping = current reticle point.
import type { GameState } from '../sim/state';
import type { InputManager } from './input';

const ORDERS: [string, string][] = [
  ['defend', 'DEFEND [reticle]'],
  ['rally', 'RALLY ON ME'],
  ['fallback', 'FALL BACK (barn)'],
  ['guardBunker', 'GUARD BUNKER'],
  ['holdNode', 'HOLD WEAK POINT [nearest reticle]'],
  ['freeHunt', 'FREE HUNT'],
];

export class CommandWheel {
  private panel: HTMLDivElement;
  private visible = false;
  private target: number | 'all' = 'all';

  constructor(
    parent: HTMLElement,
    private input: InputManager,
    private getState: () => GameState,
    private getAimPoint: () => { x: number; z: number },
  ) {
    this.panel = document.createElement('div');
    this.panel.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(10,14,18,.92);border:1px solid #4a5a4a;border-radius:8px;padding:14px 18px;font-family:ui-monospace,monospace;font-size:13px;color:#cfe3b8;display:none;min-width:340px;z-index:30;';
    parent.appendChild(this.panel);
    setInterval(() => this.tick(), 100);
  }

  private tick(): void {
    const show = this.input.tabHeld();
    if (show && !this.visible) {
      this.visible = true;
      document.exitPointerLock();
      this.rebuild();
      this.panel.style.display = 'block';
    } else if (!show && this.visible) {
      this.visible = false;
      this.panel.style.display = 'none';
    } else if (show) {
      // keep pilot list fresh-ish while held
    }
  }

  private rebuild(): void {
    const s = this.getState();
    this.panel.innerHTML = '';
    const h = document.createElement('div');
    h.textContent = 'COMMAND — hold Tab, click an order';
    h.style.cssText = 'color:#e8d8a0;letter-spacing:2px;margin-bottom:8px;';
    this.panel.appendChild(h);

    // target row
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap;';
    const mkTarget = (label: string, val: number | 'all', dead: boolean) => {
      const b = document.createElement('button');
      b.textContent = label + (dead ? ' †' : '');
      b.disabled = dead;
      b.style.cssText = `pointer-events:auto;background:${this.target === val ? '#3a5a3a' : '#1a2a1a'};color:#cfe3b8;border:1px solid #4a5a4a;border-radius:4px;padding:3px 10px;cursor:pointer;font-family:inherit;font-size:12px;`;
      b.onclick = () => { this.target = val; this.rebuild(); };
      row.appendChild(b);
    };
    mkTarget('ALL', 'all', false);
    for (const a of s.allies) mkTarget(a.name.split(' ')[0]!, a.id, !a.pilotAlive || a.mech.destroyed);
    this.panel.appendChild(row);

    for (const [type, label] of ORDERS) {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'pointer-events:auto;display:block;width:100%;text-align:left;background:#141c14;color:#cfe3b8;border:1px solid #3a4a3a;border-radius:4px;padding:6px 10px;margin:3px 0;cursor:pointer;font-family:inherit;font-size:13px;';
      b.onmouseenter = () => { b.style.background = '#243424'; };
      b.onmouseleave = () => { b.style.background = '#141c14'; };
      b.onclick = () => {
        const p = this.getAimPoint();
        this.input.queueCommand({ c: 'allyOrder', ally: this.target, order: type, x: p.x, z: p.z });
        this.panel.style.display = 'none';
        this.visible = false;
      };
      this.panel.appendChild(b);
    }
    const note = document.createElement('div');
    note.textContent = '2/3/4 = hot-swap into a neighbor mech · compliance depends on the pilot';
    note.style.cssText = 'margin-top:8px;font-size:11px;color:#8a9a8a;';
    this.panel.appendChild(note);
  }
}
