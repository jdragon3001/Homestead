// Goal-driven Vermin AI (§8.2): utility scorer over goal categories, re-evaluated every
// goalReevalS or on damage. Skitter swarm/lunge/gnaw; Spitter band-keeping artillery.
import { DATA } from '../core/data';
import { rand } from '../core/rng';
import type { GameState, EnemyState, MechPartId } from './state';
import { createEnemy } from './state';
import type { SimEvent } from './events';
import { damageEnemy, damageMechPart, damagePilot } from './combat';
import { damageAllyPart } from './allies';
import { skillMod } from './meta';
import { clampToDome, resolveStatics } from './world';
import { mdef } from './state';

/** Body radius of a melee goal — mechs are wide, so reach is edge-to-edge, not to center. */
function targetBodyR(state: GameState, g: { type: string; targetId: number }): number {
  if (g.type !== 'attackMech') return 0;
  if (g.targetId >= 1000) {
    const a = state.allies.find((al) => al.id === g.targetId);
    return a ? mdef(a.mech).radiusM : 0;
  }
  return mdef(state.mech).radiusM;
}

const W = DATA.world;
const GW = W.goalWeights;

export function spawnEnemy(state: GameState, kind: string, x: number, z: number): EnemyState | null {
  if (state.enemies.filter((e) => !e.dead).length >= DATA.spawn.concurrentCap) return null;
  const def = DATA.enemies[kind as keyof typeof DATA.enemies];
  if (!def) return null;
  const anyDef = def as { plates?: number; plateHp?: number; flying?: boolean; sacHp?: number };
  const e = createEnemy(state.nextId++, kind, x, z, {
    hp: def.hp,
    legs: def.legs,
    legHp: def.legHp,
    ...(anyDef.sacHp !== undefined ? { sacHp: anyDef.sacHp } : {}),
    ...(anyDef.plates !== undefined ? { plates: anyDef.plates, plateHp: anyDef.plateHp } : {}),
    ...(anyDef.flying === true ? { flying: true } : {}),
  });
  state.enemies.push(e);
  return e;
}

interface Target { type: 'cattle' | 'peopleOutside' | 'crops' | 'defenses' | 'bunkerDoor' | 'attackMech'; id: number; x: number; z: number; weightMult?: number }

function categoryWeight(state: GameState, type: Target['type'], isSpitter: boolean, aggro: boolean): number {
  switch (type) {
    case 'cattle': return GW.cattle;
    case 'peopleOutside': return GW.peopleOutside;
    case 'crops': return isSpitter ? GW.cropsSpitter : 2;
    case 'defenses': return GW.defenses;
    case 'bunkerDoor': {
      const anyCattle = state.cattle.some((c) => !c.dead);
      const anyPeople = state.npcs.some((n) => n.alive && !n.inBunker)
        || (state.player.mode === 'foot' && state.pilot.alive); // the on-foot player counts as people outside
      return GW.bunkerDoor * (anyCattle || anyPeople ? 1 : GW.bunkerDoorNoTargetsMult);
    }
    case 'attackMech': return aggro ? GW.aggroBoost : GW.attackMech;
  }
}

