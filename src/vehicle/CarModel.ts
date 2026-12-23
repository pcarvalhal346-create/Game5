import { CanvasTexture, Color, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Vector2, type BufferGeometry } from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TUNING } from '../config/tuning';
import { GeoBuilder, type P3, type UVFn } from '../core/GeoBuilder';
import { canvasTexture, shadowTexture } from '../world/textures';

export interface Livery { base: string; accent: string; detail: string; number: string }
export const LIVERIES: readonly Livery[] = [
  { base: '#00707c', accent: '#ff7a1f', detail: '#fff3d0', number: '96' },
  { base: '#d9480a', accent: '#10264a', detail: '#fff3d0', number: '12' },
  { base: '#3a1f9c', accent: '#ffd23c', detail: '#ffffff', number: '27' },
  { base: '#dcdad4', accent: '#c01f3c', detail: '#10264a', number: '8' },
];

const R = TUNING.vehicle.wheelRadius;
const FRONT = -1.34, REAR = 1.3, TRACK = 0.79, ARCH = 0.385;
export const WHEELS: readonly P3[] = [[-TRACK, R, FRONT], [TRACK, R, FRONT], [-TRACK, R, REAR], [TRACK, R, REAR]];

/** Smooth monotone curve through keys: the car's proportions along its length (z, nose < 0). */
const curve = (...keys: Array<[number, number]>) => {
  const n = keys.length, d = keys.slice(1).map(([x, y], i) => (y - keys[i][1]) / (x - keys[i][0]));
  const m = keys.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (z: number) => {
    let k = 0;
    while (k < n - 2 && z > keys[k + 1][0]) k++;
    const h = keys[k + 1][0] - keys[k][0], t = Math.max(0, Math.min(1, (z - keys[k][0]) / h)), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * keys[k][1] + (t3 - 2 * t2 + t) * h * m[k] + (3 * t2 - 2 * t3) * keys[k + 1][1] + (t3 - t2) * h * m[k + 1];
  };
};
const Z0 = -2.2, Z1 = 2.14;
const halfWidth = curve([Z0, 0.5], [-2.12, 0.68], [-1.95, 0.81], [-1.6, 0.89], [-1.3, 0.905], [-0.8, 0.855], [0.1, 0.85], [0.75, 0.89], [1.25, 0.945], [1.65, 0.92], [1.95, 0.84], [Z1, 0.73]);
const shoulder = curve([Z0, 0.45], [-2.05, 0.53], [-1.7, 0.66], [-1.34, 0.765], [-0.8, 0.76], [-0.2, 0.78], [0.6, 0.84], [1.25, 0.925], [1.75, 0.895], [2.05, 0.85], [Z1, 0.8]);
const deck = curve([Z0, 0.45], [-2.05, 0.535], [-1.5, 0.66], [-0.8, 0.78], [0.6, 0.84], [1.4, 0.9], [2.0, 0.92], [Z1, 0.9]);
const floor = curve([Z0, 0.3], [-2.05, 0.19], [-1.8, 0.16], [1.75, 0.17], [2.0, 0.28], [Z1, 0.4]);
function sill(z: number) {
  for (const w of [FRONT, REAR]) { const d = Math.abs(z - w); if (d < ARCH) return R + Math.sqrt(ARCH * ARCH - d * d); }
  return floor(z);
}
const stations = (() => {
  const s: number[] = [];
  for (let z = Z0; z < Z1; z += 0.075) if (![FRONT, REAR].some((w) => Math.abs(z - w) < ARCH + 0.02)) s.push(z);
  s.push(Z1, -2.17);
  for (const w of [FRONT, REAR]) { s.push(w - ARCH - 0.004, w + ARCH + 0.004); for (let k = 0; k <= 18; k++) s.push(w - Math.cos((k / 18) * Math.PI) * ARCH); }
  return s.sort((a, b) => a - b);
})();

