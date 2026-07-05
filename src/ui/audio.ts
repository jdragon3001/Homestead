// Web Audio (§15): all-procedural. Positional SFX (pan+distance), layered music keyed
// to phase + spawn-director surge state, Big One theme, radio-filtered TTS VO barks.
import { DATA } from '../core/data';
import type { SimEvent } from '../sim/events';
import type { GameState } from '../sim/state';
import { nightLengthS } from '../sim/time';

const SCALE = [0, 3, 5, 7, 10]; // minor pentatonic — reads "dusty rural" over a drone
const BASE = 220;

export class AudioMan {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  musicVol = 1;
  sfxVol = 1;
  private ambient: OscillatorNode | null = null;
  private ambientGain: GainNode | null = null;
  private duskDrones: OscillatorNode[] = [];
  private duskGain: GainNode | null = null;
  volume = 0.5;
  voiceOn = true;
  private listener = { x: 0, z: 0, yaw: 0 };
  // music scheduler
  private nextNoteT = 0;
  private step = 0;
  private musicSeed = 1;
  // footsteps + ambient life
  private lastFootSin = 0;
  private mooT = 12;
  private doorThumpT = 0;
  private windGain: GainNode | null = null;
  private windLfoPhase = 0;

  /** Must be called from a user gesture. */
  ensure(): void {
    if (this.ctx) return;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.5 * this.musicVol;
      this.musicBus.connect(this.master);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxVol;
      this.sfxBus.connect(this.master);
      // wind-bed drone
      this.ambient = this.ctx.createOscillator();
      this.ambient.type = 'sine';
      this.ambient.frequency.value = 55;
      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.02;
      this.ambient.connect(this.ambientGain).connect(this.master);
      this.ambient.start();
      // dusk drones: two detuned saws + a fifth through a dark lowpass (§15)
      this.duskGain = this.ctx.createGain();
      this.duskGain.gain.value = 0;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 240;
      this.duskGain.connect(lp).connect(this.musicBus);
      for (const f of [55, 55.7, 82.4]) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.connect(this.duskGain);
        o.start();
        this.duskDrones.push(o);
      }
      // wind bed: looped filtered noise with a slow gust LFO (gain driven in syncAmbient)
      const wlen = this.ctx.sampleRate * 2;
      const wbuf = this.ctx.createBuffer(1, wlen, this.ctx.sampleRate);
      const wd = wbuf.getChannelData(0);
      for (let i = 0; i < wlen; i++) wd[i] = Math.random() * 2 - 1;
      const wsrc = this.ctx.createBufferSource();
      wsrc.buffer = wbuf;
      wsrc.loop = true;
      const wf = this.ctx.createBiquadFilter();
      wf.type = 'bandpass';
      wf.frequency.value = 420;
      wf.Q.value = 0.6;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.008;
      wsrc.connect(wf).connect(this.windGain).connect(this.master);
      wsrc.start();
      this.nextNoteT = this.ctx.currentTime + 0.1;
    } catch {
      this.ctx = null;
    }
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  setMusicVolume(v: number): void {
    this.musicVol = v;
    if (this.musicBus) this.musicBus.gain.value = 0.5 * v;
  }

  setSfxVolume(v: number): void {
    this.sfxVol = v;
    if (this.sfxBus) this.sfxBus.gain.value = v;
  }

  /** Pan + attenuate by world position when the event carries one. */
  private spatial(x?: number, z?: number): { pan: number; att: number } {
    if (x === undefined || z === undefined) return { pan: 0, att: 1 };
    const dx = x - this.listener.x, dz = z - this.listener.z;
    const d = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz) - this.listener.yaw;
    return { pan: Math.max(-1, Math.min(1, Math.sin(bearing) * 0.8)), att: 1 / (1 + d / 35) };
  }

  private out(gainVal: number, x?: number, z?: number): GainNode | null {
    if (!this.ctx || !this.sfxBus) return null;
    const { pan, att } = this.spatial(x, z);
    const g = this.ctx.createGain();
    g.gain.value = gainVal * att;
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p).connect(this.sfxBus);
    return g;
  }

  private blip(freq: number, durS: number, type: OscillatorType = 'square', gain = 0.12, slideTo?: number, x?: number, z?: number): void {
    if (!this.ctx) return;
    const sink = this.out(gain, x, z);
    if (!sink) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + durS);
    sink.gain.setValueAtTime(sink.gain.value, t);
    sink.gain.exponentialRampToValueAtTime(0.0001, t + durS);
    o.connect(sink);
    o.start(t);
    o.stop(t + durS + 0.02);
  }

  private noise(durS: number, gain = 0.15, lowpass = 1200, x?: number, z?: number): void {
    if (!this.ctx) return;
    const sink = this.out(gain, x, z);
    if (!sink) return;
    const t = this.ctx.currentTime;
    const buf = this.ctx.createBuffer(1, Math.max(1, Math.floor(this.ctx.sampleRate * durS)), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lowpass;
    src.connect(f).connect(sink);
    src.start(t);
  }

  /** Radio VO bark (§15 placeholder TTS tier). */
  private say(text: string): void {
    if (!this.voiceOn) return;
    try {
      const u = new SpeechSynthesisUtterance(text.replace(/^📻\s*/, ''));
      u.rate = 1.05;
      u.pitch = 0.75;
      u.volume = Math.min(1, this.volume * 0.9);
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch { /* no TTS on this platform */ }
  }

  uiClick(): void {
    this.blip(1500, 0.03, 'square', 0.05);
    this.blip(900, 0.05, 'square', 0.03);
  }

  private thump(freq: number, gain: number): void {
    this.blip(freq, 0.16, 'sine', gain, freq * 0.5);
    this.noise(0.05, gain * 0.5, 300);
  }

  handle(e: SimEvent): void {
    if (!this.ctx) return;
    const ev = e as Record<string, unknown> & { type: string };
    const x = ev['x'] as number | undefined, z = ev['z'] as number | undefined;
    switch (e.type) {
      case 'shot': {
        const w = ev['weapon'];
        if (w === 'autocannon') this.noise(0.06, 0.08, 2400);
        else if (w === 'scatter_cannon' || w === 'pilot_shotgun') this.noise(0.16, 0.2, 1400);
        else if (w === 'grenade_pod') this.blip(160, 0.12, 'triangle', 0.12, 60);
        else if (w === 'flamer') this.noise(0.1, 0.05, 700);
        else if (w === 'minigun') this.noise(0.04, 0.06, 3000);
        else if (w === 'missile_rack') this.noise(0.3, 0.1, 900);
        else if (w === 'mortar') this.blip(90, 0.25, 'triangle', 0.14, 40);
        else if (w === 'railgun') { this.blip(2400, 0.18, 'sawtooth', 0.12, 200); this.noise(0.2, 0.14, 4000); }
        else if (w === 'ripper_saw') this.noise(0.12, 0.08, 1800);
        break;
      }
      case 'enemyKilled': this.blip(340, 0.09, 'square', 0.07, 120, x, z); break;
      case 'explosion': this.noise(0.5, 0.3, 500, x, z); break;
      case 'siloImpact': this.noise(1.2, 0.5, 300, x, z); this.blip(60, 0.9, 'sine', 0.3, 25, x, z); break;
      case 'siloDeploy': this.blip(300, 0.6, 'square', 0.1, 500); break;
      case 'sacDetonate': this.noise(0.3, 0.2, 900, x, z); this.blip(500, 0.25, 'sawtooth', 0.08, 90, x, z); break;
      case 'breachOpen': this.blip(70, 1.6, 'sawtooth', 0.22, 34); this.noise(1.2, 0.12, 300); break; // valley-wide dread cue
      case 'nightStart': this.blip(110, 0.8, 'triangle', 0.1, 55); break;
      case 'dawn': this.blip(660, 0.12, 'square', 0.08); this.blip(880, 0.3, 'square', 0.06); break; // rooster-ish
      case 'klaxon': this.blip(880, 0.3, 'square', 0.16, 440); this.blip(880, 0.3, 'square', 0.16, 440); break;
      case 'radio': this.blip(1200, 0.05, 'square', 0.04); this.say(String(ev['text'] ?? '')); break;
      case 'alarmOn': this.blip(520, 0.5, 'square', 0.14, 780); break;
      case 'mechHit': this.noise(0.08, 0.09, 900); break;
      case 'gnawAttach': this.blip(220, 0.15, 'sawtooth', 0.1, 320); break;
      case 'reloadDone': this.blip(700, 0.05, 'square', 0.05); break;
      case 'freighterLanded': this.blip(180, 1.0, 'triangle', 0.1, 90); break;
      case 'enemyAttack': if (ev['kind'] === 'bruiser' || ev['kind'] === 'big_one') this.blip(45, 0.3, 'sine', 0.25, 30, x, z); break; // footfall subwoofer (§15)
      case 'scream': this.blip(1800, 0.7, 'sawtooth', 0.12, 2600, x, z); break; // Shrieker
      case 'roar': this.blip(50, 1.4, 'sawtooth', 0.35, 28, x, z); this.noise(1.0, 0.2, 200, x, z); break;
      case 'tremor': this.noise(1.6, 0.1, 120, x, z); break;
      case 'emerge': this.noise(0.5, 0.25, 400, x, z); break;
      case 'chargeStart': this.blip(120, 0.5, 'sawtooth', 0.12, 240, x, z); break;
      case 'teslaZap': this.blip(3200, 0.05, 'sawtooth', 0.06, 800, x, z); break;
      case 'turretShot': this.noise(0.05, 0.05, 2600, x, z); break;
      case 'droneShot': this.noise(0.03, 0.04, 3200, x, z); break;
      case 'lockOn': this.blip(980, 0.12, 'square', 0.08); break;
      case 'hotSwap': this.blip(400, 0.35, 'triangle', 0.12, 900); break;
      case 'grabbed': this.blip(600, 0.4, 'sawtooth', 0.14, 1400, x, z); break;
      case 'wingCrash': this.noise(0.4, 0.2, 700, x, z); break;
      case 'stomp': this.blip(40, 0.45, 'sine', 0.35, 22, x, z); this.noise(0.4, 0.25, 250, x, z); break;
      case 'mechSkillBought': this.blip(760, 0.1, 'square', 0.07); this.blip(1140, 0.15, 'square', 0.06); break;
      case 'jobStart': this.blip(90, 0.4, 'sawtooth', 0.06, 70); this.noise(0.35, 0.04, 500); break; // machinery spin-up
      case 'harvested': this.noise(0.5, 0.1, 900); this.blip(520, 0.2, 'triangle', 0.06, 700); break; // grain pour
      case 'plotBought':
      case 'sprinklerPlaced':
      case 'turretPlaced': this.thump(80, 0.14); break;
      case 'turretRepaired': this.blip(300, 0.15, 'square', 0.07, 500); break;
      case 'ordered': this.blip(1100, 0.06, 'square', 0.05); this.blip(1400, 0.06, 'square', 0.05); break;
      case 'freighterSold': for (let i = 0; i < 3; i++) setTimeout(() => this.blip(900 + i * 200, 0.05, 'square', 0.06), i * 70); break;
      case 'repairTick': this.blip(2000 + (this.musicSeed % 400), 0.03, 'square', 0.025); break; // wrench ratchet
      case 'cattleKilled': this.blip(160, 0.5, 'sawtooth', 0.1, 70, x, z); break; // cut-off low
      case 'bunkerDoorHit': {
        // a whole horde chews the door ~1/s each — throttle to a heartbeat, not a drumroll
        if (performance.now() > this.doorThumpT) {
          this.doorThumpT = performance.now() + 450;
          const h = DATA.world.playerFarm.bunkerHatch;
          this.blip(60, 0.16, 'sine', 0.12, 30, h.x, h.z);
        }
        break;
      }
    }
  }

  /** Music director (§15): day plucks / dusk drones / night percussion layers keyed to surge / Big One theme. */
  syncAmbient(state: GameState, camYaw = 0, walkPhase = 0, dt = 1 / 60): void {
    if (!this.ambientGain || !this.ambient || !this.ctx || !this.musicBus || !this.duskGain) return;
    const t = this.ctx.currentTime;

    // --- footsteps: thump on each foot plant (sin zero-crossings of the gait phase)
    const s0 = Math.sin(walkPhase);
    if (Math.sign(s0) !== Math.sign(this.lastFootSin) && Math.abs(this.lastFootSin) > 1e-4) {
      if (state.player.mode === 'mech' && !state.mech.destroyed) {
        const ch = state.mech.chassis;
        const freq = ch === 'workhorse' ? 52 : ch === 'widow' ? 70 : ch === 'jackknife' ? 58 : 62;
        const gain = ch === 'widow' ? 0.06 : 0.1; // four light taps vs two heavy stomps
        this.thump(freq, gain * (state.mech.overdriving ? 1.4 : 1));
      } else if (state.player.mode === 'foot' && state.pilot.alive) {
        this.noise(0.04, 0.03, 1200);
      }
    }
    this.lastFootSin = s0;

    // --- wind gusts (stronger by day, LFO swell)
    if (this.windGain) {
      this.windLfoPhase += dt * 0.35;
      const gust = 0.5 + 0.5 * Math.sin(this.windLfoPhase) * Math.sin(this.windLfoPhase * 0.37 + 1.3);
      const base = state.time.phase === 'day' ? 0.014 : 0.006;
      this.windGain.gain.setTargetAtTime(base * (0.6 + gust), t, 0.4);
    }

    // --- cattle moo when a live cow is within earshot
    this.mooT -= dt;
    if (this.mooT <= 0) {
      this.mooT = 9 + this.rand() * 14;
      const me = state.player.mode === 'mech' ? state.mech.pos : state.pilot.pos;
      const cow = state.cattle.find((c) => !c.dead && Math.hypot(c.pos.x - me.x, c.pos.z - me.z) < 55);
      if (cow) {
        this.blip(170, 0.55, 'sawtooth', 0.05, 115, cow.pos.x, cow.pos.z);
        this.blip(255, 0.4, 'triangle', 0.03, 170, cow.pos.x, cow.pos.z);
      }
    }
    const night = state.time.phase === 'night';
    const dayLeft = DATA.time.dayLengthS - state.time.tInPhaseS;
    const dusk = !night && dayLeft <= DATA.time.duskLengthS;
    this.ambient.frequency.setTargetAtTime(night ? 40 : 55, t, 1.5);
    this.ambientGain.gain.setTargetAtTime(night ? 0.05 : 0.02, t, 1.5);
    this.duskGain.gain.setTargetAtTime(dusk ? 0.05 : night ? 0.02 : 0, t, 2.0);

    // listener follows the player
    const p = state.player.mode === 'mech' ? state.mech.pos : state.pilot.pos;
    this.listener.x = p.x;
    this.listener.z = p.z;
    this.listener.yaw = camYaw;

    // --- step scheduler (16ths), 0.25s lookahead
    const bigOne = state.enemies.some((e) => !e.dead && e.kind === 'big_one');
    const tempo = night ? (bigOne ? 96 : 112) : 72;
    const stepDur = 60 / tempo / 4;
    if (this.nextNoteT < t - 1) this.nextNoteT = t; // tab was throttled — don't burst-catch-up
    while (this.nextNoteT < t + 0.25) {
      this.scheduleStep(state, this.nextNoteT, night, dusk, bigOne);
      this.nextNoteT += stepDur;
      this.step = (this.step + 1) % 64;
    }
  }

  private rand(): number {
    // music-only LCG — never touches sim RNG
    this.musicSeed = (this.musicSeed * 1103515245 + 12345) & 0x7fffffff;
    return this.musicSeed / 0x7fffffff;
  }

  private pluck(freq: number, at: number, gain = 0.05): void {
    if (!this.ctx || !this.musicBus) return;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    o.connect(g).connect(this.musicBus);
    o.start(at);
    o.stop(at + 0.55);
  }

  private drum(at: number, freq: number, dur: number, gain: number): void {
    if (!this.ctx || !this.musicBus) return;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(25, freq * 0.4), at + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(this.musicBus);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private hat(at: number, gain: number): void {
    if (!this.ctx || !this.musicBus) return;
    const buf = this.ctx.createBuffer(1, 1200, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 6000;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(this.musicBus);
    src.start(at);
  }

  private scheduleStep(state: GameState, at: number, night: boolean, dusk: boolean, bigOne: boolean): void {
    const s = this.step;
    if (!night) {
      if (dusk) return; // drones carry dusk
      // day: sparse pentatonic plucks — warm front-porch ambient (§15)
      if (s % 8 === 0 || (s % 8 === 3 && this.rand() < 0.4) || (s % 8 === 6 && this.rand() < 0.25)) {
        const deg = SCALE[Math.floor(this.rand() * SCALE.length)]!;
        const oct = this.rand() < 0.3 ? 2 : 1;
        this.pluck(BASE * Math.pow(2, deg / 12) * oct * 0.5, at, 0.045);
      }
      return;
    }
    // night: percussive escalation keyed to the surge table (§8.3/§15)
    const frac = state.time.tInPhaseS / nightLengthS(state.time.nightIndex);
    let surge = DATA.spawn.surges[0]!.rateMult;
    for (const su of DATA.spawn.surges) if (frac >= su.atFrac) surge = su.rateMult;
    if (s % 8 === 0 || (surge >= 1.4 && s % 8 === 5)) this.drum(at, 70, 0.22, 0.12); // heartbeat kick
    if (surge >= 1.4 && s % 4 === 2) this.hat(at, 0.03);                             // hats layer
    if (surge >= 1.8 && (s % 16 === 10 || s % 16 === 14)) this.drum(at, 130, 0.14, 0.09); // peak toms
    if (bigOne) {
      // full theme: slow bass riff root–b3–5 under the kit
      if (s % 16 === 0) this.pluck(55, at, 0.12);
      if (s % 16 === 6) this.pluck(65.4, at, 0.1);
      if (s % 16 === 12) this.pluck(82.4, at, 0.1);
    }
  }
}
