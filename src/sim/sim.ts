// Deterministic fixed-tick simulation core (PRD §1.2).
// simulate() is the ONLY writer of GameState. Rendering reads state; never writes it.
// No Math.random() anywhere under src/sim — state.rng only.
import { DATA } from '../core/data';
import { seedRng } from '../core/rng';
import type { GameState, Knobs } from './state';
import { createRun } from './state';
import type { TickInput } from './input';
import type { SimEvent } from './events';
import { timeSystem } from './time';
import { mechSystem } from './mech';

export const TICK_DT = 1 / DATA.time.tickHz;

export function newRun(seed: string, knobs?: Partial<Knobs>): GameState {
  const k: Knobs = {
    startingCredits: knobs?.startingCredits ?? DATA.economy.defaultStartingCredits,
    breachBudgetMult: knobs?.breachBudgetMult ?? 1,
    aggressionMult: knobs?.aggressionMult ?? 1,
  };
  return createRun(seed, k, seedRng(seed), k.startingCredits);
}

export function simulate(state: GameState, input: TickInput): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.gameOver) return events;

  applyCommands(state, input, events);
  timeSystem(state, TICK_DT, events);
  mechSystem(state, input, TICK_DT, events);

  state.tick += 1;
  return events;
}

function applyCommands(state: GameState, input: TickInput, events: SimEvent[]): void {
  for (const cmd of input.commands) {
    switch (cmd.c) {
      case 'debugCredits':
        state.credits += (cmd as { amount: number }).amount;
        events.push({ type: 'log', msg: `[debug] credits ${state.credits}` });
        break;
      case 'debugTimeSkip': {
        // Advance time by whole ticks so determinism holds (a skip is just fast-forward).
        const seconds = (cmd as { seconds: number }).seconds;
        const ticks = Math.round(seconds / TICK_DT);
        for (let i = 0; i < ticks; i++) timeSystem(state, TICK_DT, events);
        break;
      }
      default:
        break; // later phases handle more commands
    }
  }
}
