// Workhorse locomotion, heat, mount/dismount. Combat lives in combat.ts (P3).
import { DATA } from '../core/data';
import type { GameState, MechPartId } from './state';
import type { TickInput } from './input';
import type { SimEvent } from './events';
import { metaMod, skillMod } from './meta';
import { clampToDome, isOnRoad, resolveStatics, nearAnchor } from './world';
import { mdef, isCrawling } from './state';
import { reloadAll } from './commands';

export function partDestroyed(s: GameState, id: MechPartId): boolean {
  return (s.mech.parts[id]?.hp ?? 0) <= 0;
}

export function legsLost(s: GameState): number {
  return (partDestroyed(s, 'lLeg') ? 1 : 0) + (partDestroyed(s, 'rLeg') ? 1 : 0);
}

export function mechCrawling(s: GameState): boolean {
  return isCrawling(s.mech); // per-chassis rule (§4.1)
}

export function mechSystem(s: GameState, input: TickInput, dt: number, events: SimEvent[]): void {
  const m = s.mech;
  const def = mdef(m);
  if (m.destroyed) {
    if (s.player.mode === 'foot') footSystem(s, input, dt, events);
    return;
  }

  // barn loadout swap (§7.5: 20 s — caught at dusk in work loadout is the intended risk)
  if (m.loadoutSwapT > 0) {
    m.loadoutSwapT = Math.max(0, m.loadoutSwapT - dt);
    if (m.loadoutSwapT === 0 && m.swapTarget !== null) {
      m.loadout = m.swapTarget;
      m.swapTarget = null;
      events.push({ type: 'loadoutSwapped', mode: m.loadout });
    }
  }
  // mid-night barn reload channel
  if (m.reloadChannelT > 0) {
    m.reloadChannelT = Math.max(0, m.reloadChannelT - dt);
    if (m.reloadChannelT === 0) {
      reloadAll(s);
      events.push({ type: 'barnReloaded', instant: false });
    }
  }

  // --- heat & venting (§4.3)
  if (m.ventT > 0) {
    m.ventT = Math.max(0, m.ventT - dt);
    m.heat = Math.max(0, m.heat - (def.heatMax / (m.forcedVent ? def.forcedVentS : def.manualVentS)) * dt);
    if (m.ventT === 0) m.forcedVent = false;
  } else {
    const overdrivingNow = input.sprint && Math.hypot(input.moveX, input.moveZ) > 0.01 && s.player.mode === 'mech' && !mechCrawling(s);
    if (!overdrivingNow) m.heat = Math.max(0, m.heat - def.heatCoolPerS * dt);
    if (input.vent && s.player.mode === 'mech' && m.heat > 0) {
      m.ventT = def.manualVentS;
      m.forcedVent = false;
      events.push({ type: 'vent', forced: false });
    }
  }
  const canOverdrive = m.ventT === 0 && !mechCrawling(s);

  // knockback impulse: a throw slides the hull across the ground (~0.4s), never teleports
  m.push ??= { x: 0, z: 0 };
  if (Math.hypot(m.push.x, m.push.z) > 0.1) {
    m.pos.x += m.push.x * dt;
    m.pos.z += m.push.z * dt;
    const k = Math.exp(-6 * dt);
    m.push.x *= k;
    m.push.z *= k;
    clampToDome(m.pos);
    resolveStatics(m.pos, def.radiusM);
  }

  m.staggerT = Math.max(0, m.staggerT - dt);
  if (s.player.mode === 'mech') {
    // --- brace (§5.6): quick interact tap at an anchor toggles the locked stance
    if (input.interact && !s.player.mounting && nearAnchor(m.pos) && s.player.dismountHoldS < 0.45) {
      if (!m.bracePressed) {
        m.braced = !m.braced;
        events.push({ type: m.braced ? 'braced' : 'unbraced' });
      }
      m.bracePressed = true;
    } else if (!input.interact) {
      m.bracePressed = false;
    }
    if (m.braced && !nearAnchor(m.pos)) m.braced = false;

    // --- steering: mech slews toward aim yaw at chassis turn rate — tonnage means
    // the hull swings, it doesn't snap (−80% rate while braced §5.6)
    {
      let diff = input.yaw - m.yaw;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      const maxTurn = def.turnRateRadS * (m.braced ? 0.2 : 1) * dt;
      m.yaw += Math.max(-maxTurn, Math.min(maxTurn, diff));
      if (Math.abs(diff) <= maxTurn) m.yaw = input.yaw; // settle exactly — no residual creep
    }
    // elevation the guns actually fire at (muzzle→reticle), so the arms point where rounds go
    const dxz = Math.hypot(input.aimX - m.pos.x, input.aimZ - m.pos.z) || 1;
    m.aimPitch = Math.atan2(input.aimY - 4.7, dxz);
    const mag = Math.hypot(input.moveX, input.moveZ);
    m.overdriving = false;
    m.vel ??= { x: 0, z: 0 }; // saves from before velocity existed
    let dvx = 0, dvz = 0; // desired velocity this tick
    if (mag > 0.01 && m.loadoutSwapT <= 0 && !m.braced && m.staggerT <= 0) {
      const overdrive = input.sprint && canOverdrive;
      m.overdriving = overdrive;
      if (overdrive) {
        m.heat = Math.min(def.heatMax, m.heat + def.heatPerOverdriveS * metaMod(s, 'overdriveMult', 1) * skillMod(s, 'odDrainMult') * dt);
        if (m.heat >= def.heatMax) {
          m.ventT = def.forcedVentS;
          m.forcedVent = true;
          events.push({ type: 'vent', forced: true });
        }
      }
      let speed = (mechCrawling(s) ? def.crawlSpeed : overdrive ? def.overdriveSpeed * skillMod(s, 'odSpeedMult') : def.walkSpeed) * skillMod(s, 'speedMult');
      // Widow (§4.1): −25% speed per lost leg until same-side collapse
      if (def.legs === 4 && !mechCrawling(s)) {
        const lost = (['lLeg', 'rLeg', 'lLeg2', 'rLeg2'] as const).filter((k) => (m.parts[k]?.hp ?? 1) <= 0).length;
        speed *= Math.max(0.25, 1 - 0.25 * lost);
      }
      if (isOnRoad(m.pos.x, m.pos.z)) speed *= def.roadSpeedMult;
      const nx = input.moveX / Math.max(1, mag);
      const nz = input.moveZ / Math.max(1, mag);
      // camera basis: forward=(sin,cos), right=forward×up=(-cos,sin)
      const cos = Math.cos(input.yaw), sin = Math.sin(input.yaw);
      dvx = (nz * sin - nx * cos) * speed;
      dvz = (nz * cos + nx * sin) * speed;
    }
    // tonnage: ramp toward the stick (≈0.4s to speed), brake a touch quicker on release
    const accelK = Math.min(1, dt * (mag > 0.01 ? 7 : 10));
    m.vel.x += (dvx - m.vel.x) * accelK;
    m.vel.z += (dvz - m.vel.z) * accelK;
    if (Math.hypot(m.vel.x, m.vel.z) > 0.05) {
      m.pos.x += m.vel.x * dt;
      m.pos.z += m.vel.z * dt;
      clampToDome(m.pos);
      resolveStatics(m.pos, def.radiusM);
    }
    s.pilot.pos.x = m.pos.x;
    s.pilot.pos.z = m.pos.z;

    // --- dismount: hold interact 0.5 s (§3.2)
    if (input.dismount) {
      s.player.dismountHoldS += dt;
      if (s.player.dismountHoldS >= 0.5) {
        s.player.mode = 'foot';
        s.player.dismountHoldS = 0;
        const cos = Math.cos(m.yaw), sin = Math.sin(m.yaw);
        s.pilot.pos = { x: m.pos.x - sin * (def.radiusM + 1), z: m.pos.z - cos * (def.radiusM + 1) };
        s.pilot.yaw = m.yaw;
        events.push({ type: 'dismount' });
      }
    } else {
      s.player.dismountHoldS = 0;
    }
  } else {
    footSystem(s, input, dt, events);
  }
}