const N = 16; // points from sill to centre line
/** Surface point: t = 0 at the sill, 0.62 at the shoulder crease, 1 on the centre line. */
function skin(z: number, t: number): P3 {
  const w = halfWidth(z), lo = sill(z), hi = Math.max(shoulder(z), lo + 0.05), d = deck(z);
  if (t <= 0.62) {
    const q = t / 0.62, y = lo + (hi - lo) * q, f = (y - floor(z)) / (hi - floor(z));
    // Side: tucked sill, hollow door, crisp waistline, rolled shoulder.
    const door = Math.exp(-(((z + 0.02) / 0.55) ** 2)) * 0.035 * Math.sin(Math.PI * Math.min(1, f * 1.5));
    const x = w - 0.075 * Math.max(0, 0.32 - f) / 0.32 - door - 0.13 * Math.max(0, (f - 0.7) / 0.3) ** 2;
    return [x, y, z];
  }
  const q = (t - 0.62) / 0.38, x = (w - 0.13) * (1 - q);
  const fender = Math.max(0, Math.exp(-(((z - FRONT) / 0.42) ** 2)) * 0.05 + Math.exp(-(((z - REAR) / 0.45) ** 2)) * 0.03);
  return [x, hi + (d + 0.02 - hi) * (1 - (1 - q) ** 1.7) + fender * Math.sin(Math.PI * Math.min(1, q * 2.4)) , z];
}

// Cabin: a smooth canopy.
const roof = curve([-0.98, 0.72], [-0.62, 0.9], [-0.15, 1.115], [0.2, 1.19], [0.55, 1.185], [1.0, 1.1], [1.45, 0.97], [1.72, 0.9]);
const cabin = curve([-0.98, 0.3], [-0.85, 0.5], [-0.6, 0.64], [-0.2, 0.745], [0.45, 0.76], [1.0, 0.68], [1.45, 0.52], [1.72, 0.34]);
function canopy(z: number, a: number): P3 {
  const base = Math.min(deck(z), roof(z)) - 0.05, w = cabin(z), c = Math.cos(a), s = Math.sin(a);
  return [w * c ** 0.62 * (1 - 0.19 * s), base + (roof(z) - base) * s ** 0.72, z];
}

// Paint atlas: top view (v > .5), left side (.25-.5), right side (0-.25). Length maps to u.
const U = (z: number) => (z + 2.25) / 4.5;
const paintUV: UVFn = ([x, y, z], n) => {
  const l = Math.hypot(...n);
  if (n[1] / l > 0.6 || Math.abs(n[2]) / l > 0.85) return [U(z), 1 - (0.02 + ((x + 1) / 2) * 0.46)];
  const v = Math.min(1, Math.max(0, y / 1.3));
  return x < 0 ? [U(z), 0.5 - 0.24 * (1 - v)] : [1 - U(z), 0.25 - 0.24 * (1 - v)];
};
function paintTexture(l: Livery): CanvasTexture {
  return canvasTexture(1024, 1024, (c) => {
    c.fillStyle = l.base; c.fillRect(0, 0, 1024, 1024);
    const X = (z: number) => U(z) * 1024;
    // Top: offset racing stripe, shut lines, bonnet vents.
    const T = (x: number) => (0.02 + ((x + 1) / 2) * 0.46) * 1024;
    c.fillStyle = l.accent; c.fillRect(0, T(0.16), 1024, T(0.42) - T(0.16)); c.fillStyle = l.detail; c.fillRect(0, T(0.45), 1024, 5);
    c.strokeStyle = 'rgba(4,6,12,0.85)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(X(-1.95), T(-0.5)); c.quadraticCurveTo(X(-2.0), T(0), X(-1.95), T(0.5)); c.lineTo(X(-0.9), T(0.62)); c.moveTo(X(-1.95), T(-0.5)); c.lineTo(X(-0.9), T(-0.62)); c.stroke();
    c.beginPath(); c.moveTo(X(1.74), T(-0.62)); c.lineTo(X(1.74), T(0.62)); c.stroke();
    c.fillStyle = 'rgba(6,8,14,0.95)';
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { c.beginPath(); c.roundRect(X(-1.25 + k * 0.085), Math.min(T(s * 0.24), T(s * 0.44)), 9, T(0.44) - T(0.24), 4); c.fill(); }
    for (const right of [false, true]) {
      const y0 = right ? 768 : 512;
      const SX = (z: number) => (right ? 1024 - X(z) : X(z)), SY = (y: number) => y0 + (0.01 + (1 - y / 1.3) * 0.24) * 1024;
      const line = (...p: Array<[number, number]>) => { c.beginPath(); p.forEach(([z, y], i) => (i ? c.lineTo(SX(z), SY(y)) : c.moveTo(SX(z), SY(y)))); c.stroke(); };
      const poly = (fill: string, ...p: Array<[number, number]>) => { c.fillStyle = fill; c.beginPath(); p.forEach(([z, y], i) => (i ? c.lineTo(SX(z), SY(y)) : c.moveTo(SX(z), SY(y)))); c.fill(); };
      poly('#0b0d12', [-2.25, 0], [2.25, 0], [2.25, 0.215], [-2.25, 0.215]);
      poly(l.accent, [-0.92, 0.235], [0.9, 0.235], [0.9, 0.275], [-0.92, 0.255]);
      line([-0.68, 0.27], [-0.72, 0.6], [-0.6, 0.79]); line([-0.66, 0.27], [0.45, 0.27], [0.6, 0.5], [0.52, 0.85]);
      poly('#0b0d12', [0.58, 0.42], [0.86, 0.5], [0.84, 0.72], [0.64, 0.66]); // side intake
      poly('rgba(5,7,12,0.9)', [0.24, 0.7], [0.42, 0.71], [0.42, 0.735], [0.24, 0.725]);
      c.fillStyle = l.detail; c.font = 'italic 900 62px "Arial Black", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(l.number, SX(-0.12), SY(0.5));
    }
  });
}

interface Shared { body: BufferGeometry; trim: BufferGeometry; glass: BufferGeometry; lights: BufferGeometry; brake: BufferGeometry; tyre: BufferGeometry; rim: BufferGeometry; brakes: BufferGeometry; shadow: CanvasTexture }
let shared: Shared | null = null;
const smooth = (g: BufferGeometry, angle: number) => { const out = toCreasedNormals(g, angle); g.dispose(); return out; };

function geometry(): Shared {
  if (shared) return shared;
  const flip = (p: P3): P3 => [-p[0], p[1], p[2]];
  const body = new GeoBuilder().map(paintUV), trim = new GeoBuilder(), glass = new GeoBuilder(), lights = new GeoBuilder(), brake = new GeoBuilder();
  const both = (g: GeoBuilder, a: P3, b: P3, c: P3, d: P3) => g.quad(a, b, c, d).quad(flip(a), flip(b), flip(c), flip(d));

  const rows = stations.map((z) => Array.from({ length: N + 1 }, (_, k) => skin(z, k / N)));
  for (let i = 0; i < rows.length - 1; i++) {
    body.center = [0, 0.38, (stations[i] + stations[i + 1]) / 2];
    for (let k = 0; k < N; k++) both(body, rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1]);
  }
  body.center = [0, 0.45, 0];
  for (const row of [rows[0], rows[rows.length - 1]]) for (let k = 0; k < N; k++) body.quad(row[k], row[k + 1], flip(row[k + 1]), flip(row[k]));

  /** Panel that hugs the body, lifted `h` off the paint. */
  const patch = (g: GeoBuilder, z0: number, z1: number, t0: (q: number) => number, t1: (q: number) => number, h: number, n = 8) => {
    const at = (q: number, t: number): P3 => {
      const z = z0 + (z1 - z0) * q, p = skin(z, t), o: P3 = [0, 0.4, z * 0.86], l = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
      return [p[0] + ((p[0] - o[0]) / l) * h, p[1] + ((p[1] - o[1]) / l) * h, p[2] + ((p[2] - o[2]) / l) * h];
    };
    g.center = [0, 0.3, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const a = i / n, b = (i + 1) / n, m = (q: number, j: number) => at(q, t0(q) + (t1(q) - t0(q)) * (j / 3));
      both(g, m(a, k), m(b, k), m(b, k + 1), m(a, k + 1));
    }
    g.center = null;
  };
  // Headlamps: dark housing with two bright blades.
  patch(trim.color(0x07080b), -2.13, -1.68, (q) => 0.5 + q * 0.03, (q) => 0.74 - q * 0.1, 0.006);
  patch(lights.color(0xffffff), -2.1, -1.74, () => 0.545, () => 0.575, 0.014);
  patch(lights.color(0xffffff), -2.1, -1.86, () => 0.655, () => 0.685, 0.014);

  trim.color(0x08090c).box(0, 0.4, 0.05, 1.06, 0.44, 3.5);
  // Splitter, nose intakes, skirts, diffuser with fins, exhausts.
  trim.color(0x101217).hexa([[-0.6, 0.12, -2.3], [0.6, 0.12, -2.3], [0.88, 0.12, -1.82], [-0.88, 0.12, -1.82]], [[-0.58, 0.16, -2.27], [0.58, 0.16, -2.27], [0.87, 0.165, -1.82], [-0.87, 0.165, -1.82]]);
  trim.hexa([[-0.42, 0.25, -2.215], [0.42, 0.25, -2.215], [0.44, 0.25, -2.1], [-0.44, 0.25, -2.1]], [[-0.36, 0.375, -2.215], [0.36, 0.375, -2.215], [0.4, 0.375, -2.1], [-0.4, 0.375, -2.1]]);
  for (const s of [-1, 1]) {
    trim.hexa([[s * 0.5, 0.23, -2.19], [s * 0.72, 0.23, -2.08], [s * 0.7, 0.23, -1.98], [s * 0.5, 0.23, -2.05]], [[s * 0.52, 0.36, -2.195], [s * 0.7, 0.36, -2.1], [s * 0.7, 0.36, -1.98], [s * 0.5, 0.36, -2.05]]);
    trim.hexa([[s * 0.78, 0.12, -0.9], [s * 0.9, 0.12, -0.9], [s * 0.93, 0.12, 0.88], [s * 0.78, 0.12, 0.88]], [[s * 0.78, 0.17, -0.9], [s * 0.88, 0.16, -0.9], [s * 0.9, 0.19, 0.88], [s * 0.78, 0.19, 0.88]]);
  }
  trim.hexa([[-0.7, 0.13, 1.72], [0.7, 0.13, 1.72], [0.56, 0.25, 2.2], [-0.56, 0.25, 2.2]], [[-0.7, 0.42, 1.72], [0.7, 0.42, 1.72], [0.62, 0.45, 2.155], [-0.62, 0.45, 2.155]]);
  for (let k = -2; k <= 2; k++) trim.color(0x1a1d24).hexa([[k * 0.22 - 0.012, 0.11, 1.8], [k * 0.22 + 0.012, 0.11, 1.8], [k * 0.22 + 0.012, 0.15, 2.28], [k * 0.22 - 0.012, 0.15, 2.28]], [[k * 0.22 - 0.012, 0.3, 1.8], [k * 0.22 + 0.012, 0.3, 1.8], [k * 0.22 + 0.012, 0.3, 2.28], [k * 0.22 - 0.012, 0.3, 2.28]]);
  // Rear panel, light blade across the tail, plate.
  trim.color(0x0a0b0f).hexa([[-0.6, 0.46, 2.1], [0.6, 0.46, 2.1], [0.6, 0.46, 2.152], [-0.6, 0.46, 2.152]], [[-0.66, 0.77, 2.1], [0.66, 0.77, 2.1], [0.66, 0.77, 2.156], [-0.66, 0.77, 2.156]]);
  brake.color(0xffffff).box(0, 0.735, 2.16, 1.26, 0.022, 0.02);
  for (const s of [-1, 1]) brake.box(s * 0.51, 0.69, 2.16, 0.23, 0.03, 0.02);
  trim.color(0xe9e6da).box(0, 0.57, 2.155, 0.44, 0.1, 0.012);

  // Canopy glass, wraparound screen with dark pillars.
  const zs = Array.from({ length: 41 }, (_, i) => -0.98 + (i / 40) * 2.7), A = 12;
  for (let i = 0; i < zs.length - 1; i++) for (let k = 0; k < A; k++) {
    const m = (zs[i] + zs[i + 1]) / 2, a = ((k + 0.5) / A) * 90, pillar = Math.abs(a - 52 - (m < -0.1 ? (m + 0.1) * -30 : 0)) < 5 || (m > 0.52 && m < 0.62 && a < 55) || (m > 0.95 && a < 48);
    glass.center = [0, 0.75, m * 0.8 + 0.07];
    glass.color(pillar || (a > 55 && m > 0 && m < 0.75) ? 0x0a0b0e : 0x121a22);
    const p = (z: number, j: number) => canopy(z, (j / A) * Math.PI / 2);
    both(glass, p(zs[i], k), p(zs[i + 1], k), p(zs[i + 1], k + 1), p(zs[i], k + 1));
  }

  // Mirrors, wing on swan-neck struts.
  for (const s of [-1, 1]) {
    const m = (x: number, y: number, z: number): P3 => [s * x, y, z];
    trim.color(0x101217).hexa([m(0.68, 0.84, -0.42), m(0.86, 0.9, -0.42), m(0.86, 0.9, -0.38), m(0.68, 0.84, -0.36)], [m(0.68, 0.86, -0.42), m(0.86, 0.92, -0.42), m(0.86, 0.92, -0.38), m(0.68, 0.86, -0.36)]);
    body.hexa([m(0.83, 0.88, -0.46), m(0.99, 0.89, -0.42), m(0.99, 0.89, -0.32), m(0.83, 0.88, -0.32)], [m(0.84, 0.97, -0.42), m(0.98, 0.975, -0.39), m(0.98, 0.975, -0.32), m(0.84, 0.97, -0.32)]);
    trim.color(0x101217).hexa([m(0.5, 0.9, 1.72), m(0.53, 0.9, 1.72), m(0.53, 0.9, 1.92), m(0.5, 0.9, 1.92)], [m(0.5, 1.17, 1.86), m(0.53, 1.17, 1.86), m(0.53, 1.17, 2.0), m(0.5, 1.17, 2.0)]);
    body.hexa([m(0.855, 1.04, 1.84), m(0.875, 1.04, 1.84), m(0.875, 1.08, 2.22), m(0.855, 1.08, 2.22)], [m(0.855, 1.2, 1.88), m(0.875, 1.2, 1.88), m(0.875, 1.24, 2.22), m(0.855, 1.24, 2.22)]);
  }
  // Wing blade: aerofoil section.
  const foil: Array<[number, number]> = [[1.86, 1.155], [1.9, 1.135], [2.02, 1.14], [2.2, 1.195], [2.2, 1.207], [2.02, 1.178], [1.92, 1.176]];
  trim.color(0x14171d).center = [0, 1.16, 2.02];
  for (let k = 0; k < foil.length; k++) { const [za, ya] = foil[k], [zb, yb] = foil[(k + 1) % foil.length]; trim.quad([-0.86, ya, za], [0.86, ya, za], [0.86, yb, zb], [-0.86, yb, zb]); }
  trim.center = null;
  for (const s of [-1, 1]) trim.color(0xa9b0ba).frustum(s * 0.3, 0.33, 0, 0.055, 0.055, 0.1, 14);

  // Wheels: rounded tyre, twin-spoke rim, disc and caliper (axle along X).
  const w = 0.13, prof: Array<[number, number]> = [[0.7, -0.92], [0.78, -1], [0.92, -0.96], [0.985, -0.8], [1, -0.5], [1, 0.5], [0.985, 0.8], [0.92, 0.96], [0.78, 1], [0.7, 0.92]];
  const tyre = new LatheGeometry(prof.map(([r, x]) => new Vector2(r * R, x * w)), 36).rotateZ(-Math.PI / 2);
  const rim = new GeoBuilder(), brakes = new GeoBuilder();
  const ring = (rad: number, x: number, a: number): P3 => [x, Math.cos(a) * rad, Math.sin(a) * rad];
  const M = 40;
  for (const s of [-1, 1]) {
    for (let k = 0; k < M; k++) {
      const a = (k / M) * Math.PI * 2, b = ((k + 1) / M) * Math.PI * 2, q = (g: GeoBuilder, r0: number, x0: number, r1: number, x1: number) => g.quad(ring(r0, s * x0, a), ring(r1, s * x1, a), ring(r1, s * x1, b), ring(r0, s * x0, b));
      rim.center = [0, 0, 0]; rim.color(0xd6dae2); q(rim, R * 0.655, 0.118, R * 0.715, 0.124);
      rim.center = [s * 0.4, 0, 0]; rim.color(0x3a3e47); // barrel, seen from outside
      rim.quad(ring(R * 0.655, s * 0.118, a), ring(R * 0.62, s * 0.01, a), ring(R * 0.62, s * 0.01, b), ring(R * 0.655, s * 0.118, b));
      brakes.center = [0, 0, 0]; brakes.color(0x08090b); q(brakes, 0.0, 0.008, R * 0.63, 0.008); brakes.color(0x8d9097); q(brakes, R * 0.2, 0.034, R * 0.5, 0.034);
    }
    for (let k = 0; k < 10; k++) {
      const a = (Math.floor(k / 2) / 5) * Math.PI * 2 + (k % 2 ? 0.17 : -0.17), h = 0.055, f = 0.045;
      rim.center = [0, Math.cos(a) * R * 0.35, Math.sin(a) * R * 0.35]; rim.color(0xcfd4de);
      rim.quad(ring(0.045, s * 0.102, a - 0.5), ring(0.045, s * 0.102, a + 0.5), ring(R * 0.66, s * 0.119, a + h), ring(R * 0.66, s * 0.119, a - h));
      for (const e of [-1, 1]) rim.quad(ring(0.045, s * 0.102, a + e * 0.5), ring(R * 0.66, s * 0.119, a + e * h), ring(R * 0.66, s * (0.119 - f), a + e * h), ring(0.045, s * (0.102 - f), a + e * 0.5));
    }
    rim.center = [0, 0, 0];
    for (let k = 0; k < 14; k++) rim.color(0xff7a1f).tri([s * 0.118, 0, 0], ring(0.036, s * 0.114, (k / 14) * 6.2832), ring(0.036, s * 0.114, ((k + 1) / 14) * 6.2832));
  }
  shared = {
    body: smooth(body.build(), 0.62), trim: trim.build(), glass: smooth(glass.build(), 1.1), lights: lights.build(), brake: brake.build(), tyre, rim: rim.build(), brakes: brakes.build(), shadow: shadowTexture(),
  };
  return shared;
}