function gatherTargets(state: GameState, e: EnemyState): Target[] {
  const out: Target[] = [];
  for (const c of state.cattle) if (!c.dead) out.push({ type: 'cattle', id: c.id, x: c.pos.x, z: c.pos.z });
  for (const n of state.npcs) {
    if (!n.alive || n.inBunker) continue;
    // NPCs are valid targets when vermin are near them (§8.5)
    const d = Math.hypot(n.pos.x - e.pos.x, n.pos.z - e.pos.z);
    if (d < GW.peopleThreatRangeM * state.knobs.aggressionMult * 2.5) out.push({ type: 'peopleOutside', id: n.id, x: n.pos.x, z: n.pos.z });
  }
  if (e.kind === 'spitter') {
    // nearest living plant per plot is representative enough
    for (const plot of state.plots) {
      if (plot.stage === 'empty' || plot.stage === 'harvested') continue;
      const aggroMult = plot.crop ? (DATA.crops[plot.crop as keyof typeof DATA.crops]?.aggroWeightMult ?? 1) : 1;
      let best: { x: number; z: number } | null = null;
      let bestD = Infinity;
      for (const pl of plot.plants) {
        if (!pl.alive) continue;
        const px = plot.x + pl.ox, pz = plot.z + pl.oz;
        const d = Math.hypot(px - e.pos.x, pz - e.pos.z);
        if (d < bestD) { bestD = d; best = { x: px, z: pz }; }
      }
      if (best) out.push({ type: 'crops', id: plot.id, x: best.x, z: best.z, weightMult: aggroMult });
    }
  }
  for (const t of state.turrets) if (!t.destroyed) out.push({ type: 'defenses', id: t.id, x: t.x, z: t.z });
  if (state.bunkerDoorHp > 0) out.push({ type: 'bunkerDoor', id: -2, x: W.playerFarm.bunkerHatch.x, z: W.playerFarm.bunkerHatch.z });
  if (!state.mech.destroyed) out.push({ type: 'attackMech', id: -1, x: state.mech.pos.x, z: state.mech.pos.z });
  for (const a of state.allies) {
    if (a.pilotAlive && !a.mech.destroyed) out.push({ type: 'attackMech', id: a.id, x: a.mech.pos.x, z: a.mech.pos.z });
  }
  if (state.player.mode === 'foot' && state.pilot.alive) out.push({ type: 'peopleOutside', id: -3, x: state.pilot.pos.x, z: state.pilot.pos.z });
  return out;
}

function chooseGoal(state: GameState, e: EnemyState): void {
  const targets = gatherTargets(state, e);
  const isSpitter = e.kind === 'spitter';
  const defensesMult = e.kind === 'bruiser' ? 2 : e.kind === 'broodmother' ? 6 : 1; // §8.2
  const hasAggro = e.goal?.type === 'attackMech' && e.reevalT > 0;
  let best: Target | null = null;
  let bestScore = -Infinity;
  for (const t of targets) {
    let w = categoryWeight(state, t.type, isSpitter, hasAggro && t.type === 'attackMech') * (t.weightMult ?? 1);
    if (t.type === 'defenses') w *= defensesMult;
    if (e.kind === 'shrieker' && (t.type === 'crops' || t.type === 'defenses' || t.type === 'bunkerDoor')) continue; // flyers hunt flesh (§6)
    const d = Math.hypot(t.x - e.pos.x, t.z - e.pos.z);
    const score = w * 100 - d * 2; // category leads; ~50m of distance ≈ one weight point
    if (score > bestScore) { bestScore = score; best = t; }
  }
  if (best) e.goal = { type: best.type, targetId: best.id };
  const def = DATA.enemies[e.kind as keyof typeof DATA.enemies];
  e.reevalT = def.goalReevalS / state.knobs.aggressionMult;
}

function goalPos(state: GameState, e: EnemyState): { x: number; z: number } | null {
  const g = e.goal;
  if (!g) return null;
  switch (g.type) {
    case 'attackMech': {
      if (g.targetId >= 1000) {
        const a = state.allies.find((al) => al.id === g.targetId);
        return a && !a.mech.destroyed ? a.mech.pos : null;
      }
      return state.mech.destroyed ? null : state.mech.pos;
    }
    case 'bunkerDoor': return W.playerFarm.bunkerHatch;
    case 'cattle': {
      const c = state.cattle.find((c) => c.id === g.targetId);
      return c && !c.dead ? c.pos : null;
    }
    case 'peopleOutside': {
      if (g.targetId === -3) return state.player.mode === 'foot' && state.pilot.alive ? state.pilot.pos : null;
      const n = state.npcs.find((n) => n.id === g.targetId);
      return n && n.alive && !n.inBunker ? n.pos : null;
    }
    case 'defenses': {
      const t = state.turrets.find((t) => t.id === g.targetId);
      return t && !t.destroyed ? { x: t.x, z: t.z } : null;
    }
    case 'crops': {
      const plot = state.plots.find((p) => p.id === g.targetId);
      if (!plot) return null;
      let best: { x: number; z: number } | null = null;
      let bestD = Infinity;
      for (const pl of plot.plants) {
        if (!pl.alive) continue;
        const px = plot.x + pl.ox, pz = plot.z + pl.oz;
        const d = Math.hypot(px - e.pos.x, pz - e.pos.z);
        if (d < bestD) { bestD = d; best = { x: px, z: pz }; }
      }
      return best;
    }
  }
}

