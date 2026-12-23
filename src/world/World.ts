import { DirectionalLight, FogExp2, Scene, type Vector3, type WebGLRenderer } from 'three';
import { createSky, HAZE, installHaze, SUN, SUN_COLOR } from '../render/atmosphere';
import { clock, groundMaterial } from '../render/materials';
import type { TrackPath } from '../track/TrackPath';
import { Scenery } from './Scenery';
import { Terrain } from './Terrain';
import { grassSurface, rockSurface } from './textures';
import { TrackMesh } from './TrackMesh';

const REACH = 62; // half-size of the shadowed area around the action

export class World {
  readonly scene = new Scene();
  readonly terrain: Terrain;
  private readonly scenery: Scenery;
  private readonly sun = new DirectionalLight(SUN_COLOR, 7.5);

  constructor(path: TrackPath, renderer: WebGLRenderer) {
    installHaze();
    const sky = createSky(renderer), scene = this.scene;
    scene.background = sky.background;
    scene.environment = sky.environment;
    scene.environmentIntensity = 1;
    scene.fog = new FogExp2(HAZE, 0.0006);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -REACH; c.right = c.top = REACH; c.near = 10; c.far = 420;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.06; this.sun.shadow.radius = 1.6;
    this.sun.castShadow = true;
    scene.add(this.sun, this.sun.target);

    const land = groundMaterial(grassSurface(), rockSurface());
    this.terrain = new Terrain(path, land);
    this.terrain.mesh.receiveShadow = this.terrain.mesh.castShadow = true;
    this.scenery = new Scenery(path, this.terrain);
    scene.add(this.terrain.mesh, new TrackMesh(path, this.terrain, land).group, this.scenery.group);
    // Static scene: matrices never change after this.
    for (const o of scene.children) if (o !== this.sun && o !== this.sun.target) o.traverse((m) => { m.updateMatrix(); m.matrixAutoUpdate = false; });
    scene.updateMatrixWorld(true);
  }

  setQuality(shadow: number, grass: number) {
    this.sun.shadow.mapSize.set(shadow, shadow);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.scenery.setGrass(grass);
  }

  /** @param focus centre of the shadowed area; heading points where the camera looks */
  update(time: number, focus: Vector3, heading: number) {
    clock.value = time;
    // Move in whole texels so shadow edges do not shimmer.
    const step = (REACH * 2 * 8) / this.sun.shadow.mapSize.x, ahead = REACH * 0.62;
    const x = Math.round((focus.x + Math.sin(heading) * ahead) / step) * step, z = Math.round((focus.z - Math.cos(heading) * ahead) / step) * step, y = Math.round(focus.y);
    this.sun.target.position.set(x, y, z);
    this.sun.position.set(x + SUN.x * 220, y + SUN.y * 220, z + SUN.z * 220);
  }
}
