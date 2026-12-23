import { CanvasTexture, Color, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, MultiplyOperation, PlaneGeometry, Vector2, type BufferGeometry } from 'three';
import { TUNING } from '../config/tuning';
import { GeoBuilder, type P3, type UVFn } from '../core/GeoBuilder';
import { canvasTexture, envTexture, shadowTexture } from '../world/textures';

export interface Livery { base: string; accent: string; detail: string; number: string }
export const LIVERIES: readonly Livery[] = [
  { base: '#12a5a0', accent: '#fff3d0', detail: '#ff7a1f', number: '96' },
  { base: '#ff8a1c', accent: '#12305e', detail: '#fff3d0', number: '12' },
  { base: '#5a48c8', accent: '#ffd23c', detail: '#ffffff', number: '27' },
  { base: '#f3efe2', accent: '#e0405a', detail: '#12305e', number: '8' },
];

const R = TUNING.vehicle.wheelRadius;
const FRONT = -1.34, REAR = 1.3, TRACK = 0.78, ARCH = 0.395;
export const WHEELS: readonly P3[] = [[-TRACK, R, FRONT], [TRACK, R, FRONT], [-TRACK, R, REAR], [TRACK, R, REAR]];

/** Piecewise-linear table lookup: the car's proportions as curves along its length (z, front < 0). */
const curve = (...keys: Array<[number, number]>) => (z: number) => {
  let k = 0;
  while (k < keys.length - 2 && z > keys[k + 1][0]) k++;
  const [a, va] = keys[k], [b, vb] = keys[k + 1];
  return va + (vb - va) * Math.max(0, Math.min(1, (z - a) / (b - a)));
};
const halfWidth = curve([-2.16, 0.62], [-2.02, 0.76], [-1.75, 0.85], [-1.34, 0.9], [-0.85, 0.85], [0.4, 0.85], [0.9, 0.89], [1.3, 0.935], [1.75, 0.9], [2.05, 0.82], [2.14, 0.74]);
const shoulder = curve([-2.16, 0.5], [-2.02, 0.6], [-1.7, 0.73], [-1.34, 0.8], [-0.85, 0.81], [-0.4, 0.84], [0.6, 0.88], [1.3, 0.96], [1.8, 0.95], [2.05, 0.93], [2.14, 0.87]);
const deck = curve([-2.16, 0.48], [-2.02, 0.59], [-1.6, 0.69], [-0.7, 0.83], [0.6, 0.87], [1.45, 0.94], [2.05, 0.95], [2.14, 0.88]);
const floor = curve([-2.16, 0.24], [-1.9, 0.17], [1.8, 0.17], [2.14, 0.34]);

/** Lower edge of the side panels, lifted into real wheel openings. */
function sill(z: number) {
  for (const w of [FRONT, REAR]) { const d = Math.abs(z - w); if (d < ARCH) return R + Math.sqrt(ARCH * ARCH - d * d); }
  return floor(z);
}
const stations = (() => {
  const s = [-2.16, -2.1, -2.02, -1.88, -0.75, -0.4, 0, 0.45, 0.78, 1.86, 2.05, 2.14];
  for (const w of [FRONT, REAR]) for (const d of [-1, -0.92, -0.72, -0.4, 0, 0.4, 0.72, 0.92, 1]) { s.push(w + d * ARCH); if (Math.abs(d) === 1) s.push(w + d * (ARCH + 0.004)); }
  return s.sort((a, b) => a - b);
})();
/** Half cross-section, sill -> centre line. */
function section(z: number): P3[] {
  const w = halfWidth(z), lo = sill(z), top = Math.max(shoulder(z), lo + 0.06), d = deck(z);
  const mid = lo + (top - lo) * 0.48;
  return [[w - (lo > 0.4 ? 0.0 : 0.05), lo, z], [w, mid, z], [w - 0.025, lo + (top - lo) * 0.8, z], [w - 0.13, top, z], [w * 0.6, (top + d) / 2 + 0.005, z], [w * 0.3, d + 0.012, z], [0, d + 0.02, z]];
}

// Paint atlas (256 x 192): top view, left side, right side. Length maps to u.
const U = (z: number) => (z + 2.25) / 4.5;
const paintUV: UVFn = ([x, y, z], n) => {
  const up = Math.abs(n[1]) > Math.abs(n[0]) * 0.8;
  if (up || Math.abs(n[2]) > Math.abs(n[0]) * 1.6) return [U(z), 1 - (0.02 + ((x + 1) / 2) * 0.46)];
  const v = Math.min(1, Math.max(0, y / 1.3));
  return n[0] < 0 ? [U(z), 0.5 - 0.24 * (1 - v)] : [1 - U(z), 0.25 - 0.24 * (1 - v)];
};

