// Weapons, projectiles, locational damage (both directions), overload, ammo drone, acid/corrode.
import { DATA } from '../core/data';
import { rand } from '../core/rng';
import type { GameState, EnemyState, MechPartId, WeaponSlotState, Projectile, StructureState } from './state';
import { mdef, isCrawling, legParts, STRUCTURE_HEIGHT } from './state';
import type { TickInput } from './input';
import type { SimEvent } from './events';
import { metaMod, metaAdd, skillMod } from './meta';
import { mechCrawling } from './mech';
import { clampToDome, scarBuildings, killStructureCollider } from './world';
import { damageAllyPart } from './allies';

type ArmKey = 'L' | 'R' | 'S';
const ARM_PART: Record<ArmKey, MechPartId> = { L: 'lArm', R: 'rArm', S: 'cab' };

interface WDef {
  mag: number; reserve: number; fireRate: number; reloadS: number; heatPerShot: number;
  damage?: number; dps?: number; pellets?: number; projectileSpeed?: number; spreadDeg?: number;
  rangeM?: number; coneDeg?: number; burnDps?: number; burnS?: number; aoeM?: number;
  arcGravity?: number; recoil: number; hitStopMs: number; knockback: number; ignitesCrops?: boolean;
  melee?: boolean; spinupS?: number; lockS?: number; lockConeDeg?: number; arcSpeedH?: number;
  pierce?: boolean; shakeChance?: number; reserveMult?: number; bubbleHp?: number; activeS?: number;
  cooldownS?: number; charges?: number; repairHp?: number; flinchS?: number; mountClass?: string;
  beam?: boolean; beamColor?: number; fx?: string; impactAoe?: boolean; chain?: number; chainRangeM?: number;
}

function wdef(id: string): WDef {
  return (DATA.weapons as Record<string, unknown>)[id] as WDef;
}

// ---------- part-hit distribution ----------
function rollHitPart(state: GameState, e: EnemyState, aiming: boolean, legBias: number): 'body' | 'leg' | 'sac' {
  const legsLeft = e.legHp.filter((h) => h > 0).length;
  const legW = legsLeft * 0.11 * legBias * (aiming ? 1.5 : 1);
  const sacW = e.sacHp > 0 ? 0.2 : 0;
  const r = rand(state.rng) * (1 + legW + sacW);
  if (r < legW) return 'leg';
  if (r < legW + sacW) return 'sac';
  return 'body';
}

interface PlatedDef { plates?: number; plateHp?: number; plateReduction?: number; headplateCritMult?: number; mouthCritMult?: number; eggSac?: boolean; buriedDamageMult?: number }

export function damageEnemy(state: GameState, e: EnemyState, amount: number, part: 'body' | 'leg' | 'sac', events: SimEvent[], opts: { fromMech?: boolean; byPlayer?: boolean; hitStopMs?: number; kbX?: number; kbZ?: number } = {}): void {
  if (e.dead) return;
  const def = DATA.enemies[e.kind as keyof typeof DATA.enemies];
  const byPlayer = opts.byPlayer ?? opts.fromMech === true;
  events.push({ type: 'ichor', x: e.pos.x, z: e.pos.z, byPlayer });

  if (part === 'leg') {
    // spread onto a surviving leg
    const idx = e.legHp.findIndex((h) => h > 0);
    if (idx >= 0) {
      e.legHp[idx] = e.legHp[idx]! - amount;
      if (e.legHp[idx]! <= 0) {
        e.legHp[idx] = 0;
        e.legsLost += 1;
        events.push({ type: 'gib', x: e.pos.x, z: e.pos.z, kind: e.kind, part: 'leg' });
        if (!e.crawling && e.legsLost >= def.legsLostToCrawl) {
          e.crawling = true;
          events.push({ type: 'enemyCrawl', id: e.id, kind: e.kind });
        }
      }
    }
    e.hp -= amount * 0.5; // leg hits still wound
  } else if (part === 'sac' && e.sacHp > 0) {
    e.sacHp -= amount;
    if (e.sacHp <= 0) {
      e.sacHp = 0;
      if (e.kind === 'broodmother') events.push({ type: 'sacBurst', id: e.id, x: e.pos.x, z: e.pos.z }); // spawn kill-switch (§6)
      else detonateSac(state, e, events);
    }
  } else {
    const pd = def as unknown as PlatedDef;
    let dmg = amount;
    if (e.kind === 'big_one' && e.mouthT > 0) {
      dmg *= pd.mouthCritMult ?? 4; // mouth exposed (§6): no plate protection
    } else if (e.plateHp.length > 0) {
      const live = e.plateHp.map((h, i) => [h, i] as const).filter(([h]) => h > 0);
      if (live.length > 0) {
        // covered: 70% negated; the hit chips a random plate at full value (§6)
        const [, idx] = live[Math.floor(rand(state.rng) * live.length)]!;
        e.plateHp[idx] = Math.max(0, e.plateHp[idx]! - amount);
        if (e.plateHp[idx] === 0) events.push({ type: 'plateOff', id: e.id, kind: e.kind, plate: idx, x: e.pos.x, z: e.pos.z });
        dmg *= 1 - (pd.plateReduction ?? 0.7);
      } else if (e.plateHp[0] === 0) {
        dmg *= pd.headplateCritMult ?? 1; // headplate off → crit zone (§6)
      }
    }
    e.hp -= dmg;
  }

  // shrieker wing crash: crawling flyer falls out of the sky (§6)
  if (e.kind === 'shrieker' && e.crawling && e.flying) {
    e.flying = false;
    e.carryId = -1; // drops whatever it grabbed — the save window worked
    events.push({ type: 'wingCrash', id: e.id, x: e.pos.x, z: e.pos.z });
  }

  if (opts.fromMech) {
    e.goal = { type: 'attackMech', targetId: -1 };
    e.reevalT = DATA.world.goalWeights.aggroS;
  }
  if (opts.hitStopMs) events.push({ type: 'hitStop', ms: opts.hitStopMs });

  // impact knockback (§13 feel): kills shove the corpse hard, heavy hits nudge (deterministic, no rng)
  if (opts.kbX !== undefined && opts.kbZ !== undefined && e.kind !== 'big_one' && e.kind !== 'broodmother') {
    const kb = e.hp <= 0 ? 2.0 : amount >= 120 ? 0.6 : 0;
    if (kb > 0) {
      e.pos.x += opts.kbX * kb;
      e.pos.z += opts.kbZ * kb;
      clampToDome(e.pos);
    }
  }

  if (e.hp <= 0) {
    e.dead = true;
    e.attached = false;
    e.corpseT = def.corpsePersistS;
    state.credits += def.bounty;
    state.xpBank += def.xp;
    state.stats.creditsEarned += def.bounty;
    state.stats.kills[e.kind] = (state.stats.kills[e.kind] ?? 0) + 1;
    events.push({ type: 'enemyKilled', id: e.id, kind: e.kind, x: e.pos.x, z: e.pos.z, bounty: def.bounty, byPlayer });
  }
}

function detonateSac(state: GameState, e: EnemyState, events: SimEvent[]): void {
  const def = DATA.enemies.spitter;
  events.push({ type: 'sacDetonate', x: e.pos.x, z: e.pos.z, r: def.sacDetonateRadiusM });
  spawnAcidPool(state, e.pos.x, e.pos.z, events);
  for (const other of state.enemies) {
    if (other.dead || other.id === e.id) continue;
    const d = Math.hypot(other.pos.x - e.pos.x, other.pos.z - e.pos.z);
    if (d <= def.sacDetonateRadiusM) damageEnemy(state, other, def.sacDetonateDamage, 'body', events);
  }
  damageEnemy(state, e, def.sacDetonateDamage * 0.5, 'body', events);
}

export function spawnAcidPool(state: GameState, x: number, z: number, events: SimEvent[]): void {
  state.acidPools.push({ id: state.nextId++, x, z, t: DATA.enemies.spitter.acidPoolS });
  events.push({ type: 'acidPool', x, z, r: DATA.enemies.spitter.acidPoolRadiusM });
}

// ---------- mech damage ----------
export function damageMechPart(state: GameState, part: MechPartId, amount: number, events: SimEvent[]): void {
  const m = state.mech;
  if (m.destroyed) return;
  // shield pylon bubble absorbs first (§5 back slot)
  if (m.back.activeT > 0 && m.back.shieldHp > 0) {
    const soak = Math.min(m.back.shieldHp, amount);
    m.back.shieldHp -= soak;
    amount -= soak;
    events.push({ type: 'shieldHit', soak });
    if (amount <= 0) return;
  }
  const p = m.parts[part];
  if (!p) return;
  if (p.hp <= 0 && part !== 'cab') {
    m.parts.cab.hp -= amount; // destroyed limb: overflow to cab
    events.push({ type: 'mechHit', part: 'cab', amount });
  } else {
    p.hp -= amount;
    events.push({ type: 'mechHit', part, amount });
    if (p.hp <= 0) {
      p.hp = 0;
      if (part !== 'cab') {
        events.push({ type: 'mechPartDestroyed', part });
        if (legParts(m).includes(part) && isCrawling(m)) events.push({ type: 'enemyCrawl', id: -1, kind: 'mech' });
      }
    } else if (p.hp <= p.max * mdef(state.mech).armDisabledPct) {
      events.push({ type: 'mechPartDisabled', part });
    }
  }
  if (m.parts.cab.hp <= 0) destroyMech(state, events, metaAdd(state, 'ejectBonus'));
}

export function destroyMech(state: GameState, events: SimEvent[], ejectBonus: number): void {
  const m = state.mech;
  if (m.destroyed) return;
  m.destroyed = true;
  state.stats.mechsLost += 1;
  events.push({ type: 'mechDestroyed', x: m.pos.x, z: m.pos.z });
  if (state.player.mode === 'mech') {
    const def = mdef(state.mech);
    const survived = rand(state.rng) < def.ejectSurvivalBase + ejectBonus;
    events.push({ type: 'eject', survived });
    if (survived) {
      state.player.mode = 'foot';
      state.pilot.pos = { x: m.pos.x + 3, z: m.pos.z + 3 };
      state.pilot.hp = def.ejectPilotHp;
    } else {
      state.pilot.alive = false;
      events.push({ type: 'pilotKilled', name: 'pilot' });
    }
  }
}

// ---------- firing ----------
function tryFire(state: GameState, slotKey: ArmKey, slot: WeaponSlotState, input: TickInput, events: SimEvent[]): void {
  const m = state.mech;
  if (slot.id === null || slot.cooldownT > 0 || slot.reloadT > 0) return;
  if ((m.parts[ARM_PART[slotKey]]?.hp ?? 0) <= 0) return;
  const def = wdef(slot.id);
  const melee = def.melee === true;
  if (!melee && slot.mag <= 0) return;

  // minigun spin-up: no rounds until the barrels are up to speed
  if (def.spinupS !== undefined && slot.spinup < def.spinupS) return;

  // missile rack: homes when locked onto a target, otherwise dumb-fires straight at the reticle
  // (so it always shoots — a held trigger with no lock still launches unguided).
  if (def.lockS !== undefined) {
    const locked = slot.lockT >= def.lockS && slot.lockTarget !== null;
    if (!locked && slot.lockTarget !== null) return; // a lock is forming — wait for it, don't waste the shot
    launchMissile(state, slotKey, slot, def, events, locked ? slot.lockTarget : null, input);
    return;
  }

  slot.cooldownT = 1 / def.fireRate;
  if (!melee) slot.mag -= 1;
  m.heat = Math.min(mdef(state.mech).heatMax, m.heat + def.heatPerShot * mdef(state.mech).heatPerShotMult * metaMod(state, 'heatMult', 1) * skillMod(state, 'heatMult'));
  if (m.heat >= mdef(state.mech).heatMax && m.ventT === 0) {
    m.ventT = mdef(state.mech).forcedVentS;
    m.forcedVent = true;
    events.push({ type: 'vent', forced: true });
  }
  const yaw = input.yaw;
  const ox = m.pos.x + Math.sin(yaw) * 2.5;
  const oz = m.pos.z + Math.cos(yaw) * 2.5;
  events.push({ type: 'shot', arm: slotKey, weapon: slot.id, x: ox, z: oz, yaw, recoil: def.recoil, aimDist: input.aimDist, aimX: input.aimX, aimY: input.aimY, aimZ: input.aimZ });

  if (slot.id === 'flamer') {
    fireFlamer(state, yaw, events);
    // point-blank cone also roasts attached skitters
    for (const e of state.enemies) if (e.attached && !e.dead) damageEnemy(state, e, def.dps! / def.fireRate, 'body', events, { fromMech: true });
    return;
  }

  // ripper saw (§5): ammo-free melee cone; PRD-canon gnaw shake-off
  if (def.melee === true) {
    const perTick = def.dps! / def.fireRate;
    for (const e of state.enemies) {
      if (e.dead || e.burrow === 'under' || e.burrow === 'tremor') continue;
      if (e.attached) {
        damageEnemy(state, e, perTick, 'body', events, { fromMech: true, hitStopMs: def.hitStopMs });
        if (rand(state.rng) < (def.shakeChance ?? 0.9)) {
          e.attached = false;
          events.push({ type: 'gnawShaken', id: e.id });
        }
        continue;
      }
      const dx = e.pos.x - m.pos.x, dz = e.pos.z - m.pos.z;
      if (Math.hypot(dx, dz) > def.rangeM!) continue;
      if (Math.abs(normAngle(Math.atan2(dx, dz) - yaw)) > ((def.coneDeg! / 2) * Math.PI) / 180) continue;
      damageEnemy(state, e, perTick, rollHitPart(state, e, false, 1.4), events, { fromMech: true, hitStopMs: def.hitStopMs });
    }
    events.push({ type: 'sawSwing', x: m.pos.x, z: m.pos.z, yaw });
    return;
  }

  // railgun / laser / beam cannon (§5): instant pierce that skewers everything along the aim line.
  // Hit test stays a horizontal sweep on the parallax-corrected yaw (reliably rakes a line at any
  // height); the BEAM VISUAL runs to the 3D reticle point so it tilts to and stops at the crosshair.
  if (def.pierce === true) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const range = def.rangeM!;
    let hits = 0;
    for (const e of state.enemies) {
      if (e.dead || e.burrow === 'under' || e.burrow === 'tremor') continue;
      const dx = e.pos.x - m.pos.x, dz = e.pos.z - m.pos.z;
      const along = dx * sin + dz * cos;
      if (along < 0 || along > range) continue;
      const edef = DATA.enemies[e.kind as keyof typeof DATA.enemies];
      if (Math.abs(dx * cos - dz * sin) > edef.radiusM + 0.6) continue;
      damageEnemy(state, e, def.damage!, 'body', events, { fromMech: true, hitStopMs: hits === 0 ? def.hitStopMs : 0 });
      hits++;
    }
    const muzY = 4.7;
    const bdx = input.aimX - ox, bdy = input.aimY - muzY, bdz = input.aimZ - oz;
    const blen = Math.hypot(bdx, bdy, bdz) || 1;
    const bl = Math.min(range, blen); // beam stops at the reticle point (or max range)
    events.push({ type: 'railBeam', x: ox, y: muzY, z: oz, x2: ox + (bdx / blen) * bl, y2: muzY + (bdy / blen) * bl, z2: oz + (bdz / blen) * bl, weapon: slot.id, color: def.beamColor });
    return;
  }

  // mortar (§5): long arc onto the reticle ground point
  if (slot.id === 'mortar') {
    const dist = Math.max(15, Math.min(95, input.aimDist));
    const speedH = def.arcSpeedH ?? 30;
    const T = dist / speedH;
    const g = def.arcGravity ?? 22;
    const y0 = 5.5;
    const a = yaw + (rand(state.rng) - 0.5) * ((def.spreadDeg ?? 0) * Math.PI / 180);
    state.projectiles.push({
      id: state.nextId++, weapon: slot.id, x: ox, y: y0, z: oz,
      // vy chosen so the shell lands exactly at the reticle distance from launch height
      vx: Math.sin(a) * speedH, vy: (g * T) / 2 + (0.2 - y0) / T, vz: Math.cos(a) * speedH,
      ttl: T + 3, damage: def.damage ?? 0, fromEnemy: false, arm: slotKey,
    });
    return;
  }

  // tesla coil: instant chain lightning that arcs between nearby vermin
  if (def.chain) {
    fireChain(state, def, yaw, events);
    return;
  }

  // grenade pod: lob a shell that passes THROUGH the 3D reticle point (ballistic solve), so it
  // detonates on the crosshair instead of arcing to a fixed range beyond it.
  if (slot.id === 'grenade_pod') {
    const y0 = 5.5; // shoulder launch height
    const g = def.arcGravity ?? 22;
    const speedH = def.projectileSpeed ?? 42; // horizontal launch speed
    const dx = input.aimX - ox, dz = input.aimZ - oz;
    const D = Math.hypot(dx, dz) || 1;
    const T = D / speedH;
    // land ON the ground under the crosshair for low shots; for a wall/elevated point aim at that
    // height (hitsStructureWall detonates it on contact there).
    const targetY = input.aimY < 2 ? 0.2 : input.aimY;
    const vy = (targetY - y0 + 0.5 * g * T * T) / T; // reach targetY at horizontal distance D
    state.projectiles.push({
      id: state.nextId++, weapon: slot.id, x: ox, y: y0, z: oz,
      vx: (dx / D) * speedH, vy, vz: (dz / D) * speedH,
      ttl: T + 3, damage: def.damage ?? 0, fromEnemy: false, arm: slotKey,
    });
    return;
  }

  const pellets = def.pellets ?? 1;
  const spread = ((def.spreadDeg ?? 0) * Math.PI) / 180 * mdef(state.mech).spreadMult * skillMod(state, 'spreadMult') * (input.aim ? 0.45 : 1);
  // direct fire elevates the muzzle to reach the reticle point's height → rounds land under the crosshair at any pitch.
  // yaw stays the parallax-corrected aim yaw (horizontal already lands on the dot); only pitch comes from the 3D point.
  const muzY = 4.7;
  const horiz = Math.hypot(input.aimX - ox, input.aimZ - oz) || 1;
  const aimPitch = Math.atan2(input.aimY - muzY, horiz);
  const cp = Math.cos(aimPitch), sp = Math.sin(aimPitch);
  for (let i = 0; i < pellets; i++) {
    const a = yaw + (rand(state.rng) - 0.5) * 2 * spread;
    const speed = def.projectileSpeed ?? 200;
    state.projectiles.push({
      id: state.nextId++,
      weapon: slot.id,
      x: ox, y: muzY, z: oz,
      vx: Math.sin(a) * speed * cp,
      vy: sp * speed,
      vz: Math.cos(a) * speed * cp,
      ttl: (def.rangeM ?? 120) / speed,
      damage: def.damage ?? 0,
      fromEnemy: false,
      arm: slotKey,
    });
  }
  if (pellets > 1) {
    // scatter blast also clears attached skitters (they're on your hull)
    for (const e of state.enemies) {
      if (e.attached && !e.dead && rand(state.rng) < 0.7) damageEnemy(state, e, (def.damage ?? 0) * 3, 'body', events, { fromMech: true });
    }
  }
}

