// Day/night lighting driven by sim time. Warm day → cold moonlit blue night (Overview §2).
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { nightLengthS } from '../sim/time';

export class Sky {
  sun: THREE.DirectionalLight;
  ambient: THREE.HemisphereLight;
  private dayFog = new THREE.Color(0xbfd9e8);
  private duskFog = new THREE.Color(0x8a6a7a);
  private nightFog = new THREE.Color(0x111a2c);
  /** 0=day 1=night, smoothed across dusk for shaders/UI. */
  nightAmount = 0;

  constructor(private scene: THREE.Scene) {
    this.sun = new THREE.DirectionalLight(0xfff2d8, 2.6);
    this.sun.position.set(100, 200, 50);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -120;
    cam.right = cam.top = 120;
    cam.far = 800;
    this.ambient = new THREE.HemisphereLight(0xcfe8ff, 0x6a8a5a, 0.9);
    scene.add(this.sun, this.sun.target, this.ambient);
    scene.fog = new THREE.Fog(this.dayFog.clone(), 350, 1400);
    scene.background = this.dayFog.clone();
  }

  sync(state: GameState, focusX: number, focusZ: number): void {
    const t = DATA.time;
    const ts = state.time;
    let night: number;
    let sunFrac: number; // 0..1 across the day arc
    if (ts.phase === 'day') {
      const duskStart = t.dayLengthS - t.duskLengthS;
      sunFrac = ts.tInPhaseS / t.dayLengthS;
      night = ts.tInPhaseS <= duskStart ? 0 : (ts.tInPhaseS - duskStart) / t.duskLengthS;
    } else {
      sunFrac = 0;
      const nl = nightLengthS(Math.max(1, ts.nightIndex));
      const dawnWindow = 30;
      night = ts.tInPhaseS >= nl - dawnWindow ? (nl - ts.tInPhaseS) / dawnWindow : 1;
    }
    this.nightAmount = night;

    const elev = ts.phase === 'day' ? Math.sin(sunFrac * Math.PI) * 0.9 + 0.1 : 0.5; // moon overhead
    const az = ts.phase === 'day' ? sunFrac * Math.PI : 2.3;
    const r = 400;
    this.sun.position.set(
      focusX + Math.cos(az) * r * Math.cos(elev),
      Math.max(30, Math.sin(elev) * r),
      focusZ + Math.sin(az) * r * Math.cos(elev),
    );
    this.sun.target.position.set(focusX, 0, focusZ);

    const sunDay = new THREE.Color(0xfff2d8);
    const sunDusk = new THREE.Color(0xff9a5a);
    const moon = new THREE.Color(0x7a9ac8);
    const c = night < 0.5 ? sunDay.clone().lerp(sunDusk, night * 2) : sunDusk.clone().lerp(moon, (night - 0.5) * 2);
    this.sun.color.copy(c);
    this.sun.intensity = 2.6 - night * 2.1;
    this.ambient.intensity = 0.9 - night * 0.62;
    this.ambient.color.set(night > 0.5 ? 0x33507a : 0xcfe8ff);

    const fog = night < 0.5
      ? this.dayFog.clone().lerp(this.duskFog, night * 2)
      : this.duskFog.clone().lerp(this.nightFog, (night - 0.5) * 2);
    (this.scene.fog as THREE.Fog).color.copy(fog);
    (this.scene.background as THREE.Color).copy(fog);
  }
}
