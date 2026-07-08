// Context action panel (B key): barn / freighter / field / paddock actions by proximity.
// Buttons queue serializable SimCommands — the UI never mutates state (§1.4).
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { mdef } from '../sim/state';
import type { InputManager } from './input';
import { catalog } from '../sim/economy';
import { mountableSlots, barnPoints } from '../sim/commands';
import { FIXED_WEAPON } from '../sim/state';
import { chassisTree, itemUnlocked } from '../sim/meta';

const eco = DATA.economy;
const W = DATA.world;
// dev builds always; production needs ?admin=1 (mirrors main.ts adminOn)
const ADMIN = new URLSearchParams(location.search).get('admin') === '1' || import.meta.env.DEV;

export class ContextMenu {
  private panel: HTMLDivElement;
  visible = false;

  suiteOpen: (() => void) | null = null;

  constructor(parent: HTMLElement, private input: InputManager, private getState: () => GameState) {
    this.panel = document.createElement('div');
    this.panel.style.cssText = 'position:absolute;right:18px;top:50%;transform:translateY(-50%);width:280px;max-height:70vh;overflow:auto;background:rgba(12,16,12,.92);color:#d8e2c8;font:12px ui-monospace,monospace;padding:12px;border:1px solid #4a5a3a;border-radius:6px;display:none;pointer-events:auto;z-index:40;';
    parent.appendChild(this.panel);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyB' && !e.repeat) this.toggle();
      if (e.code === 'Escape') this.hide();
    });
  }

  toggle(): void {
    this.visible = !this.visible;
    this.panel.style.display = this.visible ? 'block' : 'none';
    if (this.visible) {
      document.exitPointerLock(); // free the cursor so buttons are clickable
      this.rebuild();
    }
  }

  hide(): void {
    this.visible = false;
    this.panel.style.display = 'none';
  }

  refresh(): void {
    if (this.visible) this.rebuild();
  }

  private btn(label: string, fn: (() => void) | null): void {
    const b = document.createElement('button');
    b.textContent = label;
    b.disabled = fn === null;
    b.style.cssText = `display:block;width:100%;text-align:left;margin:3px 0;background:${fn ? '#1c2a1c' : '#181818'};color:${fn ? '#c8e2a8' : '#666'};border:1px solid #3a4a2a;border-radius:3px;cursor:${fn ? 'pointer' : 'default'};font:12px ui-monospace,monospace;padding:5px 8px;`;
    if (fn) b.onclick = () => { fn(); setTimeout(() => this.rebuild(), 50); };
    this.panel.appendChild(b);
  }

  private head(text: string): void {
    const d = document.createElement('div');
    d.textContent = text;
    d.style.cssText = 'margin:8px 0 4px;color:#e8d8a0;border-bottom:1px solid #3a4a2a;padding-bottom:2px;';
    this.panel.appendChild(d);
  }

  private note(text: string): void {
    const d = document.createElement('div');
    d.textContent = text;
    d.style.cssText = 'margin:2px 0;color:#98a888;font-size:11px;';
    this.panel.appendChild(d);
  }

  private rebuild(): void {
    const s = this.getState();
    const q = (c: Record<string, unknown> & { c: string }) => this.input.queueCommand(c as never);
    this.panel.innerHTML = '';
    const pos = s.player.mode === 'mech' ? s.mech.pos : s.pilot.pos;
    const near = (x: number, z: number, r: number) => Math.hypot(pos.x - x, pos.z - z) < r;

    this.head(`${s.credits} cr · food ${s.meatFood} meat${s.weakenedStacks > 0 ? ` · WEAKENED ×${s.weakenedStacks}` : ''}`);

    // --- barn (player + any neighbor farm barn services the mech)
    if (barnPoints().some((b) => near(b.x, b.z, 30))) {
      this.head('BARN');
      let missing = 0;
      for (const p of Object.values(s.mech.parts)) { if (p) missing += p.max - p.hp; }
      const cost = Math.ceil(missing * eco.mechRepairCrPerHp);
      this.btn(`Repair mech (${cost} cr)`, missing > 0 && s.credits >= cost && !s.mech.destroyed ? () => q({ c: 'barnRepair' }) : null);
      this.btn(s.time.phase === 'day' ? 'Reload all (free)' : `Reload all (${eco.barnMidnightReloadChannelS}s channel)`, () => q({ c: 'barnReload' }));
      // in-run chassis minitree (§12.3)
      for (const node of chassisTree(s.mech.chassis)) {
        if (s.mechSkills.includes(node.id)) continue;
        this.btn(`⚙ ${node.name} (${node.cost} cr)`, s.credits >= node.cost ? () => q({ c: 'buyMechSkill', id: node.id }) : null);
      }
      const other = s.mech.loadout === 'combat' ? 'work' : 'combat';
      this.btn(`Swap to ${other.toUpperCase()} loadout (${eco.loadoutSwapS}s)`, s.mech.loadoutSwapT <= 0 ? () => q({ c: 'swapLoadout', mode: other }) : null);
      if (s.mech.loadoutSwapT > 0) this.note(`swapping… ${s.mech.loadoutSwapT.toFixed(0)}s`);
      this.head('equip (owned)');
      const welded = FIXED_WEAPON[s.mech.chassis]; // welded slot can't be swapped
      if (welded) this.note(`${welded.slot}: ${DATA.weapons[welded.id as keyof typeof DATA.weapons].name} — welded on`);
      for (const wid of s.ownedWeapons) {
        const def = DATA.weapons[wid as keyof typeof DATA.weapons];
        if (def.slot === 'shoulder') { if (welded?.slot !== 'S') this.btn(`S ← ${def.name}`, () => q({ c: 'equip', slot: 'S', weapon: wid })); }
        else if (def.slot === 'back') this.btn(`B ← ${def.name}`, () => q({ c: 'equip', slot: 'B', weapon: wid }));
        else {
          if (welded?.slot !== 'L') this.btn(`L ← ${def.name}`, () => q({ c: 'equip', slot: 'L', weapon: wid }));
          if (welded?.slot !== 'R') this.btn(`R ← ${def.name}`, () => q({ c: 'equip', slot: 'R', weapon: wid }));
        }
      }
      if (ADMIN) {
        this.head('ADMIN — equip any (all mountable)');
        const chassis = mdef(s.mech);
        for (const wid of Object.keys(DATA.weapons)) {
          const slots = mountableSlots(wid, chassis);
          if (slots.length === 0) continue;
          const def = DATA.weapons[wid as keyof typeof DATA.weapons];
          for (const sl of slots) this.btn(`${sl} ← ${def.name}`, () => q({ c: 'adminEquip', slot: sl, weapon: wid }));
        }
        this.btn('clear S slot', () => q({ c: 'adminEquip', slot: 'S', weapon: null }));
        this.btn('clear back slot', () => q({ c: 'adminEquip', slot: 'B', weapon: null }));
      }
      if (s.ownedChassis.length > 1) {
        this.head(`chassis (current: ${s.mech.chassis})`);
        for (const ch of s.ownedChassis) {
          if (ch === s.mech.chassis) continue;
          this.btn(`Rebuild as ${ch.toUpperCase()} (day only)`, s.time.phase === 'day' ? () => q({ c: 'swapChassis', chassis: ch }) : null);
        }
      }
    }

    // --- freighter
    if (s.freighterPresent && near(W.depot.x, W.depot.z, 30)) {
      this.head('FREIGHTER (leaves at dusk)');
      const manifest = Object.entries(s.granary).filter(([k, v]) => !k.startsWith('__') && v > 0);
      const total = manifest.reduce((a, [, v]) => a + v, 0);
      // SELL manifest breakdown (§14): itemized, food already deducted at arrival (§7.6)
      for (const [crop, v] of manifest) {
        this.note(`  ${DATA.crops[crop as keyof typeof DATA.crops]?.name ?? crop}: ${v} cr`);
      }
      if (s.meatFood > 0) this.note(`  smoked meat held: ${s.meatFood} food`);
      this.btn(`SELL manifest (+${total} cr)`, total > 0 ? () => q({ c: 'sellAll' }) : null);
      for (const cow of s.cattle) {
        if (!cow.dead && cow.ageWeeks >= eco.cattleMatureWeeks) {
          this.btn(`Sell mature head #${cow.id} (+${eco.cattleSellPrice} cr)`, () => q({ c: 'sellCattle', id: cow.id }));
        }
      }
      this.head('ORDER — arrives next freighter');
      for (const item of catalog(s)) {
        const owned = s.ownedWeapons.includes(item.id) || (item.id === 'sensor_t2' && s.sensorTier >= 2) || (item.id.startsWith('chassis_') && s.ownedChassis.includes(item.id.slice(8)));
        const pending = s.pendingOrders.includes(item.id);
        const label = `${item.label} — ${item.price} cr${owned ? ' (owned)' : pending ? ' (ordered)' : ''}`;
        this.btn(label, !owned && !pending && s.credits >= item.price ? () => q({ c: 'order', item: item.id }) : null);
      }
      if (s.pendingOrders.length > 0) this.note(`on order: ${s.pendingOrders.join(', ')}`);
    }

    // --- bunker suite (§9.1)
    {
      const h = W.playerFarm.bunkerHatch;
      if (near(h.x, h.z, 14)) {
        this.head('BUNKER');
        this.btn('Enter command suite', () => { this.suiteOpen?.(); this.hide(); });
      }
    }

    // --- fallen neighbors: claimable mechs (§10.3)
    for (const a of s.allies) {
      if (a.pilotAlive || a.mech.destroyed || a.mechClaimed) continue;
      if (!near(a.mech.pos.x, a.mech.pos.z, 30)) continue;
      this.head(`${a.name.toUpperCase()} — K.I.A.`);
      this.btn(`Claim the ${a.mech.chassis} (${s.mech.destroyed ? 'becomes your mech' : 'adds to barn pool'})`, () => q({ c: 'claimMech', ally: a.id }));
    }

    // --- fields
    for (const plot of s.plots) {
      if (!near(plot.x + 15, plot.z + 15, 32)) continue;
      this.head(`FIELD #${plot.id} — ${plot.crop ?? 'empty'} ${plot.stage}${plot.watered ? '' : ' · NO WATER'}`);
      if (plot.stage === 'empty' || plot.stage === 'harvested') {
        for (const crop of Object.keys(DATA.crops)) {
          const seeds = s.granary[`__seed_${crop}`] ?? 0;
          this.btn(`Plant ${crop} (seed ×${seeds})`, seeds > 0 && s.time.phase === 'day' ? () => q({ c: 'plant', plotId: plot.id, crop }) : null);
        }
      }
      if (plot.stage === 'planted') this.note(`grown ${plot.nightsGrown}/${DATA.crops[plot.crop as keyof typeof DATA.crops]?.growNights ?? '?'} nights`);
      if (plot.stage === 'mature') this.btn('Harvest (combine pass)', s.time.phase === 'day' ? () => q({ c: 'harvest', plotId: plot.id }) : null);
    }
    if (s.job) this.note(`job: ${s.job.type} ${Math.round((s.job.t / s.job.total) * 100)}% — stay on the plot, work loadout`);

    // --- build anywhere on owned land (south farm area, loosely)
    this.head('BUILD');
    const night = s.time.phase === 'night';
    for (const kind of ['haybale_nest', 'water_tank_autocannon', 'flak_post', 'tesla_fence'] as const) {
      if (!itemUnlocked(s, kind)) continue; // ARSENAL-gated (§12.2) — hidden until the meta node
      const td = DATA.turrets[kind] as { name: string; price: number };
      const tPrice = Math.round(td.price * (night ? eco.turretNightPriceMult : 1));
      this.btn(`${td.name} here (${tPrice} cr${night ? ', 20s drop' : ''})`, s.credits >= tPrice ? () => q({ c: 'placeTurret', kind, x: pos.x + Math.sin(pos.x) * 2 + 6, z: pos.z }) : null);
    }
    this.btn(`Sprinkler here (${eco.sprinklerPrice} cr)`, s.credits >= eco.sprinklerPrice ? () => q({ c: 'buySprinkler', x: pos.x + 3, z: pos.z + 3 }) : null);
    this.btn(`New field plot (${eco.fieldPlotPrice} cr)`, s.plots.length < eco.maxPlotsM1 && s.credits >= eco.fieldPlotPrice ? () => q({ c: 'buyPlot' }) : null);

    // --- paddock
    if (near(W.playerFarm.paddock.x, W.playerFarm.paddock.z, 30)) {
      this.head('PADDOCK');
      for (const cow of s.cattle) {
        if (!cow.dead && cow.ageWeeks >= eco.cattleMatureWeeks) {
          this.btn(`Slaughter #${cow.id} (+${eco.cattleSlaughterFood} food)`, () => q({ c: 'slaughter', id: cow.id }));
        }
      }
      this.note(`${s.cattle.filter((c) => !c.dead).length} head, ${s.cattle.filter((c) => !c.dead && c.ageWeeks >= eco.cattleMatureWeeks).length} mature`);
    }
  }
}
