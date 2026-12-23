import { AdditiveBlending, CanvasTexture, Color, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Vector2, type BufferGeometry } from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TUNING } from '../config/tuning';
import { GeoBuilder, type P3, type UVFn } from '../core/GeoBuilder';
import { canvasTexture, shadowTexture } from '../world/textures';
import type { CarId } from './cars';

export interface Livery { base: string; accent: string; detail: string; number: string }
/** Colours the player can choose in the garage. */
export const PAINTS: readonly Livery[] = [
  { base: '#00707c', accent: '#ff7a1f', detail: '#fff3d0', number: '96' },
  { base: '#c20f1e', accent: '#f4efe2', detail: '#f4efe2', number: '96' },
  { base: '#e8a600', accent: '#14161c', detail: '#14161c', number: '96' },
  { base: '#0c3fae', accent: '#f4efe2', detail: '#ffd23c', number: '96' },
  { base: '#14161b', accent: '#19d3c5', detail: '#19d3c5', number: '96' },
  { base: '#2f7d1c', accent: '#f4efe2', detail: '#f4efe2', number: '96' },
];
/** The three rivals always bring the same car. */
export const RIVALS: ReadonlyArray<readonly [CarId, Livery]> = [
  ['farol', { base: '#d9480a', accent: '#10264a', detail: '#fff3d0', number: '12' }],
  ['maresia', { base: '#3a1f9c', accent: '#ffd23c', detail: '#ffffff', number: '27' }],
  ['sardinha', { base: '#dcdad4', accent: '#c01f3c', detail: '#10264a', number: '8' }],
];

