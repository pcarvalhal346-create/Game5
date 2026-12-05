import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import postFrag from '../shaders/post.frag.glsl?raw';

/**
 * Post-processing chain: scene -> bloom (bright HDR emissives only, which acts
 * as a selective bloom) -> echo distortion / vignette / grain -> output.
 * Disabled entirely on the low quality preset.
 */
export class PostFX {
  composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private final: ShaderPass | null = null;
  readonly echoScreen: THREE.Vector4[] = Array.from({ length: 6 }, () => new THREE.Vector4());
  enabled = false;
  flash = 0;
  saturation = 1;
  distortion = 0.012;
  bloomStrength = 0.95;
  readonly flashColor = new THREE.Color(1, 1, 1);

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.Camera) {}

  setEnabled(on: boolean, width: number, height: number, bloomScale: number): void {
    this.enabled = on;
    if (!on) {
      this.disposeComposer();
      return;
    }
    if (!this.composer) this.build(width, height, bloomScale);
    else this.setSize(width, height, bloomScale);
  }

  private build(width: number, height: number, bloomScale: number): void {
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(width * bloomScale, height * bloomScale), this.bloomStrength, 0.55, 0.62);
    composer.addPass(this.bloom);
    this.final = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uEchoScreen: { value: this.echoScreen },
        uAspect: { value: width / height },
        uTime: { value: 0 },
        uDistortion: { value: this.distortion },
        uVignette: { value: 0.85 },
        uGrain: { value: 0.025 },
        uSaturation: { value: 1 },
        uFlash: { value: 0 },
        uFlashColor: { value: this.flashColor },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: postFrag,
    });
    composer.addPass(this.final);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.setSize(width, height, bloomScale);
  }

  setSize(width: number, height: number, bloomScale: number): void {
    if (!this.composer) return;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    this.bloom?.setSize(width * bloomScale * this.renderer.getPixelRatio(), height * bloomScale * this.renderer.getPixelRatio());
    if (this.final) this.final.uniforms.uAspect.value = width / height;
  }

  render(dt: number, time: number): void {
    if (!this.enabled || !this.composer) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (this.bloom) this.bloom.strength = this.bloomStrength;
    const u = this.final!.uniforms;
    u.uTime.value = time;
    u.uFlash.value = this.flash;
    u.uSaturation.value = this.saturation;
    u.uDistortion.value = this.distortion;
    this.composer.render(dt);
  }

  private disposeComposer(): void {
    if (!this.composer) return;
    for (const p of this.composer.passes) (p as { dispose?: () => void }).dispose?.();
    this.composer.dispose();
    this.composer = null;
    this.bloom = null;
    this.final = null;
  }

  /** Rebuilds GPU resources (after context restore or quality change). */
  rebuild(width: number, height: number, bloomScale: number): void {
    this.disposeComposer();
    if (this.enabled) this.build(width, height, bloomScale);
  }

  dispose(): void {
    this.disposeComposer();
  }
}
