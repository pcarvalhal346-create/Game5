import { CatmullRomCurve3, Vector3 } from 'three';
import { TUNING, type SurfaceKind } from '../config/tuning';
import { clamp, lerp, mod, smoothstep, wrapAngle } from '../core/math';
import { TRACKS, type TrackDef } from './layout';

const T = TUNING.track;

export interface TrackHit {
  index: number; // sample index (use as the next hint)
  s: number; // arc length from the start line
  lat: number; // signed offset from the centre line, + = right
  x: number; y: number; z: number; // ground point under the query
  nx: number; ny: number; nz: number; // ground normal
  heading: number; // track heading
  wallL: number; wallR: number; // barrier offsets (positive)
  surface: SurfaceKind;
}
export const newHit = (): TrackHit => ({
  index: -1, s: 0, lat: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, heading: 0, wallL: 0, wallR: 0, surface: 'asphalt',
});

/**
 * Arc-length parameterised centre line with a road frame at every sample
 * (tangent, horizontal right vector, banking). It is the single source of truth
 * for meshes, physics, AI and scenery, so what you see is what you drive on.
 */
export class TrackPath {
  readonly n: number;
  readonly length: number;
  readonly ds: number;
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array;
  readonly rx: Float32Array; readonly rz: Float32Array;
  readonly heading: Float32Array;
  readonly slope: Float32Array; // dy / ds
  readonly curvature: Float32Array; // + = right-hand bend
  readonly bank: Float32Array; // height change per metre of lateral offset
  readonly wallL: Float32Array; readonly wallR: Float32Array;
  readonly tunnel: Uint8Array; readonly bridge: Uint8Array;
  readonly tunnels: Array<[number, number]>;
  readonly bridgeRange: [number, number];

  constructor(readonly def: TrackDef = TRACKS.costa) {
    const LAYOUT = def.layout;
    const curve = new CatmullRomCurve3(LAYOUT.map(([x, y, z]) => new Vector3(x * def.scale, y, z * def.scale)), true, 'centripetal');
    curve.arcLengthDivisions = 6000;
    this.length = curve.getLength();
    const n = (this.n = Math.round(this.length / T.sampleSpacing));
    this.ds = this.length / n;
    const f = () => new Float32Array(n);
    this.x = f(); this.y = f(); this.z = f(); this.rx = f(); this.rz = f();
    this.heading = f(); this.slope = f(); this.curvature = f(); this.bank = f();
    this.wallL = f(); this.wallR = f();
    this.tunnel = new Uint8Array(n); this.bridge = new Uint8Array(n);

    const p = new Vector3();
    for (let i = 0; i < n; i++) {
      curve.getPointAt(i / n, p);
      this.x[i] = p.x; this.y[i] = p.y; this.z[i] = p.z;
    }
    this.smooth(this.y, 12); // gentle crests at 250 km/h
    for (let i = 0; i < n; i++) {
      const a = mod(i - 1, n), b = (i + 1) % n;
      const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a];
      const h = Math.atan2(dx, -dz);
      this.heading[i] = h;
      this.rx[i] = Math.cos(h); this.rz[i] = Math.sin(h);
      this.slope[i] = (this.y[b] - this.y[a]) / (2 * this.ds);
    }
    for (let i = 0; i < n; i++) this.curvature[i] = wrapAngle(this.heading[(i + 2) % n] - this.heading[mod(i - 2, n)]) / (4 * this.ds);
    this.smooth(this.curvature, 5);
    for (let i = 0; i < n; i++) this.bank[i] = clamp(this.curvature[i] * 7, -T.bankMax, T.bankMax);
    this.smooth(this.bank, 14);

