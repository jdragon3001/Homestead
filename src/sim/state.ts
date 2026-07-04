// All run state. Plain JSON-serializable data only (PRD §1.4): no classes, Maps, or object refs.
import type { RngState } from '../core/rng';

export interface Knobs {
  startingCredits: number;
  breachBudgetMult: number; // 0.75 / 1 / 1.25
  aggressionMult: number;   // reserved for M1 knob UI; ±20% goal re-eval & aggro ranges
}

export type Phase = 'day' | 'night';

export interface TimeState {
  phase: Phase;
  dayOfWeek: number;   // 1..7
  week: number;        // 1..
  nightIndex: number;  // N of the current/most recent night; 0 before first night
  nightsSurvived: number; // dawns reached — the score
  tInPhaseS: number;
  duskPlanRolled: boolean;
}

export interface BreachPlan {
  nodeId: string;
  openAtS: number; // offset from night start (±jitter)
}

export interface NightPlan {
  night: number;
  budget: number;
  breaches: BreachPlan[];
  composition: Record<string, number>;
}

export interface GameState {
  version: number;
  seed: string;
  tick: number;
  rng: RngState;
  knobs: Knobs;
  time: TimeState;
  credits: number;
  xpBank: number; // meta XP awarded + banked (spend UI stubbed, §16.2)
  nightPlan: NightPlan | null;
  alarm: boolean;
  gameOver: boolean;
}

export function createRun(seed: string, knobs: Knobs, rng: RngState, startCredits: number): GameState {
  return {
    version: 1,
    seed,
    tick: 0,
    rng,
    knobs,
    time: {
      phase: 'day',
      dayOfWeek: 1,
      week: 1,
      nightIndex: 0,
      nightsSurvived: 0,
      tInPhaseS: 0,
      duskPlanRolled: false,
    },
    credits: startCredits,
    xpBank: 0,
    nightPlan: null,
    alarm: false,
    gameOver: false,
  };
}