const R = TUNING.vehicle.wheelRadius, TRACK = 0.79, ARCH = 0.385;
type Keys = Array<[number, number]>;
type Cover = 'glass' | 'dark' | 'paint';
/** A body: cross-section curves along its length (z, nose < 0) plus the parts bolted to it. */
interface Body {
  z0: number; z1: number; front: number; rear: number;
  width: Keys; shoulder: Keys; deck: Keys; floor: Keys; roof: Keys; cabin: Keys;
  fender: number; // extra arch crown
  cover: (z: number, angle: number) => Cover; // cabin skin; angle in degrees, 90 = roof centre
  mirror: P3; // offset from the reference car
  exhausts: Array<[number, number]>; // x, y (mirrored)
  hood: [number, number]; // bonnet camera: y, z
  spokes: number; twin: boolean;
  number: [number, number]; // height and size of the door number
  shut: boolean; // bonnet and boot lines
  vents: boolean; door: [number, number]; intake: boolean; stripe: [number, number];
  lamps: 'blades' | 'oval' | 'slats' | 'round'; tail: 'bar' | 'rings' | 'edge' | 'towers'; wing: 'swan' | 'lip' | 'endplate' | 'roof';
}
const BODIES: Record<CarId, Body> = {
  vaga: {
    z0: -2.2, z1: 2.14, front: -1.34, rear: 1.3,
    width: [[-2.2, 0.5], [-2.12, 0.68], [-1.95, 0.81], [-1.6, 0.89], [-1.3, 0.905], [-0.8, 0.855], [0.1, 0.85], [0.75, 0.89], [1.25, 0.945], [1.65, 0.92], [1.95, 0.84], [2.14, 0.73]],
    shoulder: [[-2.2, 0.45], [-2.05, 0.53], [-1.7, 0.66], [-1.34, 0.765], [-0.8, 0.76], [-0.2, 0.78], [0.6, 0.84], [1.25, 0.925], [1.75, 0.895], [2.05, 0.85], [2.14, 0.8]],
    deck: [[-2.2, 0.45], [-2.05, 0.535], [-1.5, 0.66], [-0.8, 0.78], [0.6, 0.84], [1.4, 0.9], [2.0, 0.92], [2.14, 0.9]],
    floor: [[-2.2, 0.3], [-2.05, 0.19], [-1.8, 0.16], [1.75, 0.17], [2.0, 0.28], [2.14, 0.4]],
    roof: [[-0.98, 0.72], [-0.62, 0.9], [-0.15, 1.115], [0.2, 1.19], [0.55, 1.185], [1.0, 1.1], [1.45, 0.97], [1.72, 0.9]],
    cabin: [[-0.98, 0.3], [-0.85, 0.5], [-0.6, 0.64], [-0.2, 0.745], [0.45, 0.76], [1.0, 0.68], [1.45, 0.52], [1.72, 0.34]],
    number: [0.5, 62], shut: true, fender: 1,
    cover: (m, a) => (Math.abs(a - 52 - (m < -0.1 ? (m + 0.1) * -30 : 0)) < 5 || (m > 0.52 && m < 0.62 && a < 55) || (m > 0.95 && a < 48) || (a > 55 && m > 0 && m < 0.75) ? 'dark' : 'glass'),
    mirror: [0, 0, 0], exhausts: [[0.3, 0.36]], hood: [1.2, -0.35], spokes: 5, twin: true, vents: true, door: [-0.72, 0.52], intake: true, stripe: [0.16, 0.42],
    lamps: 'blades', tail: 'bar', wing: 'swan',
  },
  farol: { // long bonnet, cabin over the rear axle, ducktail
    z0: -2.24, z1: 2.16, front: -1.38, rear: 1.26,
    width: [[-2.24, 0.52], [-2.14, 0.68], [-1.95, 0.79], [-1.6, 0.865], [-1.35, 0.88], [-0.75, 0.83], [0.1, 0.825], [0.75, 0.87], [1.25, 0.935], [1.65, 0.905], [1.98, 0.8], [2.16, 0.68]],
    shoulder: [[-2.24, 0.56], [-2.1, 0.64], [-1.7, 0.76], [-1.36, 0.815], [-0.7, 0.8], [0.2, 0.82], [0.8, 0.86], [1.26, 0.915], [1.75, 0.89], [2.16, 0.84]],
    deck: [[-2.24, 0.57], [-2.08, 0.67], [-1.6, 0.8], [-1.0, 0.875], [-0.3, 0.9], [0.6, 0.89], [1.4, 0.92], [1.9, 0.95], [2.16, 0.985]],
    floor: [[-2.24, 0.3], [-2.08, 0.2], [-1.8, 0.17], [1.75, 0.18], [2.0, 0.28], [2.16, 0.4]],
    roof: [[-0.42, 0.88], [-0.1, 1.03], [0.32, 1.22], [0.62, 1.275], [0.95, 1.25], [1.35, 1.14], [1.75, 1.0], [1.98, 0.93]],
    cabin: [[-0.42, 0.36], [-0.3, 0.55], [0, 0.67], [0.4, 0.725], [0.85, 0.73], [1.3, 0.65], [1.7, 0.5], [1.98, 0.32]],
    number: [0.5, 62], shut: true, fender: 1.1,
    cover: (m, a) => (m > 0.3 && m < 1.05 && a > 52 ? 'paint' : m >= 1.05 && a < 50 ? 'paint' : m > 0.28 && m < 1.08 && a > 47 ? 'dark' : m < 0.3 && Math.abs(a - 50 - (0.3 - m) * 32) < 4.5 ? 'dark' : 'glass'),
    mirror: [-0.02, 0.05, 0.36], exhausts: [[0.4, 0.32], [0.53, 0.32]], hood: [1.24, 0.05], spokes: 10, twin: false, vents: true, door: [-0.3, 0.78], intake: false, stripe: [-0.13, 0.13],
    lamps: 'oval', tail: 'rings', wing: 'lip',
  },
  maresia: { // low prototype: tall arches, narrow bubble, fin and full-width wing
    z0: -2.25, z1: 2.22, front: -1.36, rear: 1.32,
    width: [[-2.25, 0.7], [-2.17, 0.82], [-1.95, 0.91], [-1.4, 0.945], [-0.8, 0.86], [0, 0.82], [0.7, 0.9], [1.3, 0.965], [1.8, 0.955], [2.22, 0.9]],
    shoulder: [[-2.25, 0.36], [-2.1, 0.46], [-1.75, 0.66], [-1.36, 0.785], [-0.75, 0.64], [0, 0.62], [0.7, 0.74], [1.32, 0.88], [1.85, 0.85], [2.22, 0.78]],
    deck: [[-2.25, 0.36], [-2.0, 0.43], [-1.5, 0.53], [-0.9, 0.62], [0, 0.68], [0.8, 0.72], [1.5, 0.75], [2.22, 0.76]],
    floor: [[-2.25, 0.2], [-2.05, 0.14], [1.75, 0.15], [2.0, 0.24], [2.22, 0.38]],
    roof: [[-1.2, 0.58], [-0.85, 0.78], [-0.4, 0.99], [-0.05, 1.07], [0.3, 1.06], [0.9, 0.96], [1.5, 0.84], [1.95, 0.77]],
    cabin: [[-1.2, 0.16], [-1.05, 0.36], [-0.75, 0.5], [-0.25, 0.585], [0.3, 0.57], [0.9, 0.42], [1.5, 0.26], [1.95, 0.1]],
    number: [0.37, 50], shut: false, fender: 1.7,
    cover: (m, a) => (m > 0.42 ? 'paint' : m > 0.36 || (m > -0.32 && m < -0.24 && a < 60) || (m > -0.3 && a > 60) ? 'dark' : 'glass'),
    mirror: [-0.03, -0.205, -0.16], exhausts: [[0.12, 0.52]], hood: [1.12, -0.5], spokes: 7, twin: false, vents: false, door: [-0.62, 0.38], intake: true, stripe: [-0.09, 0.09],
    lamps: 'slats', tail: 'edge', wing: 'endplate',
  },
  sardinha: { // short, tall hatchback with boxed arches
    z0: -1.88, z1: 1.8, front: -1.18, rear: 1.16,
    width: [[-1.88, 0.64], [-1.8, 0.76], [-1.6, 0.85], [-1.2, 0.905], [-0.7, 0.85], [0.2, 0.845], [0.75, 0.865], [1.16, 0.915], [1.5, 0.88], [1.7, 0.82], [1.8, 0.76]],
    shoulder: [[-1.88, 0.66], [-1.7, 0.78], [-1.18, 0.87], [-0.5, 0.88], [0.5, 0.92], [1.16, 0.96], [1.8, 0.94]],
    deck: [[-1.88, 0.67], [-1.7, 0.82], [-1.2, 0.93], [-0.75, 0.985], [0.5, 1.0], [1.8, 1.0]],
    floor: [[-1.88, 0.28], [-1.75, 0.19], [-1.5, 0.17], [1.5, 0.18], [1.7, 0.26], [1.8, 0.36]],
    roof: [[-0.88, 0.97], [-0.6, 1.13], [-0.2, 1.34], [0.15, 1.425], [0.7, 1.43], [1.2, 1.38], [1.5, 1.24], [1.72, 1.02]],
    cabin: [[-0.88, 0.5], [-0.75, 0.64], [-0.35, 0.71], [0.2, 0.745], [0.9, 0.74], [1.35, 0.7], [1.6, 0.64], [1.72, 0.58]],
    number: [0.54, 66], shut: true, fender: 0.7,
    cover: (m, a) => (m > -0.02 && m < 1.28 && a > 50 ? 'paint' : m > 0.98 && a < 46 ? 'paint' : m > -0.04 && a > 45 && m < 1.3 ? 'dark' : (m > 0.4 && m < 0.47 && a < 50) || (m < -0.02 && Math.abs(a - 47 - (-0.02 - m) * 18) < 4) ? 'dark' : 'glass'),
    mirror: [0, 0.13, -0.1], exhausts: [[0.42, 0.27]], hood: [1.3, -0.72], spokes: 8, twin: false, vents: false, door: [-0.6, 0.44], intake: false, stripe: [-0.34, 0.34],
    lamps: 'round', tail: 'towers', wing: 'roof',
  },
};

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
const N = 16; // points from sill to centre line
// Paint atlas: top view (v > .5), left side (.25-.5), right side (0-.25). Length maps to u.
const U = (z: number) => (z + 2.25) / 4.5;
const paintUV: UVFn = ([x, y, z], n) => {
  const l = Math.hypot(...n);
  if (n[1] / l > 0.6 || Math.abs(n[2]) / l > 0.85) return [U(z), 1 - (0.02 + ((x + 1) / 2) * 0.46)];
  const v = Math.min(1, Math.max(0, y / 1.3));
  return x < 0 ? [U(z), 0.5 - 0.24 * (1 - v)] : [1 - U(z), 0.25 - 0.24 * (1 - v)];
};
function paintTexture(l: Livery, B: Body): CanvasTexture {
  return canvasTexture(1024, 1024, (c) => {
    c.fillStyle = l.base; c.fillRect(0, 0, 1024, 1024);
    const X = (z: number) => U(z) * 1024;
    // Top: offset racing stripe, shut lines, bonnet vents.
    const T = (x: number) => (0.02 + ((x + 1) / 2) * 0.46) * 1024;
    c.fillStyle = l.accent; c.fillRect(0, T(B.stripe[0]), 1024, T(B.stripe[1]) - T(B.stripe[0])); c.fillStyle = l.detail; c.fillRect(0, T(B.stripe[1] + 0.03), 1024, 5); if (B.stripe[0] < 0) c.fillRect(0, T(B.stripe[0] - 0.03) - 5, 1024, 5);
    c.strokeStyle = 'rgba(4,6,12,0.85)'; c.lineWidth = 2.5;
    if (B.shut) { c.beginPath(); c.moveTo(X(-1.95), T(-0.5)); c.quadraticCurveTo(X(-2.0), T(0), X(-1.95), T(0.5)); c.lineTo(X(-0.9), T(0.62)); c.moveTo(X(-1.95), T(-0.5)); c.lineTo(X(-0.9), T(-0.62)); c.stroke();
    c.beginPath(); c.moveTo(X(1.74), T(-0.62)); c.lineTo(X(1.74), T(0.62)); c.stroke(); }
    c.fillStyle = 'rgba(6,8,14,0.95)';
    if (B.vents) for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { c.beginPath(); c.roundRect(X(-1.25 + k * 0.085), Math.min(T(s * 0.24), T(s * 0.44)), 9, T(0.44) - T(0.24), 4); c.fill(); }
    for (const right of [false, true]) {
      const y0 = right ? 768 : 512;
      const SX = (z: number) => (right ? 1024 - X(z) : X(z)), SY = (y: number) => y0 + (0.01 + (1 - y / 1.3) * 0.24) * 1024;
      const line = (...p: Array<[number, number]>) => { c.beginPath(); p.forEach(([z, y], i) => (i ? c.lineTo(SX(z), SY(y)) : c.moveTo(SX(z), SY(y)))); c.stroke(); };
      const poly = (fill: string, ...p: Array<[number, number]>) => { c.fillStyle = fill; c.beginPath(); p.forEach(([z, y], i) => (i ? c.lineTo(SX(z), SY(y)) : c.moveTo(SX(z), SY(y)))); c.fill(); };
      poly('#0b0d12', [-2.25, 0], [2.25, 0], [2.25, 0.215], [-2.25, 0.215]);
      poly(l.accent, [-0.92, 0.235], [0.9, 0.235], [0.9, 0.275], [-0.92, 0.255]);
      const [a, b] = B.door; line([a + 0.04, 0.27], [a, 0.6], [a + 0.12, 0.92]); line([a + 0.06, 0.27], [b - 0.07, 0.27], [b + 0.08, 0.5], [b, 0.95]);
      if (B.intake) poly('#0b0d12', [0.58, 0.42], [0.86, 0.5], [0.84, 0.72], [0.64, 0.66]); // side intake
      poly('rgba(5,7,12,0.9)', [b - 0.28, 0.7], [b - 0.1, 0.71], [b - 0.1, 0.735], [b - 0.28, 0.725]);
      c.fillStyle = l.detail; c.font = `italic 900 ${B.number[1]}px "Arial Black", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(l.number, SX(-0.12), SY(B.number[0]));
    }
  });
}

interface Shared { body: BufferGeometry; trim: BufferGeometry; glass: BufferGeometry; lights: BufferGeometry; brake: BufferGeometry; flame: BufferGeometry; tyre: BufferGeometry; rim: BufferGeometry; brakes: BufferGeometry }
const built = new Map<CarId, Shared>();
let shadowMap: CanvasTexture | null = null;
const smooth = (g: BufferGeometry, angle: number) => { const out = toCreasedNormals(g, angle); g.dispose(); return out; };

function geometry(id: CarId): Shared {
  const known = built.get(id);
  if (known) return known;
  const B = BODIES[id], { z0: Z0, z1: Z1, front: FRONT, rear: REAR } = B;
  const halfWidth = curve(...B.width), shoulder = curve(...B.shoulder), deck = curve(...B.deck), floor = curve(...B.floor), roof = curve(...B.roof), cabin = curve(...B.cabin);
  const sill = (z: number) => {
    for (const w of [FRONT, REAR]) { const d = Math.abs(z - w); if (d < ARCH) return R + Math.sqrt(ARCH * ARCH - d * d); }
    return floor(z);
  };
  const stations: number[] = [];
  for (let z = Z0; z < Z1; z += 0.075) if (![FRONT, REAR].some((w) => Math.abs(z - w) < ARCH + 0.02)) stations.push(z);
  stations.push(Z1, Z0 + 0.03);
  for (const w of [FRONT, REAR]) { stations.push(w - ARCH - 0.004, w + ARCH + 0.004); for (let k = 0; k <= 18; k++) stations.push(w - Math.cos((k / 18) * Math.PI) * ARCH); }
  stations.sort((a, b) => a - b);

  /** Surface point: t = 0 at the sill, 0.62 at the shoulder crease, 1 on the centre line. */
  const skin = (z: number, t: number): P3 => {
    const w = halfWidth(z), lo = sill(z), hi = Math.max(shoulder(z), lo + 0.05), d = deck(z);
    if (t <= 0.62) {
      const q = t / 0.62, y = lo + (hi - lo) * q, f = (y - floor(z)) / (hi - floor(z));
      // Side: tucked sill, hollow door, crisp waistline, rolled shoulder.
      const door = Math.exp(-(((z + 0.02) / 0.55) ** 2)) * 0.035 * Math.sin(Math.PI * Math.min(1, f * 1.5));
      return [w - 0.075 * Math.max(0, 0.32 - f) / 0.32 - door - 0.13 * Math.max(0, (f - 0.7) / 0.3) ** 2, y, z];
    }
    const q = (t - 0.62) / 0.38, x = (w - 0.13) * (1 - q);
    const fender = B.fender * (Math.exp(-(((z - FRONT) / 0.42) ** 2)) * 0.05 + Math.exp(-(((z - REAR) / 0.45) ** 2)) * 0.03);
    return [x, hi + (d + 0.02 - hi) * (1 - (1 - q) ** 1.7) + fender * Math.sin(Math.PI * Math.min(1, q * 2.4)), z];
  };
  // Cabin: a smooth canopy.
  const canopy = (z: number, a: number): P3 => {
    const base = Math.min(deck(z), roof(z)) - 0.05, w = cabin(z), c = Math.max(0, Math.cos(a)), s = Math.sin(a);
    return [w * c ** 0.62 * (1 - 0.19 * s), base + (roof(z) - base) * s ** 0.72, z];
  };

  const flip = (p: P3): P3 => [-p[0], p[1], p[2]];
  const body = new GeoBuilder().map(paintUV), trim = new GeoBuilder(), glass = new GeoBuilder(), lights = new GeoBuilder().color(0xffffff), brake = new GeoBuilder().color(0xffffff);
  const both = (g: GeoBuilder, a: P3, b: P3, c: P3, d: P3) => g.quad(a, b, c, d).quad(flip(a), flip(b), flip(c), flip(d));
  /** Solid from corner lists, shifted by d. */
  const solid = (g: GeoBuilder, d: P3, b: readonly P3[], t: readonly P3[]) => { const m = (p: P3): P3 => [p[0] + d[0] * Math.sign(p[0]), p[1] + d[1], p[2] + d[2]]; return g.hexa(b.map(m) as unknown as [P3, P3, P3, P3], t.map(m) as unknown as [P3, P3, P3, P3]); };
  /** Round face looking along z (dir = -1 front, 1 rear), optionally a ring. */
  const disc = (g: GeoBuilder, x: number, y: number, z: number, r: number, dir: number, inner = 0) => {
    g.center = [x, y, z - dir];
    const at = (k: number, q: number): P3 => [x + Math.cos((k / 20) * Math.PI * 2) * q, y + Math.sin((k / 20) * Math.PI * 2) * q, z];
    for (let k = 0; k < 20; k++) if (inner) g.quad(at(k, inner), at(k, r), at(k + 1, r), at(k + 1, inner)); else g.tri([x, y, z], at(k, r), at(k + 1, r));
    g.center = null;
  };

  const rows = stations.map((z) => Array.from({ length: N + 1 }, (_, k) => skin(z, k / N)));
  for (let i = 0; i < rows.length - 1; i++) {
    for (let k = 0; k < N; k++) {
      // The upper skin may dip between tall arches, so "outside" there means up.
      body.center = [0, k / N < 0.6 ? 0.38 : -4, (stations[i] + stations[i + 1]) / 2];
      both(body, rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1]);
    }
  }
  body.center = [0, 0.45, 0];
  for (const row of [rows[0], rows[rows.length - 1]]) for (let k = 0; k < N; k++) body.quad(row[k], row[k + 1], flip(row[k + 1]), flip(row[k]));

  /** Panel that hugs the body, lifted `h` off the paint. */
  const patch = (g: GeoBuilder, a0: number, a1: number, t0: (q: number) => number, t1: (q: number) => number, h: number, n = 8) => {
    const at = (q: number, t: number): P3 => {
      const z = a0 + (a1 - a0) * q, p = skin(z, t), o: P3 = [0, 0.4, z * 0.86], l = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
      return [p[0] + ((p[0] - o[0]) / l) * h, p[1] + ((p[1] - o[1]) / l) * h, p[2] + ((p[2] - o[2]) / l) * h];
    };
    g.center = [0, 0.3, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const a = i / n, b = (i + 1) / n, m = (q: number, j: number) => at(q, t0(q) + (t1(q) - t0(q)) * (j / 3));
      both(g, m(a, k), m(b, k), m(b, k + 1), m(a, k + 1));
    }
    g.center = null;
  };
  const dn = Z0 + 2.2, dt = Z1 - 2.14; // how far nose and tail sit from the reference car
  if (B.lamps === 'blades') { // dark housing with two bright blades
    patch(trim.color(0x07080b), -2.13, -1.68, (q) => 0.5 + q * 0.03, (q) => 0.74 - q * 0.1, 0.006);
    patch(lights, -2.1, -1.74, () => 0.545, () => 0.575, 0.014);
    patch(lights, -2.1, -1.86, () => 0.655, () => 0.685, 0.014);
  } else if (B.lamps === 'oval') { // leaning ellipse with a ring of light
    const oval = (g: GeoBuilder, r: number, h: number, sign = 0) => patch(g, -1.94 - 0.2 * r, -1.94 + 0.2 * r, (q) => 0.645 - (sign > 0 ? -0.055 : 0.1) * r * Math.sqrt(Math.max(0, 1 - (2 * q - 1) ** 2)), (q) => 0.645 + (sign < 0 ? -0.055 : 0.1) * r * Math.sqrt(Math.max(0, 1 - (2 * q - 1) ** 2)), h, 14);
    oval(trim.color(0x07080b), 1.08, 0.006); oval(lights, 0.9, 0.013, 1); oval(lights, 0.9, 0.013, -1); oval(lights, 0.34, 0.016);
  } else if (B.lamps === 'slats') { // three upright bars on the arch
    patch(trim.color(0x07080b), -2.14, -1.76, () => 0.5, (q) => 0.76 - q * 0.05, 0.006);
    for (const t of [0.53, 0.6, 0.67]) patch(lights, -2.1, -1.8 - (t - 0.53), () => t, () => t + 0.026, 0.014);
  }
  if (B.lamps === 'round') { // grille band with round lamps
    trim.color(0x07080b).box(0, 0.555, Z0 - 0.006, 1.2, 0.2, 0.03);
    for (const s of [-1, 1]) { trim.color(0xc9ced8); disc(trim, s * 0.47, 0.555, Z0 - 0.024, 0.095, -1); disc(lights, s * 0.47, 0.555, Z0 - 0.028, 0.076, -1, 0.05); disc(lights, s * 0.47, 0.555, Z0 - 0.028, 0.026, -1); }
    for (let k = -1; k <= 1; k++) trim.color(0x3b3f49).box(0, 0.555 + k * 0.05, Z0 - 0.022, 0.66, 0.012, 0.01);
  }

  // Core that closes the view through the arches.
  const top = Math.min(shoulder(FRONT), deck(FRONT), deck(0)) - 0.06;
  trim.color(0x08090c).box(0, (0.18 + top) / 2, (Z0 + Z1) / 2 + 0.08, 1.06, top - 0.18, Z1 - Z0 - 0.84);
  // Splitter, nose intakes, skirts, diffuser with fins.
  const nw = halfWidth(Z0) - 0.5, grille = Math.min(B.lamps === 'round' ? 0.43 : B.lamps === 'oval' ? 0.47 : 0.375, shoulder(Z0) - 0.06);
  solid(trim.color(0x101217), [0, 0, dn], [[-0.6 - nw, 0.12, -2.3], [0.6 + nw, 0.12, -2.3], [0.88, 0.12, -1.82], [-0.88, 0.12, -1.82]], [[-0.58 - nw, 0.16, -2.27], [0.58 + nw, 0.16, -2.27], [0.87, 0.165, -1.82], [-0.87, 0.165, -1.82]]);
  solid(trim, [0, 0, dn], [[-0.42, 0.25, -2.215], [0.42, 0.25, -2.215], [0.44, 0.25, -2.1], [-0.44, 0.25, -2.1]], [[-0.36, grille, -2.215], [0.36, grille, -2.215], [0.4, grille, -2.1], [-0.4, grille, -2.1]]);
  const dw = halfWidth(0) - 0.85;
  for (const s of [-1, 1]) {
    if (B.lamps === 'blades') trim.hexa([[s * 0.5, 0.23, -2.19], [s * 0.72, 0.23, -2.08], [s * 0.7, 0.23, -1.98], [s * 0.5, 0.23, -2.05]], [[s * 0.52, 0.36, -2.195], [s * 0.7, 0.36, -2.1], [s * 0.7, 0.36, -1.98], [s * 0.5, 0.36, -2.05]]);
    const a = FRONT + 0.44, b = REAR - 0.42;
    solid(trim, [dw, 0, 0], [[s * 0.78, 0.12, a], [s * 0.9, 0.12, a], [s * 0.93, 0.12, b], [s * 0.78, 0.12, b]], [[s * 0.78, 0.17, a], [s * 0.88, 0.16, a], [s * 0.9, 0.19, b], [s * 0.78, 0.19, b]]);
  }
  solid(trim, [0, 0, dt], [[-0.7, 0.13, 1.72], [0.7, 0.13, 1.72], [0.56, 0.25, 2.2], [-0.56, 0.25, 2.2]], [[-0.7, 0.42, 1.72], [0.7, 0.42, 1.72], [0.62, 0.45, 2.155], [-0.62, 0.45, 2.155]]);
  for (let k = -2; k <= 2; k++) solid(trim.color(0x1a1d24), [0, 0, dt], [[k * 0.22 - 0.012, 0.11, 1.8], [k * 0.22 + 0.012, 0.11, 1.8], [k * 0.22 + 0.012, 0.15, 2.28], [k * 0.22 - 0.012, 0.15, 2.28]], [[k * 0.22 - 0.012, 0.3, 1.8], [k * 0.22 + 0.012, 0.3, 1.8], [k * 0.22 + 0.012, 0.3, 2.28], [k * 0.22 - 0.012, 0.3, 2.28]]);

  // Rear panel, lamps and plate.
  const lo = floor(Z1) + 0.06, hi = shoulder(Z1) - 0.03, w1 = halfWidth(Z1) - 0.07, zr = Z1 + 0.014;
  if (B.tail !== 'towers') trim.color(0x0a0b0f).hexa([[-w1 * 0.91, lo, Z1 - 0.04], [w1 * 0.91, lo, Z1 - 0.04], [w1 * 0.91, lo, zr], [-w1 * 0.91, lo, zr]], [[-w1, hi, Z1 - 0.04], [w1, hi, Z1 - 0.04], [w1, hi, zr], [-w1, hi, zr]]);
  if (B.tail === 'bar') { brake.box(0, hi - 0.035, zr + 0.004, w1 * 1.91, 0.022, 0.02); for (const s of [-1, 1]) brake.box(s * (w1 - 0.15), hi - 0.08, zr + 0.004, 0.23, 0.03, 0.02); }
  if (B.tail === 'rings') for (const s of [-1, 1]) for (const x of [0.27, 0.46]) { trim.color(0x9aa0ab); disc(trim, s * x, hi - 0.13, zr + 0.004, 0.088, 1, 0.08); disc(brake, s * x, hi - 0.13, zr + 0.006, 0.074, 1, 0.046); disc(brake, s * x, hi - 0.13, zr + 0.006, 0.02, 1); }
  if (B.tail === 'edge') for (const s of [-1, 1]) { brake.box(s * (w1 - 0.02), (lo + hi) / 2, zr + 0.004, 0.035, hi - lo, 0.02); for (let k = 0; k < 3; k++) brake.box(s * (w1 - 0.16), hi - 0.05 - k * 0.07, zr + 0.004, 0.18, 0.022, 0.02); }
  if (B.tail === 'towers') { for (const s of [-1, 1]) { trim.color(0x0a0b0f).box(s * (w1 - 0.06), 0.72, Z1 + 0.002, 0.17, 0.36, 0.03); brake.box(s * (w1 - 0.06), 0.8, zr + 0.006, 0.11, 0.15, 0.02).box(s * (w1 - 0.06), 0.62, zr + 0.006, 0.11, 0.05, 0.02); } trim.color(0x0a0b0f).box(0, 0.6, Z1 + 0.002, 0.62, 0.17, 0.02); }
  trim.color(0xe9e6da).box(0, B.tail === 'edge' ? lo + 0.06 : B.tail === 'towers' ? 0.6 : lo + 0.11, zr + 0.003, 0.44, 0.1, 0.012);
  // Exhausts: bright lip, dark throat; the nitro flame starts here.
  const zx = Z1 + (B.tail === 'edge' ? 0.05 : 0.08), flame = new GeoBuilder();
  for (const s of [-1, 1]) for (const [x, y] of B.exhausts) {
    const c = 16, at = (r: number, z: number, k: number): P3 => [s * x + Math.cos((k / c) * Math.PI * 2) * r, y + Math.sin((k / c) * Math.PI * 2) * r, z];
    for (let k = 0; k < c; k++) {
      trim.center = [s * x, y, zx - 0.1]; trim.color(0xb4bac4).quad(at(0.056, zx - 0.16, k), at(0.056, zx, k), at(0.056, zx, k + 1), at(0.056, zx - 0.16, k + 1)).quad(at(0.056, zx, k), at(0.045, zx, k), at(0.045, zx, k + 1), at(0.056, zx, k + 1));
      trim.color(0x050506).tri([s * x, y, zx - 0.03], at(0.046, zx - 0.004, k), at(0.046, zx - 0.004, k + 1));
      trim.center = null;
      // Two nested cones, unit length: white core, blue sheath fading to nothing.
      for (const [r, len, near, mid] of [[0.026, 0.55, 0xffffff, 0x9fe8ff], [0.06, 1, 0x3f9dff, 0x1a35c8]] as const) {
        flame.color(near).quad(at(r, 0, k), at(r * 1.15, len * 0.3, k), at(r * 1.15, len * 0.3, k + 1), at(r, 0, k + 1));
        flame.color(mid).quad(at(r * 1.15, len * 0.3, k), at(r * 0.62, len * 0.7, k), at(r * 0.62, len * 0.7, k + 1), at(r * 1.15, len * 0.3, k + 1));
        flame.color(r > 0.05 ? 0x0a1050 : 0x2a50c0).tri(at(r * 0.62, len * 0.7, k), [s * x, y, len], at(r * 0.62, len * 0.7, k + 1));
      }
    }
  }

  // Cabin: glass, dark pillars and, on some cars, a painted roof.
  const za = B.roof[0][0], zb = B.roof[B.roof.length - 1][0], zs = Array.from({ length: 41 }, (_, i) => za + (i / 40) * (zb - za)), A = 12;
  for (let i = 0; i < zs.length - 1; i++) for (let k = 0; k < A; k++) {
    const m = (zs[i] + zs[i + 1]) / 2, kind = B.cover(m, ((k + 0.5) / A) * 90), g = kind === 'paint' ? body : glass;
    g.center = [0, 0.75, za + 1.05 + (m - za - 1.05) * 0.8];
    if (kind !== 'paint') glass.color(kind === 'dark' ? 0x0a0b0e : 0x121a22);
    const p = (z: number, j: number) => canopy(z, (j / A) * Math.PI / 2);
    both(g, p(zs[i], k), p(zs[i + 1], k), p(zs[i + 1], k + 1), p(zs[i], k + 1));
  }

  for (const s of [-1, 1]) {
    const m = (x: number, y: number, z: number): P3 => [s * x, y, z];
    solid(trim.color(0x101217), B.mirror, [m(0.68, 0.84, -0.42), m(0.86, 0.9, -0.42), m(0.86, 0.9, -0.38), m(0.68, 0.84, -0.36)], [m(0.68, 0.86, -0.42), m(0.86, 0.92, -0.42), m(0.86, 0.92, -0.38), m(0.68, 0.86, -0.36)]);
    solid(body, B.mirror, [m(0.83, 0.88, -0.46), m(0.99, 0.89, -0.42), m(0.99, 0.89, -0.32), m(0.83, 0.88, -0.32)], [m(0.84, 0.97, -0.42), m(0.98, 0.975, -0.39), m(0.98, 0.975, -0.32), m(0.84, 0.97, -0.32)]);
  }
  /** Aerofoil blade across the car. */
  const blade = (half: number, dy: number, dz: number) => {
    const foil: Array<[number, number]> = [[1.86, 1.155], [1.9, 1.135], [2.02, 1.14], [2.2, 1.195], [2.2, 1.207], [2.02, 1.178], [1.92, 1.176]];
    trim.color(0x14171d).center = [0, 1.16 + dy, 2.02 + dz];
    for (let k = 0; k < foil.length; k++) { const [a, ya] = foil[k], [b, yb] = foil[(k + 1) % foil.length]; trim.quad([-half, ya + dy, a + dz], [half, ya + dy, a + dz], [half, yb + dy, b + dz], [-half, yb + dy, b + dz]); }
    trim.center = null;
  };
  if (B.wing === 'swan' || B.wing === 'endplate') {
    const low = B.wing === 'endplate', dy = low ? -0.17 : 0, dz = low ? 0.1 : 0;
    blade(low ? 0.93 : 0.86, dy, dz);
    for (const s of [-1, 1]) {
      const m = (x: number, y: number, z: number): P3 => [s * x, y, z], x = low ? 0.93 : 0.855, foot = low ? 0.62 : 1.04;
      if (!low) trim.color(0x101217).hexa([m(0.5, 0.9, 1.72), m(0.53, 0.9, 1.72), m(0.53, 0.9, 1.92), m(0.5, 0.9, 1.92)], [m(0.5, 1.17, 1.86), m(0.53, 1.17, 1.86), m(0.53, 1.17, 2.0), m(0.5, 1.17, 2.0)]);
      body.hexa([m(x, foot, 1.84 + dz), m(x + 0.02, foot, 1.84 + dz), m(x + 0.02, foot + 0.04, 2.22 + dz), m(x, foot + 0.04, 2.22 + dz)], [m(x, 1.2 + dy, 1.88 + dz), m(x + 0.02, 1.2 + dy, 1.88 + dz), m(x + 0.02, 1.24 + dy, 2.22 + dz), m(x, 1.24 + dy, 2.22 + dz)]);
    }
    if (low) body.hexa([[-0.012, 0.8, 0.5], [0.012, 0.8, 0.5], [0.012, 0.74, 2.2], [-0.012, 0.74, 2.2]], [[-0.008, 1.03, 0.62], [0.008, 1.03, 0.62], [0.008, 1.0, 2.16], [-0.008, 1.0, 2.16]]);
  } else if (B.wing === 'lip') {
    const y = deck(Z1);
    body.hexa([[-0.6, y - 0.05, Z1 - 0.3], [0.6, y - 0.05, Z1 - 0.3], [0.58, y - 0.05, Z1 + 0.02], [-0.58, y - 0.05, Z1 + 0.02]], [[-0.58, y - 0.01, Z1 - 0.28], [0.58, y - 0.01, Z1 - 0.28], [0.56, y + 0.075, Z1 + 0.05], [-0.56, y + 0.075, Z1 + 0.05]]);
  } else {
    body.hexa([[-0.6, 1.36, 1.12], [0.6, 1.36, 1.12], [0.57, 1.365, 1.66], [-0.57, 1.365, 1.66]], [[-0.58, 1.405, 1.12], [0.58, 1.405, 1.12], [0.55, 1.4, 1.66], [-0.55, 1.4, 1.66]]);
    trim.color(0x101217).box(0, 1.385, 1.67, 1.12, 0.045, 0.03);
    brake.box(0, 1.385, 1.688, 0.34, 0.018, 0.01);
  }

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
    for (let k = 0; k < B.spokes * (B.twin ? 2 : 1); k++) {
      const a = B.twin ? (Math.floor(k / 2) / B.spokes) * Math.PI * 2 + (k % 2 ? 0.17 : -0.17) : (k / B.spokes) * Math.PI * 2, h = B.twin ? 0.055 : 0.62 / B.spokes, f = 0.045;
      rim.center = [0, Math.cos(a) * R * 0.35, Math.sin(a) * R * 0.35]; rim.color(0xcfd4de);
      rim.quad(ring(0.045, s * 0.102, a - 0.5), ring(0.045, s * 0.102, a + 0.5), ring(R * 0.66, s * 0.119, a + h), ring(R * 0.66, s * 0.119, a - h));
      for (const e of [-1, 1]) rim.quad(ring(0.045, s * 0.102, a + e * 0.5), ring(R * 0.66, s * 0.119, a + e * h), ring(R * 0.66, s * (0.119 - f), a + e * h), ring(0.045, s * (0.102 - f), a + e * 0.5));
    }
    rim.center = [0, 0, 0];
    for (let k = 0; k < 14; k++) rim.color(0xff7a1f).tri([s * 0.118, 0, 0], ring(0.036, s * 0.114, (k / 14) * 6.2832), ring(0.036, s * 0.114, ((k + 1) / 14) * 6.2832));
  }
  const out: Shared = { body: smooth(body.build(), 0.62), trim: trim.build(), glass: smooth(glass.build(), 1.1), lights: lights.build(), brake: brake.build(), flame: flame.build(), tyre, rim: rim.build(), brakes: brakes.build() };
  built.set(id, out);
  return out;
}

export interface CarParts {
  body: Group; // sprung mass
  wheels: Group[]; // steering pivots; child 0 spins
  brake: MeshBasicMaterial;
  flame: Mesh;
  shaded: MeshStandardMaterial[]; // reflections and light fade in tunnels
  hood: readonly [number, number]; // bonnet camera: y, z
  dispose(): void;
}

/** Fills `root` (which follows the road surface) with a car. Geometry is shared, materials are not. */
export function createCar(root: Group, id: CarId, livery: Livery): CarParts {
  const g = geometry(id), B = BODIES[id], map = paintTexture(livery, B);
  const paint = new MeshPhysicalMaterial({ map, metalness: 0.45, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12 });
  const trim = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.1 });
  const glass = new MeshStandardMaterial({ vertexColors: true, roughness: 0.04, metalness: 0.55, envMapIntensity: 1.3 });
  const tyre = new MeshStandardMaterial({ color: 0x15161a, roughness: 0.82 });
  const rim = new MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.85 });
  const brakes = new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.6 });
  const brake = new MeshBasicMaterial({ color: new Color(0.5, 0.01, 0.015) }), lamp = new MeshBasicMaterial({ color: new Color(3.2, 3.4, 3.8) });
  const body = new Group();
  body.add(new Mesh(g.body, paint), new Mesh(g.trim, trim), new Mesh(g.glass, glass), new Mesh(g.lights, lamp), new Mesh(g.brake, brake));
  root.add(body);
  const wheels = ([[-TRACK, B.front], [TRACK, B.front], [-TRACK, B.rear], [TRACK, B.rear]] as const).map(([x, z]) => {
    const pivot = new Group(), spin = new Group();
    spin.add(new Mesh(g.tyre, tyre), new Mesh(g.rim, rim), new Mesh(g.brakes, brakes));
    pivot.add(spin);
    pivot.position.set(x, R, z);
    root.add(pivot);
    return pivot;
  });
  root.traverse((o) => { if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  const fire = new MeshBasicMaterial({ vertexColors: true, color: new Color(5, 5, 5), blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const flame = new Mesh(g.flame, fire);
  flame.position.z = B.z1 + 0.06;
  flame.visible = false;
  body.add(flame);
  shadowMap ??= shadowTexture();
  const ground = new MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), plane = new PlaneGeometry(2.6, (B.z1 - B.z0) * 1.2).rotateX(-Math.PI / 2);
  const shadow = new Mesh(plane, ground);
  shadow.position.y = 0.05;
  root.add(shadow);
  const shaded = [paint, trim, glass, tyre, rim, brakes];
  return { body, wheels, brake, flame, shaded, hood: B.hood, dispose() { map.dispose(); plane.dispose(); for (const m of [...shaded, brake, lamp, fire, ground]) m.dispose(); } };
}
