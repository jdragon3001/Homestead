import { newRun, simulate } from './sim/sim';
import type { GameState } from './sim/state';
import { FixedLoop } from './core/loop';
import { IdbKV, SaveManager } from './core/save';
import { GameRenderer } from './render/renderer';
import { InputManager } from './ui/input';
import { Hud } from './ui/hud';
import { DebugConsole } from './ui/debug';
import { ContextMenu } from './ui/contextMenu';
import { showRunSetup, showResults, type RunConfig, type ResultsPayload } from './ui/menus';
import { AudioMan } from './ui/audio';
import { loadSettings, showSettingsPanel } from './ui/settings';
import { Minimap } from './ui/minimap';
import { CommandWheel } from './ui/commandWheel';
import { Suite } from './ui/suite';
import { PauseMenu } from './ui/pauseMenu';
import { Tutorial } from './ui/tutorial';
import { MapOverlay } from './ui/tacmap';
import { maybeRunAutotest } from './autotest';
import { loadVoxels } from './render/voxel';

async function boot(): Promise<void> {
  if (maybeRunAutotest()) return;
  // Preload the voxel model bundle before any view builds, so entities render as
  // our authored voxel art from the first frame (procedural fallback if it fails).
  await loadVoxels().catch((e: unknown) => console.warn('voxels.json load failed, procedural fallback', e));
  const app = document.getElementById('app')!;
  const params = new URLSearchParams(location.search);
  const profile = localStorage.getItem('homestead-profile') ?? 'p1';
  const saves = new SaveManager(new IdbKV(), profile);

  const directSeed = params.get('seed');
  if (directSeed) {
    // playtest fast path: skip the menu
    startGame(app, saves, {
      seed: directSeed,
      pilotName: 'Wes',
      spouseName: 'Rosa',
      startingCredits: 800,
      breachBudgetMult: 1,
      aggressionMult: 1,
      resume: params.get('resume') === '1',
    }, { xpBank: 0, unlocked: [] });
    return;
  }
  void Promise.all([saves.loadResume(), saves.loadMeta()]).then(([s, meta]) => {
    showRunSetup(
      app,
      s !== undefined,
      meta,
      () => { void saves.saveMeta(meta.xpBank, meta.unlocked); }, // spend persists immediately
      (p) => { localStorage.setItem('homestead-profile', p); location.reload(); },
      profile,
      (cfg) => startGame(app, saves, cfg, meta),
    );
  });
}