function footSystem(s: GameState, input: TickInput, dt: number, events: SimEvent[]): void {
  const eco = DATA.economy;
  const p = s.pilot;
  if (!p.alive) return;
  p.yaw = input.yaw;
  const mag = Math.hypot(input.moveX, input.moveZ);
  if (mag > 0.01) {
    const speed = input.sprint ? eco.pilotSprintSpeed : eco.pilotWalkSpeed;
    const nx = input.moveX / Math.max(1, mag);
    const nz = input.moveZ / Math.max(1, mag);
    const cos = Math.cos(input.yaw), sin = Math.sin(input.yaw);
    p.pos.x += (nz * sin - nx * cos) * speed * dt;
    p.pos.z += (nz * cos + nx * sin) * speed * dt;
    clampToDome(p.pos);
    resolveStatics(p.pos, 0.5);
  }
  // mount: interact near own mech (spouse cannot pilot in M1 — §16.1 takeover is on-foot only)
  if (input.interact && !s.mech.destroyed && s.controlling === 'pilot') {
    const d = Math.hypot(p.pos.x - s.mech.pos.x, p.pos.z - s.mech.pos.z);
    if (d < mdef(s.mech).radiusM + 2) {
      s.player.mode = 'mech';
      events.push({ type: 'mount' });
      return;
    }
  }
  // on-foot repair tool (§3.3): channel on damaged mech part / turret / sprinkler
  if (input.interact) footRepair(s, dt, events);
}

