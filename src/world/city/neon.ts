import { Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, type Texture } from 'three';
import { clock, GLOW, patch, replace } from '../../render/materials';
import type { TrackPath } from '../../track/TrackPath';

export const C = {
  cyan: new Color(0.05, 0.75, 1), pink: new Color(1, 0.05, 0.42), amber: new Color(1, 0.4, 0.06), violet: new Color(0.42, 0.1, 1),
  green: new Color(0.08, 1, 0.42), red: new Color(1, 0.07, 0.06), white: new Color(0.75, 0.88, 1), blue: new Color(0.08, 0.25, 1),
};
/** Two leading colours for every stretch of road, so each district has its own mood. */
const DISTRICTS: ReadonlyArray<readonly [number, Color, Color]> = [[0, C.cyan, C.pink], [0.2, C.amber, C.pink], [0.36, C.violet, C.cyan], [0.52, C.blue, C.cyan], [0.64, C.green, C.violet], [0.8, C.pink, C.amber], [0.93, C.cyan, C.pink]];
export const district = (p: TrackPath, i: number) => { const f = i / p.n; let d = DISTRICTS[0]; for (const e of DISTRICTS) if (f >= e[0]) d = e; return { left: d[1], right: d[2] }; };

/** Every lamp and sign near the road; sampled once per vertex when the road is built. */
export class LightMap {
  private readonly cells: Array<Array<[number, number, number, number, number, number]>>;
  private readonly size = 8;
  constructor(private path: TrackPath) { this.cells = Array.from({ length: Math.ceil(path.n / this.size) }, () => []); }
  add(i: number, x: number, y: number, z: number, c: Color, power: number) { this.cells[Math.floor((((i % this.path.n) + this.path.n) % this.path.n) / this.size)].push([x, y, z, c.r * power, c.g * power, c.b * power]); }
  /** Light falling on an upward-facing point near sample i. */
  sample(i: number, x: number, y: number, z: number, out: Color) {
    const n = this.cells.length, k = Math.floor(i / this.size);
    for (let d = -3; d <= 3; d++) for (const l of this.cells[(k + d + n) % n]) {
      const dx = l[0] - x, dy = l[1] - y, dz = l[2] - z, q = dx * dx + dy * dy + dz * dz;
      if (q > 2500 || dy < 0) continue;
      const e = (0.25 + (0.75 * dy) / Math.sqrt(q + 0.01)) / (q + 6) * (1 - q / 2500);
      out.r += l[3] * e; out.g += l[4] * e; out.b += l[5] * e;
    }
    return out;
  }
}

/** Tubes, strips and lamps: vertex colour times strength, bright enough to bloom. */
export const tubes = (strength: number) => patch(new MeshBasicMaterial({ vertexColors: true, color: new Color(strength, strength, strength) }), 'tubes', (s) => {
  // Right beside the lens a tube would flood the picture with its bloom, so it dims as it passes.
  s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nvarying float vNear;'], ['project_vertex', '#include <project_vertex>\nvNear=length(mvPosition.xyz);']]);
  s.fragmentShader = replace(s.fragmentShader, [['common', '#include <common>\nvarying float vNear;'], ['color_fragment', '#include <color_fragment>\ndiffuseColor.rgb*=mix(.22,1.,smoothstep(3.,26.,vNear));']]);
});

/** Lit signs with a nervous flicker. */
export function signMaterial(map: Texture, strength: number) {
  const m = new MeshBasicMaterial({ map, vertexColors: true, color: new Color(strength, strength, strength) });
  return patch(m, 'sign', (s) => {
    s.uniforms.uTime = clock;
    s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nvarying float vSeed;'], ['begin_vertex', '#include <begin_vertex>\nvSeed=fract(dot(floor(position*.05),vec3(.137,.219,.317)));']]);
    s.fragmentShader = replace(s.fragmentShader, [['common', '#include <common>\nvarying float vSeed; uniform float uTime;'], ['map_fragment', `#include <map_fragment>
      { float t=uTime*(2.+vSeed*3.)+vSeed*40.; float bad=step(.86,fract(vSeed*7.3)); diffuseColor.rgb*=(.93+.07*sin(uTime*50.+vSeed*9.))*(1.-bad*.75*step(.72,fract(sin(floor(t*3.))*91.7))); }`]]);
  });
}

