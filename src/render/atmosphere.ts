import { Color, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, ShaderChunk, ShaderMaterial, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three';

/** Sunset over the ocean, just after rain. */
export const SUN = new Vector3(-0.66, 0.27, -0.7).normalize();
export const SUN_COLOR = new Color(1, 0.62, 0.33);
export const HAZE = new Color(0.5, 0.43, 0.5);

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

/** Renders the sky once on the GPU: a sharp background and a blurred reflection probe. */
export function createSky(renderer: WebGLRenderer) {
  const mat = new ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: SKY, uniforms: { sun: { value: SUN }, disc: { value: 60 } }, depthTest: false, toneMapped: false });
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
  const pmrem = new PMREMGenerator(renderer), environment = pmrem.fromEquirectangular(probe.texture).texture;
  pmrem.dispose(); probe.dispose(); quad.geometry.dispose(); mat.dispose();
  return { background: background.texture, environment };
}

/** Aerial perspective: distance haze that glows toward the sun. Patches every fogged material. */
export function installHaze() {
  // Keep sun glints within what bloom can handle.
  ShaderChunk.opaque_fragment = ShaderChunk.opaque_fragment.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'gl_FragColor = vec4( min( outgoingLight, vec3( 5. ) ), diffuseColor.a );');
  const v = (x: number) => x.toFixed(4);
  ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogDir;\n#endif';
  ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogDir=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;\n#endif';
  ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor; varying vec3 vFogDir;\n#ifdef FOG_EXP2\nuniform float fogDensity;\n#else\nuniform float fogNear; uniform float fogFar;\n#endif\n#endif';
  ShaderChunk.fog_fragment = `#ifdef USE_FOG
  { float fd=length(vFogDir); float fk=1.-exp(-pow(fd*.00062,1.3));
    float fs=pow(max(dot(vFogDir/max(fd,.001),vec3(${v(SUN.x)},${v(SUN.y)},${v(SUN.z)})),0.),3.);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*.8+vec3(.85,.30,.05)*fs,fk); }
#endif`;
}