function attackTarget(state: GameState, e: EnemyState, dist: number, events: SimEvent[]): void {
  const def = DATA.enemies[e.kind as keyof typeof DATA.enemies];
  const g = e.goal!;
  if (e.attackCd > 0) return;

  if (e.kind === 'spitter') {
    const sp = DATA.enemies.spitter;
    if (dist > sp.preferredRangeMaxM + 5) return;
    if (g.type !== 'crops' && dist < sp.preferredRangeMinM - 5) return; // crops can't chase you off
    const pos = goalPos(state, e);
    if (!pos) return;
    e.attackCd = sp.attackRateS;
    const t = Math.max(0.4, dist / sp.globSpeed);
    state.projectiles.push({
      id: state.nextId++,
      weapon: 'spitter_glob',
      x: e.pos.x, y: 1.2, z: e.pos.z,
      vx: (pos.x - e.pos.x) / t,
      vy: 0.5 * sp.globArcGravity * t,
      vz: (pos.z - e.pos.z) / t,
      ttl: t + 0.05,
      damage: sp.attackDamage,
      fromEnemy: true,
      arm: null,
    });
    events.push({ type: 'spit', id: e.id, x: e.pos.x, z: e.pos.z });
    return;
  }

  // flying shriekers grab flesh (m3Behavior); vs mechs they talon-swoop (§6 harass)
  if (e.kind === 'shrieker' && e.flying && g.type !== 'attackMech') return;

  // melee (skitter bite / bruiser slam / burrower claw / big-one stomp)
  const meleeDef = def as typeof DATA.enemies.skitter & { structureDamageMult?: number; stompAoeM?: number };
  if ((meleeDef.attackRangeM ?? 0) <= 0 || dist > (meleeDef.attackRangeM ?? 1.6) * 1.4 + targetBodyR(state, g)) return;
  if (e.kind === 'burrower' && e.burrow !== 'surfaced') return;
  const sk = { ...DATA.enemies.skitter, attackDamage: meleeDef.attackDamage, attackRateS: meleeDef.attackRateS, attackDamageVsMechPart: e.kind === 'skitter' ? DATA.enemies.skitter.attackDamageVsMechPart : meleeDef.attackDamage };
  e.attackCd = sk.attackRateS;
  events.push({ type: 'enemyAttack', id: e.id, kind: e.kind });
  // big one stomp: AoE around the foot (§6)
  if (e.kind === 'big_one') {
    const bo = DATA.enemies.big_one;
    events.push({ type: 'stomp', id: e.id, x: e.pos.x, z: e.pos.z, r: bo.stompAoeM });
    const m = state.mech;
    if (!m.destroyed && Math.hypot(m.pos.x - e.pos.x, m.pos.z - e.pos.z) <= bo.stompAoeM + 2) {
      const parts = Object.keys(m.parts) as MechPartId[];
      damageMechPart(state, parts[Math.floor(rand(state.rng) * parts.length)]!, bo.attackDamage, events);
    }
    for (const a of state.allies) {
      if (!a.mech.destroyed && Math.hypot(a.mech.pos.x - e.pos.x, a.mech.pos.z - e.pos.z) <= bo.stompAoeM + 2) {
        damageAllyPart(state, a, bo.attackDamage, events);
      }
    }
    return;
  }
  switch (g.type) {
    case 'attackMech': {
      if (g.targetId >= 1000) {
        const a = state.allies.find((al) => al.id === g.targetId);
        if (a) damageAllyPart(state, a, sk.attackDamageVsMechPart, events);
        break;
      }
      const parts: MechPartId[] = ['lLeg', 'rLeg', 'lArm', 'rArm', 'cab'];
      damageMechPart(state, parts[Math.floor(rand(state.rng) * parts.length)]!, sk.attackDamageVsMechPart, events);
      break;
    }
    case 'peopleOutside': {
      if (g.targetId === -3) damagePilot(state, sk.attackDamage, events);
      else {
        const n = state.npcs.find((n) => n.id === g.targetId);
        if (n && n.alive) {
          n.hp -= sk.attackDamage;
          if (n.hp <= 0) {
            n.alive = false;
            state.stats.peopleLost.push(n.name);
            events.push({ type: 'npcKilled', name: n.name, role: n.role });
          }
        }
      }
      break;
    }
    case 'cattle': {
      const c = state.cattle.find((c) => c.id === g.targetId);
      if (c && !c.dead) {
        c.hp -= sk.attackDamage;
        c.fleeing = true;
        events.push({ type: 'cattleHit', id: c.id });
        if (c.hp <= 0) {
          c.dead = true;
          c.corpseT = 30;
          events.push({ type: 'cattleKilled', id: c.id, x: c.pos.x, z: c.pos.z });
        }
      }
      break;
    }
    case 'defenses': {
      const t = state.turrets.find((t) => t.id === g.targetId);
      if (t && !t.destroyed) {
        t.hp -= sk.attackDamage * (meleeDef.structureDamageMult ?? 1); // bruisers smash turrets ×3 (§6)
        events.push({ type: 'turretHit', id: t.id });
        if (t.hp <= 0) {
          t.destroyed = true;
          events.push({ type: 'turretDestroyed', id: t.id, x: t.x, z: t.z });
        }
      }
      break;
    }
    case 'bunkerDoor': {
      state.bunkerDoorHp = Math.max(0, state.bunkerDoorHp - sk.attackDamage);
      events.push({ type: 'bunkerDoorHit', hp: state.bunkerDoorHp });
      break;
    }
    case 'crops': {
      const plot = state.plots.find((p) => p.id === g.targetId);
      if (plot) {
        let nearest = null, nd = Infinity;
        for (const pl of plot.plants) {
          if (!pl.alive) continue;
          const d = Math.hypot(plot.x + pl.ox - e.pos.x, plot.z + pl.oz - e.pos.z);
          if (d < nd) { nd = d; nearest = pl; }
        }
        if (nearest && nd < 2) {
          nearest.hp -= sk.attackDamage;
          if (nearest.hp <= 0) { nearest.alive = false; events.push({ type: 'plantDestroyed', x: plot.x + nearest.ox, z: plot.z + nearest.oz }); }
        }
      }
      break;
    }
  }
}

