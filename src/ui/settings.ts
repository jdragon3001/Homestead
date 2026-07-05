// Settings (O key): gore slider (Full/Reduced — particles only, never mechanics §13),
// screen shake, mouse sensitivity, volume. Persisted to localStorage.
export interface Settings {
  gore: number;      // 1 full, 0.4 reduced
  shake: number;     // 0..1
  sensitivity: number;
  volume: number;
  voice: boolean;
}

const KEY = 'homestead-settings';

export function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return { gore: s.gore ?? 1, shake: s.shake ?? 1, sensitivity: s.sensitivity ?? 0.0024, volume: s.volume ?? 0.5, voice: s.voice ?? true };
  } catch {
    return { gore: 1, shake: 1, sensitivity: 0.0024, volume: 0.5, voice: true };
  }
}

export function showSettingsPanel(parent: HTMLElement, current: Settings, onChange: (s: Settings) => void): { toggle(): void } {
  const panel = document.createElement('div');
  panel.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:300px;background:rgba(10,14,10,.94);color:#c8e2a8;font:13px ui-monospace,monospace;padding:18px;border:1px solid #4a5a3a;border-radius:6px;display:none;pointer-events:auto;z-index:55;';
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
    input.oninput = () => {
      set(Number(input.value));
      localStorage.setItem(KEY, JSON.stringify(current));
      onChange(current);
    };
    row.append(lab, input);
    panel.appendChild(row);
  };
  const title = document.createElement('div');
  title.textContent = 'SETTINGS (O to close)';
  title.style.cssText = 'color:#e8d8a0;margin-bottom:6px;';
  panel.appendChild(title);
  mk('Gore (Reduced ↔ Full)', 0.2, 1, 0.1, current.gore, (v) => { current.gore = v; });
  mk('Screen shake', 0, 1, 0.1, current.shake, (v) => { current.shake = v; });
  mk('Mouse sensitivity', 0.0008, 0.006, 0.0002, current.sensitivity, (v) => { current.sensitivity = v; });
  mk('Volume', 0, 1, 0.05, current.volume, (v) => { current.volume = v; });
  mk('Radio voice (TTS)', 0, 1, 1, current.voice ? 1 : 0, (v) => { current.voice = v >= 0.5; });
  parent.appendChild(panel);
  let visible = false;
  const api = {
    toggle() {
      visible = !visible;
      panel.style.display = visible ? 'block' : 'none';
    },
  };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyO' && !e.repeat) api.toggle();
  });
  return api;
}
