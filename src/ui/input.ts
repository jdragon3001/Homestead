// KB+M capture → serializable TickInput (§3.2). Gamepad merged in via gamepad.ts (P7).
import type { TickInput, SimCommand } from '../sim/input';
import { emptyInput } from '../sim/input';
import { DEFAULT_BINDS, type BindAction } from './settings';

export class InputManager {
  private keys = new Set<string>();
  private mouseButtons = new Set<number>();
  private dx = 0;
  private dy = 0;
  yaw = Math.PI; // face north (toward the depot) at run start
  pitch = -0.12;
  private pendingCommands: SimCommand[] = [];
  private lastAlarmTap = 0;
  private alarmQueued = false;
  private swapShoulderQueued = false;
  onDebugToggle: (() => void) | null = null;
  pointerLocked = false;
  /** True while a menu/overlay owns the cursor — suppresses pointer-lock + all game input. */
  uiCapture: (() => boolean) | null = null;
  sensitivity = 0.0024;
  invertY = false;
  binds: Record<BindAction, string> = { ...DEFAULT_BINDS };
  private bound(a: BindAction): boolean { return this.keys.has(this.binds[a]); }

  constructor(private el: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'F8') {
        e.preventDefault();
        this.onDebugToggle?.();
      }
      if (e.code === 'KeyV') {
        const now = performance.now();
        if (now - this.lastAlarmTap < 400) this.alarmQueued = true;
        this.lastAlarmTap = now;
      }
      if (e.code === 'KeyQ') this.swapShoulderQueued = true;
      if (e.code === 'Tab') e.preventDefault();
      if (e.code === 'Digit2') this.queueCommand({ c: 'hotSwap', ally: 1000 });
      if (e.code === 'Digit3') this.queueCommand({ c: 'hotSwap', ally: 1001 });
      if (e.code === 'Digit4') this.queueCommand({ c: 'hotSwap', ally: 1002 });
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseButtons.clear(); });
    el.addEventListener('mousedown', (e) => {
      if (this.uiCapture?.()) return; // a menu owns the cursor: don't grab lock or fire
      if (!this.pointerLocked) {
        // this click only (re)acquires the lock — swallow it, don't also fire (fixes "click twice")
        // returns a promise in modern Chrome; rejections (iframe/focus edge cases) are non-fatal
        try { (el.requestPointerLock() as unknown as Promise<void>)?.catch?.(() => {}); } catch { /* unsupported */ }
        return;
      }
      this.mouseButtons.add(e.button);
    });
    window.addEventListener('mouseup', (e) => this.mouseButtons.delete(e.button));
    window.addEventListener('mousemove', (e) => {
      if (this.pointerLocked) {
        this.dx += e.movementX;
        this.dy += e.movementY;
      }
    });
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === el;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  queueCommand(cmd: SimCommand): void {
    this.pendingCommands.push(cmd);
  }

  consumeShoulderSwap(): boolean {
    const q = this.swapShoulderQueued;
    this.swapShoulderQueued = false;
    return q;
  }

  key(code: string): boolean { return this.keys.has(code); }
  tabHeld(): boolean { return this.keys.has('Tab'); }

  private padAlarmTap = 0;
  private padAlarmQueued = false;

  /** Gamepad (§3.2): LS move, RS aim, LT/RT arms, RB shoulder, LB aim, A interact, X reload. */
  private mergeGamepad(i: TickInput): void {
    const pad = navigator.getGamepads?.()[0];
    if (!pad) return;
    const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
    i.moveX += dz(pad.axes[0] ?? 0);
    i.moveZ += -dz(pad.axes[1] ?? 0);
    this.yaw -= dz(pad.axes[2] ?? 0) * 0.045;
    this.pitch = Math.max(-1.55, Math.min(1.0, this.pitch + dz(pad.axes[3] ?? 0) * 0.03));
    const btn = (n: number) => pad.buttons[n]?.pressed ?? false;
    if (btn(6)) i.fireL = true;              // LT
    if (btn(7)) i.fireR = true;              // RT
    if (btn(5)) i.fireS = true;              // RB
    if (btn(3)) i.fireB = true;              // Y = back/utility
    if (btn(4)) i.aim = true;                // LB hold
    if (btn(0)) { i.interact = true; i.dismount = true; } // A (hold)
    if (btn(2)) i.reload = true;             // X
    if (btn(10)) i.sprint = true;            // LS click
    if (btn(13)) i.callDrone = true;         // D-pad down
    if (btn(14)) {                           // D-pad left double-tap = alarm
      const now = performance.now();
      if (now - this.padAlarmTap > 80 && now - this.padAlarmTap < 450) this.padAlarmQueued = true;
      if (now - this.padAlarmTap > 80) this.padAlarmTap = now;
    }
    if (btn(4) && btn(5) && btn(3)) i.overloadHeld = true; // LB+RB+Y hold
    if (this.padAlarmQueued) {
      i.alarm = true;
      this.padAlarmQueued = false;
    }
  }

  /** Called once per sim tick. Applies mouse deltas to yaw/pitch, returns the tick's input. */
  sample(): TickInput {
    this.yaw -= this.dx * this.sensitivity;
    this.pitch = Math.max(-1.55, Math.min(1.0, this.pitch + this.dy * this.sensitivity * (this.invertY ? -1 : 1)));
    this.dx = 0;
    this.dy = 0;

    const i: TickInput = emptyInput();
    const capturing = this.uiCapture?.() ?? false;
    if (!capturing) this.mergeGamepad(i); // gamepad also nudges this.yaw/pitch
    i.yaw = this.yaw;
    i.pitch = this.pitch;
    if (!capturing) {
      if (this.bound('moveF')) i.moveZ += 1;
      if (this.bound('moveB')) i.moveZ -= 1;
      if (this.bound('moveL')) i.moveX -= 1;
      if (this.bound('moveR')) i.moveX += 1;
      i.sprint = i.sprint || this.bound('sprint') || this.keys.has('ShiftRight');
      i.fireL = i.fireL || this.mouseButtons.has(0);
      i.fireR = i.fireR || this.mouseButtons.has(2);
      i.fireS = i.fireS || this.bound('fireS');
      i.fireB = i.fireB || this.bound('fireB');
      i.aim = i.aim || this.mouseButtons.has(1) || this.bound('aimKey');
      i.reload = i.reload || this.bound('reload');
      i.interact = i.interact || this.bound('interact');
      i.dismount = i.dismount || this.bound('interact');
      i.callDrone = i.callDrone || this.bound('callDrone');
      i.overloadHeld = i.overloadHeld || this.bound('overload');
      i.vent = i.vent || this.bound('vent');
      if (this.alarmQueued) {
        i.alarm = true;
        this.alarmQueued = false;
      }
    } else {
      this.alarmQueued = false; // drop stale taps buffered while the menu was up
    }
    i.commands = this.pendingCommands;
    this.pendingCommands = [];
    return i;
  }
}
