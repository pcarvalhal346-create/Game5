import { DepthTexture, GLSL3, HalfFloatType, LinearFilter, Matrix4, NearestFilter, NoToneMapping, PCFShadowMap, ShaderMaterial, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { theme } from './atmosphere';

export type Quality = 'baixa' | 'media' | 'alta' | 'ultra';
interface Level { samples: number; bloom: boolean; shadow: number; lines: number; dpr: number; grass: number; steps: number; ao: number; live: number }
/** steps: reflection ray length in samples (0 = no screen-space light); live: size of the car's moving reflection. */
export const LEVELS: Record<Quality, Level> = {
  baixa: { samples: 0, bloom: false, shadow: 1024, lines: 640, dpr: 1, grass: 0, steps: 0, ao: 0, live: 0 },
  media: { samples: 2, bloom: true, shadow: 1024, lines: 800, dpr: 2, grass: 0.45, steps: 0, ao: 0, live: 96 },
  alta: { samples: 4, bloom: true, shadow: 2048, lines: 900, dpr: 2, grass: 1, steps: 16, ao: 7, live: 128 },
  ultra: { samples: 4, bloom: true, shadow: 4096, lines: 1440, dpr: 3, grass: 1, steps: 28, ao: 12, live: 256 },
};

const VERT = 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>, defines: Record<string, number> = {}) =>
  new ShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });

/** Half resolution: ambient occlusion, plus reflections marched through the depth buffer where the scene's alpha says "wet". */
const LIGHT = /* glsl */ `
layout(location=0) out vec4 oRefl; layout(location=1) out vec4 oInfo;
in vec2 vUv; uniform sampler2D tC,tD; uniform mat4 proj,inv; uniform vec2 px; uniform vec3 up;
vec3 at(vec2 u){ vec4 p=inv*vec4(vec3(u,textureLod(tD,u,0.).r)*2.-1.,1.); return p.xyz/p.w; }
vec2 screen(vec3 p){ vec4 q=proj*vec4(p,1.); return q.xy/q.w*.5+.5; }
void main(){
  oRefl=vec4(0.); oInfo=vec4(1.,4000.,0.,1.);
  if(textureLod(tD,vUv,0.).r>=1.) return;
  vec3 P=at(vUv); float z=-P.z;
  vec3 r=at(vUv+vec2(px.x,0.)),l=at(vUv-vec2(px.x,0.)),t=at(vUv+vec2(0.,px.y)),b=at(vUv-vec2(0.,px.y));
  vec3 dx=abs(r.z-P.z)<abs(P.z-l.z)?r-P:P-l, dy=abs(t.z-P.z)<abs(P.z-b.z)?t-P:P-b, N=normalize(cross(dx,dy));
  float j=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
  float occ=0., R=clamp(z*.05,.55,2.2);
  if(z<140.){
    float s=R*proj[1][1]*.5/z; vec2 sc=vec2(s*px.x/px.y,s);
    for(int i=0;i<AO;i++){ float k=(float(i)+j)/float(AO), a=6.2831853*(k*2.7+j); vec3 v=at(vUv+vec2(cos(a),sin(a))*sc*max(k,.08))-P; float d=dot(v,v); occ+=max(0.,dot(v,N)-.02*R)/(d+.06*R*R)*step(d,R*R*2.5); }
    occ=occ*R*1.15/float(AO)*smoothstep(140.,70.,z);
  }
  oInfo=vec4(clamp(1.-occ,.12,1.),z,0.,1.);
  float wet=1.-textureLod(tC,vUv,0.).a;
  if(wet<.03||z>170.) return;
  vec3 V=normalize(P); N=normalize(mix(N,up,smoothstep(12.,60.,z)*.9+.1));
  N=normalize(N+V*(j-.5)*.05*(1.-wet));
  vec3 D=reflect(V,N); if(dot(D,N)<=0.) return;
  float len=min(110.,6.+z*2.6), last=0., hit=-1.;
  for(int i=0;i<STEPS;i++){
    float k=(float(i)+.35+j*.65)/float(STEPS), d=len*k*k; vec3 p=P+D*d; vec2 u=screen(p);
    if(p.z>-.3||u.x<0.||u.x>1.||u.y>1.||u.y<0.) break;
    float gap=at(u).z-p.z;
    if(gap>.04&&gap<.5+(d-last)*1.6){ float a0=last,a1=d; for(int q=0;q<5;q++){ float m=(a0+a1)*.5; vec3 e=P+D*m; if(at(screen(e)).z>e.z) a1=m; else a0=m; } hit=a1; break; }
    last=d;
  }
  if(hit<0.) return;
  vec2 u=screen(P+D*hit), e=smoothstep(vec2(0.),vec2(.12),u)*smoothstep(vec2(0.),vec2(.12),1.-u);
  float f=.05+.95*pow(1.-max(dot(-V,N),0.),4.), c=clamp(f*1.5,0.,.92)*e.x*e.y*smoothstep(1.,.6,hit/len)*smoothstep(170.,110.,z);
  oRefl=vec4(min(textureLod(tC,u,0.).rgb,vec3(6.))*c,c);
}`;

