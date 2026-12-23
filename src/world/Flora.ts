import { BufferGeometry, Color, Group, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { GeoBuilder } from '../core/GeoBuilder';
import { natural } from '../render/materials';
import type { Tree, WorldGenerator } from './WorldGenerator';

const TRUNK = 0x5a4636, LEAF = 0xffffff;
const TINT = [new Color(0x5f8a3c), new Color(0x3f6b42), new Color(0x7a9a45)];

/** kind: 0 broad crown, 1 pine, 2 poplar; detail: 0 near, 1 middle, 2 far. The crown is white and tinted per tree. */
function shape(kind: number, detail: number): BufferGeometry {
  const g = new GeoBuilder(), [s, r] = [[9, 5], [6, 4], [5, 2]][detail], wob = detail === 2 ? 0.05 : 0.13;
  const crown = (x: number, y: number, z: number, a: number, b: number, c = LEAF) => g.color(c).blob(x, y, z, a, b, s, r, wob);
  if (detail < 2) g.color(TRUNK).frustum(0, -0.4, 0, kind === 1 ? 0.24 : 0.3, 0.14, kind === 1 ? 2.4 : 3.4, detail ? 4 : 6, false);
  if (kind === 0) {
    if (detail === 2) crown(0, 4.6, 0, 2.7, 2.9);
    else { crown(0, 4.9, 0, 2.3, 2.1); crown(1.35, 3.9, 0.5, 1.6, 1.35, 0xdddddd); crown(-1.3, 4.1, 0.7, 1.55, 1.4, 0xe6e6e6); if (!detail) { crown(0.2, 3.8, -1.4, 1.6, 1.3, 0xd6d6d6); crown(-0.4, 6.1, -0.3, 1.45, 1.2); g.color(TRUNK).frustum(0.35, 2.2, 0, 0.1, 0.05, 1.7, 4, false); } }
  } else if (kind === 1) {
    const layers = [4, 3, 2][detail], sides = [9, 6, 5][detail];
    for (let i = 0; i < layers; i++) { const t = i / layers; g.color([0xc8c8c8, 0xdadada, 0xececec, LEAF][Math.min(3, i + 4 - layers)]).frustum(0, 1.3 + t * 5.6, 0, 2.15 * (1 - t * 0.72), 0.05, 7.6 / layers * 1.35, sides, false); }
  } else if (detail === 2) crown(0, 5.3, 0, 1.15, 4.4);
  else { crown(0, 5.4, 0, 1.15, 4.3); crown(0.35, 3.6, 0.2, 0.95, 2.6, 0xdcdcdc); if (!detail) crown(-0.35, 4.4, -0.3, 0.9, 3, 0xe8e8e8); }
  return g.build();
}

/** Every tree of the region in nine draw calls; which level of detail each one uses follows the player. */
export class Flora {
  readonly group = new Group();
  private readonly meshes: InstancedMesh[] = [];
  private readonly matrices: Matrix4[]; private readonly tints: Color[];
  private lastX = 1e9; private lastZ = 1e9;
  near = 170;

  constructor(world: WorldGenerator) {
    const trees = world.trees, q = new Quaternion(), up = new Vector3(0, 1, 0), c = new Vector3(), s = new Vector3();
    this.trees = trees;
    this.matrices = trees.map((t) => new Matrix4().compose(c.set(t.x, world.height(t.x, t.z), t.z), q.setFromAxisAngle(up, t.turn), s.set(t.size * (0.9 + (t.turn % 1) * 0.25), t.size, t.size * (0.9 + (t.turn % 1) * 0.25))));
    this.tints = trees.map((t, i) => TINT[t.kind].clone().multiplyScalar(0.72 + ((i * 7919) % 100) / 230).offsetHSL((((i * 104729) % 100) / 100 - 0.5) * 0.05, 0, 0));
    const m = natural(new MeshLambertMaterial({ vertexColors: true }), 'tree', { vertex: /* glsl */ `
      { vec3 o=instanceMatrix[3].xyz; float t=max(position.y-1.5,0.), g=.5+.5*sin(uClock*.9+dot(o.xz,uWind)*.012);
        transformed.xz+=uWind*.0024*t*t*(.35+.65*g)*.35+vec2(sin(uClock*2.1+o.x+position.y),cos(uClock*1.7+o.z+position.x))*.004*t*length(uWind)*.3; }`, colour: 'diffuseColor.rgb*=mix(1.,.76,uWet);' });
    for (let k = 0; k < 9; k++) { const kind = Math.floor(k / 3), total = trees.filter((t) => t.kind === kind).length, mesh = new InstancedMesh(shape(kind, k % 3), m, k % 3 === 2 ? total : Math.min(total, k % 3 ? 2600 : 420)); mesh.setColorAt(0, this.tints[0]); mesh.frustumCulled = false; mesh.castShadow = k % 3 === 0; mesh.count = 0; this.meshes.push(mesh); this.group.add(mesh); }
  }
  private readonly trees: Tree[];

  update(x: number, z: number, force = false) {
    if (!force && Math.hypot(x - this.lastX, z - this.lastZ) < 9) return;
    this.lastX = x; this.lastZ = z;
    const n = new Array(9).fill(0), a = this.near * this.near, b = a * 11;
    this.trees.forEach((t, i) => {
      const d = (t.x - x) ** 2 + (t.z - z) ** 2; let k = t.kind * 3 + (d < a ? 0 : d < b ? 1 : 2); if (k % 3 < 2 && n[k] >= this.meshes[k].instanceMatrix.count) k++;
      const m = this.meshes[k]; m.setMatrixAt(n[k], this.matrices[i]); m.setColorAt(n[k]++, this.tints[i]);
    });
    this.meshes.forEach((m, k) => { m.count = n[k]; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n[k] * 16); m.instanceMatrix.needsUpdate = true; m.instanceColor!.clearUpdateRanges(); m.instanceColor!.addUpdateRange(0, n[k] * 3); m.instanceColor!.needsUpdate = true; });
  }
}
