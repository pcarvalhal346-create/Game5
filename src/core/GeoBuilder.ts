import { BufferGeometry, Color, Float32BufferAttribute } from 'three';

export type P3 = readonly [number, number, number];
export type UVFn = (p: P3, n: P3) => readonly [number, number];
const NO_UV: UVFn = () => [0, 0];

/** Collects flat-shaded polygons (own vertices per face) into one BufferGeometry. */
export class GeoBuilder {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private c = new Color();
  private uvFn: UVFn = NO_UV;
  /** When set, faces are flipped if needed so they point away from this point. */
  center: P3 | null = null;

  private tx = 0; private ty = 0; private tz = 0; private cos = 1; private sin = 0;
  /** Everything added from now on is turned around Y and moved here. */
  place(x = 0, y = 0, z = 0, turn = 0) { this.tx = x; this.ty = y; this.tz = z; this.cos = Math.cos(turn); this.sin = Math.sin(turn); return this; }
  get empty() { return !this.pos.length; }
  color(hex: number) { this.c.set(hex); return this; }
  map(fn: UVFn | null) { this.uvFn = fn ?? NO_UV; return this; }

  tri(a: P3, b: P3, c: P3, uvs?: ReadonlyArray<readonly [number, number]>) {
    const u: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: P3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...n) < 1e-9) return this;
    let pts = [a, b, c], tex = uvs;
    const o = this.center;
    if (o) {
      const m = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3 - o[k]);
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) {
        pts = [a, c, b];
        tex = uvs && [uvs[0], uvs[2], uvs[1]];
        n = [-n[0], -n[1], -n[2]];
      }
    }
    pts.forEach((p, i) => {
      this.pos.push(this.tx + p[0] * this.cos + p[2] * this.sin, this.ty + p[1], this.tz - p[0] * this.sin + p[2] * this.cos);
      this.uv.push(...(tex ? tex[i] : this.uvFn(p, n)));
      this.col.push(this.c.r, this.c.g, this.c.b);
    });
    return this;
  }
  quad(a: P3, b: P3, c: P3, d: P3, uvs?: ReadonlyArray<readonly [number, number]>) {
    this.tri(a, b, c, uvs && [uvs[0], uvs[1], uvs[2]]);
    return this.tri(a, c, d, uvs && [uvs[0], uvs[2], uvs[3]]);
  }
  /** Solid with a quad base and quad top (8 corners, tapered boxes and wedges). */
  hexa(b: readonly [P3, P3, P3, P3], t: readonly [P3, P3, P3, P3]) {
    const keep = this.center;
    const sum = [0, 0, 0];
    for (const p of [...b, ...t]) for (let k = 0; k < 3; k++) sum[k] += p[k] / 8;
    this.center = sum as unknown as P3;
    this.quad(b[0], b[1], b[2], b[3]).quad(t[0], t[1], t[2], t[3]);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(b[i], b[j], t[j], t[i]); }
    this.center = keep;
    return this;
  }
  box(cx: number, cy: number, cz: number, w: number, h: number, d: number) {
    const x = w / 2, y = h / 2, z = d / 2;
    const ring = (yy: number) => [[cx - x, yy, cz - z], [cx + x, yy, cz - z], [cx + x, yy, cz + z], [cx - x, yy, cz + z]] as const;
    return this.hexa(ring(cy - y), ring(cy + y));
  }
  /** Cone, cylinder or frustum around the Y axis. */
  frustum(x: number, y: number, z: number, r0: number, r1: number, h: number, sides: number, cap = true) {
    const keep = this.center;
    this.center = [x, y + h / 2, z];
    const at = (r: number, yy: number, i: number): P3 => [x + Math.cos((i / sides) * Math.PI * 2) * r, yy, z + Math.sin((i / sides) * Math.PI * 2) * r];
    for (let i = 0; i < sides; i++) {
      this.quad(at(r0, y, i), at(r0, y, i + 1), at(r1, y + h, i + 1), at(r1, y + h, i));
      if (cap && r1 > 0) this.tri([x, y + h, z], at(r1, y + h, i), at(r1, y + h, i + 1));
    }
    this.center = keep;
    return this;
  }
  /** Squashed low-poly ball. `wobble` offsets each vertex deterministically. */
  blob(x: number, y: number, z: number, rx: number, ry: number, sides: number, rings: number, wobble = 0) {
    const keep = this.center;
    this.center = [x, y, z];
    const at = (r: number, i: number): P3 => {
      const a = (r / rings) * Math.PI, k = i % sides, b = ((k + (r % 2) * 0.5) / sides) * Math.PI * 2;
      const w = 1 + wobble * Math.sin(k * 12.9 + r * 78.2);
      return [x + Math.sin(a) * Math.cos(b) * rx * w, y - Math.cos(a) * ry * w, z + Math.sin(a) * Math.sin(b) * rx * w];
    };
    for (let r = 0; r < rings; r++) for (let i = 0; i < sides; i++) this.quad(at(r, i), at(r, i + 1), at(r + 1, i + 1), at(r + 1, i));
    this.center = keep;
    return this;
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}