/** Quarter resolution: sky light streaming past whatever blocks it. */
const SHAFTS = /* glsl */ `
out vec4 o; in vec2 vUv; uniform sampler2D tC,tD; uniform vec2 sun; uniform float power;
void main(){
  o=vec4(0.); if(power<=0.) return;
  vec2 d=(sun-vUv)*.9/20.; float j=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))), w=1.; vec3 s=vec3(0.);
  for(int i=0;i<20;i++){ vec2 u=vUv+d*(float(i)+j); if(textureLod(tD,u,0.).r>=1.) { vec3 b=textureLod(tC,u,0.).rgb; s+=min(max(b-1.1,0.),vec3(3.))*w*smoothstep(.6,.0,length(u-sun)); }; w*=.965; }
  vec2 out2=max(abs(sun-.5)-.5,0.);
  o=vec4(s/20.*power*vec3(1.,.66,.34)*smoothstep(.7,0.,length(out2)),1.); // fades as the sun leaves the picture
}`;

const COMBINE = /* glsl */ `
out vec4 o; in vec2 vUv; uniform sampler2D tC,tD,tR,tI,tS; uniform vec2 px; uniform vec2 range;
void main(){
  vec4 c=textureLod(tC,vUv,0.);
  float d=textureLod(tD,vUv,0.).r, z=range.x*range.y/(range.y-d*(range.y-range.x)), sum=0., ao=0.; vec4 r=vec4(0.);
  if(d<1.) for(int y=-1;y<=2;y++) for(int x=-1;x<=2;x++){
    vec2 u=vUv+(vec2(x,y)-.5)*px; vec2 i=textureLod(tI,u,0.).rg; float w=1./(.02+abs(i.y-z)/z*6.);
    ao+=i.x*w; r+=textureLod(tR,u,0.)*w; sum+=w;
  } else { ao=1.; sum=1.; }
  ao/=sum; r/=sum;
  float wet=clamp(1.-c.a,0.,1.);
  vec3 k=c.rgb*mix(vec3(1.),vec3(ao)*mix(vec3(.86,.92,1.06),vec3(1.),ao),.92);
  k=k*(1.-r.a*wet)+r.rgb*wet;
  o=vec4(k+textureLod(tS,vUv,0.).rgb,1.);
}`;

