// ESC pause menu. Day = sim frozen; night = world keeps running (§2.3: night is unpausable
// by design) with a live warning. Opens on Esc or on unexpected pointer-lock loss.
import type { GameState } from '../sim/state';

export class PauseMenu {
  open = false;
  private root: HTMLDivElement;
  private banner: HTMLDivElement;

  constructor(
    parent: HTMLElement,
    private getState: () => GameState,
    hooks: { onSettings(): void; onHelp(): void; onGuide?(): void },
  ) {
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;background:rgba(4,6,4,.72);display:none;z-index:54;pointer-events:auto;font-family:ui-monospace,monospace;';
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);min-width:280px;background:rgba(8,12,8,.95);border:1px solid #4a5a3a;border-radius:8px;padding:24px 30px;text-align:center;';
    const title = document.createElement('div');
    title.textContent = 'HOMESTEAD';
    title.style.cssText = 'font-size:22px;letter-spacing:5px;color:#e8d8a0;margin-bottom:2px;';
    this.banner = document.createElement('div');
    this.banner.style.cssText = 'font-size:11px;color:#88a878;margin-bottom:14px;letter-spacing:1px;';
    box.append(title, this.banner);
    const btn = (label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'display:block;width:100%;margin:6px 0;padding:9px 0;background:#1c2a1c;color:#c8e2a8;border:1px solid #4a6a3a;border-radius:4px;cursor:pointer;font:14px ui-monospace,monospace;letter-spacing:2px;';
      b.onmouseenter = () => { b.style.background = '#28402a'; };
      b.onmouseleave = () => { b.style.background = '#1c2a1c'; };
      b.onclick = fn;
      box.appendChild(b);
      return b;
    };
    btn('RESUME', () => this.toggle(false));
    btn('HOW TO PLAY', () => { this.toggle(false); hooks.onGuide?.(); });
    btn('CONTROLS', () => { hooks.onHelp(); });
    btn('SETTINGS', () => { hooks.onSettings(); });
    btn('QUIT TO MENU', () => {
      // progress persists at every dusk + dawn autosave
      const u = new URL(location.href);
      u.searchParams.delete('seed');
      u.searchParams.delete('resume');
      location.href = u.toString();
    });
    const note = document.createElement('div');
    note.textContent = 'progress autosaves at dusk & dawn';
    note.style.cssText = 'font-size:10px;color:#5a6a55;margin-top:10px;';
    box.appendChild(note);
    this.root.appendChild(box);
    parent.appendChild(this.root);
  }

  toggle(on?: boolean): void {
    this.open = on ?? !this.open;
    this.root.style.display = this.open ? 'block' : 'none';
    if (this.open) this.sync();
  }

  /** True when the sim should freeze (menu open during the day). */
  freezes(): boolean {
    return this.open && this.getState().time.phase === 'day';
  }

  sync(): void {
    if (!this.open) return;
    const night = this.getState().time.phase === 'night';
    this.banner.textContent = night ? '⚠ NIGHT — THE WORLD DOES NOT PAUSE' : 'paused';
    this.banner.style.color = night ? '#d8907a' : '#88a878';
  }
}
