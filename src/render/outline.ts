// Fullscreen depth-edge outline post pass (DECISIONS D-005): works on instanced meshes too.
// ponytail: scene renders twice (depth prepass + color). If profiling flags it, switch to
// a shared MRT/depthTexture on the composer's first target.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const EdgeShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 2000 },
    outlineColor: { value: new THREE.Color(0x101418) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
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
      gl_FragColor = vec4(mix(base.rgb, outlineColor, edge * 0.85), base.a);
    }
  `,
};

export class OutlinePipeline {
  private composer: EffectComposer;
  private edge: ShaderPass;
  private depthTarget: THREE.WebGLRenderTarget;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
  ) {
    const size = renderer.getSize(new THREE.Vector2()).multiplyScalar(renderer.getPixelRatio());
    this.depthTarget = new THREE.WebGLRenderTarget(size.x, size.y);
    this.depthTarget.depthTexture = new THREE.DepthTexture(size.x, size.y);
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.edge = new ShaderPass(EdgeShader);
    this.composer.addPass(this.edge);
    this.composer.addPass(new OutputPass());
    this.edge.uniforms['resolution']!.value.set(size.x, size.y);
  }

  setSize(w: number, h: number): void {
    const pr = this.renderer.getPixelRatio();
    this.composer.setSize(w, h);
    this.depthTarget.setSize(w * pr, h * pr);
    this.edge.uniforms['resolution']!.value.set(w * pr, h * pr);
  }

  render(): void {
    this.renderer.setRenderTarget(this.depthTarget);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.edge.uniforms['tDepth']!.value = this.depthTarget.depthTexture;
    this.edge.uniforms['cameraNear']!.value = this.camera.near;
    this.edge.uniforms['cameraFar']!.value = this.camera.far;
    this.composer.render();
  }
}
