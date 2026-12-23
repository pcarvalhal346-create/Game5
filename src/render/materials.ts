import { DoubleSide, MeshStandardMaterial, type MeshStandardMaterialParameters, type Texture } from 'three';
import type { Surface } from '../world/textures';

export const clock = { value: 0 }; // seconds, shared by wind and water

export const pbr = (s: Surface, extra: MeshStandardMaterialParameters = {}) => new MeshStandardMaterial({ ...s, vertexColors: true, roughness: 1, ...extra });
export const plain = (extra: MeshStandardMaterialParameters = {}) => new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, ...extra });

const replace = (src: string, pairs: Array<[string, string]>) => pairs.reduce((s, [a, b]) => s.replace(`#include <${a}>`, b), src);

/** Landscape: world-space grass and rock detail, blended by slope, over vertex colours. */
export function groundMaterial(grass: Surface, rock: Surface) {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { gMap: { value: grass.map }, gNor: { value: grass.normalMap }, rMap: { value: rock.map }, rNor: { value: rock.normalMap } });
    s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;'], ['begin_vertex', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz; vWN=mat3(modelMatrix)*normal;']]);
    s.fragmentShader = replace(s.fragmentShader, [
      ['common', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform sampler2D gMap,gNor,rMap,rNor; float gRock; vec2 gSide; bool gX;'],
      ['color_fragment', `#include <color_fragment>
        vec3 wn=normalize(vWN); gRock=smoothstep(.86,.66,wn.y); gX=abs(wn.x)>abs(wn.z); gSide=(gX?vWP.zy:vWP.xy)/vec2(11.,-11.);
        vec3 g1=texture2D(gMap,vWP.xz/3.1).rgb, g2=texture2D(gMap,vWP.zx/23.).rgb;
        vec3 rk=texture2D(rMap,gSide).rgb*texture2D(rMap,gSide*.23+.4).rgb*6.;
        diffuseColor.rgb*=mix(g1*g2*17.,rk*2.2,gRock);`],
      ['normal_fragment_maps', `
        vec3 gn=texture2D(gNor,vWP.xz/3.1).xyz*2.-1., rn=texture2D(rNor,gSide).xyz*2.-1.;
        vec3 wn2=normalize(vWN+mix(vec3(gn.x,0.,gn.y)*.55,gX?vec3(0.,-rn.y,rn.x):vec3(rn.x,-rn.y,0.),gRock));
        normal=normalize((viewMatrix*vec4(wn2,0.)).xyz);`],
    ]);
  };
  return m;
}

/** Leaf cards: soft crown lighting, wind, a little light through the leaves. */
export function plantMaterial(map: Texture, alphaMap: Texture) {
  const m = new MeshStandardMaterial({ map, alphaMap, alphaTest: 0.42, side: DoubleSide, vertexColors: true, roughness: 0.85, envMapIntensity: 0.7 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = clock;
    s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nuniform float uTime;'], ['begin_vertex', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { vec3 o=instanceMatrix[3].xyz; float w=max(position.y,0.)*.014; transformed.x+=sin(uTime*1.7+o.x*.21+position.y*.4)*w; transformed.z+=cos(uTime*1.3+o.z*.19+position.x*.5)*w; }
      #endif`]]);
    s.fragmentShader = replace(s.fragmentShader, [['normal_fragment_begin', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);']]);
  };
  return m;
}

/** Ocean: scrolling ripples, turquoise shallows and foam from the terrain depth map. */
export function waterMaterial(waves: Texture, depth: Texture, bounds: readonly [number, number, number, number]) {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.09, metalness: 0, envMapIntensity: 1.1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: clock, wNor: { value: waves }, wDepth: { value: depth } });
    s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nvarying vec3 vWP;'], ['begin_vertex', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;']]);
    s.fragmentShader = replace(s.fragmentShader, [
      ['common', '#include <common>\nvarying vec3 vWP; uniform float uTime; uniform sampler2D wNor,wDepth;'],
      ['color_fragment', `
        vec2 q=(vWP.xz-vec2(${bounds[0].toFixed(1)},${bounds[1].toFixed(1)}))/vec2(${bounds[2].toFixed(1)},${bounds[3].toFixed(1)});
        float floorY=(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.)?texture2D(wDepth,q).r*16.-14.:-14.;
        float ripple=texture2D(wNor,vWP.xz/9.+uTime*.02).x;
        float shore=smoothstep(-13.,-1.,floorY);
        diffuseColor.rgb=mix(vec3(.004,.055,.11),vec3(.03,.36,.36),shore*shore);
        float surf=smoothstep(-3.4,-.2,floorY+sin(uTime*.8+vWP.x*.05+vWP.z*.04)*.8);
        float foam=smoothstep(.55,.72,ripple+surf*.42-.08)*surf;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.9),foam);`],
      ['roughnessmap_fragment', 'float roughnessFactor=mix(roughness,.8,foam);'],
      ['normal_fragment_maps', `
        float dist=length(vViewPosition), fade=1./(1.+dist*.006);
        vec2 wv=(texture2D(wNor,vWP.xz/13.+uTime*vec2(.03,.017)).xy+texture2D(wNor,vWP.zx/41.-uTime*vec2(.011,.02)).xy*1.2+texture2D(wNor,vWP.xz/4.1+uTime*.05).xy*.5-1.35)*.55*(fade*.8+.12);
        normal=normalize((viewMatrix*vec4(normalize(vec3(wv.x,1.,wv.y)),0.)).xyz);`],
    ]);
  };
  return m;
}
