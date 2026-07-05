// First-run click-through guide (§14 onboarding). Auto-shows once; reopen from the pause menu.
const SEEN_KEY = 'homestead-tutorial-done';

interface Slide { icon: string; title: string; body: string }

const SLIDES: Slide[] = [
  {
    icon: '🚜',
    title: 'WELCOME TO GREENREACH VALLEY',
    body: 'You farm by day. You fight by night. Your score is <b>nights survived</b> — every run ends eventually, and that\'s fine.<br><br>The valley is under a dome. The Vermin are under the valley.',
  },
  {
    icon: '🌾',
    title: 'THE DAY (10 minutes)',
    body: 'Walk up to things and press <b>B</b> for actions:<br>• <b>Fields</b> — plant seeds, harvest mature crops<br>• <b>Barn</b> — repair, reload, swap loadout & chassis upgrades<br>• <b>Build</b> — turrets and sprinklers anywhere on your land<br><br>Crops sell for credits. Cattle grow into food and beef money. People need food every week — starve and they leave.',
  },
  {
    icon: '🚀',
    title: 'THE FREIGHTER (day 1 of each week)',
    body: 'Lands at the depot up the north road. Press <b>B</b> there to:<br>• <b>SELL</b> your granary manifest<br>• <b>ORDER</b> weapons, chassis, seeds, sensors — <i>delivered next week</i>, so plan ahead<br><br>Credits die with the run. Spend them.',
  },
  {
    icon: '🌒',
    title: 'DUSK & THE FORECAST',
    body: 'The last two minutes of the day, the radio calls out where the breaches will open. Better sensors (T2–T4) give counts, composition, even next-night forecasts.<br><br>Get repaired, reloaded, and in position <i>before</i> dark. The game autosaves at dusk and dawn.',
  },
  {
    icon: '🌙',
    title: 'THE NIGHT',
    body: 'Vermin tear out of the ground and come for your crops, cattle, family, and mech — in that rough order.<br><br>• <b>V V</b> (double-tap) sounds the alarm — family runs to the bunker<br>• The <b>crosshair is exactly where bullets land</b><br>• Aim mode (<b>RMB</b>/<b>C</b>) tightens your spread<br>• Watch for plated Bruisers, flying Shriekers, Burrowers under your feet... and from night 30, something much bigger.',
  },
  {
    icon: '🤖',
    title: 'YOUR MECH',
    body: '• <b>LMB / RMB / E</b> — left arm, right arm, shoulder<br>• <b>F</b> — back slot (shield, repair rig...)<br>• <b>R</b> reload · <b>T</b> vent heat · <b>Shift</b> overdrive (builds heat!)<br>• <b>G</b> (hold) mount/dismount · <b>G</b> (tap) at anchor posts = BRACE — nothing moves you<br><br>Parts break individually. Lose the cab and you\'re ejecting — maybe.',
  },
  {
    icon: '📻',
    title: 'NEIGHBORS & FAMILY',
    body: 'Three pilots hold the other farms. Hold <b>Tab</b> to give orders; press <b>2/3/4</b> to hot-swap into their mechs.<br><br>They die for real. So does your family. If you fall, the chain continues: spouse → kid (bunker only) → surviving neighbors. When nobody\'s left, the valley falls.',
  },
  {
    icon: '⭐',
    title: 'THE LONG GAME',
    body: 'Kills earn <b>XP that survives death</b>. Spend it on the MECH-DADDY LEGACY tree (run screen) — permanent upgrades and new catalog items.<br><br><b>Esc</b> menu · <b>H</b> controls · <b>M</b> map · <b>P</b> day pause<br><br>Good luck. The first winter is the easy one.',
  },
];

export class Tutorial {
  open = false;
  private root: HTMLDivElement;
  private idx = 0;
  private iconEl!: HTMLDivElement;
  private titleEl!: HTMLDivElement;
  private bodyEl!: HTMLDivElement;
  private dotsEl!: HTMLDivElement;
  private backBtn!: HTMLButtonElement;
  private nextBtn!: HTMLButtonElement;

  static seen(): boolean {
    return localStorage.getItem(SEEN_KEY) === '1';
  }

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;background:rgba(4,6,4,.82);display:none;z-index:58;pointer-events:auto;font-family:ui-monospace,monospace;';
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:520px;background:rgba(8,12,8,.96);border:1px solid #4a5a3a;border-radius:8px;padding:26px 32px;color:#c8e2a8;box-shadow:0 0 60px rgba(80,160,80,.15);';
    this.iconEl = document.createElement('div');
    this.iconEl.style.cssText = 'font-size:34px;text-align:center;';
    this.titleEl = document.createElement('div');
    this.titleEl.style.cssText = 'font-size:16px;letter-spacing:3px;color:#e8d8a0;text-align:center;margin:8px 0 14px;';
    this.bodyEl = document.createElement('div');
    this.bodyEl.style.cssText = 'font-size:13px;line-height:1.75;min-height:180px;';
    this.dotsEl = document.createElement('div');
    this.dotsEl.style.cssText = 'text-align:center;margin:14px 0 12px;letter-spacing:6px;color:#5a7a55;font-size:11px;';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;';
    const mkBtn = (label: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'background:#1c2a1c;color:#c8e2a8;border:1px solid #4a6a3a;border-radius:4px;cursor:pointer;font:13px ui-monospace,monospace;padding:8px 20px;letter-spacing:1px;';
      return b;
    };
    this.backBtn = mkBtn('◂ BACK');
    const skipBtn = mkBtn('SKIP');
    skipBtn.style.opacity = '0.6';
    this.nextBtn = mkBtn('NEXT ▸');
    this.backBtn.onclick = () => this.show(this.idx - 1);
    skipBtn.onclick = () => this.close();
    this.nextBtn.onclick = () => {
      if (this.idx >= SLIDES.length - 1) this.close();
      else this.show(this.idx + 1);
    };
    row.append(this.backBtn, skipBtn, this.nextBtn);
    box.append(this.iconEl, this.titleEl, this.bodyEl, this.dotsEl, row);
    this.root.appendChild(box);
    parent.appendChild(this.root);
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.code === 'Escape') this.close();
      if (e.code === 'ArrowRight' || e.code === 'Space' || e.code === 'Enter') this.nextBtn.click();
      if (e.code === 'ArrowLeft') this.backBtn.click();
    });
  }

  start(): void {
    this.open = true;
    this.root.style.display = 'block';
    this.show(0);
  }

  private show(i: number): void {
    this.idx = Math.max(0, Math.min(SLIDES.length - 1, i));
    const s = SLIDES[this.idx]!;
    this.iconEl.textContent = s.icon;
    this.titleEl.textContent = s.title;
    this.bodyEl.innerHTML = s.body;
    this.dotsEl.textContent = SLIDES.map((_, di) => (di === this.idx ? '●' : '○')).join(' ');
    this.backBtn.style.visibility = this.idx === 0 ? 'hidden' : 'visible';
    this.nextBtn.textContent = this.idx >= SLIDES.length - 1 ? 'FARM ▸' : 'NEXT ▸';
  }

  private close(): void {
    this.open = false;
    this.root.style.display = 'none';
    localStorage.setItem(SEEN_KEY, '1');
  }
}
