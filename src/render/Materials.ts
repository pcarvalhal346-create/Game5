import * as THREE from 'three';
import common from '../shaders/common.glsl?raw';
import worldVert from '../shaders/world.vert.glsl?raw';
import worldFrag from '../shaders/world.frag.glsl?raw';
import fullscreenVert from '../shaders/fullscreen.vert.glsl?raw';
import backgroundFrag from '../shaders/background.frag.glsl?raw';
import waterFrag from '../shaders/water.frag.glsl?raw';
import fogFrag from '../shaders/fog.frag.glsl?raw';
import echoRingFrag from '../shaders/echoRing.frag.glsl?raw';
import { ECHO } from '../core/Config';

/**
 * Uniforms shared by *every* world material. Each material references the
 * same `{ value }` objects, so updating them once per frame updates all.
 */
export function createSharedUniforms() {
  const echoA: THREE.Vector4[] = [];
  const echoB: THREE.Vector4[] = [];
  for (let i = 0; i < ECHO.maxWaves; i++) {
    echoA.push(new THREE.Vector4(0, 0, 0, 0));
    echoB.push(new THREE.Vector4(0.2, 0.9, 1, 0.5));
  }
  return {
    uTime: { value: 0 },
    uEchoA: { value: echoA },
    uEchoB: { value: echoB },
    uGlobalReveal: { value: 0 },
    uBatPos: { value: new THREE.Vector3() },
    uBatLight: { value: new THREE.Vector3(0.5, 0.3, 0.9) },
    uRock: { value: new THREE.Color() },
    uRock2: { value: new THREE.Color() },
    uRim: { value: new THREE.Color() },
    uAccent: { value: new THREE.Color() },
    uAccent2: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color() },
    uSilhouette: { value: 0.3 },
    uVein: { value: 0 },
    uFogDensity: { value: 0.045 },
    uSkyTop: { value: new THREE.Color() },
    uSkyBottom: { value: new THREE.Color() },
    uWater: { value: new THREE.Color() },
  };
}

export type SharedUniforms = ReturnType<typeof createSharedUniforms>;

export type WorldLook = 'ROCK' | 'CRYSTAL' | 'ORGANIC' | 'CREATURE' | 'WEB';

export interface WorldMaterialOptions {
  look: WorldLook;
  instanced: boolean;
  sway?: boolean;
  lowQuality: boolean;
  transparent?: boolean;
  side?: THREE.Side;
}

/** Factory for every procedural material. Keeps the number of shader programs small. */
export class MaterialLibrary {
  private cache = new Map<string, THREE.ShaderMaterial>();
  private all: THREE.ShaderMaterial[] = [];

  constructor(readonly shared: SharedUniforms, public lowQuality: boolean) {}

  world(opts: Omit<WorldMaterialOptions, 'lowQuality'>): THREE.ShaderMaterial {
    const key = `${opts.look}|${opts.instanced}|${opts.sway}|${opts.transparent}|${opts.side}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const defines: Record<string, string> = {};
    if (opts.look !== 'ROCK') defines[opts.look] = '';
    if (opts.instanced) defines.INSTANCED_ATTRS = '';
    if (opts.sway) defines.SWAY = '';
    if (this.lowQuality) defines.LOW_QUALITY = '';
    const transparent = opts.transparent ?? opts.look === 'WEB';
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.shared, uOpacity: { value: 1 } },
      vertexShader: common + '\n' + worldVert,
      fragmentShader: common + '\n' + worldFrag,
      defines,
      transparent,
      depthWrite: !transparent,
      side: opts.side ?? THREE.FrontSide,
      blending: opts.look === 'WEB' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.cache.set(key, mat);
    this.all.push(mat);
    return mat;
  }

  private fullscreen(frag: string, extra: Record<string, THREE.IUniform>, params: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial {
    const defines: Record<string, string> = {};
    if (this.lowQuality) defines.LOW_QUALITY = '';
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.shared, ...extra },
      vertexShader: fullscreenVert,
      fragmentShader: common + '\n' + frag,
      defines,
      ...params,
    });
    this.all.push(mat);
    return mat;
  }

  background(layer: number, seed: number, opaque: boolean): THREE.ShaderMaterial {
    return this.fullscreen(
      backgroundFrag,
      {
        uLayer: { value: layer },
        uSeed: { value: seed },
        uOpaque: { value: opaque ? 1 : 0 },
        uShafts: { value: opaque ? 1 : 0 },
      },
      { transparent: !opaque, depthWrite: opaque },
    );
  }

  water(): THREE.ShaderMaterial {
    return this.fullscreen(waterFrag, {}, { transparent: true });
  }

  fog(seed: number, density: number): THREE.ShaderMaterial {
    return this.fullscreen(
      fogFrag,
      { uDensity: { value: density }, uSeed: { value: seed } },
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
    );
  }

  echoRings(): THREE.ShaderMaterial {
    return this.fullscreen(
      echoRingFrag,
      { uIntensity: { value: 1 } },
      { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending },
    );
  }

  /** Switches the LOW_QUALITY define on every material (cheaper noise). */
  setLowQuality(low: boolean): void {
    if (low === this.lowQuality) return;
    this.lowQuality = low;
    for (const m of this.all) {
      if (low) m.defines.LOW_QUALITY = '';
      else delete m.defines.LOW_QUALITY;
      m.needsUpdate = true;
    }
  }

  /** Forces recompilation (used after a WebGL context restore). */
  invalidate(): void {
    for (const m of this.all) m.needsUpdate = true;
  }

  dispose(): void {
    for (const m of this.all) m.dispose();
    this.all.length = 0;
    this.cache.clear();
  }
}