/** M3 per-kind behaviors (§6). Returns true when the behavior owns this tick. */
function m3Behavior(state: GameState, e: EnemyState, defIn: (typeof DATA.enemies)[keyof typeof DATA.enemies], dt: number, events: SimEvent[]): boolean {
  const def = defIn as EnemyDefAny;
  // --- charge (bruiser + big one)
  if (e.chargeT > 0 && e.chargeDir) {
    e.chargeT -= dt;
    e.pos.x += e.chargeDir.x * (def.chargeSpeed ?? 8) * dt;
    e.pos.z += e.chargeDir.z * (def.chargeSpeed ?? 8) * dt;
    clampToDome(e.pos);
    e.yaw = Math.atan2(e.chargeDir.x, e.chargeDir.z);
    // contact resolution
    const hitR = def.radiusM + 2.2;
    const m = state.mech;
    if (!m.destroyed && Math.hypot(m.pos.x - e.pos.x, m.pos.z - e.pos.z) < hitR) {
      endCharge(state, e, def, events);
      if (e.kind === 'big_one' && !m.braced) {
        // grab-and-throw (§6): braced mechs hold the line (§5.6).
        // Impulse (bleeds off in ~0.4s, total ≈ tossM) — the hull is hurled, not teleported.
        const bo = DATA.enemies.big_one;
        const a = rand(state.rng) * Math.PI * 2;
        m.push = { x: Math.sin(a) * bo.grabThrowTossM * 6, z: Math.cos(a) * bo.grabThrowTossM * 6 };
        m.staggerT = Math.max(m.staggerT, 0.6);
        damageMechPart(state, 'cab', bo.grabThrowDamage, events);
        events.push({ type: 'grabThrow', x: m.pos.x, z: m.pos.z });
      } else if (e.kind === 'big_one' && m.braced) {
        events.push({ type: 'braceHeld', x: m.pos.x, z: m.pos.z });
      } else {
        const parts = Object.keys(m.parts) as MechPartId[];
        damageMechPart(state, parts[Math.floor(rand(state.rng) * parts.length)]!, def.chargeSlamDamage ?? 250, events);
        if (!m.braced) {
          m.staggerT = (def.staggerS ?? 0.8) * skillMod(state, 'staggerMult');
          events.push({ type: 'stagger', ms: (def.staggerS ?? 0.8) * 1000 });
        }
      }
      return true;
    }
    for (const a of state.allies) {
      if (!a.mech.destroyed && Math.hypot(a.mech.pos.x - e.pos.x, a.mech.pos.z - e.pos.z) < hitR) {
        endCharge(state, e, def, events);
        damageAllyPart(state, a, def.chargeSlamDamage ?? def.grabThrowDamage ?? 250, events);
        return true;
      }
    }
    if (e.chargeT <= 0) endCharge(state, e, def, events);
    return true;
  }

  // start a charge?
  if ((e.kind === 'bruiser' || e.kind === 'big_one') && e.chargeCd <= 0 && !e.crawling) {
    if (e.kind === 'big_one' && e.legHp.some((h) => h <= 0)) {
      // no charge on a wrecked leg (§6)
    } else {
      const pos = goalPos(state, e);
      if (pos && (e.goal?.type === 'attackMech' || e.goal?.type === 'defenses' || e.goal?.type === 'bunkerDoor')) {
        const d = Math.hypot(pos.x - e.pos.x, pos.z - e.pos.z);
        if (d > (def.chargeRangeMinM ?? 9) && d < (def.chargeRangeMaxM ?? 34)) {
          e.chargeT = d / (def.chargeSpeed ?? 8) + 0.4;
          e.chargeCd = def.chargeCdS ?? 8;
          e.chargeDir = { x: (pos.x - e.pos.x) / d, z: (pos.z - e.pos.z) / d };
          events.push({ type: 'chargeStart', id: e.id, kind: e.kind });
          return true;
        }
      }
    }
  }

  // big one: periodic roar (mouth exposed, minor scream)
  if (e.kind === 'big_one' && e.roarCd <= 0) {
    e.roarCd = DATA.enemies.big_one.roarCdS;
    e.mouthT = DATA.enemies.big_one.mouthExposedS;
    events.push({ type: 'roar', id: e.id, x: e.pos.x, z: e.pos.z });
  }

  // --- burrower state machine
  if (e.kind === 'burrower') {
    const bu = DATA.enemies.burrower;
    if (e.burrow === 'under') {
      const pos = goalPos(state, e);
      if (!pos) return true;
      const dx = pos.x - e.pos.x, dz = pos.z - e.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 6) {
        e.pos.x += (dx / d) * bu.undergroundSpeed * dt;
        e.pos.z += (dz / d) * bu.undergroundSpeed * dt;
        clampToDome(e.pos);
      } else {
        e.burrow = 'tremor';
        e.burrowT = bu.tremorS;
        events.push({ type: 'tremor', id: e.id, x: e.pos.x, z: e.pos.z });
      }
      return true;
    }
    if (e.burrow === 'tremor') {
      e.burrowT -= dt;
      if (e.burrowT <= 0) {
        e.burrow = 'surfaced';
        e.burrowT = 0;
        events.push({ type: 'emerge', id: e.id, x: e.pos.x, z: e.pos.z });
        // emergence knockback (§6)
        const m = state.mech;
        if (!m.destroyed && Math.hypot(m.pos.x - e.pos.x, m.pos.z - e.pos.z) < bu.emergeKnockbackM + def.radiusM) {
          const a = Math.atan2(m.pos.x - e.pos.x, m.pos.z - e.pos.z);
          m.push = { x: (m.push?.x ?? 0) + Math.sin(a) * 18, z: (m.push?.z ?? 0) + Math.cos(a) * 18 }; // ≈3m shove
        }
      }
      return true; // untargetable + immobile during the telegraph
    }
    // surfaced: normal behavior below, but track re-burrow timer
    e.burrowT += dt;
    const pos = goalPos(state, e);
    const far = pos ? Math.hypot(pos.x - e.pos.x, pos.z - e.pos.z) > 24 : false;
    if (e.burrowT > bu.surfacedMinS && far && !e.crawling) {
      e.burrow = 'under';
      e.burrowT = 0;
      events.push({ type: 'reburrow', id: e.id, x: e.pos.x, z: e.pos.z });
      return true;
    }
  }

  // --- shrieker: scream + dive-grab
  if (e.kind === 'shrieker' && e.flying) {
    const sh = DATA.enemies.shrieker;
    if (e.screamCd <= 0) {
      e.screamCd = sh.screamCdS;
      for (const other of state.enemies) {
        if (other.dead || other.id === e.id) continue;
        if (Math.hypot(other.pos.x - e.pos.x, other.pos.z - e.pos.z) <= sh.screamRadiusM) other.buffT = sh.screamS;
      }
      events.push({ type: 'scream', id: e.id, x: e.pos.x, z: e.pos.z });
    }
    // carrying a victim: 3s window to shoot the shrieker down (§6)
    if (e.carryId !== -1) {
      e.carryT -= dt;
      e.pos.x += Math.sin(e.yaw) * 6 * dt;
      e.pos.z += Math.cos(e.yaw) * 6 * dt;
      if (e.carryT <= 0) {
        killCarried(state, e, events);
        e.carryId = -1;
      }
      return true;
    }
    // dive-grab: cattle or outdoor people only (§6)
    const g = e.goal;
    if (g && (g.type === 'cattle' || g.type === 'peopleOutside')) {
      const pos = goalPos(state, e);
      if (pos) {
        const d = Math.hypot(pos.x - e.pos.x, pos.z - e.pos.z);
        if (d < 2.2 && e.attackCd <= 0) {
          e.carryId = g.targetId;
          e.carryT = sh.grabWindowS;
          e.attackCd = sh.attackRateS;
          events.push({ type: 'grabbed', id: e.id, targetId: g.targetId });
          return true;
        }
      }
    }
  }

  // --- broodmother: squat at the densest defended spot and pump out skitters
  if (e.kind === 'broodmother') {
    const bm = DATA.enemies.broodmother;
    e.spawnCd -= dt;
    if (e.sacHp > 0 && e.spawnCd <= 0) {
      const mine = state.enemies.filter((x) => !x.dead && x.kind === 'skitter' && x.spawnedCount === e.id).length;
      if (mine < bm.spawnMaxAlive) {
        e.spawnCd = bm.spawnEveryS;
        const a = rand(state.rng) * Math.PI * 2;
        const kid = spawnEnemy(state, 'skitter', e.pos.x + Math.sin(a) * 3, e.pos.z + Math.cos(a) * 3);
        if (kid) {
          kid.spawnedCount = e.id; // brood tag (§6 max-alive bookkeeping)
          events.push({ type: 'broodSpawn', id: e.id });
        }
      }
    }
  }

  return false;
}

