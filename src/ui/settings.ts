// Settings (O key / pause menu): gore, shake, sensitivity, invert-Y, FOV, volume splits,
// TTS voice, and keybind remapping. Persisted to localStorage.
export type BindAction =
  | 'moveF' | 'moveB' | 'moveL' | 'moveR' | 'sprint'
  | 'fireS' | 'fireB' | 'aimKey' | 'reload' | 'interact'
  | 'callDrone' | 'overload' | 'vent';

export const BIND_LABELS: Record<BindAction, string> = {
  moveF: 'Move forward', moveB: 'Move back', moveL: 'Strafe left', moveR: 'Strafe right',
  sprint: 'Overdrive / sprint', fireS: 'Fire shoulder', fireB: 'Back-slot item',
  aimKey: 'Aim mode', reload: 'Reload', interact: 'Interact / mount (hold)',
  callDrone: 'Call ammo drone', overload: 'Reactor overload (hold)', vent: 'Vent heat',
};

export const DEFAULT_BINDS: Record<BindAction, string> = {
  moveF: 'KeyW', moveB: 'KeyS', moveL: 'KeyA', moveR: 'KeyD', sprint: 'ShiftLeft',
  fireS: 'KeyE', fireB: 'KeyF', aimKey: 'KeyC', reload: 'KeyR', interact: 'KeyG',
  callDrone: 'KeyZ', overload: 'KeyX', vent: 'KeyT',
};

export interface Settings {
  gore: number;      // 1 full, 0.4 reduced
  shake: number;     // 0..1
  sensitivity: number;
  invertY: boolean;
  fov: number;       // base vertical FOV degrees
  volume: number;    // master
  musicVol: number;  // 0..1 relative
  sfxVol: number;    // 0..1 relative
  voice: boolean;
  binds: Record<BindAction, string>;
}

const KEY = 'homestead-settings';

export function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      gore: s.gore ?? 1,
      shake: s.shake ?? 1,
      sensitivity: s.sensitivity ?? 0.0024,
      invertY: s.invertY ?? false,
      fov: s.fov ?? 55,
      volume: s.volume ?? 0.5,
      musicVol: s.musicVol ?? 1,
      sfxVol: s.sfxVol ?? 1,
      voice: s.voice ?? true,
      binds: { ...DEFAULT_BINDS, ...(s.binds ?? {}) },
    };
  } catch {
    return { gore: 1, shake: 1, sensitivity: 0.0024, invertY: false, fov: 55, volume: 0.5, musicVol: 1, sfxVol: 1, voice: true, binds: { ...DEFAULT_BINDS } };
  }
}

function keyName(code: string): string {
  return code
    .replace(/^Key/, '').replace(/^Digit/, '')
    .replace('ShiftLeft', 'L-Shift').replace('ShiftRight', 'R-Shift')
    .replace('ControlLeft', 'L-Ctrl').replace('AltLeft', 'L-Alt');
}

