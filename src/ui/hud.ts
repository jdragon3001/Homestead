// Pilot HUD (§14): reticle + per-weapon ammo, heat bar, part-damage paper-doll, clock.
import type { GameState, MechPartId } from '../sim/state';
import { DATA } from '../core/data';
import { nightLengthS } from '../sim/time';

const PART_LABELS: [MechPartId, string][] = [
  ['lArm', 'L ARM'], ['cab', 'CAB'], ['rArm', 'R ARM'],
  ['lLeg', 'L LEG'], ['rLeg', 'R LEG'],
];

export class Hud {
  private root: HTMLDivElement;
  private clock: HTMLDivElement;
  private heat: HTMLDivElement;
  private heatFill: HTMLDivElement;
  private msg: HTMLDivElement;
  private msgT = 0;
  private reticle: HTMLDivElement;
  private ammo: HTMLDivElement;
  private doll: HTMLDivElement;
  private dollCells = new Map<MechPartId, HTMLDivElement>();
  private radio: HTMLDivElement;
  private radioT = 0;
  private prompt: HTMLDivElement;
  private hint: HTMLDivElement;
  private hitMarker: HTMLDivElement;
  private hitT = 0;
  private lockHint: HTMLDivElement;
  private pipL!: HTMLDivElement;
  private pipR!: HTMLDivElement;
  private pipS!: HTMLDivElement;
  private dayPanel!: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;font-family:ui-monospace,monospace;color:#e8e2d0;text-shadow:0 1px 2px #000;';
    // CRT skin (§14): scanlines + vignette + subtle green phosphor tint
    const crt = document.createElement('div');
    crt.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:50;'
      + 'background:repeating-linear-gradient(0deg,rgba(0,0,0,.09) 0 1px,transparent 1px 3px);'
      + 'box-shadow:inset 0 0 180px rgba(0,0,0,.55), inset 0 0 60px rgba(40,80,40,.12);mix-blend-mode:multiply;';
    this.root.appendChild(crt);
    this.clock = document.createElement('div');
    this.clock.style.cssText = 'position:absolute;top:10px;left:50%;transform:translateX(-50%);font-size:14px;background:rgba(10,14,18,.55);padding:6px 14px;border-radius:4px;letter-spacing:1px;';
    this.heat = document.createElement('div');
    this.heat.style.cssText = 'position:absolute;bottom:26px;left:50%;transform:translateX(-50%);width:180px;height:8px;background:rgba(0,0,0,.5);border:1px solid #555;border-radius:3px;';
    this.heatFill = document.createElement('div');
    this.heatFill.style.cssText = 'height:100%;width:0%;background:#e8a33c;border-radius:2px;';
    this.heat.appendChild(this.heatFill);
    this.msg = document.createElement('div');
    this.msg.style.cssText = 'position:absolute;bottom:15%;left:50%;transform:translateX(-50%);font-size:15px;color:#cfe3b8;background:rgba(10,14,18,.6);padding:4px 12px;border-radius:4px;display:none;';
    this.reticle = document.createElement('div');
    this.reticle.style.cssText = 'position:absolute;top:50%;left:50%;width:6px;height:6px;margin:-3px;border:1.5px solid #e8e2d0;border-radius:50%;opacity:.9;';
    this.hitMarker = document.createElement('div');
    this.hitMarker.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:18px;font-weight:bold;opacity:0;transition:opacity .18s;';
    this.hitMarker.textContent = '✕';
    this.lockHint = document.createElement('div');
    this.lockHint.style.cssText = 'position:absolute;top:54%;left:50%;transform:translateX(-50%);font-size:12px;color:#e8d8a0;background:rgba(10,14,18,.7);padding:3px 12px;border-radius:4px;display:none;letter-spacing:2px;';
    this.lockHint.textContent = 'CLICK TO AIM';
    this.pipL = document.createElement('div');
    this.pipL.style.cssText = 'position:absolute;top:50%;left:calc(50% - 46px);transform:translateY(-50%);font-size:8px;letter-spacing:1px;color:#cfe3b8;writing-mode:vertical-rl;';
    this.pipR = document.createElement('div');
    this.pipR.style.cssText = 'position:absolute;top:50%;left:calc(50% + 40px);transform:translateY(-50%);font-size:8px;letter-spacing:1px;color:#cfe3b8;writing-mode:vertical-rl;';
    this.pipS = document.createElement('div');
    this.pipS.style.cssText = 'position:absolute;top:calc(50% + 30px);left:50%;transform:translateX(-50%);font-size:8px;letter-spacing:1px;color:#e8d8a0;';
    this.ammo = document.createElement('div');
    this.ammo.style.cssText = 'position:absolute;bottom:44px;left:50%;transform:translateX(-50%);font-size:12px;letter-spacing:1px;background:rgba(10,14,18,.5);padding:3px 10px;border-radius:3px;white-space:pre;';
    this.doll = document.createElement('div');
    this.doll.style.cssText = 'position:absolute;bottom:24px;left:24px;display:grid;grid-template-columns:repeat(3,54px);gap:3px;font-size:10px;text-align:center;';
    for (const [part, label] of PART_LABELS) {
      const cell = document.createElement('div');
      cell.textContent = label;
      cell.style.cssText = 'padding:5px 2px;border:1px solid #444;border-radius:3px;background:rgba(30,60,30,.7);';
      if (part === 'lLeg') cell.style.gridColumn = '1';
      if (part === 'rLeg') cell.style.gridColumn = '3';
      this.dollCells.set(part, cell);
      this.doll.appendChild(cell);
    }
    this.radio = document.createElement('div');
    this.radio.style.cssText = 'position:absolute;top:52px;left:50%;transform:translateX(-50%);font-size:13px;color:#a8d8b8;background:rgba(10,14,18,.65);padding:4px 12px;border-radius:3px;display:none;font-style:italic;';
    this.prompt = document.createElement('div');
    this.prompt.style.cssText = 'position:absolute;bottom:80px;left:50%;transform:translateX(-50%);font-size:13px;color:#e8d8a0;background:rgba(10,14,18,.7);padding:4px 14px;border-radius:4px;display:none;letter-spacing:1px;';
    this.dayPanel = document.createElement('div');
    this.dayPanel.style.cssText = 'position:absolute;top:34px;right:24px;font-size:11px;color:#a8c898;background:rgba(10,14,18,.55);padding:7px 11px;border-radius:4px;line-height:1.7;white-space:pre;display:none;border:1px solid #2a3a2a;';
    this.hint = document.createElement('div');
    this.hint.style.cssText = 'position:absolute;top:34px;left:24px;font-size:11px;color:#98a888;background:rgba(10,14,18,.55);padding:6px 10px;border-radius:4px;line-height:1.7;';
    this.hint.innerHTML = 'WASD move · Shift overdrive · mouse aim (click to lock)<br>LMB/RMB/E fire · R reload · G hold: mount/dismount<br><b>B</b> actions (barn/fields/freighter) · V V alarm · O settings<br>Tab hold: orders · 2/3/4 hot-swap neighbors · F back slot<br>Esc menu · H this card · M map · P day pause';
    this.root.append(this.clock, this.heat, this.msg, this.reticle, this.hitMarker, this.lockHint, this.pipL, this.pipR, this.pipS, this.ammo, this.doll, this.radio, this.prompt, this.hint, this.dayPanel);
    parent.appendChild(this.root);
    setTimeout(() => { if (!this.hintPinned) this.hint.style.display = 'none'; }, 45_000);
  }

  private hintPinned = false;

  toggleHint(): void {
    this.hintPinned = this.hint.style.display === 'none';
    this.hint.style.display = this.hintPinned ? 'block' : 'none';
  }

  hitMark(kill: boolean): void {
    this.hitMarker.style.color = kill ? '#ff5c3c' : '#e8e2d0';
    this.hitMarker.style.fontSize = kill ? '24px' : '18px';
    this.hitMarker.style.opacity = '1';
    this.hitT = kill ? 0.28 : 0.14;
  }

  setPointerLocked(locked: boolean): void {
    this.lockHint.style.display = locked ? 'none' : 'block';
  }

  radioSay(text: string, seconds = 5): void {
    this.radio.textContent = `📻 ${text}`;
    this.radio.style.display = 'block';
    this.radioT = seconds;
  }

  say(text: string, seconds = 4): void {
    this.msg.textContent = text;
    this.msg.style.display = 'block';
    this.msgT = seconds;
  }

  sync(s: GameState, dt: number): void {
    const ts = s.time;
    let timer: string;
    if (ts.phase === 'day') {
      const left = DATA.time.dayLengthS - ts.tInPhaseS;
      const dusk = left <= DATA.time.duskLengthS;
      timer = dusk ? `DUSK −${Math.ceil(left)}s` : `day ${Math.ceil(left)}s`;
    } else {
      timer = `NIGHT ${ts.nightIndex} — dawn in ${Math.ceil(nightLengthS(ts.nightIndex) - ts.tInPhaseS)}s`;
    }
    // day panel (§14): checklist, granary, food forecast, freighter countdown
    if (ts.phase === 'day') {
      this.dayPanel.style.display = 'block';
      const granary = Object.entries(s.granary).filter(([k, v]) => !k.startsWith('__') && v > 0)
        .reduce((a, [, v]) => a + v, 0);
      const people = (s.pilot.alive ? 1 : 0) + s.npcs.filter((n) => n.alive).length + s.shelteredCount;
      const foodNeed = people * DATA.economy.foodPerPersonWeek;
      const daysToFreighter = (DATA.time.freighterDay - ts.dayOfWeek + DATA.time.daysPerWeek) % DATA.time.daysPerWeek;
      const planted = s.plots.filter((p) => p.stage !== 'empty' && p.stage !== 'harvested').length;
      const mature = s.plots.filter((p) => p.stage === 'mature').length;
      const chk = (done: boolean, label: string) => `${done ? '☑' : '☐'} ${label}`;
      this.dayPanel.textContent =
        `— DAY LEDGER —\n`
        + chk(planted > 0, `fields planted (${planted}/${s.plots.length})`) + '\n'
        + chk(mature === 0, mature > 0 ? `HARVEST READY ×${mature}` : 'harvest clear') + '\n'
        + chk(s.turrets.some((t) => !t.destroyed), 'perimeter gun up') + '\n'
        + `granary ${granary} cr · food need ${foodNeed}/wk\n`
        + (s.freighterPresent ? 'FREIGHTER ON THE PAD' : `freighter in ${daysToFreighter === 0 ? DATA.time.daysPerWeek : daysToFreighter} day(s)`);
    } else {
      this.dayPanel.style.display = 'none';
    }

    this.clock.textContent = `W${ts.week} D${ts.dayOfWeek} · Nights ${ts.nightsSurvived} · ${timer} · ${s.credits} cr · ${s.player.mode.toUpperCase()}`;
    this.heatFill.style.width = `${s.mech.heat}%`;
    this.heatFill.style.background = s.mech.forcedVent ? '#e84c3c' : '#e8a33c';
    const inMech = s.player.mode === 'mech';
    this.heat.style.display = inMech ? 'block' : 'none';
    this.doll.style.display = inMech ? 'grid' : 'none';

    // ammo line: L/R/S mags or pilot sidearm
    if (inMech) {
      const w = s.mech.weapons;
      const fmt = (k: string, slot: typeof w.L) =>
        slot.id === null ? `${k}:—` : slot.reloadT > 0 ? `${k}:RLD` : `${k}:${slot.mag}/${slot.reserve}`;
      const back = s.mech.back;
      const bTxt = back.id === null ? ''
        : back.id === 'shield_pylon' ? `  B:SHIELD${back.activeT > 0 ? ` ${Math.ceil(back.shieldHp)}` : back.cooldownT > 0 ? ` cd${Math.ceil(back.cooldownT)}` : ' rdy'}`
        : back.id === 'repair_rig' ? `  B:RIG ×${back.charges}`
        : `  B:${back.id === 'ammo_cache' ? 'CACHE' : 'LIGHTS'}`;
      const sSlot = w.S;
      const lockTxt = sSlot.id !== null && sSlot.lockT > 0 ? (sSlot.lockT >= 1.2 ? ' LOCK' : ' …') : '';
      this.ammo.textContent = s.mech.loadout === 'work'
        ? 'WORK LOADOUT — no weapons (swap at barn)'
        : `${fmt('L', w.L)}  ${fmt('R', w.R)}  ${fmt('S', w.S)}${lockTxt}${bTxt}${s.mech.braced ? '  ⚓BRACED' : ''}`;
      // ammo pips around the reticle (§14)
      const pips = (slot: typeof w.L, cap = 12) => {
        if (slot.id === null) return '';
        const def = DATA.weapons[slot.id as keyof typeof DATA.weapons];
        const total = Math.min(cap, Math.max(1, def.mag));
        const mag = def.mag <= 0 ? 0 : Math.max(0, Math.min(total, Math.round((slot.mag / def.mag) * total)));
        return slot.reloadT > 0 ? '◌'.repeat(total) : '▮'.repeat(mag) + '▯'.repeat(total - mag);
      };
      this.pipL.textContent = pips(w.L);
      this.pipR.textContent = pips(w.R);
      this.pipS.textContent = pips(w.S, 8);
    } else {
      this.pipL.textContent = ''; this.pipR.textContent = ''; this.pipS.textContent = '';
      const p = s.pilot.weapon;
      this.ammo.textContent = `HP:${Math.max(0, Math.ceil(s.pilot.hp))}  SG:${p.mag}/${p.reserve}${p.reloadT > 0 ? ' RLD' : ''}  repair:${s.pilot.repairCharges}`;
    }

    // paper-doll tint by part hp
    for (const [part, cell] of this.dollCells) {
      const p = s.mech.parts[part];
      if (!p) { cell.style.display = 'none'; continue; }
      cell.style.display = '';
      const frac = p.hp / p.max;
      const corroded = s.mech.corrode.some((c) => c.part === part);
      cell.style.background = p.hp <= 0
        ? 'rgba(120,20,20,.85)'
        : frac <= 0.25
          ? 'rgba(140,80,20,.8)'
          : frac <= 0.6
            ? 'rgba(120,110,30,.75)'
            : 'rgba(30,60,30,.7)';
      cell.style.borderColor = corroded ? '#4cff3c' : '#444';
      cell.textContent = p.hp <= 0 ? `✕ ${PART_LABELS.find(([id]) => id === part)![1]}` : PART_LABELS.find(([id]) => id === part)![1];
    }

    // proximity prompt: what B would open here
    const pos = inMech ? s.mech.pos : s.pilot.pos;
    const near = (x: number, z: number, r: number) => Math.hypot(pos.x - x, pos.z - z) < r;
    const W = DATA.world;
    let prompt: string | null = null;
    if (near(W.playerFarm.barn.x, W.playerFarm.barn.z, 30)) prompt = '[B] BARN — repair · reload · loadout';
    else if (s.freighterPresent && near(W.depot.x, W.depot.z, 30)) prompt = '[B] FREIGHTER — sell · order';
    else if (s.plots.some((p) => near(p.x + 15, p.z + 15, 32))) prompt = '[B] FIELD — plant · harvest';
    else if (near(W.playerFarm.paddock.x, W.playerFarm.paddock.z, 30)) prompt = '[B] PADDOCK — cattle';
    if (prompt) {
      this.prompt.textContent = prompt;
      this.prompt.style.display = 'block';
    } else {
      this.prompt.style.display = 'none';
    }

    if (this.hitT > 0) {
      this.hitT -= dt;
      if (this.hitT <= 0) this.hitMarker.style.opacity = '0';
    }
    if (this.msgT > 0) {
      this.msgT -= dt;
      if (this.msgT <= 0) this.msg.style.display = 'none';
    }
    if (this.radioT > 0) {
      this.radioT -= dt;
      if (this.radioT <= 0) this.radio.style.display = 'none';
    }
  }
}