function paintTexture(l: Livery): CanvasTexture {
  return canvasTexture(256, 192, (c, r) => {
    const base = new Color(l.base), t = new Color();
    for (let y = 0; y < 192; y += 2) for (let x = 0; x < 256; x += 2) {
      c.fillStyle = `#${t.copy(base).offsetHSL(0, 0, (r() - 0.5) * 0.018).getHexString()}`; c.fillRect(x, y, 2, 2);
    }
    // Top (rows 0..96): twin stripes, bonnet cut line, vents, roof number.
    const mid = 48;
    c.fillStyle = l.accent; c.fillRect(0, mid - 13, 256, 9); c.fillRect(0, mid + 4, 256, 9);
    c.fillStyle = l.detail; c.fillRect(0, mid - 16, 256, 2); c.fillRect(0, mid + 14, 256, 2);
    c.fillStyle = 'rgba(10,14,30,0.55)';
    c.fillRect(22, mid - 34, 1, 68); c.fillRect(22, mid - 34, 62, 1); c.fillRect(22, mid + 33, 62, 1);
    for (let k = 0; k < 4; k++) { c.fillRect(50 + k * 5, mid - 29, 2, 9); c.fillRect(50 + k * 5, mid + 20, 2, 9); }
    c.fillRect(208, mid - 30, 1, 60);
    // Sides.
    for (const right of [false, true]) {
      const y0 = right ? 144 : 96;
      const X = (z: number) => { const u = U(z) * 256; return Math.round(right ? 256 - u : u); };
      const Y = (y: number) => Math.round(y0 + 1 + (1 - y / 1.3) * 46);
      const bar = (z0: number, z1: number, ya: number, yb: number, color: string) => { c.fillStyle = color; const a = X(z0), b = X(z1); c.fillRect(Math.min(a, b), Y(yb), Math.max(1, Math.abs(b - a)), Math.max(1, Y(ya) - Y(yb))); };
      bar(-2.25, 2.25, 0.1, 0.26, '#1b1e28');
      bar(-0.95, 2.25, 0.3, 0.4, l.accent); bar(-0.95, 2.25, 0.42, 0.46, l.detail);
      bar(-0.62, -0.6, 0.28, 0.86, 'rgba(10,14,30,0.6)'); bar(0.62, 0.64, 0.28, 0.9, 'rgba(10,14,30,0.6)');
      bar(0.42, 0.56, 0.7, 0.74, '#1b1e28');
      const cx = X(0.02), cy = Y(0.62);
      c.fillStyle = '#fffbea'; c.beginPath(); c.arc(cx, cy, 9, 0, 7); c.fill();
      c.fillStyle = '#14161f'; c.font = '900 13px "Arial Black", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(l.number, cx, cy + 1);
    }
  }, 31);
}

interface Shared { body: BufferGeometry; trim: BufferGeometry; glass: BufferGeometry; lights: BufferGeometry; brake: BufferGeometry; tyre: BufferGeometry; rim: BufferGeometry; env: CanvasTexture; shadow: CanvasTexture }
let shared: Shared | null = null;

