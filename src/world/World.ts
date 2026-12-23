import { DirectionalLight, FogExp2, HemisphereLight, InstancedMesh, Mesh, Scene, type Material, type Object3D, type Texture, type Vector3, type WebGLRenderer } from 'three';
import { createSky, installHaze, setTheme, theme } from '../render/atmosphere';
import { clock, groundMaterial } from '../render/materials';
import type { TrackPath } from '../track/TrackPath';
import { City } from './city/City';
import { Scenery } from './Scenery';
import { Terrain } from './Terrain';
import { grassSurface, made, rockSurface } from './textures';
import { TrackMesh } from './TrackMesh';

const REACH = 62; // half-size of the shadowed area around the action
export interface Watch { position: Vector3; heading: number; index: number; vx: number; vz: number }

/** The surroundings of one track: sky, light and everything that stands still. */
export class World {
  readonly scene = new Scene();
  private readonly scenery: Scenery | null = null;
  private readonly city: City | null = null;
  private readonly sun: DirectionalLight;
  private readonly sky: ReturnType<typeof createSky>;
  private readonly textures: Texture[];
  private readonly own: Object3D[];

  constructor(path: TrackPath, renderer: WebGLRenderer) {
    installHaze();
    setTheme(path.def.city);
    made.length = 0;
    const sky = (this.sky = createSky(renderer, path.def.city)), scene = this.scene;
    scene.background = sky.background;
    scene.environment = sky.environment;
    scene.environmentIntensity = 1;
    scene.fog = new FogExp2(theme.haze, theme.density);
    this.sun = new DirectionalLight(theme.color, theme.power);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -REACH; c.right = c.top = REACH; c.near = 10; c.far = 420;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.06; this.sun.shadow.radius = 1.6;
    this.sun.castShadow = true;
    scene.add(this.sun, this.sun.target);

    if (path.def.city) {
      const street = new HemisphereLight(0xffffff, 0x000000, 1);
      this.city = new City(path, street);
      scene.add(street, this.city.group);
    } else {
      const land = groundMaterial(grassSurface(), rockSurface()), terrain = new Terrain(path, land);
      terrain.mesh.receiveShadow = terrain.mesh.castShadow = true;
      this.scenery = new Scenery(path, terrain);
      scene.add(terrain.mesh, new TrackMesh(path, terrain, land).group, this.scenery.group);
    }
    this.own = [...scene.children];
    this.textures = made.splice(0);
    // Static scene: matrices never change after this.
    for (const o of scene.children) if (o !== this.sun && o !== this.sun.target) o.traverse((m) => { if (m.userData.moves) return; m.updateMatrix(); m.matrixAutoUpdate = false; });
    scene.updateMatrixWorld(true);
  }

  /** Frees the graphics memory of everything this world made; visitors (cars, effects) are left alone. */
  dispose() {
    for (const root of this.own) root.traverse((o) => {
      if (!(o as Mesh).geometry) return;
      const m = o as Mesh;
      m.geometry.dispose();
      for (const k of Array.isArray(m.material) ? m.material : [m.material as Material]) k.dispose();
      if (m instanceof InstancedMesh) m.dispose();
    });
    for (const t of this.textures) t.dispose();
    this.sun.dispose(); this.sky.dispose(); this.scene.clear();
  }

  setQuality(shadow: number, detail: number) {
    this.sun.shadow.mapSize.set(shadow, shadow);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.scenery?.setGrass(detail); this.city?.setDetail(detail);
  }

  /** @param at centre of the shadowed area; heading points where the camera looks */
  update(time: number, at: Watch) {
    clock.value = time;
    const { position: focus, heading } = at, S = theme.sun;
    // Move in whole texels so shadow edges do not shimmer.
    const step = (REACH * 2 * 8) / this.sun.shadow.mapSize.x, ahead = REACH * 0.62;
    const x = Math.round((focus.x + Math.sin(heading) * ahead) / step) * step, z = Math.round((focus.z - Math.cos(heading) * ahead) / step) * step, y = Math.round(focus.y);
    this.sun.target.position.set(x, y, z);
    this.sun.position.set(x + S.x * 220, y + S.y * 220, z + S.z * 220);
    this.city?.update(at);
  }
}