/** Final image: speed blur, lens fringe, filmic curve, split-tone grade, vignette, grain. */
const FINISH = /* glsl */ `
out vec4 o; in vec2 vUv; uniform sampler2D tC; uniform float blur,aspect,exposure,shock,night; uniform vec2 centre,px;
float r(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
vec3 curve(vec3 v){ // ACES fitted (Hill), keeps bright colours from clipping to pure hues
  v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;
  v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081);
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);
}
void main(){
  vec2 d=vUv-centre; float edge=length(d*vec2(aspect,1.));
  float k=blur*smoothstep(.3,.95,edge); vec3 c=vec3(0.);
  if(k>.001){ float j=r(gl_FragCoord.xy); for(int i=0;i<8;i++) c+=min(textureLod(tC,vUv-d*k*(float(i)+j)/8.,0.).rgb,vec3(12.)); c/=8.; }
  else {
    c=textureLod(tC,vUv,0.).rgb;
    vec3 n=min((textureLod(tC,vUv+vec2(px.x,0.),0.).rgb+textureLod(tC,vUv-vec2(px.x,0.),0.).rgb+textureLod(tC,vUv+vec2(0.,px.y),0.).rgb+textureLod(tC,vUv-vec2(0.,px.y),0.).rgb)*.25,vec3(4.));
    c=max(c+clamp((min(c,vec3(4.))-n)*.45,-.12,.12),0.); // crisp detail
  }
  if(k<=.001){ float s=edge*edge*.0016; c.r=mix(c.r,textureLod(tC,vUv-d*s,0.).r,.7); c.b=mix(c.b,textureLod(tC,vUv+d*s,0.).b,.7); }
  c=curve(c*exposure*1.7);
  c+=vec3(.2,.02,.4)*shock*smoothstep(.25,1.05,edge);
  c=mix(c,c*c*(3.-2.*c),night*.5); // deeper blacks after dark
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,1.1+night*.08);
  c*=mix(vec3(.90,.98,1.12),vec3(1.05,1.,.93),smoothstep(.02,.65,l)); // teal shadows, amber lights
  c*=1.-.42*smoothstep(.5,1.25,edge);
  c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
  o=vec4(c+(r(vUv*91.7+blur)-.5)*.014,1.);
}`;

export class Pipeline {
  private level: Quality | null = null;
  private scenic!: WebGLRenderTarget; // lit scene, alpha = 1 - wetness, with depth
  private mixed!: WebGLRenderTarget;
  private light: WebGLRenderTarget | null = null;
  private shafts: WebGLRenderTarget | null = null;
  private bloom!: UnrealBloomPass;
  private readonly quad = new FullScreenQuad();
  private readonly proj = { value: new Matrix4() }; private readonly inv = { value: new Matrix4() }; private readonly up = { value: new Vector3() };
  private readonly px = { value: new Vector2() }; private readonly range = { value: new Vector2() };
  private readonly sun = { value: new Vector2() }; private readonly power = { value: 0 };
  private lightMat: ShaderMaterial | null = null;
  private readonly shaftMat = pass(SHAFTS, { tC: { value: null }, tD: { value: null }, sun: this.sun, power: this.power });
  private readonly combine = pass(COMBINE, { tC: { value: null }, tD: { value: null }, tR: { value: null }, tI: { value: null }, tS: { value: null }, px: this.px, range: this.range });
  private readonly finish = pass(FINISH, { tC: { value: null }, blur: { value: 0 }, shock: { value: 0 }, aspect: { value: 1.7 }, exposure: { value: 1 }, night: { value: 0 }, centre: { value: new Vector2(0.5, 0.56) }, px: { value: new Vector2() } });
  private readonly dir = new Vector3();

