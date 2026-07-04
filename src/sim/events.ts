// Transient per-tick outputs for render/audio/UI. Derived from state changes; not saved.
export type SimEvent =
  | { type: 'dusk'; night: number }
  | { type: 'nightStart'; night: number }
  | { type: 'dawn'; nightsSurvived: number }
  | { type: 'newDay'; week: number; dayOfWeek: number }
  | { type: 'newWeek'; week: number }
  | { type: 'log'; msg: string }
  | { type: string; [k: string]: unknown };
