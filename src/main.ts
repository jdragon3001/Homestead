import { newRun, simulate } from './sim/sim';
import { FixedLoop } from './core/loop';
import { IdbKV, SaveManager } from './core/save';
import { GameRenderer } from './render/renderer';
import { InputManager } from './ui/input';
import { Hud } from './ui/hud';
import { DebugConsole } from './ui/debug';
import { ContextMenu } from './ui/contextMenu';
import { maybeRunAutotest } from './autotest';

function boot(): void {
  if (maybeRunAutotest()) return;

  const app = document.getElementById('app')!;
  const params = new URLSearchParams(location.search);
  // Seed generation is outside the sim: Math.random is fine HERE only.
  const seed = params.get('seed') ?? `run-${Math.floor(Math.random() * 1e9).toString(36)}`;

  let state = newRun(seed);
  const saves = new SaveManager(new IdbKV());
  const gfx = new GameRenderer(app);
  const input = new InputManager(gfx.renderer.domElement);
  const hud = new Hud(app);

  let sprinting = false;
  let aiming = false;
  let hitStopUntil = 0;
  let forced: { input: Partial<import('./sim/input').TickInput>; ticks: number } | null = null;

  const loopHooks = {
    tick() {
      if (performance.now() < hitStopUntil) return; // hit-stop: sim freezes, render breathes
      if (input.consumeShoulderSwap()) gfx.rig.shoulderRight = !gfx.rig.shoulderRight;
      const i = input.sample();
      i.yaw = input.yaw;
      if (forced && forced.ticks > 0) {
        Object.assign(i, forced.input);
        forced.ticks -= 1;
        if (forced.ticks <= 0) forced = null;
      }
      sprinting = i.sprint;
      aiming = i.aim;
      const events = simulate(state, i);
      gfx.handleEvents(events, state);
      for (const e of events) {
        switch (e.type) {
          case 'dusk':
            hud.say('Dusk. Vermin gathering at the perimeter.');
            void saves.saveDusk(state);
            break;
          case 'nightStart':
            hud.say(`Night ${(e as { night: number }).night}. Hold the line.`);
            break;
          case 'dawn':
            hud.say('Dawn. Made it.');
            void saves.saveDawn(state);
            break;
          case 'log':
            console.log((e as { msg: string }).msg);
            break;
          case 'dismount':
            hud.say('On foot. Watch yourself.');
            break;
          case 'mount':
            hud.say('Mounted up.');
            break;
          case 'hitStop':
            hitStopUntil = performance.now() + (e as unknown as { ms: number }).ms;
            break;
          case 'droneLanded':
            hud.say('Ammo drop. Grab it.');
            break;
          case 'ammoRefill':
            hud.say('Reserves topped off.');
            break;
          case 'eject':
            hud.say((e as unknown as { survived: boolean }).survived ? 'Ejected. Still breathing.' : 'Ejection failed.');
            break;
          case 'klaxon':
            hud.say('REACTOR OVERLOAD ARMED', 4);
            break;
          case 'gnawAttach':
            hud.say('One’s on the hull — sprint or blast it off.', 2.5);
            break;
        }
      }
    },
    render(_alphaS: number) {
      gfx.render(state, sprinting, aiming);
      hud.sync(state, 1 / 60);
      debug.frame();
    },
  };
  const loop = new FixedLoop(loopHooks);

  // rig follows input yaw/pitch
  const rigSync = () => {
    gfx.rig.yaw = input.yaw;
    gfx.rig.pitch = input.pitch;
    requestAnimationFrame(rigSync);
  };
  rigSync();

  const debug = new DebugConsole(app, input, loop, () => state);
  const menu = new ContextMenu(app, input, () => state);
  setInterval(() => menu.refresh(), 1000);

  // resume support (P7 wires the menu; ?resume=1 for now)
  if (params.get('resume') === '1') {
    void saves.loadResume().then((s) => {
      if (s) {
        state = s;
        hud.say('Resumed from dusk.');
      }
    });
  }

  loop.start();
  // debug/playtest handle (read-only by convention; sim writes only via inputs)
  (window as unknown as Record<string, unknown>)['__homestead'] = {
    get state() { return state; },
    input,
    loop,
    /** Synchronous sim stepping for automated playtests (rAF is dead in hidden tabs). */
    step(nTicks: number) {
      for (let i = 0; i < nTicks; i++) {
        hitStopUntil = 0; // real-time hit-stop would freeze synchronous stepping
        loopHooks.tick();
      }
      loopHooks.render(0);
    },
    /** Force partial input for the next N ticks (playtest driving). */
    force(partial: Partial<import('./sim/input').TickInput>, ticks: number) {
      forced = { input: partial, ticks };
    },
  };
  console.log(`HOMESTEAD dev build — seed "${seed}". F8 = debug console.`);
}

boot();