function geometry(): Shared {
  if (shared) return shared;
  const flip = (p: P3): P3 => [-p[0], p[1], p[2]];
  const body = new GeoBuilder().map(paintUV), trim = new GeoBuilder(), glass = new GeoBuilder(), lights = new GeoBuilder(), brake = new GeoBuilder();

  // Lofted shell.
  body.center = [0, 0.45, 0];
  const rows = stations.map(section);
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < 6; k++) {
    body.center = [0, 0.4, (stations[i] + stations[i + 1]) / 2];
    const a = rows[i][k], b = rows[i + 1][k], c = rows[i + 1][k + 1], d = rows[i][k + 1];
    body.quad(a, b, c, d).quad(flip(a), flip(b), flip(c), flip(d));
  }
  body.center = [0, 0.45, 0];
  for (const row of [rows[0], rows[rows.length - 1]]) for (let k = 0; k < 6; k++) body.quad(row[k], row[k + 1], flip(row[k + 1]), flip(row[k]));

  // Dark core seen through the wheel openings, splitter, side skirts, diffuser.
  trim.color(0x14161f).box(0, 0.42, 0.1, 1.06, 0.46, 3.6).color(0x1b1e28)
    .hexa([[-0.7, 0.13, -2.24], [0.7, 0.13, -2.24], [0.84, 0.13, -1.8], [-0.84, 0.13, -1.8]], [[-0.66, 0.24, -2.2], [0.66, 0.24, -2.2], [0.82, 0.22, -1.8], [-0.82, 0.22, -1.8]])
    .box(0, 0.24, 2.06, 1.3, 0.16, 0.26);
  for (const s of [-1, 1]) trim.box(s * 0.84, 0.17, -0.02, 0.1, 0.1, 1.7);
  // Grille, lower intake, exhausts, plates.
  trim.color(0x0e1018).box(0, 0.4, -2.13, 0.92, 0.11, 0.1).box(0, 0.42, 2.12, 1.02, 0.1, 0.08);
  for (const s of [-1, 1]) trim.color(0xb9c0cc).box(s * 0.46, 0.27, 2.17, 0.11, 0.08, 0.12);
  trim.color(0xf4f1e6).box(0, 0.6, 2.155, 0.46, 0.12, 0.04);

  // Cabin: painted pillars with inset glass, fastback tail.
  const by = 0.79, ry = 1.235;
  const A: P3 = [0.71, by, -0.66], B: P3 = [0.745, by + 0.06, 0.62], C: P3 = [0.7, 0.92, 1.62], D: P3 = [0.53, ry - 0.02, 0.02], E: P3 = [0.54, ry, 0.62], F: P3 = [0.515, ry - 0.045, 0.86];
  const mid = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  /** Quad with a painted border and a recessed-looking pane slightly proud of it. */
  const pane = (a: P3, b: P3, c: P3, d: P3, m: number, tint: number) => {
    body.center = glass.center = [0, 0.7, 0.3];
    body.quad(a, b, c, d);
    const g = [0, 1, 2].map((k) => (a[k] + b[k] + c[k] + d[k]) / 4) as unknown as P3;
    const o: P3 = [0, 0.7, 0.3], l = Math.hypot(g[0] - o[0], g[1] - o[1], g[2] - o[2]);
    const inset = (p: P3): P3 => { const q = mid(p, g, m); return [q[0] + ((g[0] - o[0]) / l) * 0.012, q[1] + ((g[1] - o[1]) / l) * 0.012, q[2] + ((g[2] - o[2]) / l) * 0.012]; };
    glass.color(tint).quad(inset(a), inset(b), inset(c), inset(d));
  };
  pane(flip(A), A, D, flip(D), 0.08, 0x1d3a55); // windscreen
  pane(flip(C), C, F, flip(F), 0.1, 0x1a2f47); // rear glass
  body.quad(flip(D), D, E, flip(E)).quad(flip(E), E, F, flip(F)); // roof
  for (const s of [1, -1]) {
    const m = (p: P3): P3 => (s > 0 ? p : flip(p));
    pane(m(A), m(B), m(E), m(D), 0.12, 0x1d3a55);
    pane(m(B), m(C), m(F), m(E), 0.24, 0x1a2f47);
    // Mirrors.
    body.color(0xffffff).hexa([m([0.72, 0.86, -0.5]), m([0.93, 0.87, -0.46]), m([0.93, 0.87, -0.34]), m([0.72, 0.86, -0.38])], [m([0.72, 0.98, -0.47]), m([0.92, 0.99, -0.43]), m([0.92, 0.99, -0.34]), m([0.72, 0.98, -0.38])]);
  }

  // Rear wing: tapered blade, end plates, struts.
  const wing = (z: number, y: number, c: number, t: number): readonly [P3, P3, P3, P3] => [[-0.86, y, z], [0.86, y, z], [0.86, y + t, z + c], [-0.86, y + t, z + c]];
  body.hexa(wing(1.72, 1.17, 0.4, 0.05), wing(1.73, 1.215, 0.36, 0.045));
  for (const s of [-1, 1]) {
    const x = s * 0.87;
    body.hexa([[x - 0.02, 1.08, 1.68], [x + 0.02, 1.08, 1.68], [x + 0.02, 1.12, 2.16], [x - 0.02, 1.12, 2.16]], [[x - 0.02, 1.27, 1.74], [x + 0.02, 1.27, 1.74], [x + 0.02, 1.33, 2.16], [x - 0.02, 1.33, 2.16]]);
    trim.color(0x1b1e28).hexa([[s * 0.52 - 0.03, 0.9, 1.82], [s * 0.52 + 0.03, 0.9, 1.82], [s * 0.52 + 0.03, 0.9, 2.04], [s * 0.52 - 0.03, 0.9, 2.04]], [[s * 0.52 - 0.03, 1.2, 1.8], [s * 0.52 + 0.03, 1.2, 1.8], [s * 0.52 + 0.03, 1.2, 1.96], [s * 0.52 - 0.03, 1.2, 1.96]]);
  }

  // Lamps follow the nose and tail surfaces.
  for (const s of [-1, 1]) {
    const m = (x: number, y: number, z: number): P3 => [s * x, y, z];
    lights.color(0xfff8dc).hexa([m(0.36, 0.475, -2.1), m(0.63, 0.48, -2.08), m(0.77, 0.53, -1.93), m(0.38, 0.52, -1.95)], [m(0.37, 0.53, -2.145), m(0.6, 0.535, -2.125), m(0.73, 0.655, -1.9), m(0.39, 0.64, -1.94)]);
    lights.color(0xffa42c).box(s * 0.62, 0.36, -2.09, 0.16, 0.07, 0.08);
    brake.color(0xffffff).box(s * 0.53, 0.76, 2.125, 0.34, 0.12, 0.07);
  }

  // Wheels: lathed tyre and a dished five-spoke rim (axle along X).
  const w = 0.12;
  const tyre = new LatheGeometry([[R * 0.66, -w], [R * 0.93, -w], [R, -w * 0.7], [R, w * 0.7], [R * 0.93, w], [R * 0.66, w], [R * 0.62, 0]].map(([x, y]) => new Vector2(x, y)), 14).rotateZ(-Math.PI / 2);
  const rim = new GeoBuilder();
  const ring = (rad: number, x: number, a: number): P3 => [x, Math.cos(a) * rad, Math.sin(a) * rad];
  for (const s of [-1, 1]) {
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2, b = ((k + 1) / 10) * Math.PI * 2;
      rim.center = [0, 0, 0];
      rim.color(0x2a2d38).tri([s * 0.06, 0, 0], ring(R * 0.68, s * 0.06, a), ring(R * 0.68, s * 0.06, b));
      rim.color(0xe9ecf2).quad(ring(R * 0.59, s * 0.122, a), ring(R * 0.68, s * 0.122, a), ring(R * 0.68, s * 0.122, b), ring(R * 0.59, s * 0.122, b));
    }
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      rim.color(0xd9dde6).quad(ring(0.05, s * 0.095, a - 0.9), ring(0.05, s * 0.095, a + 0.9), ring(R * 0.62, s * 0.12, a + 0.17), ring(R * 0.62, s * 0.12, a - 0.17));
    }
    for (let k = 0; k < 6; k++) rim.color(0xff7a1f).tri([s * 0.115, 0, 0], ring(0.045, s * 0.105, (k / 6) * 6.2832), ring(0.045, s * 0.105, ((k + 1) / 6) * 6.2832));
  }
  shared = { body: body.build(), trim: trim.build(), glass: glass.build(), lights: lights.build(), brake: brake.build(), tyre, rim: rim.build(), env: envTexture(), shadow: shadowTexture() };
  return shared;
}

