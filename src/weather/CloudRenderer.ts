import { BackSide, BoxGeometry, Color, GLSL3, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RepeatWrapping, ShaderMaterial, UnsignedByteType, Vector2, Vector3, Vector4, WebGL3DRenderTarget, WebGLRenderTarget, type IUniform, type WebGLRenderer } from 'three';
import { LEVELS, type Quality } from '../config/quality';
import { lerp, smoothstep } from '../core/math';
import type { Daylight } from './daylight';
import { AIR, CLOUDS, COMPOSE, NOISE, PANO, VERT } from './sky.glsl';
import type { WeatherSystem } from './WeatherSystem';

const NOISE_SIZE = 64;
type Uniforms = Record<string, IUniform>;

/**
 * Clouds are marched into a panorama, one tile per frame, and two finished
 * panoramas are cross-faded. The cost per frame is small and constant, and the
 * same sky feeds the haze, the lakes, wet roads and paintwork.
 */
export class CloudRenderer {
  readonly dome: Mesh;
  /** Small, soft copy of the whole sky for haze and reflections. */
  readonly env = new WebGLRenderTarget(256, 64, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, depthBuffer: false });
  /** Shared by every shader that needs the sky. */
  readonly sky: Uniforms;
  private noise: WebGL3DRenderTarget;
  private panos: WebGLRenderTarget[] = [];
  private march!: ShaderMaterial;
  private readonly envMat: ShaderMaterial;
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly ortho = new OrthographicCamera();
  private readonly marchUniforms: Uniforms;
  private tile = 0; private tiles: readonly [number, number] = [8, 4];
  private stale = true;
  private readonly keep = new Vector4(); private readonly keepScissor = new Vector4();

  constructor(private renderer: WebGLRenderer) {
    this.quad.frustumCulled = false;
    this.noise = this.makeNoise();
    this.sky = {
      uSun: { value: new Vector3() }, uMoon: { value: new Vector3() }, uZenith: { value: new Color() }, uHorizon: { value: new Color() }, uGlow: { value: new Color() }, uNight: { value: 0 },
      tPanoA: { value: null }, tPanoB: { value: null }, uFade: { value: 1 }, uTexel: { value: new Vector2() }, uFlash: { value: new Vector4(0, 1, 0, 0) }, uFlashTint: { value: new Color(1.5, 1.7, 2.6) },
    };
    this.marchUniforms = {
      ...this.sky, tNoise: { value: this.noise.texture }, uKey: { value: new Vector3() }, uKeyLight: { value: new Color() }, uAmbient: { value: new Color() }, uDrift: { value: new Vector2() },
      uCover: { value: 0 }, uThick: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 }, uJitter: { value: 0 }, uHazeDist: { value: 15000 },
      uCell: { value: [new Vector4(1, 0, 1, 1), new Vector4(1, 0, 1, 1)] }, uCellB: { value: [new Vector4(), new Vector4()] },
    };
    this.envMat = new ShaderMaterial({ uniforms: this.sky, vertexShader: VERT, fragmentShader: `varying vec2 vUv; ${PANO} ${AIR} ${COMPOSE} void main(){ vec3 d=unpano(vUv); gl_FragColor=vec4(skyAt(d)+uGlow*pow(max(dot(d,uSun),0.),60.)*cloudsAt(d).a*1.5,1.); }`, depthTest: false, depthWrite: false });
    const mat = new ShaderMaterial({
      uniforms: { ...this.sky, uClock: { value: 0 } }, side: BackSide, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }',
      fragmentShader: /* glsl */ `varying vec3 vDir; uniform float uClock; ${PANO} ${AIR} ${COMPOSE}
      float hs(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){
        vec3 d=normalize(vDir), c; vec4 cl=cloudsSoft(d); float a=cl.a; c=skyWith(d,cl);
        if(d.y>-.01){
          float s=dot(d,uSun); c+=a*uGlow*vec3(5.,5.5,6.)*smoothstep(.99982,.99994,s)*smoothstep(-.03,.01,uSun.y);
          if(uNight>.01){
            vec3 g=d*190., i=floor(g), f=fract(g)-.5; float h=hs(i); vec3 o=(vec3(hs(i+3.),hs(i+7.),hs(i+11.))-.5)*.6;
            float st=smoothstep(.16,.0,length(f-o))*step(.962,h)*(.35+.65*fract(h*91.))*(.75+.25*sin(uClock*3.+h*900.));
            c+=a*uNight*st*mix(vec3(1.1,.95,.8),vec3(.75,.9,1.3),fract(h*37.))*1.3*smoothstep(0.,.2,d.y);
            vec3 m=normalize(uMoon); float md=dot(d,m), disc=smoothstep(.99965,.99975,md);
            vec3 mx=normalize(cross(m,vec3(0.,1.,0.))), my=cross(mx,m); vec2 mq=vec2(dot(d,mx),dot(d,my))*42.; float mr=.75+.25*sin(mq.x*4.+sin(mq.y*5.))*sin(mq.y*3.7+1.);
            c=mix(c,vec3(1.15,1.12,1.)*mr*(.55+.45*smoothstep(-1.,.8,mq.x+mq.y)),disc*a*uNight);
          }
        }
        gl_FragColor=vec4(c,1.);
      }`,
    });
    this.dome = new Mesh(new BoxGeometry(10, 10, 10), mat);
    this.dome.frustumCulled = false; this.dome.renderOrder = 1000;
  }

  private makeNoise() {
    const n = NOISE_SIZE, rt = new WebGL3DRenderTarget(n, n, n, { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    rt.texture.wrapS = rt.texture.wrapT = rt.texture.wrapR = RepeatWrapping;
    const m = new ShaderMaterial({ vertexShader: VERT, fragmentShader: NOISE, uniforms: { slice: { value: 0 } }, depthTest: false, depthWrite: false });
    this.quad.material = m;
    for (let i = 0; i < n; i++) { m.uniforms.slice.value = (i + 0.5) / n; this.renderer.setRenderTarget(rt, i); this.renderer.render(this.quad, this.ortho); }
    this.renderer.setRenderTarget(null); m.dispose();
    return rt;
  }

  setQuality(q: Quality) {
    const L = LEVELS[q];
    for (const p of this.panos) p.dispose();
    this.march?.dispose();
    this.tiles = L.tiles; this.tile = 0; this.stale = true;
    this.panos = [0, 1, 2].map(() => new WebGLRenderTarget(L.pano[0], L.pano[1], { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, depthBuffer: false }));
    this.march = new ShaderMaterial({ uniforms: this.marchUniforms, vertexShader: VERT.replace('varying', 'out'), fragmentShader: 'layout(location=0) out highp vec4 outColor;\n' + CLOUDS.replace('varying', 'in').replace('gl_FragColor', 'outColor'), glslVersion: GLSL3, defines: { CELL_STEPS: L.march[0], LAYER_STEPS: L.march[1], LIGHT_STEPS: L.march[2] }, depthTest: false, depthWrite: false });
    this.sky.uTexel.value.set(1 / L.pano[0], 1 / L.pano[1]);
    this.link();
  }
  private link() { this.sky.tPanoA.value = this.panos[0].texture; this.sky.tPanoB.value = this.panos[1].texture; }
  /** Redraw everything at the next update: the weather or the clock jumped. */
  reset() { this.stale = true; }

  update(w: WeatherSystem, light: Daylight, at: { x: number; z: number }, clock: number) {
    const s = this.sky, m = this.marchUniforms;
    s.uSun.value.copy(light.sun); s.uMoon.value.copy(light.moon); s.uZenith.value.copy(light.zenith); s.uHorizon.value.copy(light.horizon); s.uGlow.value.copy(light.glow); s.uNight.value = light.night;
    (this.dome.material as ShaderMaterial).uniforms.uClock.value = clock;
    if (this.tile === 0 || this.stale) { // everything a panorama depends on stays fixed while it is drawn
      m.uKey.value.copy(light.key); m.uKeyLight.value.copy(light.keyLight); m.uAmbient.value.copy(light.ambient);
      m.uDrift.value.set(w.driftX - at.x, w.driftZ - at.z);
      m.uCover.value = w.now.cover; m.uThick.value = w.now.thick; m.uRain.value = w.now.rain; m.uTime.value = clock;
      m.uHazeDist.value = lerp(900, 17000, smoothstep(200, 15000, w.now.visibility) ** 0.7);
      for (let i = 0; i < 2; i++) {
        const c = w.cells[i], A = m.uCell.value[i] as Vector4, B = m.uCellB.value[i] as Vector4, v = c ? Math.hypot(c.vx, c.vz) || 1 : 1;
        if (c) { A.set(c.x - at.x, c.z - at.z, c.radius, c.top); B.set(c.strength, c.vx / v, c.vz / v, 1); } else { A.set(1e5, 0, 1, 1); B.set(0, 1, 0, 0); }
      }
    }
    const R = this.renderer, [cols, rows] = this.tiles, total = cols * rows, target = R.getRenderTarget(), auto = R.autoClear;
    R.getViewport(this.keep); R.getScissor(this.keepScissor); const scissor = R.getScissorTest();
    R.autoClear = false;
    this.quad.material = this.march;
    for (let pass = this.stale ? 2 : 1; pass > 0; pass--) {
      const rt = this.panos[2], n = this.stale ? total : 1;
      if (this.stale) this.tile = 0;
      for (let k = 0; k < n; k++) {
        const i = this.tile, w0 = rt.width / cols, h0 = rt.height / rows;
        rt.scissorTest = true; rt.scissor.set((i % cols) * w0, Math.floor(i / cols) * h0, w0, h0);
        R.setRenderTarget(rt); R.render(this.quad, this.ortho);
        this.tile = (this.tile + 1) % total;
      }
      if (this.tile === 0) { m.uJitter.value = (m.uJitter.value + 0.5) % 1; this.panos = [this.panos[1], this.panos[2], this.panos[0]]; this.link(); }
    }
    s.uFade.value = this.stale ? 1 : this.tile / total;
    this.stale = false;
    this.quad.material = this.envMat; R.setRenderTarget(this.env); R.render(this.quad, this.ortho);
    R.setRenderTarget(target); R.setViewport(this.keep); R.setScissor(this.keepScissor); R.setScissorTest(scissor); R.autoClear = auto;
  }
}
