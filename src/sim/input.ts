// Serializable per-tick input commands (PRD §1.4). Never mutate state from UI directly.
export interface TickInput {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  yaw: number;   // aim yaw radians
  pitch: number; // aim pitch radians
  fireL: boolean;
  fireR: boolean;
  fireS: boolean;
  fireB: boolean; // back/utility slot (F / pad Y)
  aim: boolean;
  sprint: boolean;
  reload: boolean;
  reloadAll: boolean;
  interact: boolean;
  dismount: boolean;
  alarm: boolean;
  callDrone: boolean;
  overloadHeld: boolean;
  vent: boolean;
  aimDist: number; // meters from shooter to the reticle ground point (mortar arcs)
  aimX: number; aimY: number; aimZ: number; // 3D world point under the reticle (direct-fire rounds aim here)
  commands: SimCommand[]; // discrete UI/debug commands, applied this tick
}

export type SimCommand =
  | { c: 'debugSpawn'; enemy: string; count: number; x: number; z: number }
  | { c: 'debugCredits'; amount: number }
  | { c: 'debugTimeSkip'; seconds: number }
  | { c: 'debugWreck' }
  | { c: 'debugBoom' }
  | { c: 'setKnobs'; startingCredits?: number }
  // Later phases extend this union (buy/sell/plant/place — all serializable).
  | { c: string; [k: string]: unknown };

export function emptyInput(): TickInput {
  return {
    moveX: 0, moveZ: 0, yaw: 0, pitch: 0,
    fireL: false, fireR: false, fireS: false, fireB: false,
    aim: false, sprint: false, reload: false, reloadAll: false,
    interact: false, dismount: false, alarm: false, callDrone: false,
    overloadHeld: false, vent: false, aimDist: 40, aimX: 0, aimY: 1.2, aimZ: 40, commands: [],
  };
}