/** Tesla coil: zap the nearest vermin, then arc from it to the next-nearest, up to def.chain hops. */
function fireChain(state: GameState, def: WDef, yaw: number, events: SimEvent[]): void {
  const m = state.mech;
  const maxHops = def.chain ?? 3, chainR = def.chainRangeM ?? 12, reach = def.rangeM ?? 40;
  const hit = new Set<number>();
  let cx = m.pos.x + Math.sin(yaw) * 2.5, cz = m.pos.z + Math.cos(yaw) * 2.5;
  for (let i = 0; i < maxHops; i++) {
    let best: EnemyState | null = null;
    let bestD = i === 0 ? reach : chainR;
    for (const e of state.enemies) {
      if (e.dead || hit.has(e.id) || e.burrow === 'under' || e.burrow === 'tremor') continue;
      const d = Math.hypot(e.pos.x - cx, e.pos.z - cz);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (!best) break;
    hit.add(best.id);
    damageEnemy(state, best, def.damage ?? 0, 'body', events, { fromMech: true, hitStopMs: i === 0 ? def.hitStopMs : 0 });
    events.push({ type: 'teslaArc', x0: cx, z0: cz, x1: best.pos.x, z1: best.pos.z });
    cx = best.pos.x; cz = best.pos.z;
  }
}

function launchMissile(state: GameState, slotKey: ArmKey, slot: WeaponSlotState, def: ReturnType<typeof wdef>, events: SimEvent[], targetId: number | null, input: TickInput): void {
  const m = state.mech;
  slot.cooldownT = 1 / def.fireRate;
  slot.mag -= 1;
  slot.lockT = 0;
  const chassis = mdef(m);
  m.heat = Math.min(chassis.heatMax, m.heat + def.heatPerShot * chassis.heatPerShotMult * metaMod(state, 'heatMult', 1) * skillMod(state, 'heatMult') * ((wdef(slot.id!) as { slot?: string }).slot === 'shoulder' ? skillMod(state, 'shoulderHeatMult') : 1));
  const yaw = input.yaw;
  const ox = m.pos.x + Math.sin(yaw) * 1.5, oz = m.pos.z + Math.cos(yaw) * 1.5;
  const y0 = 6.5;
  const sp = def.projectileSpeed!;
  // homing missile: launch level and let the seeker steer it onto the locked target.
  // dumb missile (no lock): launch straight at the 3D reticle point so it lands on the crosshair.
  const homing = targetId !== null;
  const horiz = Math.hypot(input.aimX - ox, input.aimZ - oz) || 1;
  const pitch = homing ? 0 : Math.atan2(input.aimY - y0, horiz);
  const cp = Math.cos(pitch);
  events.push({ type: 'shot', arm: slotKey, weapon: slot.id, x: ox, z: oz, yaw, recoil: def.recoil });
  state.projectiles.push({
    id: state.nextId++, weapon: 'missile_rack', x: ox, y: y0, z: oz,
    vx: Math.sin(yaw) * sp * cp, vy: Math.sin(pitch) * sp, vz: Math.cos(yaw) * sp * cp,
    ttl: 6, damage: def.damage ?? 0, fromEnemy: false, arm: slotKey, targetId,
  });
  slot.lockTarget = null;
}

/** Missile lock-on (§5): hold fire with a target near the reticle for lockS seconds. */
function missileLockSystem(state: GameState, input: TickInput, dt: number, canFight: boolean, events: SimEvent[]): void {
  const slot = state.mech.weapons.S;
  if (slot.id === null) return;
  const def = wdef(slot.id);
  if (def.lockS === undefined) return;
  if (!canFight || !input.fireS || slot.mag <= 0 || slot.reloadT > 0 || slot.cooldownT > 0) {
    slot.lockT = 0;
    slot.lockTarget = null;
    return;
  }
  // best target inside the lock cone
  const cone = ((def.lockConeDeg ?? 18) * Math.PI / 180) / 2;
  let best: number | null = null;
  let bd = 110;
  for (const e of state.enemies) {
    if (e.dead || e.fleeing) continue;
    const dx = e.pos.x - state.mech.pos.x, dz = e.pos.z - state.mech.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > bd) continue;
    if (Math.abs(normAngle(Math.atan2(dx, dz) - input.yaw)) > cone) continue;
    bd = d;
    best = e.id;
  }
  if (best === null) {
    slot.lockT = Math.max(0, slot.lockT - dt * 2);
    if (slot.lockT === 0) slot.lockTarget = null;
    return;
  }
  if (slot.lockTarget !== best) {
    slot.lockTarget = best;
    slot.lockT = 0;
  }
  const before = slot.lockT;
  slot.lockT += dt;
  if (before < def.lockS && slot.lockT >= def.lockS) events.push({ type: 'lockOn', id: best });
}

function fireFlamer(state: GameState, yaw: number, events: SimEvent[]): void {
  const def = wdef('flamer');
  const m = state.mech;
  const perTick = def.dps! / def.fireRate!;
  for (const e of state.enemies) {
    if (e.dead || e.burrow === 'under' || e.burrow === 'tremor') continue;
    const dx = e.pos.x - m.pos.x, dz = e.pos.z - m.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > def.rangeM!) continue;
    const ang = Math.abs(normAngle(Math.atan2(dx, dz) - yaw));
    if (ang > ((def.coneDeg! / 2) * Math.PI) / 180) continue;
    e.burnT = def.burnS!;
    damageEnemy(state, e, perTick, 'body', events, { fromMech: true });
  }
  events.push({ type: 'flame', x: m.pos.x, z: m.pos.z, yaw });
}

function normAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function tickReload(slot: WeaponSlotState, dt: number, events: SimEvent[], key: string): void {
  if (slot.reloadT > 0) {
    slot.reloadT -= dt;
    if (slot.reloadT <= 0) {
      slot.reloadT = 0;
      const def = wdef(slot.id!);
      const take = Math.min(def.mag - slot.mag, slot.reserve);
      slot.mag += take;
      slot.reserve -= take;
      events.push({ type: 'reloadDone', slot: key });
    }
  }
}

