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
    bloomStrength: { value: 0.85 },
    resolution: { value: new THREE.Vector2(1, 1) },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 2000 },
    outlineColor: { value: new THREE.Color(0x101418) },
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
      float edge = smoothstep(0.0009 * scale, 0.0036 * scale, g);
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = mix(base.rgb, outlineColor, edge * 0.85);
      col += texture2D(tBloom, vUv).rgb * bloomStrength; // additive glow rides over outlines
      gl_FragColor = vec4(col, base.a);
      #include <colorspace_fragment>
    }
  `,
  depthTest: false,
  depthWrite: false,
});

const BrightShader = new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: null }, threshold: { value: 0.82 } },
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

function quadScene(mat: THREE.ShaderMaterial): THREE.Scene {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  return s;
}

export class OutlinePipeline {
  private target: THREE.WebGLRenderTarget;
  private brightRT: THREE.WebGLRenderTarget;
  private blurRT: THREE.WebGLRenderTarget;
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private compositeScene = quadScene(EdgeCompositeShader);
  private brightScene = quadScene(BrightShader);
  private blurScene = quadScene(BlurShader);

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
    EdgeCompositeShader.uniforms['resolution']!.value.set(size.x, size.y);
    BlurShader.uniforms['texel']!.value.set(1 / bw, 1 / bh);
  }

  setSize(w: number, h: number): void {
    const pr = this.renderer.getPixelRatio();
    this.target.setSize(w * pr, h * pr);
    const bw = Math.max(1, Math.floor((w * pr) / 4)), bh = Math.max(1, Math.floor((h * pr) / 4));
    this.brightRT.setSize(bw, bh);
    this.blurRT.setSize(bw, bh);
    EdgeCompositeShader.uniforms['resolution']!.value.set(w * pr, h * pr);
    BlurShader.uniforms['texel']!.value.set(1 / bw, 1 / bh);
  }

  render(): void {
    const r = this.renderer;
    r.setRenderTarget(this.target);
    r.render(this.scene, this.camera);

    // bloom chain at quarter res: bright extract → H blur → V blur
    BrightShader.uniforms['tDiffuse']!.value = this.target.texture;
    r.setRenderTarget(this.brightRT);
    r.render(this.brightScene, this.quadCam);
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
    EdgeCompositeShader.uniforms['cameraNear']!.value = this.camera.near;
    EdgeCompositeShader.uniforms['cameraFar']!.value = this.camera.far;
    r.render(this.compositeScene, this.quadCam);
  }
}
