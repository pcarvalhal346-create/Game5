import { BackSide, BoxGeometry, Color, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, ShaderChunk, ShaderMaterial, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three';

interface Theme { sun: Vector3; color: Color; power: number; haze: Color; density: number; shafts: number; bloom: number }
const THEMES: Record<'dusk' | 'night', Theme> = {
  /** Sunset over the ocean, just after rain. */
  dusk: { sun: new Vector3(-0.66, 0.27, -0.7).normalize(), color: new Color(1, 0.62, 0.33), power: 7.5, haze: new Color(0.5, 0.43, 0.5), density: 0.0006, shafts: 1, bloom: 0.15 },
  /** Rain over the city: the light comes from the streets, the clouds only give a cold wash. */
  night: { sun: new Vector3(0.35, 0.82, -0.42).normalize(), color: new Color(0.5, 0.58, 1), power: 0.7, haze: new Color(0.1, 0.05, 0.12), density: 0.002, shafts: 0, bloom: 0.3 },
};
/** The current mood; `density` above 0.001 is how the haze shader recognises the city. */
export const theme: Theme = { ...THEMES.dusk };
export const setTheme = (city: boolean) => Object.assign(theme, THEMES[city ? 'night' : 'dusk']);

/** City smog, pink on one side and teal on the other, shared by the sky and the haze. */
const SMOG = 'vec3 smog(vec3 d){ float s=d.x*.5+d.z*.35+.5; vec3 c=mix(vec3(.018,.085,.135),vec3(.20,.045,.115),clamp(s,0.,1.)); c+=vec3(.12,.045,.01)*exp(-abs(d.z+.3)*4.); return c*(.22+.78*exp(-max(d.y,0.)*5.))*exp(min(d.y,0.)*3.); }';

const SKY = /* glsl */ `
varying vec2 vUv; uniform vec3 sun; uniform float disc;
float h(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*37.); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<7;i++){ s+=a*n(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
void main(){
  float th=(vUv.y-.5)*3.14159265, ph=(vUv.x-.5)*6.2831853;
  vec3 d=vec3(cos(th)*cos(ph),sin(th),cos(th)*sin(ph));
  float up=max(d.y,0.), s=max(dot(d,sun),0.);
  float side=dot(normalize(d.xz+1e-4),normalize(sun.xz))*.5+.5; // 1 = toward the sun
  vec3 low=mix(vec3(.36,.33,.50),vec3(1.5,.66,.26),side*side), mid=mix(vec3(.24,.30,.55),vec3(.66,.46,.50),side*side);
  vec3 c=mix(low,mid,smoothstep(0.,.2,up)); c=mix(c,vec3(.17,.27,.56),smoothstep(.12,.45,up)); c=mix(c,vec3(.05,.10,.30),smoothstep(.35,1.,up));
  c+=vec3(1.4,.55,.16)*pow(s,6.)*.28+vec3(1.6,.85,.4)*pow(s,60.)*1.1;
  if(d.y>.01){
    vec2 p=d.xz/(d.y+.11)*1.05+vec2(4.,1.5);
    float k=fbm(p*.8+fbm(p*.35)*.8), dens=smoothstep(.46,.74,k), lit=fbm(p*.8+fbm(p*.35)*.8+sun.xz*.2);
    float shade=clamp((lit-.34)*2.8*dens,0.,1.);
    vec3 cloud=mix(mix(vec3(.86,.52,.50),vec3(2.1,.98,.42),side),mix(vec3(.23,.23,.36),vec3(.42,.27,.34),side),shade);
    cloud+=vec3(1.3,.5,.14)*pow(s,10.)*(1.-dens*.7);
    c=mix(c,cloud,dens*smoothstep(.01,.12,d.y)*.94);
    vec2 w=d.xz/(d.y+.05)*vec2(.5,2.2); float ci=smoothstep(.5,.85,fbm(w+9.)); // thin high streaks
    c+=mix(vec3(.3,.18,.2),vec3(.9,.42,.2),side)*ci*(1.-dens)*smoothstep(.05,.3,d.y)*.5;
  }
  if(d.y<0.) c=mix(low,vec3(.07,.065,.075),smoothstep(0.,-.1,d.y));
  c+=vec3(1.,.66,.36)*smoothstep(.9991,.9996,s)*disc;
  gl_FragColor=vec4(c,1.);
}`;

const CITY_SKY = /* glsl */ `
varying vec2 vUv; ${SMOG}
float h(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*37.); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*n(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
void main(){
  float th=(vUv.y-.5)*3.14159265, ph=(vUv.x-.5)*6.2831853;
  vec3 d=vec3(cos(th)*cos(ph),sin(th),cos(th)*sin(ph)), hz=smog(vec3(d.x,0.,d.z)), c=smog(d)+vec3(.006,.008,.024);
  if(d.y>.01){ // clouds lit from below by the streets
    vec2 p=d.xz/(d.y+.16)*1.1+vec2(7.,2.); float k=fbm(p*.9+fbm(p*.4)*.9), dens=smoothstep(.36,.72,k);
    c=mix(c,smog(vec3(d.x,.12,d.z))*(1.2+2.2*k*k)+vec3(.012,.012,.03),dens*smoothstep(.02,.2,d.y)*.9);
  }
  for(int l=0;l<3;l++){ // skyline beyond the last towers
    float f=float(l), w=90.+f*46., x=(ph/6.2831853+.5)*w+f*7.3, id=floor(x), q=fract(x), r=h(vec2(id,f+3.));
    float top=(.05+.16*r*r+.05*n(vec2(ph*2.+f*9.,f)))*(1.2-f*.24); if(r>.82) top+=.05*step(abs(q-.5),.06);
    if(d.y<top&&q>.04&&d.y>-.2){
      vec3 b=mix(vec3(.008,.009,.018),hz,.72-f*.17);
      vec2 g=vec2(q*(9.+floor(r*8.)),d.y*(190.+f*30.)), i=floor(g), u=fract(g);
      float on=step(.8-.12*f,h(i+vec2(id*7.,f*31.)))*step(.2,u.x)*step(.3,u.y);
      b+=mix(vec3(1.,.6,.25),vec3(.35,.75,1.),step(.5,h(vec2(id,9.))))*on*(.12+.16*f);
      if(h(vec2(id,17.))>.86) b+=mix(vec3(1.,.05,.4),vec3(.05,.8,1.),step(.5,r))*.55*smoothstep(.12,.0,abs(q-.08));
      c=b;
    }
  }
  if(d.y<0.) c=mix(c,hz*.6,smoothstep(0.,-.12,d.y));
  gl_FragColor=vec4(c,1.);
}`;

/** Renders the sky once on the GPU: a sharp background and a blurred reflection probe. */
export function createSky(renderer: WebGLRenderer, city = false) {
  const mat = new ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: city ? CITY_SKY : SKY, uniforms: { sun: { value: theme.sun }, disc: { value: 60 } }, depthTest: false, toneMapped: false });
  const quad = new Mesh(new PlaneGeometry(2, 2), mat), cam = new OrthographicCamera();
  quad.frustumCulled = false;
  const bake = (w: number, disc: number) => {
    const rt = new WebGLRenderTarget(w, w / 2, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, depthBuffer: false });
    rt.texture.mapping = EquirectangularReflectionMapping;
    mat.uniforms.disc.value = disc;
    renderer.setRenderTarget(rt); renderer.render(quad, cam); renderer.setRenderTarget(null);
    return rt;
  };
  const background = bake(3072, 60), probe = bake(512, 5);
  const pmrem = new PMREMGenerator(renderer), environment = pmrem.fromEquirectangular(probe.texture);
  pmrem.dispose(); probe.dispose(); quad.geometry.dispose(); mat.dispose();
  // Drawn as a box around the camera, after everything solid. `scene.background` would keep a second, cubic copy (over 100 MB).
  const shade = new ShaderMaterial({
    uniforms: { tSky: { value: background.texture } }, depthWrite: false, side: BackSide, toneMapped: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }',
    fragmentShader: 'varying vec3 vDir; uniform sampler2D tSky; void main(){ vec3 d=normalize(vDir); gl_FragColor=vec4(textureLod(tSky,vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5),0.).rgb,1.); }',
  });
  const dome = new Mesh(new BoxGeometry(10, 10, 10), shade);
  dome.frustumCulled = false; dome.renderOrder = 1000;
  return { dome, environment: environment.texture, dispose: () => { background.dispose(); environment.dispose(); environment.texture.dispose(); } };
}