    // Features: layout index -> sample index (nearest sample to that curve parameter).
    const at = (k: number) => {
      curve.getPoint(k / LAYOUT.length, p);
      let best = 0, bd = Infinity;
      for (let i = 0; i < n; i++) {
        const d = (this.x[i] - p.x) ** 2 + (this.z[i] - p.z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    };
    this.tunnels = def.tunnels.map(([a, b]) => [at(a), at(b)]);
    this.bridgeRange = def.bridge ? [at(def.bridge[0]), at(def.bridge[1])] : [0, -1];
    for (const [a, b] of this.tunnels) for (let i = a; i <= b; i++) this.tunnel[i] = 1;
    for (let i = this.bridgeRange[0]; i <= this.bridgeRange[1]; i++) this.bridge[i] = 1;

    // Barriers: tight on straights, tunnels and the bridge; run-off outside corners.
    for (let i = 0; i < n; i++) {
      const k = this.curvature[i];
      const amount = smoothstep(1 / 260, 1 / 90, Math.abs(k)) * def.runoff;
      this.wallL[i] = T.halfWidth + def.verge + (k > 0 ? amount : 0);
      this.wallR[i] = T.halfWidth + def.verge + (k < 0 ? amount : 0);
    }
    this.smooth(this.wallL, 16); this.smooth(this.wallR, 16);
    const feature = f();
    for (let i = 0; i < n; i++) feature[i] = this.tunnel[i] || this.bridge[i] ? 1 : 0;
    const near = f();
    const reach = 22;
    for (let i = 0; i < n; i++) for (let d = -reach; d <= reach; d++) near[i] = Math.max(near[i], feature[mod(i + d, n)] * (1 - Math.max(0, Math.abs(d) - 2) / reach));
    const narrow = T.halfWidth + 1.6;
    for (let i = 0; i < n; i++) {
      this.wallL[i] = lerp(this.wallL[i], narrow, smoothstep(0, 1, near[i]));
      this.wallR[i] = lerp(this.wallR[i], narrow, smoothstep(0, 1, near[i]));
    }
  }

  private smooth(a: Float32Array, radius: number) {
    const n = a.length, src = a.slice();
    let sum = 0;
    for (let d = -radius; d <= radius; d++) sum += src[mod(d, n)];
    for (let i = 0; i < n; i++) {
      a[i] = sum / (radius * 2 + 1);
      sum += src[(i + radius + 1) % n] - src[mod(i - radius, n)];
    }
  }

  /** Height offset of the driving surface at a lateral position (banked, then level). */
  crossHeight(i: number, lat: number) {
    return -this.bank[i] * clamp(lat, -T.halfWidth - 2, T.halfWidth + 2);
  }

  nearestIndex(x: number, z: number, hint = -1) {
    const d2 = (i: number) => (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
    if (hint < 0) {
      let best = 0, bd = Infinity;
      for (let i = 0; i < this.n; i++) { const d = d2(i); if (d < bd) { bd = d; best = i; } }
      return best;
    }
    let i = hint, d = d2(i);
    for (;;) {
      const a = mod(i + 1, this.n), b = mod(i - 1, this.n), da = d2(a), db = d2(b);
      if (da < d && da <= db) { i = a; d = da; } else if (db < d) { i = b; d = db; } else return i;
    }
  }

  /** Projects a world position onto the track. Writes into `out`; allocates nothing. */
  query(x: number, z: number, hint: number, out: TrackHit) {
    let i = this.nearestIndex(x, z, hint);
    const n = this.n;
    out.index = i;
    // Fraction along the local segment, measured on the tangent (rz, -rx rotated).
    let along = ((x - this.x[i]) * this.rz[i] + (z - this.z[i]) * -this.rx[i]) / this.ds;
    along = clamp(along, -1, 1);
    if (along < 0) { i = mod(i - 1, n); along += 1; }
    const j = (i + 1) % n, t = along;
    const cx = lerp(this.x[i], this.x[j], t), cz = lerp(this.z[i], this.z[j], t);
    const h = this.heading[i] + wrapAngle(this.heading[j] - this.heading[i]) * t;
    const rx = Math.cos(h), rz = Math.sin(h);
    const lat = (x - cx) * rx + (z - cz) * rz;
    out.s = mod((i + t) * this.ds, this.length);
    out.lat = lat;
    out.x = x; out.z = z;
    out.y = lerp(this.y[i] + this.crossHeight(i, lat), this.y[j] + this.crossHeight(j, lat), t);
    out.heading = h;
    const bank = Math.abs(lat) < T.halfWidth + 2 ? lerp(this.bank[i], this.bank[j], t) : 0;
    const slope = lerp(this.slope[i], this.slope[j], t);
    // Normal = up tilted by the longitudinal slope and the banking.
    const nx = -slope * Math.sin(h) + bank * rx, nz = slope * Math.cos(h) + bank * rz;
    const l = Math.hypot(nx, 1, nz);
    out.nx = nx / l; out.ny = 1 / l; out.nz = nz / l;
    out.wallL = lerp(this.wallL[i], this.wallL[j], t);
    out.wallR = lerp(this.wallR[i], this.wallR[j], t);
    const a = Math.abs(lat);
    const wall = lat < 0 ? out.wallL : out.wallR;
    out.surface = a <= T.halfWidth ? 'asphalt' : a <= T.halfWidth + T.curb ? 'curb'
      : this.def.city || this.tunnel[i] || this.bridge[i] ? 'asphalt' : wall > T.halfWidth + this.def.verge + 3 ? 'gravel' : 'grass';
    return out;
  }

  /** World position at arc length s and lateral offset. */
  pointAt<V extends { x: number; y: number; z: number }>(s: number, lat: number, out: V): V {
    const u = mod(s, this.length) / this.ds;
    const i = Math.floor(u) % this.n, j = (i + 1) % this.n, t = u - Math.floor(u);
    out.x = lerp(this.x[i] + this.rx[i] * lat, this.x[j] + this.rx[j] * lat, t);
    out.z = lerp(this.z[i] + this.rz[i] * lat, this.z[j] + this.rz[j] * lat, t);
    out.y = lerp(this.y[i] + this.crossHeight(i, lat), this.y[j] + this.crossHeight(j, lat), t);
    return out;
  }
  headingAt(s: number) {
    return this.heading[Math.floor(mod(s, this.length) / this.ds) % this.n];
  }
  curvatureAt(s: number) {
    return this.curvature[Math.floor(mod(s, this.length) / this.ds) % this.n];
  }
  indexAt(s: number) {
    return Math.floor(mod(s, this.length) / this.ds) % this.n;
  }
}