  constructor(private renderer: WebGLRenderer, public scene: Scene, private camera: PerspectiveCamera) {
    renderer.toneMapping = NoToneMapping; // done in FINISH, after bloom
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.info.autoReset = false;
  }
  setQuality(q: Quality) {
    if (this.level === q) return;
    this.level = q;
    this.dispose();
    const L = LEVELS[q], half = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter };
    this.scenic = new WebGLRenderTarget(4, 4, { ...half, samples: L.samples });
    this.bloom = new UnrealBloomPass(new Vector2(4, 4), 0.15, 0.45, 2.5);
    if (!L.steps) return;
    this.scenic.depthTexture = new DepthTexture(4, 4, UnsignedIntType);
    this.mixed = new WebGLRenderTarget(4, 4, { ...half, depthBuffer: false });
    this.light = new WebGLRenderTarget(4, 4, { type: HalfFloatType, count: 2, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.light.textures[1].minFilter = this.light.textures[1].magFilter = NearestFilter;
    this.shafts = new WebGLRenderTarget(4, 4, { ...half, depthBuffer: false });
    this.lightMat = pass(LIGHT, { tC: { value: null }, tD: { value: null }, proj: this.proj, inv: this.inv, px: this.px, up: this.up }, { AO: L.ao, STEPS: L.steps });
  }
  private dispose() {
    this.scenic?.depthTexture?.dispose(); this.scenic?.dispose(); this.bloom?.dispose(); this.lightMat?.dispose();
    this.light?.dispose(); this.shafts?.dispose(); if (this.light) this.mixed.dispose();
    this.light = this.shafts = this.lightMat = null;
  }
  resize(w: number, h: number, ratio: number) {
    const W = Math.max(2, Math.floor(w * ratio)), H = Math.max(2, Math.floor(h * ratio)), hw = Math.ceil(W / 2), hh = Math.ceil(H / 2);
    this.scenic.setSize(W, H);
    this.bloom.setSize(hw, hh);
    if (this.light) { this.mixed.setSize(W, H); this.light.setSize(hw, hh); this.shafts!.setSize(Math.ceil(W / 4), Math.ceil(H / 4)); }
    this.px.value.set(1 / hw, 1 / hh);
    this.finish.uniforms.px.value.set(1 / W, 1 / H);
    this.finish.uniforms.aspect.value = w / h;
  }
  private draw(m: ShaderMaterial, to: WebGLRenderTarget | null) { this.quad.material = m; this.renderer.setRenderTarget(to); this.quad.render(this.renderer); }
  private feed(m: ShaderMaterial) { m.uniforms.tC.value = this.scenic.texture; m.uniforms.tD.value = this.scenic.depthTexture; return m; }

  /** @param speed 0..1 amount of motion blur */
  render(speed: number, shock = 0) {
    const R = this.renderer, cam = this.camera;
    R.info.reset();
    R.setRenderTarget(this.scenic);
    R.render(this.scene, cam);
    let image = this.scenic;
    if (this.light && this.shafts && this.lightMat) {
      this.proj.value.copy(cam.projectionMatrix); this.inv.value.copy(cam.projectionMatrixInverse);
      this.up.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse);
      this.range.value.set(cam.near, cam.far);
      const d = this.dir.copy(theme.sun).transformDirection(cam.matrixWorldInverse);
      this.power.value = Math.max(0, -d.z - 0.25) * 0.035 * theme.shafts;
      if (this.power.value) { d.applyMatrix4(cam.projectionMatrix); this.sun.value.set(d.x * 0.5 + 0.5, d.y * 0.5 + 0.5); }
      this.draw(this.feed(this.lightMat), this.light);
      this.draw(this.feed(this.shaftMat), this.shafts);
      const u = this.feed(this.combine).uniforms;
      u.tR.value = this.light.textures[0]; u.tI.value = this.light.textures[1]; u.tS.value = this.shafts.texture;
      this.draw(this.combine, this.mixed);
      image = this.mixed;
    }
    this.bloom.strength = theme.bloom; this.bloom.threshold = theme.shafts ? 2.5 : 1.1;
    if (LEVELS[this.level!].bloom) this.bloom.render(R, image, image, 0, false);
    this.finish.uniforms.tC.value = image.texture;
    this.finish.uniforms.shock.value = shock;
    this.finish.uniforms.night.value = 1 - theme.shafts;
    this.finish.uniforms.blur.value = speed * 0.085;
    this.draw(this.finish, null);
  }
}
