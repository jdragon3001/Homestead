// Fullscreen depth-edge outline post pass (DECISIONS D-005): works on instanced meshes too.
// Single scene render: color+depth land in one target, edge shader composites to screen.
import * as THREE from 'three';

const EdgeShader = new THREE.ShaderMaterial({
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
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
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
      #include <colorspace_fragment>
    }
  `,
  depthTest: false,
  depthWrite: false,
});

export class OutlinePipeline {
  private target: THREE.WebGLRenderTarget;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
  ) {
    const size = renderer.getSize(new THREE.Vector2()).multiplyScalar(renderer.getPixelRatio());
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, { colorSpace: THREE.LinearSRGBColorSpace });
    this.target.depthTexture = new THREE.DepthTexture(size.x, size.y);
    EdgeShader.uniforms['resolution']!.value.set(size.x, size.y);
    this.quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), EdgeShader));
  }

  setSize(w: number, h: number): void {
    const pr = this.renderer.getPixelRatio();
    this.target.setSize(w * pr, h * pr);
    EdgeShader.uniforms['resolution']!.value.set(w * pr, h * pr);
  }

  render(): void {
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    EdgeShader.uniforms['tDiffuse']!.value = this.target.texture;
    EdgeShader.uniforms['tDepth']!.value = this.target.depthTexture;
    EdgeShader.uniforms['cameraNear']!.value = this.camera.near;
    EdgeShader.uniforms['cameraFar']!.value = this.camera.far;
    this.renderer.render(this.quadScene, this.quadCam);
  }
}
