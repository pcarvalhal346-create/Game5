import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, FrontSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector2, Vector3, type Material,
} from 'three';
import { TUNING } from '../config/tuning';
import { GeoBuilder, type P3 } from '../core/GeoBuilder';
import { mod, noise2 } from '../core/math';
import { pbr, plain, roadMaterial } from '../render/materials';
import type { TrackPath } from '../track/TrackPath';
import { groundColor, type Terrain } from './Terrain';
import * as T from './textures';

const HW = TUNING.track.halfWidth;
/** One vertex of a cross-section: lateral offset, height above the centre line, texture u, brightness. */
type Profile = (i: number) => ReadonlyArray<readonly [number, number, number]>;

interface RibbonOptions {
  tile: number; // metres per texture repeat along the road
  only?: (i: number) => boolean; // which segments exist
  tint?: (i: number, x: number, y: number, z: number, out: Color) => void;
}

/** Everything attached to the road: surface, verges, barriers, tunnels, bridge, signs. */
export class TrackMesh {
  readonly group = new Group();
  constructor(private path: TrackPath, private terrain: Terrain, land: Material) {
    const p = path;
    const inTunnel = (i: number) => p.tunnel[i] === 1, onBridge = (i: number) => p.bridge[i] === 1;
    const shade = (i: number, _x: number, _y: number, _z: number, out: Color) => {
      let dark = 0;
      for (const d of [-6, -3, 0, 3, 6]) dark += p.tunnel[mod(i + d, p.n)] / 5;
      // Pools of lamp light on the tunnel floor.
      const lamp = 0.5 + 0.5 * Math.cos((i / 7) * Math.PI * 2);
      out.setRGB(1 - dark * (0.62 - lamp * 0.2), 1 - dark * (0.68 - lamp * 0.18), 1 - dark * (0.76 - lamp * 0.14));
    };

    // Asphalt across the full width inside tunnels and on the bridge.
    const y = (i: number, lat: number, up = 0): readonly [number, number] => [lat, p.crossHeight(i, lat) + up];
    this.add(this.ribbon((i) => [[...y(i, -HW), 0], [...y(i, -HW / 2), 0.25], [...y(i, 0), 0.5], [...y(i, HW / 2), 0.75], [...y(i, HW), 1]], { tile: 16, tint: shade }), roadMaterial(T.asphaltSurface(), { normalScale: new Vector2(0.11, 0.11) }));

    const isGravel = (w: number) => w > HW + TUNING.track.verge + 3;
    const paved = (i: number) => inTunnel(i) || onBridge(i);
    const verge = (side: number, test: (i: number) => boolean, tint: RibbonOptions['tint'] = shade) => this.ribbon((i) => {
      const w = (side < 0 ? p.wallL : p.wallR)[i] + 0.2;
      const a = [...y(i, side * HW), 0] as const, m = [...y(i, side * Math.min(w, HW + 2)), 0.3] as const, b = [...y(i, side * w), w / 7] as const;
      return side < 0 ? [b, m, a] : [a, m, b];
    }, { tile: 7, only: test, tint });
    const wall = (side: number, i: number) => (side < 0 ? p.wallL : p.wallR)[i];
    const gravel = pbr(T.gravelSurface()), concrete = pbr(T.concreteSurface());
    for (const s of [-1, 1]) {
      this.add(verge(s, (i) => !paved(i) && !isGravel(wall(s, i)), (_i, x, yy, z, out) => { groundColor(x, yy, z, 0, out); }), land);
      this.add(verge(s, (i) => !paved(i) && isGravel(wall(s, i))), gravel);
      this.add(verge(s, paved), concrete);
    }

    // Kerbs where the road bends.
    const curb = pbr(T.curbSurface(), { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (const s of [-1, 1]) this.add(this.ribbon((i) => {
      const a = [...y(i, s * (HW - 0.1), 0.02), 0] as const, b = [...y(i, s * (HW + TUNING.track.curb), 0.07), 1] as const;
      return s < 0 ? [b, a] : [a, b];
    }, { tile: 2.6, only: (i) => Math.abs(p.curvature[i]) > 1 / 290 && !paved(i) }), curb);

    // Barriers: inner face, top, outer face.
    const H = 0.95, W = 0.38;
    const barrier = pbr(T.barrierSurface(), { flatShading: true });
    for (const s of [-1, 1]) this.add(this.ribbon((i) => {
      const w = wall(s, i), g = p.crossHeight(i, s * w);
      const prof: Array<readonly [number, number, number]> = [[s * w, g - 0.15, 0], [s * w, g + H, 0.88], [s * (w + W), g + H, 1], [s * (w + W), g - 0.6, 0]];
      return s < 0 ? prof.reverse() : prof;
    }, { tile: 8, only: (i) => !inTunnel(i) }, true), barrier);

    // Ground skirt from the barrier into the landscape (hides the seam).
    const grassTint = (_i: number, x: number, yy: number, z: number, out: Color) => { groundColor(x, yy, z, 0, out); };
    for (const s of [-1, 1]) this.add(this.ribbon((i) => {
      const w = wall(s, i) + 0.1, g = p.crossHeight(i, s * w);
      const o = w + 7.5;
      const gy = terrain.heightAt(p.x[i] + p.rx[i] * s * o, p.z[i] + p.rz[i] * s * o) - p.y[i] - 0.7;
      const a = [s * w, g - 0.05, 0] as const, b = [s * o, Math.min(gy, g), 0.8] as const;
      return s < 0 ? [b, a] : [a, b];
    }, { tile: 9, only: (i) => !inTunnel(i) && !onBridge(i), tint: grassTint }), land);

    this.buildTunnels(land, pbr(T.concreteSurface(), { side: FrontSide }));
    this.buildBridge();
    this.buildSigns();
  }

  private add(geometry: BufferGeometry, material: Material) {
    const m = new Mesh(geometry, material);
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  /**
   * Sweeps a cross-section along the track. Profiles listed left -> right face
   * up / outward; right -> left face inward (tunnel ceilings).
   */
  private ribbon(profile: Profile, { tile, only = () => true, tint }: RibbonOptions, alongU = false) {
    const p = this.path, n = p.n, m = profile(0).length;
    const pos: number[] = [], uv: number[] = [], col: number[] = [], index: number[] = [];
    const repeats = Math.round(p.length / tile), c = new Color();
    for (let r = 0; r <= n; r++) {
      const i = r % n, v = (r / n) * repeats;
      for (const [lat, h, u] of profile(i)) {
        const x = p.x[i] + p.rx[i] * lat, yy = p.y[i] + h, z = p.z[i] + p.rz[i] * lat;
        pos.push(x, yy, z);
        if (alongU) uv.push(v, u); else uv.push(u, v);
        c.set(0xffffff);
        tint?.(i, x, yy, z, c);
        col.push(c.r, c.g, c.b);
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
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }

  private world(i: number, lat: number, h: number): P3 {
    const p = this.path;
    return [p.x[i] + p.rx[i] * lat, p.y[i] + h, p.z[i] + p.rz[i] * lat];
  }

  private buildTunnels(land: Material, lining: Material) {
    const p = this.path, w = HW + 1.6;
    // Opening outline, right -> left so faces look inward.
    const arch: Array<readonly [number, number]> = [[w, -0.3], [w, 3.6]];
    for (let k = 1; k < 8; k++) { const a = (k / 8) * Math.PI; arch.push([Math.cos(a) * w, 3.6 + Math.sin(a) * 3.5]); }
    arch.push([-w, 3.6], [-w, -0.3]);
    const tunnelAt = (i: number) => p.tunnel[i] === 1 && p.tunnel[(i + 1) % p.n] === 1;
    this.add(this.ribbon(() => arch.map(([l, h], k) => [l, h, k * 0.7] as const), { tile: 7, only: tunnelAt, tint: (i, _x, yy, _z, out) => { const k = 0.3 + 0.045 * (yy - p.y[i]); out.setRGB(k * 1.3, k * 0.98, k * 0.68); } }), lining);

    // The hill above: from the terrain on one side, over the roof, down the other.
    const span = [-44, -34, -25, -17, -11.5, -4, 4, 11.5, 17, 25, 34, 44];
    const cover = (i: number, lat: number) => {
      const gx = p.x[i] + p.rx[i] * lat, gz = p.z[i] + p.rz[i] * lat;
      const ground = this.terrain.heightAt(gx, gz) - p.y[i];
      const a = Math.abs(lat);
      if (a > 40) return Math.min(ground - 1.5, 6);
      const dome = 9.2 + 4.5 * Math.cos((a / 44) * Math.PI * 0.5) + noise2(gx / 11, gz / 11) * 1.3 - Math.max(0, a - 13) * 0.42;
      return Math.max(dome, a > 20 ? ground + 0.5 : 0);
    };
    this.add(this.ribbon((i) => span.map((l) => [l, cover(i, l), l / 9] as const), { tile: 9, only: tunnelAt, tint: (_i, x, y, z, out) => { groundColor(x, y, z, 0.35, out); } }), land);

    // Portals: rock face between the hill outline and the opening, plus a painted ring.
    // Rock faces share the landscape material.
    const face = new GeoBuilder(), ring = new GeoBuilder(), c = new Color();
    for (const [a, b] of p.tunnels) for (const [i, dir] of [[a, -1], [b, 1]] as const) {
      const inner = arch.map(([l, h]) => this.world(i, l, h)).reverse(); // left -> right
      const outline = span.map((l) => this.world(i, l, cover(i, l)));
      outline[0] = this.world(i, -44, -4); outline.push(this.world(i, 44, -4));
      inner.unshift(this.world(i, -w, -4)); inner.push(this.world(i, w, -4));
      const f = [Math.sin(p.heading[i]) * dir, 0, -Math.cos(p.heading[i]) * dir];
      const m = this.world(i, 0, 3);
      face.center = [m[0] - f[0] * 500, m[1], m[2] - f[2] * 500];
      ring.center = face.center;
      const N = 26;
      const at = (pts: P3[], t: number): P3 => {
        const u = Math.min(pts.length - 1.0001, t * (pts.length - 1)), k = Math.floor(u), q = u - k;
        return [0, 1, 2].map((e) => pts[k][e] + (pts[k + 1][e] - pts[k][e]) * q) as unknown as P3;
      };
      for (let k = 0; k < N; k++) {
        const o0 = at(outline, k / N), o1 = at(outline, (k + 1) / N), i0 = at(inner, k / N), i1 = at(inner, (k + 1) / N);
        // Relief depends only on the edge index, so neighbouring faces share it.
        const mid = (u: P3, v: P3, e: number): P3 => { const d = e % 2 ? 1.3 : 0.4; return [(u[0] + v[0]) / 2 + f[0] * d, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2 + f[2] * d]; };
        const m0 = mid(o0, i0, k), m1 = mid(o1, i1, k + 1);
        for (const [q0, q1, q2, q3] of [[o0, o1, m1, m0], [m0, m1, i1, i0]]) {
          groundColor(q0[0], 30 + q0[1], q0[2] + k * 3, 1, c);
          c.multiplyScalar(1.1);
          face.color(c.getHex()).quad(q0, q1, q2, q3);
        }
      }
      // Ring of tiles standing just proud of the rock.
      const out = arch.map(([l, h]) => this.world(i, l * 1.1, h > 0 ? h + (h > 3.7 ? 0.9 : 0) : -1));
      const ins = arch.map(([l, h]) => this.world(i, l, h));
      const push = (q: P3, d: number): P3 => [q[0] + f[0] * d, q[1], q[2] + f[2] * d];
      for (let k = 0; k < arch.length - 1; k++) {
        ring.color(k % 2 ? 0xf4f1e6 : 0xff7a1f);
        ring.quad(push(out[k], 1), push(out[k + 1], 1), push(ins[k + 1], 1), push(ins[k], 1));
        const keep: P3 | null = ring.center;
        ring.center = m; // lip: outer side faces away from the opening, inner toward it
        ring.quad(out[k], out[k + 1], push(out[k + 1], 1), push(out[k], 1));
        ring.center = null;
        ring.quad(ins[k + 1], ins[k], push(ins[k], 1), push(ins[k + 1], 1)).quad(ins[k], ins[k + 1], push(ins[k + 1], 1), push(ins[k], 1));
        ring.center = keep;
      }
    }
    this.add(face.build(), land);
    this.add(ring.build(), plain({ flatShading: true }));

    // Lamps: warm strips near the ceiling.
    const spots: Array<[number, number]> = [];
    for (const [a, b] of p.tunnels) for (let i = a + 3; i < b - 2; i += 7) spots.push([i, -1], [i, 1]);
    const lamp = new GeoBuilder().color(0xffe2a0).box(0, 0, 0, 0.35, 0.18, 2.6).build();
    this.group.add(this.instances(lamp, new MeshBasicMaterial({ vertexColors: true, color: new Color(9, 7.5, 5.5) }), spots.map(([i, s]) => ({ i, lat: s * 5.4, h: 6.42 }))));
  }

  private buildBridge() {
    const p = this.path, [a, b] = p.bridgeRange;
    const on = (i: number) => p.bridge[i] === 1;
    const w = HW + 1.6 + 0.36;
    const mat = plain({ flatShading: true });
    const concrete = (_i: number, _x: number, _y: number, _z: number, out: Color) => { out.set(0xd9d3c2); };
    // Sides and underside of the deck: right -> left along the bottom.
    this.add(this.ribbon((i) => [[w, p.crossHeight(i, w) + 0.1, 0], [w, -1.5, 0], [w - 2.5, -2.3, 0], [-w + 2.5, -2.3, 0], [-w, -1.5, 0], [-w, p.crossHeight(i, -w) + 0.1, 0]], { tile: 8, only: on, tint: concrete }), mat);
    const g = new GeoBuilder();
    for (let i = a + 7; i < b - 4; i += 14) {
      const ring = (lw: number, dw: number, y: number, lat: number): readonly [P3, P3, P3, P3] => {
        const h = p.heading[i], fx = Math.sin(h) * dw, fz = -Math.cos(h) * dw;
        const l = this.world(i, lat - lw, y), r = this.world(i, lat + lw, y);
        return [[l[0] - fx, l[1], l[2] - fz], [r[0] - fx, r[1], r[2] - fz], [r[0] + fx, r[1], r[2] + fz], [l[0] + fx, l[1], l[2] + fz]];
      };
      for (const lat of [-5.5, 5.5]) g.color(0xcfc8b6).hexa(ring(1.1, 1.3, -p.y[i] - 14, lat), ring(0.8, 0.9, -2.2, lat));
      g.color(0xe2dccb).hexa(ring(8, 1.1, -3.1, 0), ring(8.6, 1.2, -2.2, 0));
      // Orange arches above the parapets give the bridge its silhouette.
    }
    const steps = 26, len = b - a;
    for (const s of [-1, 1]) for (let k = 0; k < steps; k++) {
      const pt = (q: number, y: number, off: number): P3 => {
        const i = a + Math.round((q / steps) * len);
        const hgt = Math.sin((q / steps) * Math.PI) * 11 + 0.4;
        return this.world(i, s * (w + 0.35 + off), hgt + y);
      };
      const box = (q: number): readonly [P3, P3, P3, P3] => [pt(q, -0.45, -0.3), pt(q, -0.45, 0.3), pt(q, 0.45, 0.3), pt(q, 0.45, -0.3)];
      g.color(0xff7a1f).hexa(box(k), box(k + 1));
      if (k % 2 === 0 && k > 0) {
        const i = a + Math.round((k / steps) * len), top = Math.sin((k / steps) * Math.PI) * 11;
        const r = 0.09, c0 = this.world(i, s * (w + 0.35), -1.2);
        g.color(0xf4f1e6).box(c0[0], p.y[i] + (top - 1.2) / 2, c0[2], r * 2, top + 1.2, r * 2);
      }
    }
    this.add(g.build(), mat);
  }

  private instances(geometry: BufferGeometry, material: Material, items: Array<{ i: number; lat: number; h: number; turn?: number }>) {
    const p = this.path, mesh = new InstancedMesh(geometry, material, items.length);
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1), v = new Vector3();
    items.forEach(({ i, lat, h, turn = 0 }, k) => {
      q.setFromAxisAngle(up, -p.heading[i] + turn);
      mesh.setMatrixAt(k, m.compose(v.set(...this.world(i, lat, h)), q, one));
    });
    mesh.castShadow = true;
    mesh.computeBoundingSphere();
    return mesh;
  }

  private buildSigns() {
    const p = this.path;
    // Chevron boards outside the tighter corners, facing the oncoming cars (+Z local).
    const board = (dir: number) => {
      const g = new GeoBuilder().color(0xffffff);
      const u0 = dir > 0 ? 0 : 1, u1 = 1 - u0;
      g.quad([-0.8, 1, 0.06], [0.8, 1, 0.06], [0.8, 2.6, 0.06], [-0.8, 2.6, 0.06], [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]);
      g.map(() => [0.03, 0.97]).color(0xc8c8c8).box(0, 1.8, 0, 1.6, 1.6, 0.1).box(0, 0.2, 0, 0.16, 2.4, 0.1);
      return g.build();
    };
    const map = T.chevronTexture();
    const mat = new MeshStandardMaterial({ map, vertexColors: true });
    for (const dir of [-1, 1]) {
      const items: Array<{ i: number; lat: number; h: number; turn: number }> = [];
      for (let i = 0; i < p.n; i += 5) if (p.curvature[i] * dir > 1 / 135 && !p.tunnel[i] && !p.bridge[i]) {
        const lat = -dir * ((dir > 0 ? p.wallL : p.wallR)[i] + 1.1);
        items.push({ i, lat, h: p.crossHeight(i, lat), turn: dir * 0.35 });
      }
      if (items.length) this.group.add(this.instances(board(dir), mat, items));
    }

    // Start line and gantry.
    const line = new GeoBuilder().color(0xffffff);
    line.quad(this.world(0, -HW + 0.4, 0.03), this.world(0, HW - 0.4, 0.03), this.world(1, HW - 0.4, 0.03), this.world(1, -HW + 0.4, 0.03), [[0, 0], [2, 0], [2, 1], [0, 1]]);
    this.add(line.build(), new MeshStandardMaterial({ map: T.checkerTexture(), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    const g = new GeoBuilder(), lat = p.wallL[2] + 1;
    for (const s of [-1, 1]) {
      const c = this.world(2, s * lat, 0);
      g.color(0x19a7a0).box(c[0], c[1] + 3.4, c[2], 0.7, 8.2, 0.7);
      g.color(0xff7a1f).box(c[0], c[1] + 0.6, c[2], 1.1, 2, 1.1);
    }
    const c = this.world(2, 0, 7.3);
    g.color(0x12305e).box(c[0], c[1], c[2], lat * 2 + 1.4, 2.2, 0.5);
    this.add(g.build(), plain({ flatShading: true }));
    const banner = new Mesh(new GeoBuilder().color(0xffffff).quad([-10, -0.95, 0], [10, -0.95, 0], [10, 0.95, 0], [-10, 0.95, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]).build(),
      new MeshBasicMaterial({ map: T.signTexture(256, 32, '#12305e', '#fff3d0', "ATLANTIC RUSH '96", '#ff7a1f'), side: DoubleSide }));
    banner.position.set(c[0], c[1], c[2] + 0.28);
    this.group.add(banner);
  }
}
