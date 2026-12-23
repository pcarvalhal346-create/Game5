import { CubeCamera, HalfFloatType, LinearFilter, WebGLCubeRenderTarget, type CubeTexture, type Material, type Object3D, type PerspectiveCamera, type Scene, type Vector3, type WebGLRenderer } from 'three';
import { patch } from './materials';

/** What paint and glass see: the world around the player, one cube face per frame. */
export const live: { map: { value: CubeTexture | null }; on: { value: number } } = { map: { value: null }, on: { value: 0 } };

/** Swaps the fixed sky in a material's polished layer for the live surroundings. */
export function reflectLive(m: Material, layer: 'clearcoatRadiance' | 'radiance') {
  return patch(m, 'live' + layer, (s) => {
    s.uniforms.uLive = live.map; s.uniforms.uLiveOn = live.on;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform samplerCube uLive; uniform float uLiveOn;').replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      if(uLiveOn>.5){ vec3 lr=transformDirectionByInverseViewMatrix(reflect(-geometryViewDir,${layer === 'radiance' ? 'geometryNormal' : 'geometryClearcoatNormal'}),viewMatrix); ${layer}=min(textureLod(uLive,lr,0.).rgb,vec3(7.)); }`);
  });
}

export class Mirror {
  private target: WebGLCubeRenderTarget | null = null;
  private cube: CubeCamera | null = null;
  private face = 0;
  constructor(private renderer: WebGLRenderer, public scene: Scene) {}
  /** Fills every side at the next update (new surroundings). */
  refresh() { this.face = -6; }
  setSize(size: number) {
    if ((this.target?.width ?? 0) === size) return;
    this.target?.dispose();
    this.target = this.cube = null; live.map.value = null; live.on.value = 0;
    if (!size) return;
    this.target = new WebGLCubeRenderTarget(size, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    this.cube = new CubeCamera(0.6, 700, this.target);
    this.cube.coordinateSystem = this.renderer.coordinateSystem;
    this.cube.updateCoordinateSystem();
    this.face = -6; // the first update fills every side
  }
  /** @param hidden objects that must not appear in the reflection (the cars themselves) */
  update(at: Vector3, hidden: readonly Object3D[]) {
    const { cube, target, renderer: R } = this;
    if (!cube || !target) return;
    const shown = hidden.map((o) => o.visible), shadows = R.shadowMap.autoUpdate;
    for (const o of hidden) o.visible = false;
    R.shadowMap.autoUpdate = false;
    cube.position.copy(at); cube.position.y += 0.75;
    cube.updateMatrixWorld(true);
    live.on.value = 0;
    do {
      const f = (this.face + 6) % 6;
      R.setRenderTarget(target, f);
      R.render(this.scene, cube.children[f] as PerspectiveCamera);
      this.face++;
    } while (this.face < 0);
    if (this.face >= 6) this.face = 0;
    R.setRenderTarget(null);
    R.shadowMap.autoUpdate = shadows;
    hidden.forEach((o, i) => (o.visible = shown[i]));
    live.map.value = target.texture as CubeTexture; live.on.value = 1;
  }
}
