import { BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, MeshBasicMaterial, Scene, SphereGeometry, type Vector3 } from 'three';
import type { TrackPath } from '../track/TrackPath';
import { Scenery } from './Scenery';
import { Terrain } from './Terrain';
import { grainTexture, skyTexture } from './textures';
import { TrackMesh } from './TrackMesh';

export class World {
  readonly scene = new Scene();
  readonly terrain: Terrain;
  private readonly scenery: Scenery;
  private readonly sky: Mesh;

  constructor(path: TrackPath) {
    const horizon = new Color('#bfe5fb');
    this.scene.fog = new Fog(horizon, 260, 1700);
    this.scene.background = horizon;
    this.scene.add(new HemisphereLight('#d6ecff', '#a08f60', 1.75));
    const sun = new DirectionalLight('#fff0cf', 2.5);
    sun.position.set(-0.55, 0.9, 0.5);
    this.scene.add(sun);

    this.sky = new Mesh(new SphereGeometry(2400, 24, 16), new MeshBasicMaterial({ map: skyTexture(), side: BackSide, fog: false, depthWrite: false }));
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);

    const grain = grainTexture();
    this.terrain = new Terrain(path, grain);
    this.scenery = new Scenery(path, this.terrain);
    this.scene.add(this.terrain.mesh, new TrackMesh(path, this.terrain, grain).group, this.scenery.group);
    // Static scene: matrices never change after this.
    this.scene.updateMatrixWorld(true);
  }

  update(time: number, eye: Vector3) {
    this.sky.position.copy(eye);
    this.scenery.update(time);
  }
}
