// Day/night lighting + skydome driven by sim time. Warm day → orange dusk → cold moonlit
// night (Overview §2). Gradient dome, sun/moon discs, stars, drifting clouds.
import * as THREE from 'three';
import { DATA } from '../core/data';
import type { GameState } from '../sim/state';
import { nightLengthS } from '../sim/time';

export class Sky {
  sun: THREE.DirectionalLight;
  ambient: THREE.HemisphereLight;
  rim!: THREE.DirectionalLight;
  private dayFog = new THREE.Color(0xbfd9e8);
  private duskFog = new THREE.Color(0x8a6a7a);
  private nightFog = new THREE.Color(0x111a2c);
  /** 0=day 1=night, smoothed across dusk for shaders/UI. */
  nightAmount = 0;
  private dome: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;
  private sunDisc: THREE.Mesh;
  private moonDisc: THREE.Mesh;
  private stars: THREE.Points;
  private starsMat: THREE.PointsMaterial;
  private clouds: THREE.Group;
  private fireflies!: THREE.Points;
  private firefliesMat!: THREE.PointsMaterial;

  constructor(private scene: THREE.Scene) {
    this.sun = new THREE.DirectionalLight(0xffeac2, 3.6); // strong warm key — sun dominates, not ambient
    this.sun.position.set(100, 200, 50);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.15; // was 0.6 — that pushed shadows 0.6m off every voxel (floaty, detached)
    this.sun.shadow.radius = 6; // soft PCF penumbra — natural, less hard-edged
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -120;
    cam.right = cam.top = 120;
    cam.far = 800;
    cam.updateProjectionMatrix(); // without this the frustum edits never apply → no shadows land
    // dimmer, warmer fill: pale sky bounce + earthy ground bounce — the blue-heavy
    // hemisphere was what read "electric"; sun now carries the scene
    this.ambient = new THREE.HemisphereLight(0xd8e4ec, 0x6f5f48, 0.36); // low fill — sun-vs-shade contrast carries the look
    // subtle neutral rim/back light opposite the sun — pops silhouettes, no shadow cost
    this.rim = new THREE.DirectionalLight(0xd0d8e4, 0.28);
    scene.add(this.sun, this.sun.target, this.ambient, this.rim, this.rim.target);
    scene.fog = new THREE.Fog(this.dayFog.clone(), 480, 1650); // haze only the far treeline — close fog read milky

    // gradient skydome (outside the energy dome)
    this.domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x5a9fd6) },
        uHorizon: { value: new THREE.Color(0xcfe3ea) },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunGlow: { value: new THREE.Color(0xfff0c0) },
        uGlowAmt: { value: 0.5 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww; // pin to far plane
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uHorizon, uSunDir, uSunGlow;
        uniform float uGlowAmt;
        varying vec3 vDir;
        // cheap hash dither kills gradient banding
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, pow(h, 0.62));
          // brighter haze band hugging the horizon
          col = mix(col, uHorizon * 1.08, exp(-h * 9.0) * 0.6);
          float s = pow(max(dot(normalize(vDir), uSunDir), 0.0), 5.0);
          col += uSunGlow * s * uGlowAmt;
          // wide soft secondary glow
          col += uSunGlow * pow(max(dot(normalize(vDir), uSunDir), 0.0), 1.6) * uGlowAmt * 0.25;
          col += (hash(gl_FragCoord.xy) - 0.5) * 0.012;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), this.domeMat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;

    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(60, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff5d0, fog: false }),
    );
    this.moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(38, 24),
      new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false }),
    );

    // stars: fixed hemisphere of points, faded in at night
    const starPos: number[] = [];
    let sSeed = 12345;
    const srnd = () => { sSeed = (sSeed * 1664525 + 1013904223) >>> 0; return sSeed / 0xffffffff; };
    for (let i = 0; i < 700; i++) {
      const a = srnd() * Math.PI * 2;
      const e = Math.asin(srnd() * 0.98 + 0.02);
      starPos.push(Math.cos(a) * Math.cos(e) * 1700, Math.sin(e) * 1700, Math.sin(a) * Math.cos(e) * 1700);
    }
    this.starsMat = new THREE.PointsMaterial({ color: 0xcfe0ff, size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(starGeo, this.starsMat);
    this.stars.frustumCulled = false;

    // drifting flat-bottom cloud puffs
    this.clouds = new THREE.Group();
    let cSeed = 777;
    const crnd = () => { cSeed = (cSeed * 1664525 + 1013904223) >>> 0; return cSeed / 0xffffffff; };
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false });
    for (let i = 0; i < 14; i++) {
      const puff = new THREE.Group();
      const blobs = 4 + Math.floor(crnd() * 4);
      for (let b = 0; b < blobs; b++) {
        // chunky voxel slabs, not smooth spheres — clouds match the world's language
        const m = new THREE.Mesh(new THREE.BoxGeometry(26 + crnd() * 26, 8 + crnd() * 7, 16 + crnd() * 14), cloudMat);
        m.position.set((b - blobs / 2) * 24 + crnd() * 12, crnd() * 9 - (b % 2) * 4, crnd() * 16);
        puff.add(m);
      }
      const a = crnd() * Math.PI * 2;
      puff.position.set(Math.cos(a) * (500 + crnd() * 700), 260 + crnd() * 120, Math.sin(a) * (500 + crnd() * 700));
      this.clouds.add(puff);
    }
    // fireflies: low drifting points, faded in at night
    const ffPos: number[] = [];
    let fSeed = 424242;
    const frnd = () => { fSeed = (fSeed * 1664525 + 1013904223) >>> 0; return fSeed / 0xffffffff; };
    for (let i = 0; i < 140; i++) {
      const a = frnd() * Math.PI * 2, rr = 15 + frnd() * 220;
      ffPos.push(Math.cos(a) * rr, 0.6 + frnd() * 2.2, Math.sin(a) * rr);
    }
    this.firefliesMat = new THREE.PointsMaterial({ color: 0xd8ffa0, size: 3.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.Float32BufferAttribute(ffPos, 3));
    this.fireflies = new THREE.Points(ffGeo, this.firefliesMat);
    this.fireflies.frustumCulled = false;
    scene.add(this.dome, this.sunDisc, this.moonDisc, this.stars, this.clouds, this.fireflies);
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

    // cap the sun's noon height (~41°): a near-overhead key lights every wall face the same
    // and the whole scene reads flat/uniform — a raking sun keeps faces differentiated all day
    const elev = ts.phase === 'day' ? Math.sin(sunFrac * Math.PI) * 0.62 + 0.1 : 0.5; // moon overhead
    const az = ts.phase === 'day' ? sunFrac * Math.PI : 2.3;
    const r = 400;
    this.sun.position.set(
      focusX + Math.cos(az) * r * Math.cos(elev),
      Math.max(30, Math.sin(elev) * r),
      focusZ + Math.sin(az) * r * Math.cos(elev),
    );
    this.sun.target.position.set(focusX, 0, focusZ);
    this.rim.position.set(focusX * 2 - this.sun.position.x, this.sun.position.y * 0.5 + 60, focusZ * 2 - this.sun.position.z);
    this.rim.target.position.set(focusX, 0, focusZ);
    this.rim.intensity = 0.28 - night * 0.14;

    const sunDay = new THREE.Color(0xffeac2);
    const sunDusk = new THREE.Color(0xff9a5a);
    const moon = new THREE.Color(0x7a9ac8);
    const c = night < 0.5 ? sunDay.clone().lerp(sunDusk, night * 2) : sunDusk.clone().lerp(moon, (night - 0.5) * 2);
    this.sun.color.copy(c);
    this.sun.intensity = 3.6 - night * 3.0;
    this.ambient.intensity = 0.36 - night * 0.13;
    this.ambient.color.set(night > 0.5 ? 0x33507a : 0xd8e4ec);

    const fog = night < 0.5
      ? this.dayFog.clone().lerp(this.duskFog, night * 2)
      : this.duskFog.clone().lerp(this.nightFog, (night - 0.5) * 2);
    (this.scene.fog as THREE.Fog).color.copy(fog);

    // skydome colors
    const topDay = new THREE.Color(0x4d97d8), topDusk = new THREE.Color(0x4a3860), topNight = new THREE.Color(0x0a1020);
    const horDay = new THREE.Color(0xcfe3ea), horDusk = new THREE.Color(0xe08a4a), horNight = new THREE.Color(0x1a2438);
    const top = night < 0.5 ? topDay.clone().lerp(topDusk, night * 2) : topDusk.clone().lerp(topNight, (night - 0.5) * 2);
    const hor = night < 0.5 ? horDay.clone().lerp(horDusk, night * 2) : horDusk.clone().lerp(horNight, (night - 0.5) * 2);
    (this.domeMat.uniforms['uTop']!.value as THREE.Color).copy(top);
    (this.domeMat.uniforms['uHorizon']!.value as THREE.Color).copy(hor);
    const sunDir = this.sun.position.clone().sub(new THREE.Vector3(focusX, 0, focusZ)).normalize();
    (this.domeMat.uniforms['uSunDir']!.value as THREE.Vector3).copy(sunDir);
    this.domeMat.uniforms['uGlowAmt']!.value = ts.phase === 'day' ? 0.35 + night * 0.9 : 0.12;

    // discs track the light; dome/discs/stars/clouds follow the camera focus
    this.dome.position.set(focusX, 0, focusZ);
    this.stars.position.set(focusX, 0, focusZ);
    this.sunDisc.position.copy(this.sun.position).sub(new THREE.Vector3(focusX, 0, focusZ)).normalize().multiplyScalar(1650).add(new THREE.Vector3(focusX, 0, focusZ));
    this.sunDisc.lookAt(focusX, 0, focusZ);
    this.sunDisc.visible = ts.phase === 'day' && night < 0.9;
    const moonA = 2.3;
    this.moonDisc.position.set(focusX + Math.cos(moonA) * 1200, 900, focusZ + Math.sin(moonA) * 1200);
    this.moonDisc.lookAt(focusX, 0, focusZ);
    this.moonDisc.visible = night > 0.4;
    this.starsMat.opacity = Math.max(0, night - 0.45) * 1.6;
    this.stars.visible = this.starsMat.opacity > 0.01;
    // fireflies drift + blink
    this.firefliesMat.opacity = Math.max(0, night - 0.55) * (1.3 + Math.sin(performance.now() / 700) * 0.5);
    this.fireflies.visible = this.firefliesMat.opacity > 0.02;
    if (this.fireflies.visible) {
      this.fireflies.position.set(focusX, Math.sin(performance.now() / 2300) * 0.5, focusZ);
      this.fireflies.rotation.y += 0.0004;
    }

    // slow cloud drift
    this.clouds.rotation.y += 0.00002;
    this.clouds.position.set(focusX, 0, focusZ);
    (this.clouds.children[0]?.children[0] as THREE.Mesh | undefined)
      ?.material && ((this.clouds.children[0]!.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setScalar(1 - night * 0.75);
  }
}