function endCharge(state: GameState, e: EnemyState, def: EnemyDefAny, events: SimEvent[]): void {
  e.chargeT = 0;
  e.chargeDir = null;
  if (e.kind === 'big_one') {
    e.mouthT = DATA.enemies.big_one.mouthExposedS; // mouth exposed after any charge (§6)
    events.push({ type: 'mouthExposed', id: e.id });
  }
  void state;
  void def;
}

function killCarried(state: GameState, e: EnemyState, events: SimEvent[]): void {
  const g = e.goal;
  if (!g) return;
  if (g.type === 'cattle') {
    const c = state.cattle.find((c) => c.id === e.carryId);
    if (c && !c.dead) {
      c.dead = true;
      c.corpseT = 0; // carried off — no corpse to feed on
      events.push({ type: 'cattleKilled', id: c.id, carried: true });
    }
  } else if (g.type === 'peopleOutside') {
    if (e.carryId === -3) {
      damagePilot(state, 999, events);
    } else {
      const n = state.npcs.find((n) => n.id === e.carryId);
      if (n && n.alive) {
        n.alive = false;
        state.stats.peopleLost.push(n.name);
        events.push({ type: 'npcKilled', name: n.name, carried: true });
      }
    }
  }
}

type EnemyDefAny = (typeof DATA.enemies)['skitter'] & Partial<{
  chargeSpeed: number; chargeRangeMinM: number; chargeRangeMaxM: number; chargeCdS: number;
  chargeSlamDamage: number; staggerS: number; grabThrowDamage: number; structureDamageMult: number;
}>;