function startReload(slot: WeaponSlotState, mult: number, events: SimEvent[], key: string): void {
  if (slot.id === null || slot.reloadT > 0) return;
  const def = wdef(slot.id);
  if (slot.mag >= def.mag || slot.reserve <= 0) return;
  slot.reloadT = def.reloadS / mult;
  events.push({ type: 'reloadStart', slot: key });
}

export function combatSystem(state: GameState, input: TickInput, dt: number, events: SimEvent[]): void {
  const m = state.mech;
  const def = mdef(state.mech);

  // reload timers always tick
  for (const [k, slot] of Object.entries(m.weapons)) tickReload(slot, dt, events, k);
  tickReload(state.pilot.weapon, dt, events, 'P');
  for (const slot of Object.values(m.weapons)) slot.cooldownT = Math.max(0, slot.cooldownT - dt);
  state.pilot.weapon.cooldownT = Math.max(0, state.pilot.weapon.cooldownT - dt);

  const canFight = state.player.mode === 'mech' && !m.destroyed && m.loadout === 'combat' && m.ventT === 0 && m.loadoutSwapT <= 0 && m.staggerT <= 0;

  // minigun spin-up: barrels wind while the trigger is held, wind down otherwise
  for (const [key, slot] of Object.entries(m.weapons) as ['L' | 'R' | 'S', WeaponSlotState][]) {
    if (slot.id === null) continue;
    const wd = wdef(slot.id);
    if (wd.spinupS === undefined) continue;
    const held = canFight && (key === 'L' ? input.fireL : key === 'R' ? input.fireR : input.fireS);
    slot.spinup = held
      ? Math.min(wd.spinupS, slot.spinup + dt)
      : Math.max(0, slot.spinup - dt * 2);
  }
  missileLockSystem(state, input, dt, canFight, events);

  if (canFight) {
    if (input.fireL) tryFire(state, 'L', m.weapons.L, input, events);
    if (input.fireR) tryFire(state, 'R', m.weapons.R, input, events);
    if (input.fireS) tryFire(state, 'S', m.weapons.S, input, events);
    if (input.reload) {
      startReload(m.weapons.L, def.reloadSpeedMult / (metaMod(state, 'reloadMult', 1) * skillMod(state, 'reloadMult')), events, 'L');
      startReload(m.weapons.R, def.reloadSpeedMult / (metaMod(state, 'reloadMult', 1) * skillMod(state, 'reloadMult')), events, 'R');
      startReload(m.weapons.S, def.reloadSpeedMult / (metaMod(state, 'reloadMult', 1) * skillMod(state, 'reloadMult')), events, 'S');
    }
  } else if (state.player.mode === 'foot' && state.pilot.alive) {
    if (input.fireL) tryFirePilot(state, input, events);
    if (input.reload) startReload(state.pilot.weapon, 1, events, 'P');
  }

  // back/utility slot (§5, F key): edge-triggered activation
  const back = m.back;
  back.cooldownT = Math.max(0, back.cooldownT - dt);
  if (back.activeT > 0) {
    back.activeT = Math.max(0, back.activeT - dt);
    if (back.activeT === 0) back.shieldHp = 0;
  }
  if (canFight && input.fireB && !state.backHeld && back.id !== null) {
    const bd = wdef(back.id);
    if (back.id === 'shield_pylon' && back.cooldownT <= 0) {
      back.activeT = bd.activeS ?? 8;
      back.shieldHp = bd.bubbleHp ?? 800;
      back.cooldownT = bd.cooldownS ?? 60;
      events.push({ type: 'shieldUp', hp: back.shieldHp });
    } else if (back.id === 'repair_rig' && back.charges > 0) {
      let worst: MechPartId | null = null;
      let worstFrac = 1;
      for (const [k, p] of Object.entries(m.parts)) {
        if (!p || p.hp <= 0) continue; // destroyed parts are not field-repairable (§4.1)
        const f = p.hp / p.max;
        if (f < worstFrac) { worstFrac = f; worst = k as MechPartId; }
      }
      if (worst !== null && worstFrac < 1) {
        const p = m.parts[worst]!;
        p.hp = Math.min(p.max, p.hp + (bd.repairHp ?? 200));
        back.charges -= 1;
        events.push({ type: 'rigRepair', part: worst, charges: back.charges });
      }
    }
  }
  state.backHeld = input.fireB;

  // overload (§4.2): hold 3 s to confirm, 4 s klaxon, then detonation
  if (state.player.mode === 'mech' && !m.destroyed) {
    if (input.overloadHeld && m.overloadT === 0) {
      state.overloadHoldS += dt;
      if (state.overloadHoldS >= 3) {
        m.overloadT = def.overloadKlaxonS;
        events.push({ type: 'klaxon' });
      }
    } else if (!input.overloadHeld) {
      state.overloadHoldS = 0;
    }
  }
  if (m.overloadT > 0 && !m.destroyed) {
    const before = m.overloadT;
    m.overloadT -= dt;
    if (before > 1 && m.overloadT <= 1 && state.player.mode === 'mech') {
      // auto-eject at detonation-1s with +10% survival
      const survived = rand(state.rng) < def.ejectSurvivalBase + 0.1;
      events.push({ type: 'eject', survived });
      if (survived) {
        state.player.mode = 'foot';
        state.pilot.pos = { x: m.pos.x + 3, z: m.pos.z + 3 };
        state.pilot.hp = def.ejectPilotHp;
      } else {
        state.pilot.alive = false;
        events.push({ type: 'pilotKilled', name: 'pilot' });
      }
    }
    if (m.overloadT <= 0) {
      m.overloadT = 0;
      events.push({ type: 'explosion', x: m.pos.x, z: m.pos.z, r: def.overloadRadiusM });
      for (const e of state.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.pos.x - m.pos.x, e.pos.z - m.pos.z) <= def.overloadRadiusM) {
          damageEnemy(state, e, def.overloadDamage, 'body', events);
        }
      }
      m.destroyed = true;
      state.stats.mechsLost += 1;
      events.push({ type: 'mechDestroyed', x: m.pos.x, z: m.pos.z });
    }
  }

  projectileSystem(state, dt, events);
  droneSystem(state, input, dt, events);
  hazardSystem(state, dt, events);
}