export function showSettingsPanel(parent: HTMLElement, current: Settings, onChange: (s: Settings) => void): { toggle(): void; isOpen(): boolean } {
  const panel = document.createElement('div');
  panel.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:340px;max-height:84vh;overflow-y:auto;background:rgba(10,14,10,.94);color:#c8e2a8;font:13px ui-monospace,monospace;padding:18px;border:1px solid #4a5a3a;border-radius:6px;display:none;pointer-events:auto;z-index:55;';
  const save = () => {
    localStorage.setItem(KEY, JSON.stringify(current));
    onChange(current);
  };
  const mk = (label: string, min: number, max: number, step: number, value: number, set: (v: number) => void): void => {
    const row = document.createElement('div');
    row.style.margin = '8px 0';
    const lab = document.createElement('div');
    lab.textContent = label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.style.width = '100%';
    input.oninput = () => { set(Number(input.value)); save(); };
    row.append(lab, input);
    panel.appendChild(row);
  };
  const mkToggle = (label: string, value: boolean, set: (v: boolean) => void): void => {
    const row = document.createElement('div');
    row.style.cssText = 'margin:8px 0;display:flex;justify-content:space-between;align-items:center;';
    const lab = document.createElement('div');
    lab.textContent = label;
    const b = document.createElement('button');
    b.style.cssText = 'background:#1c2a1c;color:#c8e2a8;border:1px solid #4a6a3a;border-radius:3px;cursor:pointer;font:12px ui-monospace,monospace;padding:2px 12px;';
    const draw = (v: boolean) => { b.textContent = v ? 'ON' : 'OFF'; b.style.color = v ? '#a8e8a8' : '#8a9a85'; };
    draw(value);
    let v = value;
    b.onclick = () => { v = !v; draw(v); set(v); save(); };
    row.append(lab, b);
    panel.appendChild(row);
  };
  const title = document.createElement('div');
  title.textContent = 'SETTINGS (O / Esc to close)';
  title.style.cssText = 'color:#e8d8a0;margin-bottom:6px;';
  panel.appendChild(title);
  mk('Gore (Reduced ↔ Full)', 0.2, 1, 0.1, current.gore, (v) => { current.gore = v; });
  mk('Screen shake', 0, 1, 0.1, current.shake, (v) => { current.shake = v; });
  mk('Mouse sensitivity', 0.0008, 0.006, 0.0002, current.sensitivity, (v) => { current.sensitivity = v; });
  mkToggle('Invert mouse Y', current.invertY, (v) => { current.invertY = v; });
  mk('Field of view (45–70°)', 45, 70, 1, current.fov, (v) => { current.fov = v; });
  mk('Master volume', 0, 1, 0.05, current.volume, (v) => { current.volume = v; });
  mk('Music volume', 0, 1, 0.05, current.musicVol, (v) => { current.musicVol = v; });
  mk('SFX volume', 0, 1, 0.05, current.sfxVol, (v) => { current.sfxVol = v; });
  mkToggle('Radio voice (TTS)', current.voice, (v) => { current.voice = v; });

  // --- keybinds
  const bindHead = document.createElement('div');
  bindHead.textContent = 'KEYBINDS (click, then press a key)';
  bindHead.style.cssText = 'color:#e8d8a0;margin:14px 0 4px;border-top:1px solid #2a3a2a;padding-top:10px;';
  panel.appendChild(bindHead);
  const bindBtns = new Map<BindAction, HTMLButtonElement>();
  let capturing: BindAction | null = null;
  const redrawBinds = () => {
    for (const [action, b] of bindBtns) b.textContent = capturing === action ? '…press key' : keyName(current.binds[action]);
  };
  for (const action of Object.keys(BIND_LABELS) as BindAction[]) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin:3px 0;';
    const lab = document.createElement('div');
    lab.textContent = BIND_LABELS[action];
    lab.style.fontSize = '12px';
    const b = document.createElement('button');
    b.style.cssText = 'background:#141e14;color:#a8c898;border:1px solid #3a4a2a;border-radius:3px;cursor:pointer;font:11px ui-monospace,monospace;padding:2px 10px;min-width:76px;';
    b.onclick = () => { capturing = action; redrawBinds(); };
    bindBtns.set(action, b);
    row.append(lab, b);
    panel.appendChild(row);
  }
  const resetB = document.createElement('button');
  resetB.textContent = 'Reset binds to defaults';
  resetB.style.cssText = 'margin-top:8px;background:#1c2a1c;color:#c8e2a8;border:1px solid #4a6a3a;border-radius:3px;cursor:pointer;font:12px ui-monospace,monospace;padding:4px 10px;';
  resetB.onclick = () => {
    current.binds = { ...DEFAULT_BINDS };
    capturing = null;
    save();
    redrawBinds();
  };
  panel.appendChild(resetB);
  redrawBinds();

  // key capture — capture phase so game input never sees the pressed key
  window.addEventListener('keydown', (e) => {
    if (capturing === null || !visible) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.code !== 'Escape') {
      // no double binds: whoever owned this key gets our old key (swap)
      const oldKey = current.binds[capturing];
      for (const a of Object.keys(current.binds) as BindAction[]) {
        if (a !== capturing && current.binds[a] === e.code) current.binds[a] = oldKey;
      }
      current.binds[capturing] = e.code;
      save();
    }
    capturing = null;
    redrawBinds();
  }, true);

  parent.appendChild(panel);
  let visible = false;
  const api = {
    toggle() {
      visible = !visible;
      panel.style.display = visible ? 'block' : 'none';
      if (!visible) { capturing = null; redrawBinds(); }
    },
    isOpen() { return visible; },
  };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyO' && !e.repeat && capturing === null) api.toggle();
    if (e.code === 'Escape' && visible) api.toggle();
  });
  return api;
}
