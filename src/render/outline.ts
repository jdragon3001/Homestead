// Post pipeline (DECISIONS D-005 + GFX8 bloom): single scene render lands color+depth in
// one target; a hand-rolled selective bloom (bright-extract → separable blur at half res)
// and the depth-edge outline composite to screen in one final quad. No EffectComposer —
// full control over pass order and color space, no double tone mapping.
import * as THREE from 'three';

const EdgeCompositeShader = new THREE.ShaderMaterial({
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    tBloom: { value: null },
    tAO: { value: null },
    bloomStrength: { value: 0.55 },
    resolution: { value: new THREE.Vector2(1, 1) },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 2000 },
    outlineColor: { value: new THREE.Color(0x2b3526) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform sampler2D tBloom;
    uniform sampler2D tAO;
    uniform float bloomStrength;
    uniform vec2 resolution;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform vec3 outlineColor;
    varying vec2 vUv;

    float linDepth(vec2 uv) {
      float z = texture2D(tDepth, uv).x;
      return viewZToOrthographicDepth(perspectiveDepthToViewZ(z, cameraNear, cameraFar), cameraNear, cameraFar);
    }

    void main() {
      vec2 px = 1.0 / resolution;
      float c = linDepth(vUv);
      float g = abs(linDepth(vUv + vec2(0.0, px.y)) - c)
              + abs(linDepth(vUv - vec2(0.0, px.y)) - c)
              + abs(linDepth(vUv + vec2(px.x, 0.0)) - c)
              + abs(linDepth(vUv - vec2(px.x, 0.0)) - c);
      float scale = 0.15 + c * 3.0; // relax with distance so far terrain doesn't shimmer
      // only strong depth breaks get inked, thinner → soft accent, not a cardboard rim
      float edge = smoothstep(0.0020 * scale, 0.0075 * scale, g);
      vec4 base = texture2D(tDiffuse, vUv);
      base.rgb *= texture2D(tAO, vUv).r; // contact AO grounds objects, kills flat light gaps
      vec3 col = mix(base.rgb, outlineColor, edge * 0.14); // whisper of ink — Teardown has no outlines, depth comes from AO/shadow
      col += texture2D(tBloom, vUv).rgb * bloomStrength; // additive glow rides over outlines
      gl_FragColor = vec4(col, base.a);
      #include <colorspace_fragment>
    }
  `,
  depthTest: false,
  depthWrite: false,
});

const BrightShader = new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: null }, threshold: { value: 0.9 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float threshold;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float k = smoothstep(threshold, threshold + 0.25, l);
      gl_FragColor = vec4(c * k, 1.0);
    }
  `,
  depthTest: false,
  depthWrite: false,
});