function tryFirePilot(state: GameState, input: TickInput, events: SimEvent[]): void {
  const slot = state.pilot.weapon;
  if (slot.id === null || slot.cooldownT > 0 || slot.reloadT > 0 || slot.mag <= 0) return;
  const def = wdef(slot.id);
  slot.cooldownT = 1 / def.fireRate;
  slot.mag -= 1;
  const p = state.pilot;
  events.push({ type: 'shot', arm: 'P', weapon: slot.id, x: p.pos.x, z: p.pos.z, yaw: input.yaw, recoil: def.recoil, aimDist: input.aimDist, aimX: input.aimX, aimY: input.aimY, aimZ: input.aimZ });
  const spread = ((def.spreadDeg ?? 0) * Math.PI) / 180;
  for (let i = 0; i < (def.pellets ?? 1); i++) {
    const a = input.yaw + (rand(state.rng) - 0.5) * 2 * spread;
    const speed = def.projectileSpeed ?? 140;
    state.projectiles.push({
      id: state.nextId++, weapon: slot.id, x: p.pos.x, y: 1.4, z: p.pos.z,
      vx: Math.sin(a) * speed, vy: 0, vz: Math.cos(a) * speed,
      ttl: (def.rangeM ?? 25) / speed, damage: def.damage ?? 0, fromEnemy: false, arm: null,
    });
  }
}

function projectileSystem(state: GameState, dt: number, events: SimEvent[]): void {
  const survivors: Projectile[] = [];
  for (const pr of state.projectiles) {
    pr.ttl -= dt;
    const steps = 2; // swept substeps vs fast projectiles
    let alive = pr.ttl > 0;
    // missile homing: steer toward the locked target
    if (pr.targetId != null) {
      const t = state.enemies.find((e) => e.id === pr.targetId && !e.dead);
      if (t) {
        const speed = Math.hypot(pr.vx, pr.vz) || 1;
        const dx = t.pos.x - pr.x, dz = t.pos.z - pr.z;
        const want = Math.atan2(dx, dz);
        const cur = Math.atan2(pr.vx, pr.vz);
        let diff = want - cur;
        while (diff > Math.PI) diff -= 2 * Math.PI;
        while (diff < -Math.PI) diff += 2 * Math.PI;
        const turn = Math.max(-3.4 * dt, Math.min(3.4 * dt, diff));
        pr.vx = Math.sin(cur + turn) * speed;
        pr.vz = Math.cos(cur + turn) * speed;
      }
    }
    for (let s = 0; s < steps && alive; s++) {
      pr.x += (pr.vx * dt) / steps;
      pr.z += (pr.vz * dt) / steps;
      if (pr.weapon === 'grenade_pod' || pr.weapon === 'mortar' || pr.weapon === 'spitter_glob') {
        const g = pr.weapon === 'spitter_glob' ? DATA.enemies.spitter.globArcGravity : (wdef(pr.weapon).arcGravity ?? 22);
        pr.vy -= (g * dt) / steps;
        pr.y += (pr.vy * dt) / steps;
        if (pr.y <= 0.2 || hitsStructureWall(state, pr)) { // detonate on ground OR on a building wall
          impactExplosive(state, pr, events);
          alive = false;
          break;
        }
        continue; // arcs detonate on ground or wall contact
      }
      pr.y += (pr.vy * dt) / steps; // direct rounds fly a straight 3D line toward the reticle
      const groundHit = pr.y <= 0.15; // met the ground under the crosshair
      if (pr.fromEnemy) {
        alive = !hitMechOrPilot(state, pr, events);
      } else if (!groundHit) {
        alive = !hitEnemies(state, pr, events) && !hitAllies(state, pr, events) && !hitCattle(state, pr, events) && !hitStructureShot(state, pr, events);
      }
      if (!pr.fromEnemy && (groundHit || !alive) && wdef(pr.weapon).impactAoe) impactExplosive(state, pr, events); // rockets/plasma burst on contact
      if (groundHit) { alive = false; break; }
    }
    if (alive && pr.ttl > 0) survivors.push(pr);
    else if (pr.ttl <= 0 && (pr.weapon === 'grenade_pod' || pr.weapon === 'mortar' || pr.weapon === 'spitter_glob')) impactExplosive(state, pr, events);
  }
  state.projectiles = survivors;
}

function hitEnemies(state: GameState, pr: Projectile, events: SimEvent[]): boolean {
  for (const e of state.enemies) {
    if (e.dead) continue;
    if (e.burrow === 'under' || e.burrow === 'tremor') continue; // untargetable underground (§6)
    const def = DATA.enemies[e.kind as keyof typeof DATA.enemies];
    if (Math.hypot(e.pos.x - pr.x, e.pos.z - pr.z) <= def.radiusM + 0.4) {
      const w = wdef(pr.weapon);
      const part = rollHitPart(state, e, false, pr.weapon === 'scatter_cannon' ? 1.8 : 1);
      const kl = Math.hypot(pr.vx, pr.vz) || 1;
      damageEnemy(state, e, pr.damage, part, events, { fromMech: pr.arm !== null, byPlayer: pr.byAlly !== true, hitStopMs: pr.byAlly === true ? 0 : (w?.hitStopMs ?? 0), kbX: pr.vx / kl, kbZ: pr.vz / kl });
      // knockback pushes light vermin
      if (w && w.knockback > 0) {
        const len = Math.hypot(pr.vx, pr.vz) || 1;
        e.pos.x += (pr.vx / len) * w.knockback * 0.4;
        e.pos.z += (pr.vz / len) * w.knockback * 0.4;
      }
      return true;
    }
  }
  return false;
}

/** Friendly fire: player rounds hit allied mechs too (destroy the whole valley if you want). */
function hitAllies(state: GameState, pr: Projectile, events: SimEvent[]): boolean {
  for (const a of state.allies) {
    if (a.mech.destroyed) continue;
    if (Math.hypot(a.mech.pos.x - pr.x, a.mech.pos.z - pr.z) > 2.4) continue;
    damageAllyPart(state, a, pr.damage, events);
    events.push({ type: 'bulletImpact', x: pr.x, y: pr.y, z: pr.z, surface: 'mech' });
    return true;
  }
  return false;
}

