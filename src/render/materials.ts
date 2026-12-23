import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, Vector2, type IUniform, type Material, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import { mod } from '../core/math';
import { PANO } from '../weather/sky.glsl';

/** Values every surface shares: the sky it fades into, cloud shadows, wind, water and lightning. */
export const air = {
  tEnv: { value: null } as IUniform<Texture | null>, tShade: { value: null } as IUniform<Texture | null>, tGrain: { value: null } as IUniform<Texture | null>,
  uSee: { value: 12000 }, uClock: { value: 0 }, uWind: { value: new Vector2(1, 0) }, uWet: { value: 0 }, uFlashAll: { value: new Color(0, 0, 0) }, uDark: { value: 0 }, uFallen: { value: 0 },
};
export const replace = (src: string, pairs: Array<[string, string]>) => pairs.reduce((s, [chunk, code]) => { if (!s.includes(`#include <${chunk}>`)) throw new Error(`no shader chunk ${chunk}`); return s.replace(`#include <${chunk}>`, code); }, src);

export interface Extra {
  uniforms?: Record<string, IUniform>;
  vertex?: string; // runs after begin_vertex, may move `transformed`
  colour?: string; // runs after the base colour is known, may change `diffuseColor`
  finish?: string; // runs before the haze, may change gl_FragColor
  head?: string; // declarations for both stages
}
/** Adds cloud shadows, wetness hooks and sky-coloured haze to a built-in material. */
export function natural<T extends Material>(m: T, id: string, x: Extra = {}): T {
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, air, x.uniforms);
    const head = `uniform sampler2D tEnv,tShade,tGrain; uniform float uSee,uClock,uWet,uDark,uFallen; uniform vec2 uWind; uniform vec3 uFlashAll; varying vec3 vWPos; varying float vShade; ${x.head ?? ''}\n`;
    s.vertexShader = replace(s.vertexShader, [
      ['common', `#include <common>\n${head}`],
      ['begin_vertex', `#include <begin_vertex>\n${x.vertex ?? ''}`],
      ['project_vertex', `#include <project_vertex>
        { vec4 q=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          q=instanceMatrix*q;
        #endif
        vWPos=(modelMatrix*q).xyz; vShade=texture2DLodEXT(tShade,vWPos.xz/3600.+.5,0.).r; }`],
    ]).replace('#include <common>', '#include <common>\n#define texture2DLodEXT textureLod');
    let f = replace(s.fragmentShader, [
      ['common', `#include <common>\n${head}${PANO}`],
      ['color_fragment', `#include <color_fragment>\n${x.colour ?? ''}`],
      ['opaque_fragment', `#include <opaque_fragment>\n${x.finish ?? ''}
        { vec3 fd=vWPos-cameraPosition; float fl=length(fd); fd/=fl; float k=1.-exp(-pow(fl*1.7/uSee,1.25));
          gl_FragColor.rgb=mix(gl_FragColor.rgb+uFlashAll*diffuseColor.rgb*.6,textureLod(tEnv,pano(normalize(vec3(fd.x,max(fd.y,0.)+.035,fd.z))),0.).rgb+uFlashAll*.05,k); }`],
    ]);
    if (f.includes('#include <lights_fragment_begin>')) f = f.replace('#include <lights_fragment_begin>', LIT);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => id;
  return m;
}
/** three's light loop, with the sun dimmed by the clouds above. Filled in by `prepare`. */
let LIT = '#include <lights_fragment_begin>';
export function prepare(chunk: string) { LIT = chunk.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=vShade;'); if (LIT === chunk) throw new Error('light chunk changed'); }

/** Tiling grain: R soft patches, G medium, B fine, A ripples. */
export function grainTexture(n = 256) {
  const lattice = (f: number, seed: number) => { const v = new Float32Array(f * f); let s = seed; for (let i = 0; i < v.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; v[i] = s / 4294967296; } return (x: number, y: number) => { const a = (x / n) * f, b = (y / n) * f, i = Math.floor(a), j = Math.floor(b), u = a - i, w = b - j, p = u * u * (3 - 2 * u), q = w * w * (3 - 2 * w), at = (c: number, d: number) => v[mod(d, f) * f + mod(c, f)]; return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; }; };
  const L = [4, 8, 16, 32, 64, 128].map((f, i) => lattice(f, 77 + i * 31)), d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = L.map((g) => g(x, y)), k = (y * n + x) * 4;
    d[k] = (v[0] * 0.5 + v[1] * 0.3 + v[2] * 0.2) * 255; d[k + 1] = (v[2] * 0.5 + v[3] * 0.3 + v[4] * 0.2) * 255; d[k + 2] = (v[4] * 0.5 + v[5] * 0.5) * 255; d[k + 3] = (v[1] * 0.35 + v[2] * 0.3 + v[3] * 0.2 + v[4] * 0.15) * 255;
  }
  const t = new DataTexture(d, n, n, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
export function landTexture(data: Uint8Array, n: number) { const t = new DataTexture(data, n, n, RGBAFormat); t.colorSpace = SRGBColorSpace; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }
