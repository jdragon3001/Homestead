// KB+M capture → serializable TickInput (§3.2). Gamepad merged in via gamepad.ts (P7).
import type { TickInput, SimCommand } from '../sim/input';
import { emptyInput } from '../sim/input';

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
  sensitivity = 0.0024;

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
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseButtons.clear(); });
    el.addEventListener('mousedown', (e) => {
      this.mouseButtons.add(e.button);
      if (!this.pointerLocked) el.requestPointerLock();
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

  /** Called once per sim tick. Applies mouse deltas to yaw/pitch, returns the tick's input. */
  sample(): TickInput {
    this.yaw -= this.dx * this.sensitivity;
    this.pitch = Math.max(-1.2, Math.min(0.9, this.pitch + this.dy * this.sensitivity));
    this.dx = 0;
    this.dy = 0;

    const i: TickInput = emptyInput();
    i.yaw = this.yaw;
    i.pitch = this.pitch;
    if (this.keys.has('KeyW')) i.moveZ += 1;
    if (this.keys.has('KeyS')) i.moveZ -= 1;
    if (this.keys.has('KeyA')) i.moveX -= 1;
    if (this.keys.has('KeyD')) i.moveX += 1;
    i.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    i.fireL = this.mouseButtons.has(0);
    i.fireR = this.mouseButtons.has(2);
    i.fireS = this.keys.has('KeyE');
    i.aim = this.mouseButtons.has(1) || this.keys.has('KeyC');
    i.reload = this.keys.has('KeyR');
    i.interact = this.keys.has('KeyG');
    i.dismount = this.keys.has('KeyG');
    i.callDrone = this.keys.has('KeyZ');
    i.overloadHeld = this.keys.has('KeyX');
    i.vent = this.keys.has('KeyT');
    if (this.alarmQueued) {
      i.alarm = true;
      this.alarmQueued = false;
    }
    i.commands = this.pendingCommands;
    this.pendingCommands = [];
    return i;
  }
}