/** Player rounds cut down cattle caught in the line of fire. */
function hitCattle(state: GameState, pr: Projectile, events: SimEvent[]): boolean {
  for (const c of state.cattle) {
    if (c.dead) continue;
    if (Math.hypot(c.pos.x - pr.x, c.pos.z - pr.z) > 1.3) continue;
    c.hp -= pr.damage;
    if (c.hp <= 0) {
      c.dead = true; c.corpseT = 30; c.fleeing = false;
      events.push({ type: 'cattleKilled', id: c.id, x: c.pos.x, z: c.pos.z });
    } else {
      c.fleeing = true;
    }
    return true;
  }
  return false;
}

/** Arcing/direct rounds detonate/chip within this building envelope (shared with the aim raycast). */
function hitsStructureWall(state: GameState, pr: Projectile): boolean {
  for (const s of state.structures) {
    if (s.destroyed) continue;
    if (Math.abs(pr.x - s.x) > s.w / 2 || Math.abs(pr.z - s.z) > s.d / 2) continue;
    if (pr.y <= (STRUCTURE_HEIGHT[s.kind] ?? 8)) return true;
  }
  return false;
}

/** Direct-fire rounds chip buildings they pass through (flat bullets still fly into tall footprints). */
function hitStructureShot(state: GameState, pr: Projectile, events: SimEvent[]): boolean {
  for (const s of state.structures) {
    if (s.destroyed) continue;
    if (Math.abs(pr.x - s.x) > s.w / 2 || Math.abs(pr.z - s.z) > s.d / 2) continue;
    if (pr.y > (STRUCTURE_HEIGHT[s.kind] ?? 8)) continue; // passing over the roof
    damageStructure(state, s, pr.damage, events);
    events.push({ type: 'bulletImpact', x: pr.x, y: pr.y, z: pr.z, surface: 'structure', kind: s.kind, vx: pr.vx, vz: pr.vz, frac: s.hp / s.max });
    return true;
  }
  return false;
}

function hitMechOrPilot(state: GameState, pr: Projectile, events: SimEvent[]): boolean {
  const m = state.mech;
  if (!m.destroyed && Math.hypot(m.pos.x - pr.x, m.pos.z - pr.z) <= mdef(state.mech).radiusM + 0.4) {
    const parts: MechPartId[] = ['cab', 'lArm', 'rArm', 'lLeg', 'rLeg'];
    damageMechPart(state, parts[Math.floor(rand(state.rng) * parts.length)]!, pr.damage, events);
    return true;
  }
  const p = state.pilot;
  if (state.player.mode === 'foot' && p.alive && Math.hypot(p.pos.x - pr.x, p.pos.z - pr.z) <= 0.8) {
    damagePilot(state, pr.damage, events);
    return true;
  }
  return false;
}

export function damagePilot(state: GameState, amount: number, events: SimEvent[]): void {
  const p = state.pilot;
  if (!p.alive) return;
  p.hp -= amount;
  events.push({ type: 'pilotHit', amount });
  if (p.hp <= 0) {
    p.alive = false;
    events.push({ type: 'pilotKilled', name: 'pilot' });
  }
}

/** §13 damage funnel for a single destructible building; collapses into rubble at 0 hp. */
export function damageStructure(state: GameState, s: StructureState, amount: number, events: SimEvent[]): void {
  if (s.destroyed || amount <= 0) return;
  s.hp -= amount;
  events.push({ type: 'structureHit', id: s.id, kind: s.kind, x: s.x, z: s.z, amount });
  if (s.hp <= 0) {
    s.hp = 0;
    s.destroyed = true;
    killStructureCollider(s.x, s.z); // rubble no longer blocks movement
    events.push({ type: 'structureDestroyed', id: s.id, kind: s.kind, x: s.x, z: s.z, w: s.w, d: s.d });
  }
}

/** Distance from a point to a structure's footprint AABB (0 if inside). */
function structDist(s: StructureState, x: number, z: number): number {
  const dx = Math.max(Math.abs(x - s.x) - s.w / 2, 0);
  const dz = Math.max(Math.abs(z - s.z) - s.d / 2, 0);
  return Math.hypot(dx, dz);
}

/** Splash damage to every structure whose footprint falls within an explosion radius. */
export function damageStructuresInRadius(state: GameState, x: number, z: number, r: number, amount: number, events: SimEvent[]): void {
  for (const s of state.structures) {
    if (s.destroyed) continue;
    const d = structDist(s, x, z);
    if (d > r) continue;
    damageStructure(state, s, amount * (1 - d / r), events);
  }
}

function impactExplosive(state: GameState, pr: Projectile, events: SimEvent[]): void {
  scarBuildings(state, pr.x, pr.z); // §13 cosmetic tint (until render crumble replaces it)
  const wd = (DATA.weapons as Record<string, WDef | undefined>)[pr.weapon]; // enemy projectiles (spitter_glob) aren't in the table
  if (pr.weapon === 'grenade_pod' || pr.weapon === 'mortar' || wd?.impactAoe) {
    const def = wdef(pr.weapon);
    events.push({ type: 'explosion', x: pr.x, z: pr.z, r: def.aoeM! });
    damageStructuresInRadius(state, pr.x, pr.z, def.aoeM! * 1.3, def.damage! * 3, events); // buildings are tanky
    for (const e of state.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.pos.x - pr.x, e.pos.z - pr.z);
      if (d <= def.aoeM!) {
        // ordnance on the mound deals 50% to buried burrowers (§6)
        const buried = e.burrow === 'under' || e.burrow === 'tremor';
        const mult = buried ? (DATA.enemies.burrower.buriedDamageMult ?? 0.5) : 1;
        const part = buried ? 'body' : rollHitPart(state, e, false, 1.4);
        const rl = d || 1; // radial shove away from the blast
        damageEnemy(state, e, def.damage! * mult, part, events, { fromMech: true, hitStopMs: buried ? 0 : def.hitStopMs, kbX: (e.pos.x - pr.x) / rl, kbZ: (e.pos.z - pr.z) / rl });
      }
    }
    // friendly fire on own mech
    const m = state.mech;
    if (!m.destroyed && Math.hypot(m.pos.x - pr.x, m.pos.z - pr.z) <= def.aoeM!) {
      damageMechPart(state, 'cab', def.damage! * 0.5, events);
    }
  } else {
    // spitter glob: impact damage if on mech/pilot + acid pool + corrode
    const sp = DATA.enemies.spitter;
    const m = state.mech;
    if (!m.destroyed && Math.hypot(m.pos.x - pr.x, m.pos.z - pr.z) <= 2.5) {
      const parts: MechPartId[] = ['cab', 'lArm', 'rArm', 'lLeg', 'rLeg'];
      const part = parts[Math.floor(rand(state.rng) * parts.length)]!;
      damageMechPart(state, part, sp.attackDamage, events);
      const stacks = m.corrode.filter((c) => c.part === part).length;
      if (stacks < sp.corrodeMaxStacks) {
        m.corrode.push({ part, t: sp.corrodeS });
        events.push({ type: 'corrode', part });
      }
    } else if (state.allies.some((a) => !a.mech.destroyed && Math.hypot(a.mech.pos.x - pr.x, a.mech.pos.z - pr.z) <= 2.5)) {
      const a = state.allies.find((al) => !al.mech.destroyed && Math.hypot(al.mech.pos.x - pr.x, al.mech.pos.z - pr.z) <= 2.5)!;
      damageAllyPart(state, a, sp.attackDamage, events);
    } else if (state.player.mode === 'foot' && state.pilot.alive && Math.hypot(state.pilot.pos.x - pr.x, state.pilot.pos.z - pr.z) <= 2) {
      damagePilot(state, sp.attackDamage, events);
    }
    spawnAcidPool(state, pr.x, pr.z, events);
  }
}

