import { Color, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, ShaderChunk, ShaderMaterial, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three';

/** Late-afternoon light over the ocean. */
export const SUN = new Vector3(-0.74, 0.46, 0.3).normalize();
export const SUN_COLOR = new Color(1, 0.8, 0.58);
export const HAZE = new Color(0.62, 0.72, 0.84);

const SKY = /* glsl */ `
varying vec2 vUv; uniform vec3 sun; uniform float disc;
float h(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*37.); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<7;i++){ s+=a*n(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
void main(){
  float th=(vUv.y-.5)*3.14159265, ph=(vUv.x-.5)*6.2831853;
  vec3 d=vec3(cos(th)*cos(ph),sin(th),cos(th)*sin(ph));
  float up=max(d.y,0.), s=max(dot(d,sun),0.);
  vec3 c=mix(vec3(.62,.72,.84),vec3(.20,.42,.78),smoothstep(0.,.22,up));
  c=mix(c,vec3(.055,.17,.46),smoothstep(.12,.85,up));
  c+=vec3(1.,.62,.3)*pow(s,5.)*.38*(1.-up*.6)+vec3(1.,.75,.45)*pow(s,40.)*.7;
  if(d.y>.015){
    vec2 p=d.xz/(d.y+.09)*1.05+vec2(4.,1.5);
    float k=fbm(p*.9), dens=smoothstep(.5,.74,k), lit=fbm(p*.9+sun.xz*.22);
    vec3 cloud=mix(vec3(1.25,1.08,.92),vec3(.5,.56,.68),clamp((lit-.36)*2.6*dens,0.,1.));
    cloud+=vec3(1.4,.85,.45)*pow(s,8.)*.8*(1.-dens*.6);
    c=mix(c,cloud,dens*smoothstep(.015,.14,d.y)*.92);
  }
  if(d.y<0.) c=mix(vec3(.62,.72,.84),vec3(.16,.17,.14),smoothstep(0.,-.12,d.y))+vec3(1.,.62,.3)*pow(s,5.)*.2;
  c+=vec3(1.,.82,.6)*smoothstep(.9994,.9998,s)*disc;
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
  { float fd=length(vFogDir); float fk=1.-exp(-pow(fd*.00058,1.35));
    float fs=pow(max(dot(vFogDir/max(fd,.001),vec3(${v(SUN.x)},${v(SUN.y)},${v(SUN.z)})),0.),4.);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor+vec3(.36,.2,.07)*fs,fk); }
#endif`;
}
