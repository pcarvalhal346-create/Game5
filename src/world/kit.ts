import { BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from 'three';
import type { P3 } from '../core/GeoBuilder';
import type { TrackPath } from '../track/TrackPath';

/** One vertex of a cross-section: lateral offset, height above the centre line, texture u. */
export type Profile = (i: number) => ReadonlyArray<readonly [number, number, number]>;
type Paint = (i: number, x: number, y: number, z: number, out: Color) => void;
export interface RibbonOptions {
  tile: number; // metres per texture repeat along the road
  only?: (i: number) => boolean; // which segments exist
  tint?: Paint;
  glow?: Paint; // light received, baked per vertex (see `streetLit`)
}

export const at = (p: TrackPath, i: number, lat: number, h: number): P3 => [p.x[i] + p.rx[i] * lat, p.y[i] + h, p.z[i] + p.rz[i] * lat];

/**
 * Sweeps a cross-section along the track. Profiles listed left -> right face
 * up / outward; right -> left face inward (tunnel ceilings).
 */
export function ribbon(p: TrackPath, profile: Profile, { tile, only = () => true, tint, glow }: RibbonOptions, alongU = false) {
  const n = p.n, m = profile(0).length;
  const pos: number[] = [], uv: number[] = [], col: number[] = [], lit: number[] = [], index: number[] = [];
  const repeats = Math.round(p.length / tile), c = new Color();
  for (let r = 0; r <= n; r++) {
    const i = r % n, v = (r / n) * repeats;
    for (const [lat, h, u] of profile(i)) {
      const [x, y, z] = at(p, i, lat, h);
      pos.push(x, y, z);
      if (alongU) uv.push(v, u); else uv.push(u, v);
      c.set(0xffffff); tint?.(i, x, y, z, c); col.push(c.r, c.g, c.b);
      if (glow) { c.setRGB(0, 0, 0); glow(i, x, y, z, c); lit.push(c.r, c.g, c.b); }
    }
    if (r < n && only(i)) for (let k = 0; k < m - 1; k++) {
      const a = r * m + k, b = a + 1, d = a + m, e = d + 1;
      index.push(a, b, e, a, e, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  if (glow) g.setAttribute('glow', new Float32BufferAttribute(lit, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Copies of one object standing along the track, turned with the road. */
export function alongTrack(p: TrackPath, geometry: BufferGeometry, material: Material, items: Array<{ i: number; lat: number; h: number; turn?: number; color?: Color }>) {
  const mesh = new InstancedMesh(geometry, material, items.length);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1), v = new Vector3();
  items.forEach(({ i, lat, h, turn = 0, color }, k) => {
    q.setFromAxisAngle(up, -p.heading[i] + turn);
    mesh.setMatrixAt(k, m.compose(v.set(...at(p, i, lat, h)), q, one));
    if (color) mesh.setColorAt(k, color);
  });
  mesh.computeBoundingSphere();
  return mesh;
}
