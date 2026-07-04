// Workhorse locomotion, heat, mount/dismount. Combat lives in combat.ts (P3).
import { DATA } from '../core/data';
import type { GameState, MechPartId } from './state';
import type { TickInput } from './input';
import type { SimEvent } from './events';
import { clampToDome, isOnRoad } from './world';

export function partDestroyed(s: GameState, id: MechPartId): boolean {
  return s.mech.parts[id].hp <= 0;
}

export function legsLost(s: GameState): number {
  return (partDestroyed(s, 'lLeg') ? 1 : 0) + (partDestroyed(s, 'rLeg') ? 1 : 0);
}

export function mechCrawling(s: GameState): boolean {
  return legsLost(s) >= 1; // biped: any leg destroyed → crawl (§4.1)
}

export function mechSystem(s: GameState, input: TickInput, dt: number, events: SimEvent[]): void {
  const def = DATA.mechs.workhorse;
  const m = s.mech;
  if (m.destroyed) return;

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

  if (s.player.mode === 'mech') {
    // --- steering: mech faces aim yaw; move vector is camera-relative
    m.yaw = input.yaw;
    const mag = Math.hypot(input.moveX, input.moveZ);
    m.overdriving = false;
    if (mag > 0.01 && m.loadoutSwapT <= 0) {
      const overdrive = input.sprint && canOverdrive;
      m.overdriving = overdrive;
      if (overdrive) {
        m.heat = Math.min(def.heatMax, m.heat + def.heatPerOverdriveS * dt);
        if (m.heat >= def.heatMax) {
          m.ventT = def.forcedVentS;
          m.forcedVent = true;
          events.push({ type: 'vent', forced: true });
        }
      }
      let speed = mechCrawling(s) ? def.crawlSpeed : overdrive ? def.overdriveSpeed : def.walkSpeed;
      if (isOnRoad(m.pos.x, m.pos.z)) speed *= def.roadSpeedMult;
      const nx = input.moveX / Math.max(1, mag);
      const nz = input.moveZ / Math.max(1, mag);
      // rotate move vector by camera yaw
      const cos = Math.cos(input.yaw), sin = Math.sin(input.yaw);
      m.pos.x += (nx * cos + nz * sin) * speed * dt;
      m.pos.z += (nz * cos - nx * sin) * speed * dt;
      clampToDome(m.pos);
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
    p.pos.x += (nx * cos + nz * sin) * speed * dt;
    p.pos.z += (nz * cos - nx * sin) * speed * dt;
    clampToDome(p.pos);
  }
  // mount: interact near own mech
  if (input.interact && !s.mech.destroyed) {
    const d = Math.hypot(p.pos.x - s.mech.pos.x, p.pos.z - s.mech.pos.z);
    if (d < DATA.mechs.workhorse.radiusM + 2) {
      s.player.mode = 'mech';
      events.push({ type: 'mount' });
    }
  }
}