function droneSystem(state: GameState, input: TickInput, dt: number, events: SimEvent[]): void {
  const eco = DATA.economy;
  if (input.callDrone && state.drone === null && state.credits >= eco.ammoDronePrice) {
    state.credits -= eco.ammoDronePrice;
    const m = state.mech;
    state.drone = { arriveT: eco.ammoDroneArrivalS, crateX: m.pos.x + 4, crateZ: m.pos.z + 4, crateT: 0, landed: false };
    events.push({ type: 'droneCalled' });
  }
  const d = state.drone;
  if (d === null) return;
  if (!d.landed) {
    d.arriveT -= dt;
    if (d.arriveT <= 0) {
      d.landed = true;
      d.crateT = eco.ammoDroneCrateDespawnS;
      events.push({ type: 'droneLanded', x: d.crateX, z: d.crateZ });
    }
    return;
  }
  d.crateT -= dt;
  if (d.crateT <= 0) {
    state.drone = null;
    return;
  }
  const user = state.player.mode === 'mech' ? state.mech.pos : state.pilot.pos;
  if (Math.hypot(user.x - d.crateX, user.z - d.crateZ) <= eco.ammoDroneCrateRadiusM) {
    const mult = mdef(state.mech).ammoReserveMult;
    for (const slot of Object.values(state.mech.weapons)) {
      if (slot.id !== null) slot.reserve = Math.round(wdef(slot.id).reserve * mult);
    }
    if (state.pilot.weapon.id !== null) state.pilot.weapon.reserve = wdef(state.pilot.weapon.id).reserve;
    state.drone = null;
    events.push({ type: 'ammoRefill' });
  }
}

function hazardSystem(state: GameState, dt: number, events: SimEvent[]): void {
  const sp = DATA.enemies.spitter;
  // acid pools
  const pools = [];
  for (const pool of state.acidPools) {
    pool.t -= dt;
    if (pool.t > 0) pools.push(pool);
    const m = state.mech;
    if (!m.destroyed && Math.hypot(m.pos.x - pool.x, m.pos.z - pool.z) <= sp.acidPoolRadiusM) {
      const legs = legParts(m);
      for (const leg of legs) if ((m.parts[leg]?.hp ?? 0) > 0) damageMechPart(state, leg, (sp.acidPoolDpsMechLegs * dt) / legs.length, events);
    }
    if (state.player.mode === 'foot' && state.pilot.alive && Math.hypot(state.pilot.pos.x - pool.x, state.pilot.pos.z - pool.z) <= sp.acidPoolRadiusM) {
      damagePilot(state, sp.acidPoolDpsFlesh * dt, events);
    }
    // acid melts crops (§6, criterion 4)
    for (const plot of state.plots) {
      if (plot.plants.length === 0) continue;
      if (pool.x < plot.x - sp.acidPoolRadiusM || pool.x > plot.x + DATA.economy.plotSizeM + sp.acidPoolRadiusM) continue;
      if (pool.z < plot.z - sp.acidPoolRadiusM || pool.z > plot.z + DATA.economy.plotSizeM + sp.acidPoolRadiusM) continue;
      for (const pl of plot.plants) {
        if (!pl.alive) continue;
        if (Math.hypot(plot.x + pl.ox - pool.x, plot.z + pl.oz - pool.z) <= sp.acidPoolRadiusM) {
          pl.hp -= sp.acidPoolDpsFlesh * dt;
          if (pl.hp <= 0) {
            pl.alive = false;
            events.push({ type: 'plantDestroyed', x: plot.x + pl.ox, z: plot.z + pl.oz });
          }
        }
      }
    }
    // cattle standing in acid
    for (const c of state.cattle) {
      if (c.dead) continue;
      if (Math.hypot(c.pos.x - pool.x, c.pos.z - pool.z) <= sp.acidPoolRadiusM) {
        c.hp -= sp.acidPoolDpsFlesh * dt;
        c.fleeing = true;
        if (c.hp <= 0) {
          c.dead = true;
          c.corpseT = 30;
          events.push({ type: 'cattleKilled', id: c.id, x: c.pos.x, z: c.pos.z });
        }
      }
    }
  }
  state.acidPools = pools;

  // corrode stacks
  const m = state.mech;
  if (m.corrode.length > 0 && !m.destroyed) {
    const keep = [];
    for (const c of m.corrode) {
      c.t -= dt;
      damageMechPart(state, c.part as MechPartId, sp.corrodeDps * dt, events);
      if (c.t > 0) keep.push(c);
    }
    m.corrode = keep;
  }

  // burning enemies
  for (const e of state.enemies) {
    if (e.dead || e.burnT <= 0) continue;
    e.burnT -= dt;
    damageEnemy(state, e, (wdef('flamer').burnDps ?? 20) * dt, 'body', events, { fromMech: true });
  }
}

export function mechRepairAll(state: GameState): void {
  const m = state.mech;
  for (const p of Object.values(m.parts)) p.hp = p.max;
  m.corrode = [];
  m.destroyed = false;
}

export function isMechCrippled(state: GameState): boolean {
  return mechCrawling(state);
}
