import { describe, it, expect } from 'vitest';
import { newRun, simulate } from '../src/sim/sim';
import { emptyInput } from '../src/sim/input';
import { DATA } from '../src/core/data';
import { isOnRoad } from '../src/sim/world';

const fwd = () => { const i = emptyInput(); i.moveZ = 1; return i; };

describe('Workhorse locomotion + heat + dismount', () => {
  it('walks at data-driven speed', () => {
    const s = newRun('mech-walk');
    for (let t = 0; t < 60; t++) simulate(s, fwd()); // spin up past the accel ramp
    const z0 = s.mech.pos.z;
    for (let t = 0; t < 60; t++) simulate(s, fwd());
    const dist = Math.abs(s.mech.pos.z - z0);
    // barn spawn is off-road
    expect(isOnRoad(s.mech.pos.x, s.mech.pos.z)).toBe(false);
    expect(dist).toBeCloseTo(DATA.mechs.workhorse.walkSpeed, 1);
  });

  it('overdrive is faster and builds heat to forced vent', () => {
    const s = newRun('mech-od');
    const z0 = s.mech.pos.z;
    let ventForced = false;
    for (let t = 0; t < 60 * 20; t++) {
      const i = fwd();
      i.sprint = true;
      for (const e of simulate(s, i)) if (e.type === 'vent' && e['forced'] === true) ventForced = true;
    }
    expect(ventForced).toBe(true);
    expect(Math.abs(s.mech.pos.z - z0)).toBeGreaterThan(DATA.mechs.workhorse.walkSpeed * 20); // net faster than walking
  });

  it('dismount after 0.5s hold, walk away on foot, mount back', () => {
    const s = newRun('mech-dismount');
    for (let t = 0; t < 40; t++) {
      const i = emptyInput();
      i.dismount = true;
      simulate(s, i);
    }
    expect(s.player.mode).toBe('foot');
    const p0 = { ...s.pilot.pos };
    // walk AWAY from the mech (bodies collide now — walking into the hull pins you against it)
    for (let t = 0; t < 60; t++) { const i = emptyInput(); i.moveZ = -1; simulate(s, i); }
    expect(Math.hypot(s.pilot.pos.x - p0.x, s.pilot.pos.z - p0.z)).toBeCloseTo(DATA.economy.pilotWalkSpeed, 1);
    expect(s.mech.pos).not.toEqual(s.pilot.pos);
    // walk back and mount
    for (let t = 0; t < 60 * 5 && s.player.mode === 'foot'; t++) {
      const i = emptyInput();
      const dx = s.mech.pos.x - s.pilot.pos.x, dz = s.mech.pos.z - s.pilot.pos.z;
      i.moveX = dx; i.moveZ = dz; // yaw 0 → world-aligned
      i.interact = Math.hypot(dx, dz) < 4;
      simulate(s, i);
    }
    expect(s.player.mode).toBe('mech');
  });

  it('strafe D moves screen-right (right = forward × up)', () => {
    const s = newRun('mech-strafe');
    // facing -Z (yaw π): screen-right is +X
    for (let t = 0; t < 60; t++) { const i = emptyInput(); i.moveX = 1; i.yaw = Math.PI; simulate(s, i); } // spin up
    const x0 = s.mech.pos.x;
    for (let t = 0; t < 60; t++) {
      const i = emptyInput();
      i.moveX = 1;
      i.yaw = Math.PI;
      simulate(s, i);
    }
    expect(s.mech.pos.x - x0).toBeCloseTo(DATA.mechs.workhorse.walkSpeed, 1);
    // facing +Z (yaw 0): screen-right is -X
    const s2 = newRun('mech-strafe-2');
    for (let t = 0; t < 60; t++) { const i = emptyInput(); i.moveX = 1; simulate(s2, i); } // spin up
    const x1 = s2.mech.pos.x;
    for (let t = 0; t < 60; t++) {
      const i = emptyInput();
      i.moveX = 1;
      simulate(s2, i);
    }
    expect(s2.mech.pos.x - x1).toBeCloseTo(-DATA.mechs.workhorse.walkSpeed, 1);
  });

  it('buildings are solid: mech cannot pass through the barn', () => {
    const s = newRun('mech-collide');
    s.mech.pos = { x: -10, z: 330 }; // east of the player barn (box x −48.5..−31.5)
    for (let t = 0; t < 60 * 5; t++) {
      const i = emptyInput();
      i.moveX = 1; // yaw 0 → world −X, straight at the wall
      simulate(s, i);
    }
    expect(s.mech.pos.x).toBeGreaterThan(-31.5); // stopped at wall + radius
  });

  it('road gives +15% speed', () => {
    const s = newRun('mech-road');
    s.mech.pos = { x: 0, z: 100 }; // on the depot→player-farm road (x=0 line)
    expect(isOnRoad(0, 100)).toBe(true);
    for (let t = 0; t < 60; t++) simulate(s, fwd()); // spin up past the accel ramp
    const z0 = s.mech.pos.z;
    for (let t = 0; t < 60; t++) simulate(s, fwd());
    expect(Math.abs(s.mech.pos.z - z0)).toBeCloseTo(DATA.mechs.workhorse.walkSpeed * DATA.mechs.workhorse.roadSpeedMult, 1);
  });

  it('cannot leave the dome', () => {
    const s = newRun('mech-dome');
    s.mech.pos = { x: 0, z: -DATA.world.domeRadiusM + 5 };
    for (let t = 0; t < 60 * 10; t++) { const i = emptyInput(); i.moveZ = -1; simulate(s, i); }
    expect(Math.hypot(s.mech.pos.x, s.mech.pos.z)).toBeLessThanOrEqual(DATA.world.domeRadiusM);
  });
});