export interface CarParts {
  root: Group; // follows the road surface
  body: Group; // sprung mass
  wheels: Group[]; // steering pivots; child 0 spins
  brake: MeshBasicMaterial;
  shaded: MeshLambertMaterial[]; // dimmed in tunnels
}

export function createCar(livery: Livery): CarParts {
  const g = geometry();
  const paint = new MeshLambertMaterial({ map: paintTexture(livery), envMap: g.env, combine: MultiplyOperation, reflectivity: 0.28, flatShading: true });
  const trim = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const glass = new MeshLambertMaterial({ vertexColors: true, envMap: g.env, reflectivity: 0.5, flatShading: true });
  const tyre = new MeshLambertMaterial({ color: 0x20222b, flatShading: true });
  const rim = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const brake = new MeshBasicMaterial({ color: 0x8a1020 });
  const root = new Group(), body = new Group();
  body.add(new Mesh(g.body, paint), new Mesh(g.trim, trim), new Mesh(g.glass, glass), new Mesh(g.lights, new MeshBasicMaterial({ vertexColors: true })), new Mesh(g.brake, brake));
  root.add(body);
  const wheels = WHEELS.map((p) => {
    const pivot = new Group(), spin = new Group();
    spin.add(new Mesh(g.tyre, tyre), new Mesh(g.rim, rim));
    pivot.add(spin);
    pivot.position.set(...p);
    root.add(pivot);
    return pivot;
  });
  const shadow = new Mesh(new PlaneGeometry(2.5, 5).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: g.shadow, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  shadow.position.y = 0.05;
  root.add(shadow);
  return { root, body, wheels, brake, shaded: [paint, trim, glass, tyre, rim] };
}