const BlurShader = new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2(1, 0) }, texel: { value: new THREE.Vector2(1, 1) } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 dir;
    uniform vec2 texel;
    varying vec2 vUv;
    void main() {
      vec2 d = dir * texel;
      vec3 acc = texture2D(tDiffuse, vUv).rgb * 0.227;
      acc += (texture2D(tDiffuse, vUv + d * 1.384).rgb + texture2D(tDiffuse, vUv - d * 1.384).rgb) * 0.316;
      acc += (texture2D(tDiffuse, vUv + d * 3.230).rgb + texture2D(tDiffuse, vUv - d * 3.230).rgb) * 0.070;
      gl_FragColor = vec4(acc, 1.0);
    }
  `,
  depthTest: false,
  depthWrite: false,
});

// Depth-only SSAO: reconstruct view-space position from the scene depth texture,
// estimate a normal from screen derivatives, sample a golden-angle hemisphere disk,
// and darken pixels whose neighbourhood is occluded. Grounds objects on the terrain
// and kills the flat "floating" look without touching the toon materials.
const SSAOShader = new THREE.ShaderMaterial({
  uniforms: {
    tDepth: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 2000 },
    projection: { value: new THREE.Matrix4() },
    invProjection: { value: new THREE.Matrix4() },
    radius: { value: 1.8 },
    bias: { value: 0.03 },
    intensity: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDepth;
    uniform vec2 resolution;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform mat4 projection;
    uniform mat4 invProjection;
    uniform float radius;
    uniform float bias;
    uniform float intensity;
    varying vec2 vUv;

    vec3 viewPos(vec2 uv) {
      float d = texture2D(tDepth, uv).x;
      vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec4 v = invProjection * clip;
      return v.xyz / v.w;
    }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    void main() {
      float d0 = texture2D(tDepth, vUv).x;
      if (d0 >= 1.0) { gl_FragColor = vec4(1.0); return; } // sky: no AO
      vec3 P = viewPos(vUv);
      vec2 texel = 1.0 / resolution;
      vec3 Px = viewPos(vUv + vec2(texel.x, 0.0));
      vec3 Py = viewPos(vUv + vec2(0.0, texel.y));
      vec3 N = normalize(cross(Px - P, Py - P));
      float ang = hash(vUv * resolution) * 6.2831853;
      const int K = 12;
      float occ = 0.0;
      for (int i = 0; i < K; i++) {
        float fi = float(i);
        float r = radius * (0.35 + 0.65 * fract(fi * 0.61803));
        float a = fi * 2.39996323 + ang; // golden angle spiral
        vec3 dir = vec3(cos(a), sin(a), 0.0);
        if (dot(dir, N) < 0.0) dir = -dir;             // fold into the hemisphere
        vec3 samplePos = P + dir * r + N * (radius * 0.12);
        vec4 sp = projection * vec4(samplePos, 1.0);
        vec3 sc = sp.xyz / sp.w;
        vec2 suv = sc.xy * 0.5 + 0.5;
        if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
        vec3 actual = viewPos(suv);
        float rangeCheck = smoothstep(0.0, 1.0, radius / max(0.001, abs(P.z - actual.z)));
        if (actual.z > samplePos.z + bias) occ += rangeCheck; // real geo in front of sample
      }
      float ao = 1.0 - (occ / float(K)) * intensity;
      gl_FragColor = vec4(vec3(clamp(ao, 0.0, 1.0)), 1.0);
    }
  `,
  depthTest: false,
  depthWrite: false,
});

function quadScene(mat: THREE.ShaderMaterial): THREE.Scene {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  return s;
}