function startGame(app: HTMLElement, saves: SaveManager, cfg: RunConfig, meta: { xpBank: number; unlocked: string[] }): void {
  let state: GameState = newRun(cfg.seed, {
    startingCredits: cfg.startingCredits,
    breachBudgetMult: cfg.breachBudgetMult,
    aggressionMult: cfg.aggressionMult,
    metaUnlocked: meta.unlocked,
  });
  state.xpBank = meta.xpBank; // account-level XP rides along and banks at dawn/game-over (§12.1)

  const gfx = new GameRenderer(app);
  const input = new InputManager(gfx.renderer.domElement);
  const hud = new Hud(app);
  const minimap = new Minimap(app);
  const audio = new AudioMan();
  const settings = loadSettings();
  const applySettings = () => {
    gfx.fx.goreScale = settings.gore;
    gfx.gibs.goreScale = settings.gore;
    gfx.rig.shakeScale = settings.shake;
    input.sensitivity = settings.sensitivity;
    input.invertY = settings.invertY;
    input.binds = settings.binds;
    gfx.rig.baseFov = settings.fov;
    audio.setVolume(settings.volume);
    audio.setMusicVolume(settings.musicVol);
    audio.setSfxVolume(settings.sfxVol);
    audio.voiceOn = settings.voice;
  };
  applySettings();
  const settingsPanel = showSettingsPanel(app, settings, applySettings);
  if (!cfg.resume && state.time.nightsSurvived === 0) {
    setTimeout(() => {
      hud.radioSay(`${cfg.spouseName}: Fields won't plant themselves, hon. B by the field. Freighter's here — sell and order before dusk.`, 10);
    }, 3000);
  }
  document.addEventListener('click', (e) => {
    if (e.target instanceof HTMLButtonElement) audio.uiClick();
  }, true);
  window.addEventListener('pointerdown', () => audio.ensure(), { once: true });
  window.addEventListener('keydown', () => audio.ensure(), { once: true });
  input.queueCommand({ c: 'setNames', pilot: cfg.pilotName, spouse: cfg.spouseName });

  let sprinting = false;
  const flashBlack = () => {
    const f = document.createElement('div');
    f.style.cssText = 'position:absolute;inset:0;background:#000;opacity:1;transition:opacity 1.6s;z-index:40;pointer-events:none;';
    app.appendChild(f);
    requestAnimationFrame(() => { f.style.opacity = '0'; setTimeout(() => f.remove(), 1700); });
  };
  let aiming = false;
  let hitStopUntil = 0;
  let suiteTickSkip = 0;
  let paused = false;
  const pauseMenu = new PauseMenu(app, () => state, {
    onSettings: () => { if (!settingsPanel.isOpen()) settingsPanel.toggle(); },
    onHelp: () => hud.toggleHint(),
    onGuide: () => tutorial.start(),
  });
  const tacmap = new MapOverlay(app, () => state);
  const tutorial = new Tutorial(app);
  if (!cfg.resume && !Tutorial.seen()) setTimeout(() => tutorial.start(), 900);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP') {
      if (state.time.phase !== 'day') { hud.say('No pausing at night. Hold the line.', 2.5); return; }
      paused = !paused;
      hud.say(paused ? 'PAUSED (day only) — P to resume' : 'Resumed.', paused ? 3600 : 2);
    }
    if (e.code === 'KeyH' && !e.repeat) hud.toggleHint();
    if (e.code === 'KeyM' && !e.repeat) tacmap.toggle();
  });
  const otherUiOpen = () => suite.open || menu.visible || wheel.visible || settingsPanel.isOpen() || tacmap.open || tutorial.open;
  // every overlay that should own the cursor + freeze game input (barn, tutorial, pause, admin, results…)
  function menusOpen(): boolean {
    return otherUiOpen() || pauseMenu.open || (debug?.visible ?? false) || over || state.gameOver;
  }
  // capture phase → runs before suite/menu/settings bubble handlers flip their state
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || over) return;
    if (otherUiOpen()) return; // that panel closes itself
    pauseMenu.toggle();
  }, true);
  // browser swallows Esc while pointer-locked: an unexpected unlock IS the pause request.
  // Only a LOSS of a lock we actually held counts — a failed/denied lock request also fires
  // pointerlockchange with no element, and auto-pausing on that soft-locks the game.
  let hadLock = false;
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) { hadLock = true; return; }
    if (!hadLock) return;
    hadLock = false;
    setTimeout(() => {
      if (!over && !otherUiOpen() && !pauseMenu.open && !state.gameOver && !(debug?.visible)) pauseMenu.toggle(true);
    }, 30); // let intentional unlocks (B menu, Tab wheel, suite) set their flags first
  });
  let over = false;
  let forced: { input: Partial<import('./sim/input').TickInput>; ticks: number } | null = null;

  const loopHooks = {
    tick() {
      if (over) return;
      if (performance.now() < hitStopUntil) return; // hit-stop: sim freezes, render breathes
      pauseMenu.sync();
      tacmap.sync();
      if (tutorial.open && state.time.phase === 'day') return; // guide freezes the day
      if (pauseMenu.freezes()) return; // ESC menu freezes the day; night keeps running (§2.3)
      if (paused && state.time.phase === 'day') return; // §2.3 day pause (P)
      if (paused) paused = false; // night broke the pause
      if (suite.open && state.time.phase === 'night') {
        // §9.3: suite runs the world at 0.2× — sim 1 of every 5 ticks
        suiteTickSkip = (suiteTickSkip + 1) % 5;
        if (suiteTickSkip !== 0) { suite.sync(); return; }
      }
      if (suite.open) suite.sync();
      if (input.consumeShoulderSwap()) gfx.rig.shoulderRight = !gfx.rig.shoulderRight;
      const i = input.sample();
      if (!gfx.rig.cinematic) {
        // feed the camera THIS tick's fresh yaw/pitch BEFORE computing aim (no 1-tick lag)
        gfx.rig.yaw = i.yaw;
        gfx.rig.pitch = i.pitch;
      }
      i.yaw = gfx.rig.aimYawFor(state); // parallax-corrected: shots land under the reticle
      i.aimDist = gfx.rig.lastAimDist;
      i.aimX = gfx.rig.lastAim.x; i.aimY = gfx.rig.lastAim.y; i.aimZ = gfx.rig.lastAim.z;
      if (forced && forced.ticks > 0) {
        Object.assign(i, forced.input);
        forced.ticks -= 1;
        if (forced.ticks <= 0) forced = null;
      }
      sprinting = i.sprint;
      aiming = i.aim;
      const events = simulate(state, i);
      gfx.handleEvents(events, state);
      for (const e of events) audio.handle(e);
      for (const e of events) {
        const ev = e as Record<string, unknown> & { type: string };
        switch (e.type) {
          case 'dusk':
            hud.say('Dusk. Vermin gathering at the perimeter.');
            void saves.saveDusk(state);
            break;
          case 'nightStart':
            hud.say(`Night ${ev['night']}. Hold the line.`);
            break;
          case 'dawn':
            hud.say('Dawn. Made it.');
            void saves.saveDawn(state);
            void saves.saveMeta(state.xpBank);
            break;
          case 'radio':
            hud.radioSay(ev['text'] as string);
            break;
          case 'log':
            console.log(ev['msg']);
            break;
          case 'dismount':
            gfx.rig.mountBeat();
            hud.say('On foot. Watch yourself.');
            break;
          case 'mount':
            gfx.rig.mountBeat();
            hud.say('Mounted up.');
            break;
          case 'hitStop':
            hitStopUntil = performance.now() + (ev['ms'] as number);
            break;
          case 'ichor':
            if (ev['byPlayer'] === true) hud.hitMark(false);
            break;
          case 'enemyKilled':
            if (ev['byPlayer'] === true) hud.hitMark(true);
            break;
          case 'droneLanded':
            hud.say('Ammo drop. Grab it.');
            break;
          case 'ammoRefill':
            hud.say('Reserves topped off.');
            break;
          case 'eject':
            hud.say(ev['survived'] ? 'Ejected. Still breathing.' : 'Ejection failed.');
            break;
          case 'klaxon':
            hud.say('REACTOR OVERLOAD ARMED', 4);
            break;
          case 'gnawAttach':
            hud.say('One’s on the hull — sprint or blast it off.', 2.5);
            break;
          case 'alarmOn':
            hud.say('ALARM. Family heading below.');
            break;
          case 'npcKilled':
            hud.say(`${ev['name']} was killed.`, 6);
            break;
          case 'forecast': {
            const nodes = (ev['nodes'] as string[]).join(', ');
            suite.forecastText = `NEXT NIGHT FORECAST\nnodes: ${nodes}\nsignatures: ${(ev['kinds'] as string[]).join(', ')}${ev['bigOne'] ? '\n⚠ MASSIVE SIGNATURE' : ''}`;
            hud.radioSay(`Forecast in — breach nodes: ${nodes}`);
            break;
          }
          case 'massiveSignature':
            hud.say('⚠ MASSIVE SIGNATURE ON THE NEXT-NIGHT SCAN.', 8);
            break;
          case 'siloDeploy':
            hud.say(`SILO DEPLOYING — ${ev['seconds']}s to impact. CLEAR THE AREA.`, 6);
            break;
          case 'siloImpact':
            hud.say('Silo shell down.', 3);
            break;
          case 'repairDroneCalled':
            hud.say(`Repair drone inbound, ${ev['seconds']}s.`, 4);
            break;
          case 'repairDroneDone':
            hud.say('Drone patched the worst of it.', 4);
            break;
          case 'kidDroneUp':
            hud.radioSay(`${state.npcs.find((n) => n.role === 'kid' && n.alive)?.name ?? 'The kid'}: Drone's up! I got your back.`);
            break;
          case 'kidDroneDown':
            hud.say('Kid drone down.', 3);
            break;
          case 'tremor':
            hud.say('Ground\'s shaking — something under the soil.', 3);
            break;
          case 'roar':
            hud.say('THE BIG ONE ROARS.', 3);
            break;
          case 'bigOne':
            hud.say('MASSIVE CONTACT AT THE PERIMETER.', 6);
            break;
          case 'allyRadio':
            hud.radioSay(`${ev['name']}: ${ev['text']}`);
            break;
          case 'hotSwap':
            hud.say(`Linked into ${ev['name']}'s ${String(ev['chassis']).toUpperCase()}.`, 4);
            flashBlack();
            break;
          case 'mechClaimed':
            hud.say(ev['replaced'] ? `Claimed ${ev['name']}'s ${ev['chassis']} — it's yours now.` : `${ev['name']}'s ${ev['chassis']} added to the barn pool.`, 5);
            break;
          case 'allyFamilySheltered':
            hud.say(`The ${String(ev['name']).split(' ')[1]} family is sheltering in your bunker now.`, 6);
            break;
          case 'braced':
            hud.say('BRACED. Nothing moves you.', 2.5);
            break;
          case 'unbraced':
            hud.say('Brace released.', 2);
            break;
          case 'lockOn':
            hud.say('LOCK', 1);
            break;
          case 'takeoverIncoming':
            hud.say('…radio static…', 5);
            break;
          case 'takeover':
            if (ev['suiteOnly']) suite.toggle(true);
            hud.say(`You are ${ev['name']} now. On foot. Bunker suite access only.`, 7);
            break;
          case 'freighterLanded':
            hud.say('Freighter is down at the depot (until dusk).');
            break;
          case 'weakened':
            hud.say(`Food came up short. The compound is WEAKENED ×${ev['stacks']}.`, 6);
            break;
          case 'cmdFail':
            hud.say(String(ev['why']), 2.5);
            break;
          case 'gameOver':
            if (!over) {
              over = true;
              void saves.saveMeta(state.xpBank);
              void saves.clearLive(); // dead run: don't offer it as a resume
              // death-cam beat: slow orbit before the results land
              gfx.rig.cinematic = true;
              const payload = e as unknown as ResultsPayload;
              setTimeout(() => {
                gfx.rig.cinematic = false;
                showResults(app, payload, () => location.reload());
              }, 2800);
            }
            break;
        }
      }
    },
    render(_alphaS: number) {
      // any open overlay owns the mouse: free the cursor so its buttons are clickable
      if (menusOpen() && document.pointerLockElement) document.exitPointerLock();
      gfx.render(state, sprinting, aiming);
      hud.setPointerLocked(input.pointerLocked);
      hud.sync(state, 1 / 60);
      minimap.sync(state);
      audio.syncAmbient(state, gfx.rig.yaw, gfx.walkPhase, 1 / 60);
      debug?.frame();
    },
  };
  const loop = new FixedLoop(loopHooks);

  let menuRef: { visible: boolean } | null = null; // assigned once the B menu exists (rigSync starts earlier)
  // rig follows input yaw/pitch (unless the death-cam owns the camera)
  const rigSync = () => {
    if (!gfx.rig.cinematic) {
      {
        const p = state.player.mode === 'mech' ? state.mech.pos : state.pilot.pos;
        gfx.setArmoryShowroom(menuRef?.visible ?? false, p.x, p.z);
      }
      gfx.rig.yaw = input.yaw;
      gfx.rig.pitch = input.pitch;
    }
    requestAnimationFrame(rigSync);
  };
  rigSync();

  // admin console (F8): dev builds always; production needs ?admin=1
  const adminOn = new URLSearchParams(location.search).get('admin') === '1' || import.meta.env.DEV;
  const debug = adminOn ? new DebugConsole(app, input, loop, () => state) : null;
  const menu = new ContextMenu(app, input, () => state);
  menuRef = menu;
  menu.suiteOpen = () => suite.toggle(true);
  setInterval(() => menu.refresh(), 1000);
  const suite = new Suite(app, input, () => state);
  const wheel = new CommandWheel(app, input, () => state, () => {
    const m = state.player.mode === 'mech' ? state.mech.pos : state.pilot.pos;
    const d = gfx.rig.lastAimDist;
    const yaw = gfx.rig.aimYawFor(state);
    return { x: m.x + Math.sin(yaw) * d, z: m.z + Math.cos(yaw) * d };
  });
  input.uiCapture = menusOpen; // menus own the cursor + suppress fire/movement while open

  // continuous autosave: exact snapshot every few seconds + on tab hide/close, so quitting
  // mid-day or mid-night resumes right where you stopped. gated until any resume load lands
  // (so we don't clobber the live slot with the fresh newRun) and off once the run is over.
  let resumeReady = !cfg.resume;
  const autosave = () => { if (resumeReady && !over && !state.gameOver) void saves.saveLive(state); };
  setInterval(autosave, 5000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') autosave(); });
  window.addEventListener('pagehide', autosave);

  if (cfg.resume) {
    void saves.loadResume().then((s) => {
      if (s) {
        state = s;
        hud.say('Resumed right where you left off.');
      }
      resumeReady = true;
    });
  }

  loop.start();
  (window as unknown as Record<string, unknown>)['__homestead'] = {
    get state() { return state; },
    input,
    loop,
    gfx,
    step(nTicks: number) {
      for (let i = 0; i < nTicks; i++) {
        hitStopUntil = 0;
        loopHooks.tick();
      }
      loopHooks.render(0);
    },
    force(partial: Partial<import('./sim/input').TickInput>, ticks: number) {
      forced = { input: partial, ticks };
    },
  };
  console.log(`HOMESTEAD dev build — seed "${cfg.seed}". F8 debug · B context menu · V V alarm.`);
}

boot();
