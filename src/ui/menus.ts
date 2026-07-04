// Run setup (§11.1 M1 subset) + results screen (§11.4). CRT-flavored plain HTML.
import { DATA } from '../core/data';

export interface RunConfig {
  seed: string;
  pilotName: string;
  spouseName: string;
  startingCredits: number;
  breachBudgetMult: number;
  resume: boolean;
}

const PANEL_CSS = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,#141c14 0%,#0a0d0a 100%);z-index:60;font-family:ui-monospace,monospace;color:#c8e2a8;pointer-events:auto;';
const BOX_CSS = 'background:rgba(8,12,8,.92);border:1px solid #4a5a3a;border-radius:8px;padding:28px 34px;min-width:420px;box-shadow:0 0 60px rgba(80,160,80,.15);';
const BTN_CSS = 'background:#1c2a1c;color:#c8e2a8;border:1px solid #4a6a3a;border-radius:4px;cursor:pointer;font:14px ui-monospace,monospace;padding:8px 18px;margin-top:14px;';
const INPUT_CSS = 'background:#101810;color:#d8e2c8;border:1px solid #3a4a2a;border-radius:3px;font:13px ui-monospace,monospace;padding:4px 8px;width:160px;';

export function showRunSetup(parent: HTMLElement, hasSave: boolean, onStart: (cfg: RunConfig) => void): void {
  const wrap = document.createElement('div');
  wrap.style.cssText = PANEL_CSS;
  const box = document.createElement('div');
  box.style.cssText = BOX_CSS;
  box.innerHTML = `
    <div style="font-size:26px;letter-spacing:6px;color:#e8d8a0;margin-bottom:2px;">HOMESTEAD</div>
    <div style="font-size:11px;color:#88a878;margin-bottom:18px;">greenreach valley · vertical slice</div>
    <div style="display:grid;grid-template-columns:130px 1fr;gap:8px;align-items:center;font-size:13px;">
      <label>Pilot</label><input id="rs-pilot" style="${INPUT_CSS}" value="Wes" maxlength="16">
      <label>Spouse</label><input id="rs-spouse" style="${INPUT_CSS}" value="Rosa" maxlength="16">
      <label>Starting credits</label><select id="rs-credits" style="${INPUT_CSS}">
        ${DATA.economy.startingCreditsOptions.map((c) => `<option value="${c}" ${c === DATA.economy.defaultStartingCredits ? 'selected' : ''}>${c}</option>`).join('')}
      </select>
      <label>Breach pressure</label><select id="rs-breach" style="${INPUT_CSS}">
        <option value="0.75">Light (−25%)</option>
        <option value="1" selected>Normal</option>
        <option value="1.25">Heavy (+25%)</option>
      </select>
      <label>Seed</label><input id="rs-seed" style="${INPUT_CSS}" placeholder="random">
    </div>
    <div style="font-size:11px;color:#88a878;margin-top:14px;">kids June & Cole come with the farm. day is 10 minutes. night is worse.</div>
    <button id="rs-start" style="${BTN_CSS}">START RUN</button>
    ${hasSave ? `<button id="rs-resume" style="${BTN_CSS};margin-left:10px;">RESUME</button>` : ''}
  `;
  wrap.appendChild(box);
  parent.appendChild(wrap);
  const val = (id: string) => (box.querySelector(`#${id}`) as HTMLInputElement).value;
  const start = (resume: boolean) => {
    wrap.remove();
    onStart({
      seed: val('rs-seed') || `run-${Math.floor(Math.random() * 1e9).toString(36)}`,
      pilotName: val('rs-pilot') || 'Wes',
      spouseName: val('rs-spouse') || 'Rosa',
      startingCredits: Number(val('rs-credits')),
      breachBudgetMult: Number(val('rs-breach')),
      resume,
    });
  };
  (box.querySelector('#rs-start') as HTMLButtonElement).onclick = () => start(false);
  const resume = box.querySelector('#rs-resume') as HTMLButtonElement | null;
  if (resume) resume.onclick = () => start(true);
}

export interface ResultsPayload {
  nights: number;
  kills: Record<string, number>;
  creditsEarned: number;
  cropsShipped: number;
  peopleLost: string[];
  mechsLost: number;
  xp: number;
}

export function showResults(parent: HTMLElement, r: ResultsPayload, onRestart: () => void): void {
  const bestKey = 'homestead-best-nights';
  const best = Number(localStorage.getItem(bestKey) ?? '0');
  const newBest = r.nights > best;
  if (newBest) localStorage.setItem(bestKey, String(r.nights));
  const wrap = document.createElement('div');
  wrap.style.cssText = PANEL_CSS + 'background:rgba(6,8,6,.94);';
  const box = document.createElement('div');
  box.style.cssText = BOX_CSS;
  const kills = Object.entries(r.kills).map(([k, v]) => `${DATA.enemies[k as keyof typeof DATA.enemies]?.name ?? k} ×${v}`).join(' · ') || 'none';
  box.innerHTML = `
    <div style="font-size:13px;color:#a88;letter-spacing:3px;">THE VALLEY FELL</div>
    <div style="font-size:44px;color:#e8d8a0;margin:6px 0;">${r.nights} <span style="font-size:16px;">NIGHTS</span></div>
    <div style="font-size:12px;color:#88a878;margin-bottom:14px;">${newBest ? 'NEW PERSONAL BEST' : `personal best: ${Math.max(best, r.nights)}`}</div>
    <div style="display:grid;grid-template-columns:140px 1fr;gap:6px;font-size:13px;">
      <div>credits earned</div><div>${r.creditsEarned} cr</div>
      <div>crops shipped</div><div>${r.cropsShipped} cr</div>
      <div>kills</div><div>${kills}</div>
      <div>people lost</div><div style="color:#d88a7a;">${r.peopleLost.join(', ') || 'nobody'}</div>
      <div>mechs lost</div><div>${r.mechsLost}</div>
      <div>meta-XP banked</div><div>${r.xp} XP (spend UI arrives in M4)</div>
    </div>
    <button id="res-restart" style="${BTN_CSS}">ONE MORE RUN</button>
  `;
  wrap.appendChild(box);
  parent.appendChild(wrap);
  (box.querySelector('#res-restart') as HTMLButtonElement).onclick = () => {
    wrap.remove();
    onRestart();
  };
}