export class OutlinePipeline {
  private target: THREE.WebGLRenderTarget;
  private brightRT: THREE.WebGLRenderTarget;
  private blurRT: THREE.WebGLRenderTarget;
  private aoRT: THREE.WebGLRenderTarget;
  private aoBlurRT: THREE.WebGLRenderTarget;
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private compositeScene = quadScene(EdgeCompositeShader);
  private brightScene = quadScene(BrightShader);
  private blurScene = quadScene(BlurShader);
  private ssaoScene = quadScene(SSAOShader);

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
  ) {
    const size = renderer.getSize(new THREE.Vector2()).multiplyScalar(renderer.getPixelRatio());
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, { colorSpace: THREE.LinearSRGBColorSpace });
    this.target.depthTexture = new THREE.DepthTexture(size.x, size.y);
    const bw = Math.max(1, Math.floor(size.x / 4)), bh = Math.max(1, Math.floor(size.y / 4));
    this.brightRT = new THREE.WebGLRenderTarget(bw, bh, { colorSpace: THREE.LinearSRGBColorSpace });
    this.blurRT = new THREE.WebGLRenderTarget(bw, bh, { colorSpace: THREE.LinearSRGBColorSpace });
    const aw = Math.max(1, Math.floor(size.x / 2)), ah = Math.max(1, Math.floor(size.y / 2));
    this.aoRT = new THREE.WebGLRenderTarget(aw, ah, { colorSpace: THREE.LinearSRGBColorSpace });
    this.aoBlurRT = new THREE.WebGLRenderTarget(aw, ah, { colorSpace: THREE.LinearSRGBColorSpace });
    EdgeCompositeShader.uniforms['resolution']!.value.set(size.x, size.y);
    SSAOShader.uniforms['resolution']!.value.set(aw, ah);
    BlurShader.uniforms['texel']!.value.set(1 / bw, 1 / bh);
  }

  setSize(w: number, h: number): void {
    const pr = this.renderer.getPixelRatio();
    this.target.setSize(w * pr, h * pr);
    const bw = Math.max(1, Math.floor((w * pr) / 4)), bh = Math.max(1, Math.floor((h * pr) / 4));
    this.brightRT.setSize(bw, bh);
    this.blurRT.setSize(bw, bh);
    const aw = Math.max(1, Math.floor((w * pr) / 2)), ah = Math.max(1, Math.floor((h * pr) / 2));
    this.aoRT.setSize(aw, ah);
    this.aoBlurRT.setSize(aw, ah);
    EdgeCompositeShader.uniforms['resolution']!.value.set(w * pr, h * pr);
    SSAOShader.uniforms['resolution']!.value.set(aw, ah);
    BlurShader.uniforms['texel']!.value.set(1 / bw, 1 / bh);
  }

  render(): void {
    const r = this.renderer;
    r.setRenderTarget(this.target);
    r.render(this.scene, this.camera);

    // SSAO at half res off the scene depth, then separable blur to denoise
    SSAOShader.uniforms['tDepth']!.value = this.target.depthTexture;
    (SSAOShader.uniforms['projection']!.value as THREE.Matrix4).copy(this.camera.projectionMatrix);
    (SSAOShader.uniforms['invProjection']!.value as THREE.Matrix4).copy(this.camera.projectionMatrixInverse);
    SSAOShader.uniforms['cameraNear']!.value = this.camera.near;
    SSAOShader.uniforms['cameraFar']!.value = this.camera.far;
    r.setRenderTarget(this.aoRT);
    r.render(this.ssaoScene, this.quadCam);
    const aoW = this.aoRT.width, aoH = this.aoRT.height;
    BlurShader.uniforms['texel']!.value.set(1 / aoW, 1 / aoH);
    BlurShader.uniforms['tDiffuse']!.value = this.aoRT.texture;
    (BlurShader.uniforms['dir']!.value as THREE.Vector2).set(1, 0);
    r.setRenderTarget(this.aoBlurRT);
    r.render(this.blurScene, this.quadCam);
    BlurShader.uniforms['tDiffuse']!.value = this.aoBlurRT.texture;
    (BlurShader.uniforms['dir']!.value as THREE.Vector2).set(0, 1);
    r.setRenderTarget(this.aoRT);
    r.render(this.blurScene, this.quadCam);

    // bloom chain at quarter res: bright extract → H blur → V blur
    BrightShader.uniforms['tDiffuse']!.value = this.target.texture;
    r.setRenderTarget(this.brightRT);
    r.render(this.brightScene, this.quadCam);
    BlurShader.uniforms['texel']!.value.set(1 / this.brightRT.width, 1 / this.brightRT.height);
    BlurShader.uniforms['tDiffuse']!.value = this.brightRT.texture;
    (BlurShader.uniforms['dir']!.value as THREE.Vector2).set(1, 0);
    r.setRenderTarget(this.blurRT);
    r.render(this.blurScene, this.quadCam);
    BlurShader.uniforms['tDiffuse']!.value = this.blurRT.texture;
    (BlurShader.uniforms['dir']!.value as THREE.Vector2).set(0, 1);
    r.setRenderTarget(this.brightRT);
    r.render(this.blurScene, this.quadCam);

    r.setRenderTarget(null);
    EdgeCompositeShader.uniforms['tDiffuse']!.value = this.target.texture;
    EdgeCompositeShader.uniforms['tDepth']!.value = this.target.depthTexture;
    EdgeCompositeShader.uniforms['tBloom']!.value = this.brightRT.texture;
    EdgeCompositeShader.uniforms['tAO']!.value = this.aoRT.texture;
    EdgeCompositeShader.uniforms['cameraNear']!.value = this.camera.near;
    EdgeCompositeShader.uniforms['cameraFar']!.value = this.camera.far;
    r.render(this.compositeScene, this.quadCam);
  }
}