/** Light sculptures: rim glow, scan lines and a slow glitch. Additive, never written to depth. */
export function hologram(color: Color, map: Texture | null = null, swim = 0) {
  const m = new MeshBasicMaterial({ ...GLOW, map, color, side: DoubleSide, fog: false, vertexColors: !!map });
  return patch(m, `holo${swim}${map ? 'm' : ''}`, (s) => {
    s.uniforms.uTime = clock;
    s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nuniform float uTime; varying vec3 vWP; varying float vRim;'], ['begin_vertex', `#include <begin_vertex>
      ${swim ? `transformed.x+=sin(position.z*.13-uTime*2.4)*(1.4+max(0.,position.z+8.)*.09)*${swim.toFixed(2)};` : ''}
      { vec4 wp=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        wp=instanceMatrix*wp;
      #endif
        wp=modelMatrix*wp; vWP=wp.xyz; vec3 hn=normalize(mat3(modelMatrix)*normal); vRim=1.-abs(dot(hn,normalize(cameraPosition-wp.xyz))); }`]]);
    s.fragmentShader = replace(s.fragmentShader, [['common', '#include <common>\nuniform float uTime; varying vec3 vWP; varying float vRim;'], ['map_fragment', `#include <map_fragment>
      { float scan=.62+.38*sin(vWP.y*5.5-uTime*7.), band=smoothstep(.96,1.,sin(vWP.y*.17-uTime*.9)), far=exp(-length(vWP-cameraPosition)*.0022);
        ${map ? 'diffuseColor.a*=(.85+band)*scan*far; diffuseColor.rgb*=1.+band*.6;' : 'diffuseColor.a*=(.10+pow(vRim,2.2)*1.1+band*.5)*scan*far;'} }`]]);
  });
}

/**
 * Tower skin computed in the shader: window grid with lit rooms, light bands, neon edges and
 * the glow that rises from the street. Instance colour is the building's neon.
 */
export function towerMaterial(street: number) {
  const m = new MeshStandardMaterial({ roughness: 0.34, metalness: 0.35, envMapIntensity: 0.9 });
  return patch(m, 'tower', (s) => {
    s.uniforms.uStreet = { value: street };
    s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nvarying vec3 vB; varying vec3 vBN; flat varying vec2 vHalf; flat varying float vSeed; varying float vWY; varying vec3 vEye;'], ['begin_vertex', `#include <begin_vertex>
      { vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vB=position*sc; vBN=normal; vHalf=vec2(sc.x,sc.z)*.5; vSeed=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*4375.85); vec4 wp=instanceMatrix*vec4(position,1.); vWY=wp.y; vec3 e=wp.xyz-cameraPosition; vEye=vec3(dot(e,instanceMatrix[0].xyz)/sc.x,e.y,dot(e,instanceMatrix[2].xyz)/sc.z); }`]]);
    s.fragmentShader = replace(s.fragmentShader, [
      ['common', `#include <common>
        varying vec3 vB; varying vec3 vBN; flat varying vec2 vHalf; flat varying float vSeed; varying float vWY; varying vec3 vEye; uniform float uStreet; vec3 gNeon;
        float bh(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*37.); }`],
      ['color_fragment', 'gNeon=vColor.rgb; float panel=bh(floor(vec2(vB.x+vB.z,vB.y)/vec2(6.,11.))+vSeed*50.); diffuseColor.rgb=mix(vec3(.012,.015,.024),vec3(.04,.036,.046),vSeed)*(.6+panel*.8);'],
      ['emissivemap_fragment', `
        vec3 bn=normalize(vBN);
        if(abs(bn.y)<.6){
          vec3 bt=normalize(vec3(-bn.z,1e-4,bn.x)); vec2 q=vec2(dot(vB,bt),vB.y);
          vec2 cell=vSeed<.3?vec2(1.7,3.4):vSeed<.65?vec2(3.1,3.7):vec2(5.6,3.3);
          vec2 g=q/cell, id=floor(g), f=fract(g), fw=max(fwidth(g),1e-4);
          float far=clamp(max(fw.x,fw.y)*1.7-.3,0.,1.);
          vec2 w=smoothstep(vec2(.1,.2)-fw,vec2(.1,.2)+fw,f)*(1.-smoothstep(vec2(.9,.8)-fw,vec2(.9,.8)+fw,f));
          float h=bh(id+vSeed*91.), h2=bh(id.yx*1.7+vSeed*13.), dens=.10+.42*pow(bh(vec2(id.y,vSeed*37.)),2.);
          float on=mix(step(1.-dens,h),dens,far), win=mix(w.x*w.y,.46,far);
          vec3 room=mix(vec3(1.,.62,.26),vec3(.42,.72,1.),step(.62,h2)); room=mix(room,gNeon,step(.9,h2)*.8);
          float blind=mix(1.,.35+.65*step(h2,f.y),step(.5,fract(h2*9.)));
          float power=on*(.25+1.9*h2*h2); vec3 e=room*win*power*blind;
          if(far<.5&&w.x*w.y>0.){ // close up: a real room behind the glass
            vec3 r=vec3(dot(vEye,bt)/cell.x,vEye.y/cell.y,max(-dot(vEye,bn)/cell.x,1e-3)), P=vec3(f,0.), B=vec3(step(0.,r.xy),1.3);
            vec3 T=(B-P)/r; float t=min(min(T.x,T.y),T.z); vec3 H=P+r*t; // hit point: side wall, floor or ceiling, back wall
            float back=step(T.z,t+1e-4), flat1=(1.-back)*step(T.y,t+1e-4), up1=step(.5,H.y);
            float lampx=exp(-pow((H.x-.5)*4.,2.)-pow((H.z-.6)*4.,2.));
            vec3 paint=mix(room,vec3(dot(room,vec3(.33))),.35)*(.35+.65*exp(-H.z*1.1));
            float item=back*step(.45,bh(floor(vec2(H.x*5.,h2*40.))+id))*step(H.y,.25+.4*bh(floor(vec2(H.x*5.,3.))+id)); // furniture against the wall
            paint*=1.-.4*item; paint+=flat1*up1*lampx*room*5.; paint*=mix(1.,.45,flat1*(1.-up1));
            vec3 deep=paint*power*1.25*w.x*w.y*blind;
            e=mix(deep,e,smoothstep(.15,.5,far));
          }
          e+=vec3(.35,.5,.8)*win*(1.-on)*.012; // unlit glass
          float gap=vSeed<.5?11.:23., by=abs(fract(id.y/gap+.5/gap)-.5/gap)*gap, line=smoothstep(.5,.0,by)*smoothstep(.24+fw.y,.24-fw.y,abs(f.y-.08));
          e+=gNeon*line*mix(1.7,.8,far);
          float hw=abs(bn.x)>.5?vHalf.y:vHalf.x, ed=hw-abs(q.x), lit=step(.55,fract(vSeed*7.7));
          float ew=fwidth(q.x)+.02; e+=gNeon*lit*smoothstep(.2+ew,.2-ew*.5,ed)*step(0.,ed)*2.2;
          float sy=vWY-uStreet; e+=(diffuseColor.rgb*5.+.004)*mix(gNeon,vec3(.9,.45,.5),.35)*exp(-max(sy,0.)/26.)*exp(min(sy,0.)/60.)*1.5;
          // Ledges between floors, lit from the street.
          float ledge=smoothstep(.07,.0,f.y)-smoothstep(.93,1.,f.y);
          e+=gNeon*max(0.,-ledge)*.05*(1.-far)*exp(-max(sy-50.,0.)/40.); diffuseColor.rgb*=1.-.6*max(0.,ledge)*(1.-far);
          totalEmissiveRadiance+=e;
        } else { // roofs: a warning lamp and a faint rim
          vec2 rr=abs(vec2(vB.x,vB.z)); totalEmissiveRadiance+=gNeon*.8*step(min(vHalf.x-rr.x,vHalf.y-rr.y),.4)+vec3(5.,.15,.08)*step(length(rr),.7);
        }`],
      ['aomap_fragment', 'reflectedLight.indirectDiffuse*=.25;'],
    ]);
  });
}
