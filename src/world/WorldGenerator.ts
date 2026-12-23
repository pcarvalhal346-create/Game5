import { clamp, fbm, lerp, noise2, rng, smoothstep } from '../core/math';

/** The region is a square of 3 x 3 km around the origin; x east, z south. */
export const HALF = 1500;
export type Surface = 'asfalto' | 'terra' | 'erva' | 'lavrado' | 'agua';
export interface Road { kind: 'asfalto' | 'terra'; half: number; closed: boolean; x: Float32Array; y: Float32Array; z: Float32Array; n: number }
export interface Lake { x: number; z: number; r: number; y: number }
export interface Site { x: number; z: number; turn: number; name: string }
export interface RoadHit { d: number; y: number; half: number; kind: 'asfalto' | 'terra'; dx: number; dz: number }
export interface Solid { x: number; z: number; r: number; top: number } // everything one can bump into is a post or a row of them
export interface Tree { x: number; z: number; kind: 0 | 1 | 2; size: number; turn: number }
export type Field = 'prado' | 'trigo' | 'lavrado' | 'restolho' | 'milho';
const FIELDS: Field[] = ['prado', 'trigo', 'trigo', 'lavrado', 'restolho', 'milho', 'prado'];

const LOOP = [[-985, 330], [-700, 425], [-380, 350], [-80, 480], [260, 425], [560, 560], [900, 430], [1085, 90], [965, -300], [640, -520], [300, -465], [0, -640], [-340, -560], [-640, -760], [-980, -600], [-1185, -260], [-1125, 60]];
const TRACKS = [
  [[-1070, 190], [-1000, 196], [-930, 205]], // station
  [[-80, 480], [40, 690], [20, 880], [-120, 960]], // south lake
  [[260, 425], [190, 230], [30, 60], [-110, -90], [-70, -330], [0, -640]], // across the middle
  [[300, -465], [410, -760], [270, -1060]], // north tower
  [[-640, -760], [-730, -930], [-800, -1080]], // west farm
  [[560, 560], [610, 690], [700, 780]], // south-east farm
];
const LAKES = [[-240, 1130, 175], [640, -30, 135], [-560, -130, 95]];
export const STATION: Site = { x: -905, z: 212, turn: 0, name: 'Estação Zéfiro' };
export const FARMS: Site[] = [{ x: -430, z: 455, turn: 0.4, name: 'Quinta do Moinho' }, { x: 735, z: 830, turn: 2.2, name: 'Quinta das Garças' }, { x: -835, z: -1125, turn: 1.1, name: 'Quinta da Eira' }, { x: 395, z: -330, turn: -0.7, name: 'Quinta do Freixo' }];
export const VILLAGE: Site = { x: 1010, z: 270, turn: 1.9, name: 'Vale de Trovões' };
export const TOWERS: Site[] = [{ x: 262, z: -1095, turn: 0, name: 'Torre Norte' }, { x: 1190, z: -470, turn: 0, name: 'Torre Leste' }, { x: -150, z: -40, turn: 0, name: 'Torre Central' }];
export const LOOKOUT: Site = { x: 462, z: 548, turn: 0, name: 'Miradouro da Eira Velha' };
const SITES: Array<[Site, number]> = [[STATION, 46], ...FARMS.map((f) => [f, 38] as [Site, number]), ...TOWERS.map((t) => [t, 12] as [Site, number]), [LOOKOUT, 16]];

const CELL = 40;
const key = (i: number, j: number) => (i + 512) * 1024 + (j + 512);
const hit: RoadHit = { d: 1e9, y: 0, half: 0, kind: 'terra', dx: 0, dz: 1 };

/** Everything that defines the region, as plain functions of position. No graphics here. */
export class WorldGenerator {
  readonly roads: Road[] = [];
  readonly lakes: Lake[] = [];
  readonly trees: Tree[] = [];
  readonly solids: Solid[] = [];
  private readonly pads: Array<{ x: number; z: number; r: number; y: number }> = [];
  private readonly grid = new Map<number, number[]>(); // road segments near a square
  private readonly bumps = new Map<number, Solid[]>();
  private readonly ox: number; private readonly oz: number;

  constructor(readonly seed = 1977) {
    const r = rng(seed);
    this.ox = r() * 900; this.oz = r() * 900;
    for (const [x, z, rad] of LAKES) this.lakes.push({ x, z, r: rad, y: this.hills(x, z) - 1.6 });
    this.addRoad('asfalto', 3.7, LOOP, true);
    for (const t of TRACKS) this.addRoad('terra', 2.1, t, false);
    for (const [s, rad] of SITES) this.pads.push({ x: s.x, z: s.z, r: rad, y: this.ground(s.x, s.z) });
    this.plant();
  }