export function enemySystem(state: GameState, dt: number, events: SimEvent[]): void {
  const keep: EnemyState[] = [];
  for (const e of state.enemies) {
    if (e.dead) {
      e.corpseT -= dt;
      if (e.corpseT > 0) keep.push(e);
      else events.push({ type: 'corpseGone', id: e.id });
      continue;
    }
    keep.push(e);
    if (e.fleeing) continue; // dawn cleanup drives fleeing movement
    const def = DATA.enemies[e.kind as keyof typeof DATA.enemies];
    e.attackCd = Math.max(0, e.attackCd - dt);
    e.chargeCd = Math.max(0, e.chargeCd - dt);
    e.mouthT = Math.max(0, e.mouthT - dt);
    e.roarCd = Math.max(0, e.roarCd - dt);
    e.buffT = Math.max(0, e.buffT - dt);
    e.screamCd = Math.max(0, e.screamCd - dt);
    e.reevalT -= dt;
    if (e.reevalT <= 0 || e.goal === null) chooseGoal(state, e);

    if (m3Behavior(state, e, def, dt, events)) continue; // charge/burrow/carry own the tick

    // gnaw-attach behavior (skitter)
    if (e.attached) {
      const m = state.mech;
      if (m.destroyed || state.player.mode === 'foot') { e.attached = false; e.attachedPart = null; }
      else {
        e.pos.x = m.pos.x + Math.sin(e.id) * 1.5;
        e.pos.z = m.pos.z + Math.cos(e.id) * 1.5;
        const part = (e.attachedPart ?? 'cab') as MechPartId;
        damageMechPart(state, part, DATA.enemies.skitter.gnawDps * dt, events);
        // overdrive shake-off (§6: shake off via melee or ally fire; M1 counter = scatter/flamer blast or sprint)
        if (m.overdriving && rand(state.rng) < 0.35 * dt) {
          e.attached = false;
          e.attachedPart = null;
          events.push({ type: 'gnawShaken', id: e.id });
        }
        continue;
      }
    }

    const pos = goalPos(state, e);
    if (!pos) { chooseGoal(state, e); continue; }
    const dx = pos.x - e.pos.x, dz = pos.z - e.pos.z;
    const dist = Math.hypot(dx, dz);

    // desired stop distance
    let stopAt = 1.2;
    if (e.kind === 'spitter') {
      const sp = DATA.enemies.spitter;
      stopAt = (sp.preferredRangeMinM + sp.preferredRangeMaxM) / 2; // artillery keeps its band for every target
    }

    let speed = e.crawling ? def.crawlSpeed : def.speed;
    if (e.kind === 'skitter' && !e.crawling && dist < DATA.enemies.skitter.lungeRangeM && dist > stopAt) speed *= 1.6; // lunge burst
    if (e.buffT > 0) speed *= DATA.enemies.shrieker.screamSpeedMult; // scream buff (§6)
    if (e.kind === 'big_one') {
      const bo = DATA.enemies.big_one;
      const legsGone = e.legHp.filter((h) => h <= 0).length;
      if (legsGone >= 1) speed *= bo.legLossSpeedMult; // one leg → half speed, no charge
    }

    // inertia: velocity ramps toward the desired heading — vermin arc into turns
    // instead of pivoting on a dime; big bodies ramp slower (they read heavier)
    e.vel ??= { x: 0, z: 0 };
    let dvx = 0, dvz = 0;
    if (dist > stopAt + 0.3) {
      dvx = (dx / dist) * speed;
      dvz = (dz / dist) * speed;
    } else if (e.kind === 'spitter' && e.goal!.type !== 'crops' && dist < DATA.enemies.spitter.preferredRangeMinM - 6 && !e.crawling) {
      dvx = -(dx / dist) * speed * 0.7;
      dvz = -(dz / dist) * speed * 0.7;
    }
    const accelK = Math.min(1, dt * (def.radiusM > 2 ? 3 : 8));
    e.vel.x += (dvx - e.vel.x) * accelK;
    e.vel.z += (dvz - e.vel.z) * accelK;
    const spd = Math.hypot(e.vel.x, e.vel.z);
    if (spd > 0.05) {
      e.pos.x += e.vel.x * dt;
      e.pos.z += e.vel.z * dt;
      clampToDome(e.pos);
      resolveStatics(e.pos, def.radiusM);
    }
    // facing slews toward actual travel (or the target when parked) — no snap turns
    const wantYaw = spd > 0.4 ? Math.atan2(e.vel.x, e.vel.z) : Math.atan2(dx, dz);
    let dyaw = wantYaw - e.yaw;
    while (dyaw > Math.PI) dyaw -= 2 * Math.PI;
    while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
    const turnRate = (def.radiusM > 2 ? 2.4 : 8) * dt;
    e.yaw += Math.max(-turnRate, Math.min(turnRate, dyaw));

    // skitter gnaw attach chance when hugging the mech
    if (e.kind === 'skitter' && !e.attached && !e.dead && e.goal!.type === 'attackMech' && !state.mech.destroyed && state.player.mode === 'mech') {
      const dm = Math.hypot(state.mech.pos.x - e.pos.x, state.mech.pos.z - e.pos.z);
      if (dm < DATA.enemies.skitter.gnawAttachRangeM + mdef(state.mech).radiusM && rand(state.rng) < 0.6 * dt) {
        e.attached = true;
        const parts: MechPartId[] = ['lLeg', 'rLeg', 'lArm', 'rArm'];
        e.attachedPart = parts[Math.floor(rand(state.rng) * parts.length)]!;
        events.push({ type: 'gnawAttach', id: e.id, part: e.attachedPart });
      }
    }

    attackTarget(state, e, dist, events);
  }
  state.enemies = keep;

  // cattle: flee + corpse feeding
  for (const c of state.cattle) {
    if (c.dead) {
      c.corpseT -= dt;
      continue;
    }
    if (c.fleeing) {
      const barn = W.playerFarm.barn;
      const dx = barn.x - c.pos.x, dz = barn.z - c.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 6) {
        c.pos.x += (dx / d) * DATA.economy.cattleFleeSpeed * dt;
        c.pos.z += (dz / d) * DATA.economy.cattleFleeSpeed * dt;
      } else c.fleeing = false;
    }
  }
}