export interface CarParts {
  root: Group; // follows the road surface
  body: Group; // sprung mass
  wheels: Group[]; // steering pivots; child 0 spins
  brake: MeshBasicMaterial;
  shaded: MeshStandardMaterial[]; // reflections and light fade in tunnels
}

export function createCar(livery: Livery): CarParts {
  const g = geometry();
  const paint = new MeshPhysicalMaterial({ map: paintTexture(livery), metalness: 0.45, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12 });
  const trim = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.1 });
  const glass = new MeshStandardMaterial({ vertexColors: true, roughness: 0.04, metalness: 0.55, envMapIntensity: 1.3 });
  const tyre = new MeshStandardMaterial({ color: 0x15161a, roughness: 0.82 });
  const rim = new MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.85 });
  const brakes = new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.6 });
  const brake = new MeshBasicMaterial({ color: new Color(0.5, 0.01, 0.015) });
  const root = new Group(), body = new Group();
  body.add(new Mesh(g.body, paint), new Mesh(g.trim, trim), new Mesh(g.glass, glass), new Mesh(g.lights, new MeshBasicMaterial({ color: new Color(3.2, 3.4, 3.8) })), new Mesh(g.brake, brake));
  root.add(body);
  const wheels = WHEELS.map((p) => {
    const pivot = new Group(), spin = new Group();
    spin.add(new Mesh(g.tyre, tyre), new Mesh(g.rim, rim), new Mesh(g.brakes, brakes));
    pivot.add(spin);
    pivot.position.set(...p);
    root.add(pivot);
    return pivot;
  });
  root.traverse((o) => { if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  const shadow = new Mesh(new PlaneGeometry(2.6, 5.2).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: g.shadow, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  shadow.position.y = 0.05;
  root.add(shadow);
  return { root, body, wheels, brake, shaded: [paint, trim, glass, tyre, rim, brakes] };
}