/** Aerial perspective: distance haze that glows toward the sun. Patches every fogged material. */
export function installHaze() {
  // Keep sun glints within what bloom can handle.
  ShaderChunk.opaque_fragment = ShaderChunk.opaque_fragment.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'gl_FragColor = vec4( min( outgoingLight, vec3( 5. ) ), diffuseColor.a );');
  const v = (x: number) => x.toFixed(4), SUN = THEMES.dusk.sun;
  ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogDir;\n#endif';
  ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogDir=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;\n#endif';
  ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor; varying vec3 vFogDir;\n#ifdef FOG_EXP2\nuniform float fogDensity;\n#else\nuniform float fogNear; uniform float fogFar;\n#endif\n' + SMOG + '\n#endif';
  ShaderChunk.fog_fragment = `#ifdef USE_FOG
  { float fd=length(vFogDir);
    if(fogDensity>.001) gl_FragColor.rgb=mix(gl_FragColor.rgb,smog(vFogDir/max(fd,.001)),1.-exp(-pow(fd*.0019,1.35)));
    else { float fk=1.-exp(-pow(fd*.00062,1.3));
    float fs=pow(max(dot(vFogDir/max(fd,.001),vec3(${v(SUN.x)},${v(SUN.y)},${v(SUN.z)})),0.),3.);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*.8+vec3(.85,.30,.05)*fs,fk); } }
#endif`;
}
