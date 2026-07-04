import { describe, it, expect } from 'vitest';
import { newRun, simulate } from '../src/sim/sim';
import { emptyInput, type TickInput } from '../src/sim/input';
import { hashState } from '../src/core/hash';
import { seedRng, rand } from '../src/core/rng';

function scriptedInput(tick: number): TickInput {
  // Deterministic pseudo-inputs derived from tick number (not RNG) — serializable commands.
  const i = emptyInput();
  i.moveX = Math.sin(tick * 0.01);
  i.moveZ = Math.cos(tick * 0.013);
  i.fireL = tick % 7 === 0;
  i.sprint = tick % 100 < 30;
  if (tick === 5000) i.commands.push({ c: 'debugCredits', amount: 100 });
  return i;
}

describe('determinism (criterion: same seed+inputs = same state hash)', () => {
  it('rng stream is reproducible', () => {
    const a = seedRng('greenreach');
    const b = seedRng('greenreach');
    for (let i = 0; i < 1000; i++) expect(rand(a)).toBe(rand(b));
    expect(seedRng('other')[0]).not.toBe(seedRng('greenreach')[0]);
  });

  it('10k ticks with identical scripted inputs produce identical hashes', () => {
    const runA = newRun('seed-alpha');
    const runB = newRun('seed-alpha');
    for (let t = 0; t < 10_000; t++) {
      simulate(runA, scriptedInput(t));
      simulate(runB, scriptedInput(t));
    }
    expect(hashState(runA)).toBe(hashState(runB));
    expect(runA.tick).toBe(10_000);
  });

  it('different seeds diverge', () => {
    const runA = newRun('seed-alpha');
    const runB = newRun('seed-beta');
    // advance past dusk so the seeded night-plan roll differs
    for (let t = 0; t < 60 * 60 * 10.5; t++) {
      simulate(runA, emptyInput());
      simulate(runB, emptyInput());
    }
    expect(hashState(runA)).not.toBe(hashState(runB));
  });
});