function footRepair(s: GameState, dt: number, events: SimEvent[]): void {
  const p = s.pilot;
  if (p.repairCharges <= 0 && p.repairPool <= 0) return;
  const rate = DATA.economy.repairToolHpPerS * metaMod(s, 'repairMult', 1) * dt;
  const near = (x: number, z: number, r: number) => Math.hypot(p.pos.x - x, p.pos.z - z) < r;

  let heal: ((amount: number) => number) | null = null; // returns actually-applied HP
  // mech parts (damaged but not destroyed are field-repairable, §4.1)
  if (!s.mech.destroyed && near(s.mech.pos.x, s.mech.pos.z, 5)) {
    const part = Object.values(s.mech.parts).find((pt) => pt.hp > 0 && pt.hp < pt.max);
    if (part) heal = (a) => { const b = part.hp; part.hp = Math.min(part.max, part.hp + a); return part.hp - b; };
  }
  if (!heal) {
    const t = s.turrets.find((t) => !t.destroyed && t.hp < DATA.turrets[t.kind as keyof typeof DATA.turrets].hp && near(t.x, t.z, 4));
    if (t) {
      const max = DATA.turrets[t.kind as keyof typeof DATA.turrets].hp;
      heal = (a) => { const b = t.hp; t.hp = Math.min(max, t.hp + a); return t.hp - b; };
    }
  }
  if (!heal) {
    const sp = s.sprinklers.find((sp) => (sp.destroyed || sp.hp < DATA.economy.sprinklerHp) && near(sp.x, sp.z, 4));
    if (sp) heal = (a) => { const b = sp.hp; sp.hp = Math.min(DATA.economy.sprinklerHp, sp.hp + a); if (sp.hp > 0) sp.destroyed = false; return sp.hp - b; };
  }
  if (!heal) return;
  if (p.repairPool <= 0) {
    p.repairCharges -= 1;
    p.repairPool = 200;
    events.push({ type: 'repairChargeUsed', left: p.repairCharges });
  }
  const applied = heal(Math.min(rate, p.repairPool));
  p.repairPool -= applied;
  if (applied > 0) events.push({ type: 'repairTick' });
}
