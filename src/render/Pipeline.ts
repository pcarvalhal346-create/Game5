import { HalfFloatType, NoToneMapping, PCFShadowMap, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export type Quality = 'baixa' | 'media' | 'alta';
export const LEVELS: Record<Quality, { samples: number; bloom: boolean; shadow: number; lines: number; dpr: number; grass: number }> = {
  baixa: { samples: 0, bloom: false, shadow: 1024, lines: 640, dpr: 1, grass: 0 },
  media: { samples: 2, bloom: true, shadow: 1024, lines: 860, dpr: 2, grass: 0.45 },
  alta: { samples: 4, bloom: true, shadow: 2048, lines: 1440, dpr: 2, grass: 1 },
};

/** Final image: speed blur, colour grade, filmic curve, vignette. */
const FINISH = {
  uniforms: { tDiffuse: { value: null }, blur: { value: 0 }, centre: { value: new Vector2(0.5, 0.56) }, aspect: { value: 1.7 }, exposure: { value: 1.04 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: /* glsl */ `
  uniform sampler2D tDiffuse; uniform float blur, aspect, exposure; uniform vec2 centre; varying vec2 vUv;
  vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  float r(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  void main(){
    vec2 d=vUv-centre; float edge=length(d*vec2(aspect,1.));
    float k=blur*smoothstep(.3,.95,edge); vec3 c=vec3(0.);
    if(k>.001){ float j=r(gl_FragCoord.xy); for(int i=0;i<8;i++){ c+=min(texture2D(tDiffuse,vUv-d*k*(float(i)+j)/8.).rgb,vec3(12.)); } c/=8.; }
    else c=texture2D(tDiffuse,vUv).rgb;
    c*=exposure; float l=dot(c,vec3(.2126,.7152,.0722));
    c=mix(vec3(l),c,1.12); c=aces(c);
    c=mix(c*vec3(.95,.99,1.06),c*vec3(1.04,1.,.95),smoothstep(.1,.7,l));
    c*=1.-.32*smoothstep(.55,1.25,edge);
    c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
    gl_FragColor=vec4(c+(r(vUv*91.7)-.5)/255.,1.);
  }`,
};

export class Pipeline {
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private finish!: ShaderPass;
  private level: Quality | null = null;
  constructor(private renderer: WebGLRenderer, private scene: Scene, private camera: Camera) {
    renderer.toneMapping = NoToneMapping; // done in FINISH, after bloom
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.info.autoReset = false;
  }
  setQuality(q: Quality) {
    if (this.level === q) return;
    this.level = q;
    this.dispose();
    const L = LEVELS[q];
    this.composer = new EffectComposer(this.renderer, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: L.samples }));
    this.bloom = new UnrealBloomPass(new Vector2(4, 4), 0.2, 0.45, 1.25);
    this.bloom.enabled = L.bloom;
    this.finish = new ShaderPass(FINISH);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.finish);
  }
  private dispose() {
    if (!this.composer) return;
    for (const p of this.composer.passes) p.dispose();
    this.composer.dispose();
  }
  resize(w: number, h: number, ratio: number) {
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.bloom.setSize((w * ratio) / 2, (h * ratio) / 2);
    this.finish.uniforms.aspect.value = w / h;
  }
  /** @param speed 0..1 amount of motion blur */
  render(speed: number) {
    this.finish.uniforms.blur.value = speed * 0.085;
    this.renderer.info.reset();
    this.composer.render();
  }
}