  /** Bare relief: gentle inside the region, a ring of low hills around it. */
  private hills(x: number, z: number) {
    const u = x + this.ox, v = z + this.oz, far = Math.hypot(x, z);
    const mask = smoothstep(-0.25, 0.55, noise2(u / 1300, v / 1300)) * 0.8 + 0.2;
    let h = fbm(u / 640, v / 640) * 40 * mask + fbm(u / 190, v / 190) * 6.5 * mask + noise2(u / 48, v / 48) * 0.45;
    if (far > 1500) h += smoothstep(1500, 3600, far) * (70 + fbm(u / 900, v / 900) * 95);
    return h;
  }
  private ground(x: number, z: number) {
    let h = this.hills(x, z);
    for (const l of this.lakes) {
      const d = Math.hypot(x - l.x, z - l.z) / (l.r * (1 + 0.16 * Math.sin(Math.atan2(z - l.z, x - l.x) * 3 + l.r)));
      if (d < 1.9) h = d < 1 ? l.y - 3.4 * (1 - d * d) : lerp(l.y + (d - 1) * 3.5, h, smoothstep(1, 1.9, d));
    }
    return h;
  }

  private addRoad(kind: Road['kind'], half: number, pts: number[][], closed: boolean) {
    const m = pts.length, at = (i: number) => (closed ? pts[(i + m) % m] : i < 0 ? pts[0].map((v, k) => 2 * v - pts[1][k]) : i >= m ? pts[m - 1].map((v, k) => 2 * v - pts[m - 2][k]) : pts[i]);
    const xs: number[] = [], zs: number[] = [];
    for (let i = 0; i < (closed ? m : m - 1); i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], steps = Math.max(4, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 6));
      for (let k = 0; k < steps; k++) { const t = k / steps, q = (j: number) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); xs.push(q(0)); zs.push(q(1)); }
    }
    if (!closed) { xs.push(pts[m - 1][0]); zs.push(pts[m - 1][1]); }
    const n = xs.length, raw = xs.map((x, i) => this.ground(x, zs[i])), y = new Float32Array(n), w = 9;
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -w; k <= w; k++) { const j = closed ? (i + k + n) % n : clamp(i + k, 0, n - 1), g = w + 1 - Math.abs(k); s += raw[j] * g; c += g; } y[i] = s / c; }
    if (this.roads.length) for (let i = 0; i < n; i++) { const near = this.roadAt(xs[i], zs[i], 40); if (near) y[i] = lerp(near.y, y[i], smoothstep(5, 40, near.d)); }
    const road: Road = { kind, half, closed, x: Float32Array.from(xs), y, z: Float32Array.from(zs), n }, id = this.roads.push(road) - 1;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n, R = 44, x0 = Math.floor((Math.min(xs[i], xs[j]) - R) / CELL), x1 = Math.floor((Math.max(xs[i], xs[j]) + R) / CELL), z0 = Math.floor((Math.min(zs[i], zs[j]) - R) / CELL), z1 = Math.floor((Math.max(zs[i], zs[j]) + R) / CELL);
      for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) { const k = key(a, b), l = this.grid.get(k); if (l) l.push(id * 65536 + i); else this.grid.set(k, [id * 65536 + i]); }
    }
  }
  /** Nearest road within `reach` metres (at most 44), or null. The result is reused by the next call. */
  roadAt(x: number, z: number, reach = 44): RoadHit | null {
    const l = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!l) return null;
    let best = 1e9;
    for (const code of l) {
      const r = this.roads[code >> 16], i = code & 65535, j = (i + 1) % r.n, ax = r.x[i], az = r.z[i], bx = r.x[j] - ax, bz = r.z[j] - az, len = bx * bx + bz * bz || 1;
      const t = clamp(((x - ax) * bx + (z - az) * bz) / len, 0, 1), dx = x - ax - bx * t, dz = z - az - bz * t, d = Math.sqrt(dx * dx + dz * dz), edge = d - r.half;
      if (edge < best) { best = edge; hit.d = d; hit.y = lerp(r.y[i], r.y[j], t); hit.half = r.half; hit.kind = r.kind; const q = Math.sqrt(len); hit.dx = bx / q; hit.dz = bz / q; }
    }
    return hit.d < reach ? hit : null;
  }

  height(x: number, z: number) {
    let h = this.ground(x, z);
    for (const p of this.pads) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r * 1.8) h = lerp(p.y, h, smoothstep(p.r, p.r * 1.8, d)); }
    const r = this.roadAt(x, z);
    if (r) h = lerp(r.y, h, smoothstep(r.half + 1.6, r.half + (r.kind === 'asfalto' ? 26 : 13), r.d));
    return h;
  }
  /** Water level here, or null on dry land. */
  water(x: number, z: number) { for (const l of this.lakes) if (Math.hypot(x - l.x, z - l.z) < l.r * 1.25) return l.y; return null; }

  field(x: number, z: number): Field {
    const c = 0.94, s = 0.342, u = (x * c + z * s) / 155, v = (z * c - x * s) / 108 + Math.floor(u) * 0.37, i = Math.floor(u), j = Math.floor(v), k = Math.sin(i * 127.1 + j * 311.7 + this.seed) * 43758.5453;
    return FIELDS[Math.floor((k - Math.floor(k)) * FIELDS.length)];
  }
  /** 0 open land … 1 deep forest. */
  forest(x: number, z: number) {
    const v = noise2((x + this.oz) / 430, (z - this.ox) / 430) + noise2(x / 120, z / 120) * 0.25;
    return smoothstep(0.35, 0.5, v);
  }
  surface(x: number, z: number): Surface {
    const w = this.water(x, z);
    if (w !== null && this.height(x, z) < w) return 'agua';
    const r = this.roadAt(x, z, 6);
    if (r && r.d < r.half + 0.3) return r.kind;
    if (Math.hypot(x - STATION.x, z - STATION.z) < 24) return 'terra';
    return this.field(x, z) === 'lavrado' && this.forest(x, z) < 0.5 ? 'lavrado' : 'erva';
  }
  /** Whether something may grow or stand here. */
  free(x: number, z: number, room: number) {
    const r = this.roadAt(x, z); if (r && r.d < r.half + room) return false;
    for (const p of this.pads) if (Math.hypot(x - p.x, z - p.z) < p.r + room * 0.6) return false;
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 110) return false;
    for (const l of this.lakes) if (Math.hypot(x - l.x, z - l.z) < l.r * 1.22) return false;
    return true;
  }

  private plant() {
    const r = rng(this.seed + 5), step = 13.5, add = (x: number, z: number, size: number) => {
      const wet = noise2(x / 300, z / 300 + 40), kind = (wet > 0.12 ? 1 : r() < 0.12 ? 2 : 0) as 0 | 1 | 2;
      this.trees.push({ x, z, kind, size, turn: r() * 6.28 });
      this.addSolid({ x, z, r: 0.45, top: 5 });
    };
    for (let a = -HALF; a < HALF; a += step) for (let b = -HALF; b < HALF; b += step) {
      const x = a + r() * step, z = b + r() * step, f = this.forest(x, z);
      if (r() < f * 0.92 ? this.free(x, z, 7) : r() < 0.006 && this.free(x, z, 9)) add(x, z, 0.75 + r() * 0.6);
    }
    // Rows of poplars by the road, as in old farming country.
    const loop = this.roads[0];
    for (let i = 0; i < loop.n; i += 2) {
      if (noise2(i / 55, 3.3) < 0.2) continue;
      const j = (i + 1) % loop.n, dx = loop.x[j] - loop.x[i], dz = loop.z[j] - loop.z[i], q = Math.hypot(dx, dz), side = noise2(i / 130, 9) > 0 ? 9.5 : -9.5, x = loop.x[i] - (dz / q) * side, z = loop.z[i] + (dx / q) * side;
      if (this.free(x, z, 5) && this.forest(x, z) < 0.3 && Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) > 90) { this.trees.push({ x, z, kind: 2, size: 0.9 + r() * 0.3, turn: r() * 6 }); this.addSolid({ x, z, r: 0.4, top: 6 }); }
    }
  }

  addSolid(s: Solid) { this.solids.push(s); const k = key(Math.floor(s.x / CELL), Math.floor(s.z / CELL)), l = this.bumps.get(k); if (l) l.push(s); else this.bumps.set(k, [s]); }
  /** Pushes a circle out of whatever it overlaps. Returns the push, or null. */
  bump(x: number, z: number, r: number, out: { x: number; z: number }) {
    out.x = out.z = 0; let any = false;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const s of this.bumps.get(key(a, b)) ?? []) {
      const dx = x + out.x - s.x, dz = z + out.z - s.z, d = Math.hypot(dx, dz), gap = r + s.r - d;
      if (gap > 0) { const k = gap / (d || 1); out.x += dx * k; out.z += dz * k; any = true; }
    }
    return any ? out : null;
  }
  /** Is the straight line between two points free of land and solid things? 0 blocked … 1 clear. */
  sight(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, reach = 420) {
    const L = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L, dy = (y1 - y0) / L; let clear = 1;
    for (let d = 4; d < Math.min(L, 1700); d += d < 120 ? 4 : 18) {
      const x = x0 + dx * d, z = z0 + dz * d, y = y0 + dy * d;
      if (y > 160) break;
      if (this.height(x, z) > y) return 0;
      if (d < reach) for (const s of this.bumps.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) if (Math.hypot(x - s.x, z - s.z) < s.r + 1.6 && this.height(s.x, s.z) + s.top * 1.6 > y) { clear = Math.min(clear, 0.35); break; }
    }
    return clear;
  }
}
