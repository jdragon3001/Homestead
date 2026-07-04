// Placeholder Web Audio: synthesized blips/noise for combat + phase cues (§15 placeholder tier).
import type { SimEvent } from '../sim/events';
import type { GameState } from '../sim/state';

export class AudioMan {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambient: OscillatorNode | null = null;
  private ambientGain: GainNode | null = null;
  volume = 0.5;

  /** Must be called from a user gesture. */
  ensure(): void {
    if (this.ctx) return;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      // day/night ambient drone
      this.ambient = this.ctx.createOscillator();
      this.ambient.type = 'sine';
      this.ambient.frequency.value = 55;
      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.02;
      this.ambient.connect(this.ambientGain).connect(this.master);
      this.ambient.start();
    } catch {
      this.ctx = null;
    }
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  private blip(freq: number, durS: number, type: OscillatorType = 'square', gain = 0.12, slideTo?: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + durS);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durS);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + durS + 0.02);
  }

  private noise(durS: number, gain = 0.15, lowpass = 1200): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * durS, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lowpass;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  handle(e: SimEvent): void {
    if (!this.ctx) return;
    switch (e.type) {
      case 'shot': {
        const w = e['weapon'];
        if (w === 'autocannon') this.noise(0.06, 0.08, 2400);
        else if (w === 'scatter_cannon' || w === 'pilot_shotgun') this.noise(0.16, 0.2, 1400);
        else if (w === 'grenade_pod') this.blip(160, 0.12, 'triangle', 0.12, 60);
        else if (w === 'flamer') this.noise(0.1, 0.05, 700);
        break;
      }
      case 'enemyKilled': this.blip(340, 0.09, 'square', 0.07, 120); break;
      case 'ichor': break;
      case 'explosion': this.noise(0.5, 0.3, 500); break;
      case 'sacDetonate': this.noise(0.3, 0.2, 900); this.blip(500, 0.25, 'sawtooth', 0.08, 90); break;
      case 'breachOpen': this.blip(70, 1.6, 'sawtooth', 0.22, 34); this.noise(1.2, 0.12, 300); break; // valley-wide dread cue
      case 'nightStart': this.blip(110, 0.8, 'triangle', 0.1, 55); break;
      case 'dawn': this.blip(660, 0.12, 'square', 0.08); this.blip(880, 0.3, 'square', 0.06); break; // rooster-ish
      case 'klaxon': this.blip(880, 0.3, 'square', 0.16, 440); this.blip(880, 0.3, 'square', 0.16, 440); break;
      case 'radio': this.blip(1200, 0.05, 'square', 0.04); break;
      case 'alarmOn': this.blip(520, 0.5, 'square', 0.14, 780); break;
      case 'mechHit': this.noise(0.08, 0.09, 900); break;
      case 'gnawAttach': this.blip(220, 0.15, 'sawtooth', 0.1, 320); break;
      case 'reloadDone': this.blip(700, 0.05, 'square', 0.05); break;
      case 'freighterLanded': this.blip(180, 1.0, 'triangle', 0.1, 90); break;
    }
  }

  syncAmbient(state: GameState): void {
    if (!this.ambientGain || !this.ambient || !this.ctx) return;
    const night = state.time.phase === 'night';
    this.ambient.frequency.setTargetAtTime(night ? 40 : 55, this.ctx.currentTime, 1.5);
    this.ambientGain.gain.setTargetAtTime(night ? 0.05 : 0.02, this.ctx.currentTime, 1.5);
  }
}
