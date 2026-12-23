import { AdditiveBlending, CanvasTexture, Color, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Vector2, type BufferGeometry } from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TUNING } from '../config/tuning';
import { GeoBuilder, type P3, type UVFn } from '../core/GeoBuilder';
import { GLOW } from '../render/materials';
import { reflectLive } from '../render/Mirror';
import { canvasTexture, shadowTexture } from '../world/textures';
import type { CarId, Tune } from './cars';

export interface Livery { base: string; accent: string; detail: string; number: string }
/** Colours the player can choose in the garage. */
export const PAINTS: readonly Livery[] = [
  { base: '#00808c', accent: '#0a0d14', detail: '#ff7a1f', number: '96' },
  { base: '#c4081a', accent: '#0c0d11', detail: '#f4efe2', number: '96' },
  { base: '#f0a800', accent: '#0c0d11', detail: '#0c0d11', number: '96' },
  { base: '#0b35c4', accent: '#0a0d18', detail: '#4fd8ff', number: '96' },
  { base: '#101217', accent: '#c4081a', detail: '#c4081a', number: '96' },
  { base: '#4fa312', accent: '#0c0d11', detail: '#e8ffd0', number: '96' },
];
/** The three rivals always bring the same car, tuned their own way. */
export const RIVALS: ReadonlyArray<readonly [CarId, Livery, Tune]> = [
  ['farol', { base: '#e04a06', accent: '#0c0d11', detail: '#fff3d0', number: '12' }, { wing: 1, rims: 1, neon: 3, look: 0, finish: 0 }],
  ['maresia', { base: '#4a1fc4', accent: '#0c0d14', detail: '#ffd23c', number: '27' }, { wing: 0, rims: 3, neon: 2, look: 1, finish: 0 }],
  ['sardinha', { base: '#e4e2dc', accent: '#c01f3c', detail: '#10264a', number: '8' }, { wing: 0, rims: 2, neon: 5, look: 1, finish: 0 }],
];
/** In the city they bring something from the next century. */
export const CITY_RIVALS: typeof RIVALS = [
  ['fado', { base: '#d8430a', accent: '#0a0b10', detail: '#ffe9c4', number: '12' }, { wing: 0, rims: 4, neon: 3, look: 1, finish: 0 }],
  ['corvo', { base: '#16131f', accent: '#5b1fd6', detail: '#ffd23c', number: '27' }, { wing: 0, rims: 4, neon: 2, look: 1, finish: 1 }],
  ['raio', { base: '#d9dce2', accent: '#c01f3c', detail: '#0e1a33', number: '8' }, { wing: 0, rims: 4, neon: 5, look: 1, finish: 0 }],
];
const NEON = [null, new Color(0.1, 2.6, 3.4), new Color(1.7, 0.25, 3.6), new Color(3.6, 1.1, 0.12), new Color(0.35, 3.4, 0.3), new Color(3.6, 0.12, 0.2)];

const R = TUNING.vehicle.wheelRadius, TRACK = 0.815, ARCH = 0.392;
type Keys = Array<[number, number]>;
type Cover = 'glass' | 'dark' | 'paint';
/** A body: cross-section curves along its length (z, nose < 0) plus the parts bolted to it. */
interface Body {
  z0: number; z1: number; front: number; rear: number;
  width: Keys; shoulder: Keys; deck: Keys; floor: Keys; roof: Keys; cabin: Keys;
  crown: number; // extra height over the wheels
  hollow: number; // depth of the door scallop
  dome: number; // raised centre of the bonnet
  cover: (z: number, angle: number) => Cover; // cabin skin; angle in degrees, 90 = roof centre
  mirror: P3; // offset from the reference car
  exhausts: Array<[number, number, number]>; // x, y (mirrored), radius
  hood: [number, number]; // bonnet camera: y, z
  door: [number, number]; number: [number, number]; // shut lines; height and size of the number
  intake: [number, number, number] | null; // side intake: z start, z end, height share
  lamps: 'claw' | 'blade' | 'slats' | 'halo' | 'bar' | 'fang' | 'pixel'; tail: 'claw' | 'rings' | 'blades' | 'brackets' | 'bar' | 'core' | 'pixel'; wing: 'swan' | 'lip' | 'endplate' | 'roof' | 'fins' | 'arc' | 'edge';
  hard?: true; // folded from flat panels, with lines of light along the creases
}
const BODIES: Record<CarId, Body> = {
  vaga: { // cab-forward mid-engined wedge
    z0: -2.24, z1: 2.14, front: -1.36, rear: 1.32,
    width: [[-2.24, 0.6], [-2.15, 0.79], [-1.95, 0.915], [-1.6, 0.965], [-1.3, 0.97], [-0.75, 0.9], [0.1, 0.885], [0.7, 0.945], [1.3, 1.0], [1.75, 0.985], [2.14, 0.9]],
    shoulder: [[-2.24, 0.39], [-2.1, 0.46], [-1.75, 0.65], [-1.36, 0.805], [-0.8, 0.715], [-0.1, 0.735], [0.6, 0.83], [1.32, 0.935], [1.8, 0.905], [2.14, 0.86]],
    deck: [[-2.24, 0.39], [-2.1, 0.45], [-1.6, 0.57], [-0.95, 0.69], [0.6, 0.79], [1.4, 0.86], [2.0, 0.9], [2.14, 0.91]],
    floor: [[-2.24, 0.17], [-2.05, 0.12], [1.75, 0.13], [2.0, 0.22], [2.14, 0.36]],
    roof: [[-1.1, 0.64], [-0.7, 0.835], [-0.22, 1.045], [0.1, 1.11], [0.45, 1.1], [1.0, 1.01], [1.55, 0.91], [1.92, 0.87]],
    cabin: [[-1.1, 0.3], [-0.98, 0.5], [-0.7, 0.655], [-0.25, 0.735], [0.3, 0.735], [0.9, 0.6], [1.45, 0.4], [1.92, 0.2]],
    crown: 1.2, hollow: 0.085, dome: 0,
    cover: (m, a) => (m > 0.4 && a < 62 ? 'paint' : m > 0.36 || Math.abs(a - 50 - (m < -0.15 ? (m + 0.15) * -30 : 0)) < 5 || (a > 55 && m > -0.1) ? 'dark' : 'glass'),
    mirror: [-0.01, -0.09, -0.12], exhausts: [[0.115, 0.5, 0.062], [0.27, 0.5, 0.062]], hood: [1.14, -0.45],
    door: [-0.74, 0.42], number: [0.46, 58], intake: [0.3, 0.92, 0.56],
    lamps: 'claw', tail: 'claw', wing: 'swan',
  },
  farol: { // long-bonnet GT on wide hips
    z0: -2.25, z1: 2.14, front: -1.42, rear: 1.26,
    width: [[-2.25, 0.66], [-2.16, 0.8], [-1.95, 0.9], [-1.6, 0.955], [-1.38, 0.965], [-0.8, 0.87], [0.1, 0.86], [0.7, 0.92], [1.26, 1.0], [1.7, 0.98], [2.14, 0.87]],
    shoulder: [[-2.25, 0.54], [-2.1, 0.61], [-1.75, 0.74], [-1.42, 0.835], [-0.75, 0.77], [0.2, 0.8], [0.75, 0.86], [1.26, 0.955], [1.75, 0.93], [2.14, 0.88]],
    deck: [[-2.25, 0.54], [-2.08, 0.63], [-1.6, 0.755], [-1.0, 0.83], [-0.3, 0.865], [0.6, 0.87], [1.4, 0.92], [1.9, 0.96], [2.14, 0.985]],
    floor: [[-2.25, 0.18], [-2.05, 0.12], [1.75, 0.13], [2.0, 0.22], [2.14, 0.36]],
    roof: [[-0.5, 0.85], [-0.15, 1.0], [0.26, 1.155], [0.58, 1.2], [0.9, 1.18], [1.35, 1.09], [1.75, 0.99], [1.98, 0.93]],
    cabin: [[-0.5, 0.36], [-0.36, 0.56], [-0.05, 0.68], [0.35, 0.735], [0.85, 0.735], [1.3, 0.645], [1.7, 0.5], [1.98, 0.32]],
    crown: 1.4, hollow: 0.075, dome: 0.035,
    cover: (m, a) => (m > 0.22 && m < 1.0 && a > 52 ? 'paint' : m >= 0.98 && a < 50 ? 'paint' : m > 0.2 && m < 1.03 && a > 47 ? 'dark' : m < 0.22 && Math.abs(a - 50 - (0.22 - m) * 32) < 4.5 ? 'dark' : 'glass'),
    mirror: [-0.03, 0, 0.3], exhausts: [[0.4, 0.27, 0.068], [0.57, 0.27, 0.068]], hood: [1.2, -0.05],
    door: [-0.34, 0.72], number: [0.48, 60], intake: [-0.98, -0.62, 0.5],
    lamps: 'blade', tail: 'rings', wing: 'lip',
  },
  maresia: { // low prototype: tall arches, narrow bubble, fin and full-width wing
    z0: -2.25, z1: 2.2, front: -1.38, rear: 1.33,
    width: [[-2.25, 0.8], [-2.17, 0.9], [-1.95, 0.96], [-1.4, 0.985], [-0.8, 0.87], [0, 0.83], [0.7, 0.93], [1.3, 1.0], [1.8, 0.995], [2.2, 0.95]],
    shoulder: [[-2.25, 0.32], [-2.1, 0.43], [-1.75, 0.68], [-1.38, 0.81], [-0.75, 0.6], [0, 0.58], [0.7, 0.72], [1.33, 0.9], [1.85, 0.86], [2.2, 0.76]],
    deck: [[-2.25, 0.32], [-2.0, 0.38], [-1.5, 0.47], [-0.9, 0.57], [0, 0.64], [0.8, 0.69], [1.5, 0.72], [2.2, 0.74]],
    floor: [[-2.25, 0.14], [-2.05, 0.11], [1.75, 0.12], [2.0, 0.2], [2.2, 0.34]],
    roof: [[-1.25, 0.53], [-0.9, 0.73], [-0.45, 0.945], [-0.1, 1.025], [0.25, 1.015], [0.9, 0.92], [1.5, 0.81], [1.95, 0.75]],
    cabin: [[-1.25, 0.16], [-1.1, 0.36], [-0.8, 0.5], [-0.3, 0.585], [0.25, 0.57], [0.9, 0.42], [1.5, 0.26], [1.95, 0.1]],
    crown: 1.5, hollow: 0.05, dome: 0,
    cover: (m, a) => (m > 0.42 ? 'paint' : m > 0.36 || (m > -0.37 && m < -0.29 && a < 60) || (m > -0.35 && a > 60) ? 'dark' : 'glass'),
    mirror: [-0.02, -0.235, -0.22], exhausts: [[0.12, 0.5, 0.066]], hood: [1.08, -0.55],
    door: [-0.62, 0.38], number: [0.36, 46], intake: [0.22, 0.88, 0.6],
    lamps: 'slats', tail: 'blades', wing: 'endplate',
  },
  sardinha: { // wide-arched rally hatch
    z0: -1.94, z1: 1.8, front: -1.2, rear: 1.16,
    width: [[-1.94, 0.68], [-1.86, 0.82], [-1.65, 0.92], [-1.25, 0.975], [-0.72, 0.87], [0.2, 0.86], [0.65, 0.9], [1.16, 0.99], [1.5, 0.96], [1.8, 0.85]],
    shoulder: [[-1.94, 0.57], [-1.75, 0.69], [-1.2, 0.84], [-0.6, 0.82], [0.4, 0.86], [1.16, 0.95], [1.8, 0.93]],
    deck: [[-1.94, 0.57], [-1.75, 0.71], [-1.2, 0.84], [-0.8, 0.905], [0.5, 0.94], [1.8, 0.97]],
    floor: [[-1.94, 0.18], [-1.78, 0.12], [1.45, 0.13], [1.65, 0.2], [1.8, 0.34]],
    roof: [[-0.95, 0.89], [-0.65, 1.04], [-0.24, 1.23], [0.1, 1.31], [0.65, 1.315], [1.15, 1.27], [1.48, 1.15], [1.74, 0.98]],
    cabin: [[-0.95, 0.48], [-0.8, 0.63], [-0.4, 0.71], [0.15, 0.74], [0.9, 0.72], [1.3, 0.68], [1.55, 0.62], [1.74, 0.55]],
    crown: 1.5, hollow: 0.07, dome: 0.03,
    cover: (m, a) => (m > -0.06 && m < 1.24 && a > 50 ? 'paint' : m > 0.92 && a < 46 ? 'paint' : m > -0.08 && a > 45 && m < 1.26 ? 'dark' : (m > 0.4 && m < 0.47 && a < 50) || (m < -0.06 && Math.abs(a - 47 - (-0.06 - m) * 18) < 4) ? 'dark' : 'glass'),
    mirror: [-0.02, 0.04, -0.14], exhausts: [[0.1, 0.27, 0.07]], hood: [1.2, -0.8],
    door: [-0.6, 0.42], number: [0.5, 62], intake: null,
    lamps: 'halo', tail: 'brackets', wing: 'roof',
  },
  corvo: { // one straight line from the nose to the roof, twin tail fins
    hard: true, z0: -2.32, z1: 2.2, front: -1.42, rear: 1.34,
    width: [[-2.32, 0.52], [-2.12, 0.86], [-1.42, 0.98], [-0.85, 0.88], [0.25, 0.87], [0.75, 0.97], [1.34, 1.02], [1.8, 1.0], [2.2, 0.84]],
    shoulder: [[-2.32, 0.33], [-1.95, 0.52], [-1.42, 0.79], [-0.9, 0.68], [0.3, 0.76], [1.34, 0.95], [2.2, 0.92]],
    deck: [[-2.32, 0.33], [-1.15, 0.62], [0.6, 0.83], [1.6, 0.93], [2.2, 0.95]],
    floor: [[-2.32, 0.17], [-2.05, 0.11], [1.75, 0.12], [2.0, 0.22], [2.2, 0.38]],
    roof: [[-1.3, 0.57], [-0.1, 1.07], [0.35, 1.09], [1.95, 0.92]],
    cabin: [[-1.3, 0.16], [-0.6, 0.62], [0.3, 0.72], [1.2, 0.5], [1.95, 0.24]],
    crown: 0.7, hollow: 0.1, dome: 0,
    cover: (m, a) => (m > 0.62 ? 'paint' : m > 0.55 || (m > -0.12 && m < -0.04 && a < 62) || (a > 50 && a < 55) ? 'dark' : 'glass'),
    mirror: [-0.03, -0.12, -0.2], exhausts: [[0.13, 0.5, 0.075]], hood: [1.12, -0.5],
    door: [-0.8, 0.4], number: [0.46, 52], intake: [0.28, 0.92, 0.58],
    lamps: 'bar', tail: 'bar', wing: 'fins',
  },
  raio: { // glass bubble far forward between four separate fenders
    hard: true, z0: -2.12, z1: 2.16, front: -1.32, rear: 1.32,
    width: [[-2.12, 0.62], [-1.95, 0.93], [-1.32, 1.0], [-0.85, 0.8], [0.15, 0.74], [0.75, 0.94], [1.32, 1.04], [1.85, 1.0], [2.16, 0.9]],
    shoulder: [[-2.12, 0.4], [-1.85, 0.66], [-1.32, 0.86], [-0.85, 0.6], [0.2, 0.62], [0.8, 0.82], [1.32, 0.98], [1.8, 0.93], [2.16, 0.84]],
    deck: [[-2.12, 0.4], [-1.6, 0.52], [-0.9, 0.68], [0.5, 0.78], [1.4, 0.8], [2.16, 0.82]],
    floor: [[-2.12, 0.17], [-1.95, 0.11], [1.75, 0.12], [2.0, 0.22], [2.16, 0.36]],
    roof: [[-1.5, 0.55], [-0.75, 1.0], [-0.25, 1.13], [0.3, 1.11], [1.05, 0.9], [1.7, 0.83]],
    cabin: [[-1.5, 0.2], [-0.95, 0.56], [-0.3, 0.7], [0.3, 0.68], [1.05, 0.42], [1.7, 0.16]],
    crown: 1.1, hollow: 0.05, dome: 0,
    cover: (m, a) => (m > 0.5 ? 'paint' : m > 0.42 || (m > -0.32 && m < -0.25) || a < 7 ? 'dark' : 'glass'),
    mirror: [-0.04, -0.06, -0.4], exhausts: [[0.2, 0.5, 0.07], [0.0, 0.5, 0.09]], hood: [1.18, -0.7],
    door: [-0.75, 0.35], number: [0.4, 46], intake: [0.2, 0.9, 0.55],
    lamps: 'fang', tail: 'core', wing: 'arc',
  },
  fado: { // long folded roof cut off at the tail
    hard: true, z0: -2.26, z1: 2.1, front: -1.4, rear: 1.28,
    width: [[-2.26, 0.74], [-2.12, 0.9], [-1.4, 0.97], [-0.8, 0.89], [0.2, 0.89], [0.7, 0.95], [1.28, 1.01], [1.75, 0.99], [2.1, 0.92]],
    shoulder: [[-2.26, 0.56], [-1.9, 0.72], [-1.4, 0.83], [-0.7, 0.8], [0.4, 0.86], [1.28, 0.97], [2.1, 0.98]],
    deck: [[-2.26, 0.56], [-1.95, 0.7], [-0.9, 0.84], [0.6, 0.92], [2.1, 1.0]],
    floor: [[-2.26, 0.18], [-2.05, 0.12], [1.7, 0.13], [1.95, 0.22], [2.1, 0.36]],
    roof: [[-0.95, 0.83], [-0.12, 1.2], [0.4, 1.25], [1.45, 1.2], [1.96, 1.02]],
    cabin: [[-0.95, 0.5], [-0.3, 0.7], [0.4, 0.75], [1.35, 0.7], [1.96, 0.56]],
    crown: 0.6, hollow: 0.09, dome: 0.03,
    cover: (m, a) => (m > -0.02 && a > 50 && m < 1.35 ? 'paint' : m > 1.0 && a < 40 ? 'paint' : (m > -0.1 && a > 44 && m < 1.42) || (m > 0.42 && m < 0.5 && a < 50) || (m < -0.1 && a > 46 && a < 51) ? 'dark' : 'glass'),
    mirror: [-0.02, 0.0, 0.0], exhausts: [[0.42, 0.27, 0.06], [0.58, 0.27, 0.06]], hood: [1.24, -0.4],
    door: [-0.6, 0.5], number: [0.5, 58], intake: [-0.96, -0.6, 0.52],
    lamps: 'pixel', tail: 'pixel', wing: 'edge',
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
/** The same keys joined by straight lines, for folded bodies. */
const folded = (...keys: Array<[number, number]>) => (z: number) => { let k = 0; while (k < keys.length - 2 && z > keys[k + 1][0]) k++; const [a, u] = keys[k], [b, v] = keys[k + 1]; return u + (v - u) * Math.max(0, Math.min(1, (z - a) / (b - a))); };
const N = 20; // points from sill to centre line
// Paint atlas: top view (v > .5), left side (.25-.5), right side (0-.25). Length maps to u.
const U = (z: number) => (z + 2.25) / 4.5;
const paintUV: UVFn = ([x, y, z], n) => {
  const l = Math.hypot(...n);
  if (n[1] / l > 0.6 || Math.abs(n[2]) / l > 0.85) return [U(z), 1 - (0.02 + ((x + 1.1) / 2.2) * 0.46)];
  const v = Math.min(1, Math.max(0, y / 1.3));
  return x < 0 ? [U(z), 0.5 - 0.24 * (1 - v)] : [1 - U(z), 0.25 - 0.24 * (1 - v)];
};
function paintTexture(l: Livery, B: Body, look: number): CanvasTexture {
  return canvasTexture(1024, 1024, (c) => {
    c.fillStyle = l.base; c.fillRect(0, 0, 1024, 1024);
    const X = (z: number) => U(z) * 1024, T = (x: number) => (0.02 + ((x + 1.1) / 2.2) * 0.46) * 1024;
    const top = (fill: string, ...p: Array<[number, number]>) => { for (const s of [-1, 1]) { c.fillStyle = fill; c.beginPath(); p.forEach(([z, x], i) => (i ? c.lineTo(X(z), T(s * x)) : c.moveTo(X(z), T(s * x)))); c.fill(); } };
    if (look === 0) { // twin racing stripes
      for (const s of [-1, 1]) { c.fillStyle = l.accent; c.fillRect(0, Math.min(T(s * 0.06), T(s * 0.27)), 1024, T(0.27) - T(0.06)); c.fillStyle = l.detail; c.fillRect(0, T(s * 0.31) - 3, 1024, 6); }
    } else if (look === 1) { // slashes sweeping back from the nose
      top(l.accent, [-2.25, 0.14], [-0.5, 0.42], [-0.9, 0.56], [-2.25, 0.36]); top(l.detail, [-2.25, 0.4], [-1.0, 0.6], [-1.1, 0.63], [-2.25, 0.46]);
      top(l.accent, [0.9, 0.3], [2.25, 0.1], [2.25, 0.5], [1.2, 0.5]); top(l.detail, [1.1, 0.55], [2.25, 0.55], [2.25, 0.59], [1.15, 0.59]);
    }
    c.strokeStyle = 'rgba(3,5,10,0.9)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(X(-1.98), T(-0.4)); c.lineTo(X(-1.05), T(-0.62)); c.moveTo(X(-1.98), T(0.4)); c.lineTo(X(-1.05), T(0.62)); c.moveTo(X(-1.98), T(-0.4)); c.quadraticCurveTo(X(-2.04), T(0), X(-1.98), T(0.4)); c.stroke();
    for (const right of [false, true]) {
      const y0 = right ? 768 : 512;
      const SX = (z: number) => (right ? 1024 - X(z) : X(z)), SY = (y: number) => y0 + (0.01 + (1 - y / 1.3) * 0.24) * 1024;
      const line = (...p: Array<[number, number]>) => { c.beginPath(); p.forEach(([z, y], i) => (i ? c.lineTo(SX(z), SY(y)) : c.moveTo(SX(z), SY(y)))); c.stroke(); };
      const poly = (fill: string, ...p: Array<[number, number]>) => { c.fillStyle = fill; c.beginPath(); p.forEach(([z, y], i) => (i ? c.lineTo(SX(z), SY(y)) : c.moveTo(SX(z), SY(y)))); c.fill(); };
      poly('#0b0d12', [-2.25, 0], [2.25, 0], [2.25, 0.2], [-2.25, 0.2]);
      const [a, b] = B.door;
      if (look === 1) { poly(l.accent, [-0.95, 0.2], [0.35, 0.2], [2.25, 0.66], [2.25, 0.78], [0.3, 0.42]); poly(l.detail, [-0.95, 0.23], [0.3, 0.45], [2.25, 0.82], [2.25, 0.845], [0.28, 0.48]); }
      else if (look === 0) poly(l.accent, [-0.92, 0.235], [0.9, 0.235], [0.9, 0.29], [-0.92, 0.26]);
      line([a + 0.04, 0.24], [a, 0.55], [a + 0.12, 0.92]); line([a + 0.06, 0.24], [b - 0.07, 0.24], [b + 0.08, 0.5], [b, 0.95]);
      poly('rgba(5,7,12,0.9)', [b - 0.26, 0.655], [b - 0.1, 0.665], [b - 0.1, 0.685], [b - 0.26, 0.675]);
      if (look !== 2) { c.fillStyle = l.detail; c.font = `italic 900 ${B.number[1]}px "Arial Black", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(l.number, SX((a + b) / 2), SY(B.number[0])); }
    }
  });
}

const smooth = (g: BufferGeometry, angle: number) => { const out = toCreasedNormals(g, angle); g.dispose(); return out; };
const flip = (p: P3): P3 => [-p[0], p[1], p[2]];
const both = (g: GeoBuilder, a: P3, b: P3, c: P3, d: P3) => g.quad(a, b, c, d).quad(flip(a), flip(b), flip(c), flip(d));
type Four = readonly [P3, P3, P3, P3];
/** A hexahedron and its mirror image. */
const pair = (g: GeoBuilder, b: Four, t: Four) => g.hexa(b, t).hexa(b.map(flip) as unknown as Four, t.map(flip) as unknown as Four);
const shift = (d: P3, l: Four) => l.map((p) => [p[0] + d[0] * Math.sign(p[0]), p[1] + d[1], p[2] + d[2]] as P3) as unknown as Four;
const cached = <K, V>(make: (k: K) => V) => { const m = new Map<K, V>(); return (k: K) => { let v = m.get(k); if (!v) m.set(k, (v = make(k))); return v; }; };
const CARBON = 0x12141a, DARK = 0x07080b;

const facetX = folded([0, 1], [0.43, 0.84], [0.79, 0.44], [1, 0]), facetY = folded([0, 0], [0.43, 0.66], [0.79, 0.97], [1, 1]);
const shell = cached((id: CarId) => {
  const B = BODIES[id], { z0: Z0, z1: Z1, front: FRONT, rear: REAR } = B;
  const shape = B.hard ? folded : curve, halfWidth = shape(...B.width), shoulder = shape(...B.shoulder), deck = shape(...B.deck), floor = shape(...B.floor), roof = shape(...B.roof), cabin = shape(...B.cabin);
  const sill = (z: number) => {
    for (const w of [FRONT, REAR]) { const d = Math.abs(z - w); if (d < ARCH) return Math.max(floor(z), R + Math.sqrt(ARCH * ARCH - d * d)); }
    return floor(z);
  };
  const stations: number[] = [];
  for (let z = Z0; z < Z1; z += 0.07) if (![FRONT, REAR].some((w) => Math.abs(z - w) < ARCH + 0.02)) stations.push(z);
  stations.push(Z1, Z0 + 0.03);
  // Folds fall exactly on their keys.
  if (B.hard) for (const [z] of [...B.width, ...B.shoulder, ...B.deck]) if (z > Z0 + 0.03 && z < Z1 && ![FRONT, REAR].some((w) => Math.abs(z - w) < ARCH + 0.02) && !stations.includes(z)) stations.push(z);
  for (const w of [FRONT, REAR]) { stations.push(w - ARCH - 0.004, w + ARCH + 0.004); for (let k = 0; k <= 18; k++) stations.push(w - Math.cos((k / 18) * Math.PI) * ARCH); }
  stations.sort((a, b) => a - b);

  const near = (z: number, w: number, s: number) => (B.hard ? Math.max(0, 1 - Math.abs(z - w) / (s * 1.5)) : Math.exp(-(((z - w) / s) ** 2)));
  /** Side section: tucked sill, scalloped door, a sharp waistline, then a chamfer up to the shoulder. */
  const side = (z: number, f: number) => {
    const open = Math.max(0, 1 - near(z, FRONT, 0.62) - near(z, REAR, 0.62)), waist = 0.74;
    if (f > waist) return -0.13 * ((f - waist) / (1 - waist)) ** 1.15;
    const q = f / waist;
    if (B.hard) return -0.05 * Math.max(0, 1 - f / 0.14) - B.hollow * open * (q < 0.62 ? q / 0.62 : (1 - q) / 0.38); // two flat panels meeting low on the door
    return -0.055 * Math.max(0, 1 - f / 0.14) - B.hollow * open * Math.sin(Math.PI * q ** 1.25) ** 1.3;
  };
  /** Surface point: t = 0 at the sill, 0.6 at the shoulder crease, 1 on the centre line. */
  const skin = (z: number, t: number): P3 => {
    const w = halfWidth(z), lo = sill(z), hi = Math.max(shoulder(z), lo + 0.05), d = deck(z);
    if (t <= 0.6) { const y = lo + (hi - lo) * (t / 0.6); return [w + side(z, Math.min(1, (y - floor(z)) / (hi - floor(z)))), y, z]; }
    const q = (t - 0.6) / 0.4, x = (w - 0.13) * (1 - q);
    const crown = B.crown * (near(z, FRONT, 0.42) * 0.05 + near(z, REAR, 0.45) * 0.03);
    const dome = B.dome * Math.max(0, Math.min(1, (q - 0.42) / 0.1)) * Math.max(0, 1 - Math.abs(z - (FRONT + 0.25)) / 0.95) ** 0.5;
    return [x, hi + (d + 0.02 - hi) * (B.hard ? Math.min(1, q / 0.35) : 1 - (1 - q) ** 1.7) + crown * Math.sin(Math.PI * Math.min(1, q * 2.3)) + dome, z];
  };
  const canopy = (z: number, a: number): P3 => {
    const base = Math.min(deck(z), roof(z)) - 0.05, w = cabin(z), c = Math.max(0, Math.cos(a)), s = Math.sin(a);
    if (B.hard) { const e = a / (Math.PI / 2); return [w * facetX(e), base + (roof(z) - base) * facetY(e), z]; }
    return [w * c ** 0.62 * (1 - 0.19 * s), base + (roof(z) - base) * s ** 0.72, z];
  };
  const body = new GeoBuilder().map(paintUV), trim = new GeoBuilder(), glass = new GeoBuilder(), lights = new GeoBuilder().color(0xffffff), brake = new GeoBuilder().color(0xffffff), lines = new GeoBuilder().color(0xffffff);
  /** Round face looking along z (dir = -1 front, 1 rear), optionally a ring. */
  const disc = (g: GeoBuilder, x: number, y: number, z: number, r: number, dir: number, inner = 0, sides = 20) => {
    g.center = [x, y, z - dir];
    const at = (k: number, q: number): P3 => [x + Math.cos((k / sides) * Math.PI * 2 + 0.52) * q, y + Math.sin((k / sides) * Math.PI * 2 + 0.52) * q, z];
    for (let k = 0; k < sides; k++) if (inner) g.quad(at(k, inner), at(k, r), at(k + 1, r), at(k + 1, inner)); else g.tri([x, y, z], at(k, r), at(k + 1, r));
    g.center = null;
  };

  const rows = stations.map((z) => Array.from({ length: N + 1 }, (_, k) => skin(z, k / N)));
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < N; k++) {
    // The upper skin may dip between tall arches, so "outside" there means up.
    body.center = [0, k / N < 0.58 ? 0.38 : -4, (stations[i] + stations[i + 1]) / 2];
    both(body, rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1]);
  }
  body.center = [0, 0.45, 0];
  for (const row of [rows[0], rows[rows.length - 1]]) for (let k = 0; k < N; k++) body.quad(row[k], row[k + 1], flip(row[k + 1]), flip(row[k]));

  /** Panel that hugs the body, lifted `h` off the paint. */
  const patch = (g: GeoBuilder, a0: number, a1: number, t0: (q: number) => number, t1: (q: number) => number, h: number, n = 8) => {
    const at = (q: number, t: number): P3 => {
      const z = a0 + (a1 - a0) * q, p = skin(z, t), o: P3 = [0, t > 0.6 ? 0.1 : 0.4, z * 0.86], l = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
      return [p[0] + ((p[0] - o[0]) / l) * h, p[1] + ((p[1] - o[1]) / l) * h, p[2] + ((p[2] - o[2]) / l) * h];
    };
    g.center = [0, -0.2, (a0 + a1) * 0.42];
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
      const a = i / n, b = (i + 1) / n, m = (q: number, j: number) => at(q, t0(q) + (t1(q) - t0(q)) * (j / 4));
      both(g, m(a, k), m(b, k), m(b, k + 1), m(a, k + 1));
    }
    g.center = null;
  };
  const F = Z0 + 0.03; // where the nose skin starts
  // Corner intakes with a blade across, bonnet vents, side intakes, rear corner vents.
  const wide = B.lamps === 'slats' ? 0.42 : 0.5;
  patch(trim.color(DARK), F, F + 0.36, (q) => 0.04 + q * 0.16, (q) => wide - q * 0.22, 0.006);
  patch(trim.color(CARBON), F, F + 0.33, (q) => 0.24 + q * 0.03, (q) => 0.3 + q * 0.01, 0.02);
  for (let k = 0; k < 3; k++) patch(trim.color(DARK), FRONT - 0.2 + k * 0.13, FRONT - 0.11 + k * 0.13, () => 0.76, () => 0.87, 0.006, 2);
  if (B.intake) {
    const [a, b, h] = B.intake;
    patch(trim.color(DARK), a, b, (q) => h - 0.03 - q * (h - 0.13), () => h, 0.005);
    patch(trim.color(CARBON), a, b, (q) => h - 0.05 - q * (h - 0.17), (q) => h - 0.03 - q * (h - 0.13), 0.022);
  }
  patch(trim.color(DARK), Z1 - 0.32, Z1 - 0.04, (q) => 0.3 - q * 0.12, () => 0.42, 0.006);
  // Lamps: slim housings, bright signatures.
  if (B.lamps === 'claw') {
    patch(trim.color(DARK), F + 0.05, F + 0.56, (q) => 0.52 + q * 0.05, (q) => 0.7 - q * 0.1, 0.007);
    patch(lights, F + 0.07, F + 0.52, (q) => 0.665 - q * 0.075, (q) => 0.69 - q * 0.078, 0.016);
    patch(lights, F + 0.07, F + 0.13, () => 0.54, () => 0.68, 0.016); patch(lights, F + 0.19, F + 0.235, () => 0.545, () => 0.63, 0.016);
  } else if (B.lamps === 'blade') {
    patch(trim.color(DARK), F + 0.05, F + 0.5, (q) => 0.5 + q * 0.06, (q) => 0.66 - q * 0.05, 0.007);
    patch(lights, F + 0.07, F + 0.48, (q) => 0.51 + q * 0.065, (q) => 0.53 + q * 0.062, 0.016);
    for (const k of [0, 1, 2]) patch(lights, F + 0.1 + k * 0.1, F + 0.16 + k * 0.1, () => 0.575, () => 0.625, 0.016, 2);
  } else if (B.lamps === 'slats') {
    patch(trim.color(DARK), F + 0.08, F + 0.46, () => 0.46, (q) => 0.72 - q * 0.05, 0.007);
    for (const t of [0.49, 0.56, 0.63]) patch(lights, F + 0.11, F + 0.42 - (t - 0.49), () => t, () => t + 0.024, 0.016);
  } else if (B.lamps === 'bar') { // one line across the nose, folding back over the fenders
    const w = halfWidth(Z0), y = shoulder(Z0) - 0.03;
    lights.box(0, y, Z0 - 0.01, w * 1.96, 0.016, 0.02);
    patch(trim.color(DARK), F, F + 0.52, () => 0.5, (q) => 0.62 - q * 0.02, 0.006);
    patch(lights, F, F + 0.5, () => 0.575, () => 0.597, 0.014); patch(lights, F + 0.06, F + 0.12, () => 0.36, () => 0.56, 0.014, 2); patch(lights, F + 0.18, F + 0.215, () => 0.42, () => 0.56, 0.014, 2);
  } else if (B.lamps === 'fang') { // upright blades on the fender tips
    patch(trim.color(DARK), F + 0.02, F + 0.34, () => 0.16, () => 0.57, 0.006);
    patch(lights, F + 0.05, F + 0.09, () => 0.14, () => 0.57, 0.016, 2); patch(lights, F + 0.15, F + 0.175, () => 0.26, () => 0.55, 0.016, 2); patch(lights, F + 0.23, F + 0.245, () => 0.36, () => 0.54, 0.016, 2);
    lights.box(0, shoulder(Z0) - 0.05, Z0 - 0.012, 0.34, 0.012, 0.02);
  } else if (B.lamps === 'pixel') { // a matrix of square lights in a dark band
    const w = halfWidth(Z0), y = shoulder(Z0) - 0.075;
    trim.color(DARK).box(0, y, Z0 - 0.004, w * 1.9, 0.13, 0.02);
    for (const s of [-1, 1]) for (let k = 0; k < 7; k++) for (const v of [-1, 0, 1]) if (k > 3 || v === 0 || (k + v) % 2) lights.box(s * (0.2 + k * 0.077), y + v * 0.036, Z0 - 0.02, 0.05, 0.022, 0.012);
    patch(lights, F + 0.02, F + 0.34, () => 0.56, () => 0.58, 0.014);
  } else {
    trim.color(DARK).box(0, 0.475, Z0 - 0.004, 1.3, 0.15, 0.03);
    for (const s of [-1, 1]) for (const x of [0.36, 0.54]) { trim.color(0x30343d); disc(trim, s * x, 0.475, Z0 - 0.02, 0.07, -1, 0, 6); disc(lights, s * x, 0.475, Z0 - 0.024, 0.066, -1, 0.05, 6); disc(lights, s * x, 0.475, Z0 - 0.024, 0.024, -1, 0, 6); }
    trim.color(CARBON).hexa([[-0.2, deck(-1.35) + 0.02, -1.42], [0.2, deck(-1.35) + 0.02, -1.42], [0.24, deck(-1.0), -1.0], [-0.24, deck(-1.0), -1.0]], [[-0.18, deck(-1.35) + 0.11, -1.36], [0.18, deck(-1.35) + 0.11, -1.36], [0.22, deck(-1.0) + 0.05, -1.0], [-0.22, deck(-1.0) + 0.05, -1.0]]);
    trim.color(DARK).box(0, deck(-1.35) + 0.075, -1.4, 0.32, 0.06, 0.03);
  }

  // Core that closes the view through the arches.
  const top = Math.min(shoulder(FRONT), deck(FRONT), deck(0)) - 0.05;
  trim.color(DARK).box(0, (0.16 + top) / 2, (Z0 + Z1) / 2 + 0.08, 1.12, top - 0.16, Z1 - Z0 - 0.84);
  // Carbon arches: a lip that follows each wheel opening.
  for (const w of [FRONT, REAR]) for (let k = 0; k < 22; k++) {
    const at = (i: number, r: number, out: number): P3 => { const a = -0.12 + (i / 22) * (Math.PI + 0.24), z = w - Math.cos(a) * r, y = Math.max(0.13, R + Math.sin(a) * r); return [halfWidth(w - Math.cos(a) * ARCH) + out, y, z]; };
    trim.color(CARBON).center = [0, R, w];
    both(trim, at(k, ARCH - 0.012, 0.014), at(k + 1, ARCH - 0.012, 0.014), at(k + 1, ARCH + 0.045, 0.012), at(k, ARCH + 0.045, 0.012));
    both(trim, at(k, ARCH + 0.045, 0.012), at(k + 1, ARCH + 0.045, 0.012), at(k + 1, ARCH + 0.06, -0.05), at(k, ARCH + 0.06, -0.05));
    trim.center = [3, R, w];
    both(trim, at(k, ARCH - 0.012, 0.014), at(k + 1, ARCH - 0.012, 0.014), at(k + 1, ARCH, -0.12), at(k, ARCH, -0.12));
    trim.center = null;
  }
  // Splitter with fences and canards.
  const nw = halfWidth(Z0), mouth = Math.min(shoulder(Z0) - 0.07, 0.4), ys = floor(F + 0.1) - 0.03;
  trim.color(CARBON).hexa([[-nw - 0.06, ys, Z0 - 0.13], [nw + 0.06, ys, Z0 - 0.13], [0.97, ys, Z0 + 0.42], [-0.97, ys, Z0 + 0.42]], [[-nw - 0.05, ys + 0.03, Z0 - 0.11], [nw + 0.05, ys + 0.03, Z0 - 0.11], [0.96, ys + 0.035, Z0 + 0.42], [-0.96, ys + 0.035, Z0 + 0.42]]);
  trim.color(DARK).hexa([[-nw * 0.72, 0.17, Z0 - 0.012], [nw * 0.72, 0.17, Z0 - 0.012], [nw * 0.72, 0.17, Z0 + 0.1], [-nw * 0.72, 0.17, Z0 + 0.1]], [[-nw * 0.5, mouth, Z0 - 0.012], [nw * 0.5, mouth, Z0 - 0.012], [nw * 0.5, mouth, Z0 + 0.1], [-nw * 0.5, mouth, Z0 + 0.1]]);
  for (let k = 1; k < 4; k++) trim.color(0x24272f).box(0, 0.17 + (mouth - 0.17) * (k / 4), Z0 - 0.016, nw * (1.36 - k * 0.1), 0.01, 0.01);
  for (const [y, l] of [[0.3, 0.2], [0.42, 0.15]] as const) { const z = Z0 + 0.3, x = halfWidth(z) - 0.02; pair(trim.color(CARBON), [[x, y, z - l], [x + 0.08, y + 0.02, z - l * 0.2], [x + 0.09, y + 0.07, z + l * 0.6], [x, y + 0.06, z + l * 0.6]], [[x, y + 0.012, z - l], [x + 0.08, y + 0.032, z - l * 0.2], [x + 0.09, y + 0.082, z + l * 0.6], [x, y + 0.072, z + l * 0.6]]); }
  // Skirts that flare toward the rear wheel.
  const a = FRONT + ARCH + 0.05, b = REAR - ARCH - 0.05, wa = halfWidth(a), wb = halfWidth(b);
  pair(trim.color(CARBON), [[wa - 0.14, 0.1, a], [wa + 0.03, 0.1, a], [wb + 0.05, 0.1, b], [wb - 0.14, 0.1, b]], [[wa - 0.14, 0.15, a], [wa + 0.02, 0.135, a], [wb + 0.04, 0.17, b], [wb - 0.14, 0.17, b]]);
  pair(trim, [[wb + 0.01, 0.13, b - 0.3], [wb + 0.05, 0.13, b - 0.3], [wb + 0.05, 0.13, b], [wb + 0.01, 0.13, b]], [[wb + 0.01, 0.16, b - 0.3], [wb + 0.05, 0.16, b - 0.3], [wb + 0.05, 0.32, b], [wb + 0.01, 0.32, b]]);

  // Tail: mesh panel framed by the bodywork, lamps, plate.
  const lo = floor(Z1) + 0.05, hi = shoulder(Z1) - 0.035, w1 = halfWidth(Z1) - 0.06, zr = Z1 + 0.012;
  trim.color(DARK).hexa([[-w1 * 0.8, lo, Z1 - 0.04], [w1 * 0.8, lo, Z1 - 0.04], [w1 * 0.8, lo, zr], [-w1 * 0.8, lo, zr]], [[-w1 + 0.03, hi, Z1 - 0.04], [w1 - 0.03, hi, Z1 - 0.04], [w1 - 0.03, hi, zr], [-w1 + 0.03, hi, zr]]);
  for (let k = 1; k < 7; k++) { const y = lo + (hi - lo) * (k / 7) - 0.01; trim.color(0x1d2027).box(0, y, zr + 0.003, w1 * (1.58 + 0.03 * k), 0.012, 0.012); }
  // Painted bumper corners step out over the mesh.
  if (!B.hard) pair(body, [[w1 * 0.5, lo - 0.05, Z1 - 0.05], [w1 * 0.84, lo - 0.05, Z1 - 0.05], [w1 * 0.84, lo - 0.05, Z1 + 0.05], [w1 * 0.56, lo - 0.05, Z1 + 0.05]], [[w1 * 0.66, lo + 0.17, Z1 - 0.05], [w1 * 0.95, lo + 0.21, Z1 - 0.05], [w1 * 0.95, lo + 0.21, Z1 + 0.035], [w1 * 0.7, lo + 0.17, Z1 + 0.035]]);
  const ly = hi - 0.04;
  if (B.tail === 'claw') { // thin light line, ends hooked downward
    brake.box(0, ly, zr + 0.012, w1 * 1.86, 0.018, 0.02);
    for (const s of [-1, 1]) for (const [x, d] of [[0.035, 0.15], [0.13, 0.095]]) brake.hexa([[s * (w1 - x - 0.07), ly - d, zr], [s * (w1 - x - 0.045), ly - d, zr], [s * (w1 - x - 0.045), ly - d, zr + 0.02], [s * (w1 - x - 0.07), ly - d, zr + 0.02]], [[s * (w1 - x - 0.03), ly, zr], [s * (w1 - x), ly, zr], [s * (w1 - x), ly, zr + 0.02], [s * (w1 - x - 0.03), ly, zr + 0.02]]);
  } else if (B.tail === 'rings') {
    for (const s of [-1, 1]) for (const x of [0.36, 0.6]) { trim.color(0x4a4f5a); disc(trim, s * x, ly - 0.07, zr + 0.012, 0.1, 1, 0.09, 6); disc(brake, s * x, ly - 0.07, zr + 0.016, 0.086, 1, 0.06, 6); disc(brake, s * x, ly - 0.07, zr + 0.016, 0.024, 1, 0, 6); }
    brake.box(0, ly - 0.07, zr + 0.012, 0.5, 0.012, 0.014);
  } else if (B.tail === 'blades') {
    for (const s of [-1, 1]) { brake.box(s * (w1 - 0.045), (lo + hi) / 2 + 0.02, zr + 0.01, 0.022, hi - lo - 0.04, 0.02); for (let k = 0; k < 3; k++) brake.box(s * (w1 - 0.17 - k * 0.02), hi - 0.06 - k * 0.075, zr + 0.01, 0.17, 0.016, 0.02); }
  } else if (B.tail === 'bar') { // full-width line over a row of dashes
    brake.box(0, ly, zr + 0.012, w1 * 1.94, 0.03, 0.02);
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) brake.box(s * (w1 - 0.09 - k * 0.095), ly - 0.05, zr + 0.01, 0.062, 0.012, 0.02);
  } else if (B.tail === 'core') { // glowing hexagon around the jets, blades at the edges
    trim.color(0x4a4f5a); disc(trim, 0, 0.5, zr + 0.012, 0.31, 1, 0.27, 6); disc(brake, 0, 0.5, zr + 0.016, 0.275, 1, 0.245, 6);
    for (const s of [-1, 1]) { brake.box(s * (w1 - 0.05), (lo + hi) / 2 + 0.05, zr + 0.01, 0.024, (hi - lo) * 0.8, 0.02); brake.box(s * (w1 * 0.66), ly, zr + 0.01, w1 * 0.6, 0.018, 0.02); }
  } else if (B.tail === 'pixel') {
    trim.color(DARK).box(0, ly - 0.05, zr + 0.004, w1 * 1.9, 0.17, 0.02);
    for (let k = -10; k <= 10; k++) for (const v of [-1, 0, 1]) if (Math.abs(k) > 6 || v === 0 || (Math.abs(k) + v) % 3 === 0) brake.box((k * w1 * 0.9) / 10, ly - 0.05 + v * 0.044, zr + 0.016, 0.052, 0.024, 0.012);
  } else for (const s of [-1, 1]) { const x = w1 - 0.1; trim.color(DARK).box(s * x, 0.76, Z1 + 0.006, 0.24, 0.3, 0.03); for (const y of [0.88, 0.64]) brake.box(s * x, y, zr + 0.016, 0.18, 0.024, 0.02); brake.box(s * (x + 0.08), 0.76, zr + 0.016, 0.024, 0.24, 0.02).box(s * (x - 0.03), 0.76, zr + 0.016, 0.05, 0.05, 0.02); }
  const py = B.tail === 'brackets' ? 0.66 : (lo + hi) / 2 + (B.exhausts[0][1] > 0.4 ? 0.11 : -0.03);
  trim.color(0x0a0b0f).box(0, py, zr + 0.012, 0.4, 0.1, 0.012).color(0xd9d6cb).box(0, py, zr + 0.017, 0.37, 0.075, 0.01);
  // Venturi diffuser with tall fins and a rain light.
  const dz = Z1 - 0.52;
  trim.color(CARBON).hexa([[-0.78, 0.1, dz], [0.78, 0.1, dz], [0.74, 0.3, Z1 + 0.05], [-0.74, 0.3, Z1 + 0.05]], [[-0.8, 0.36, dz], [0.8, 0.36, dz], [0.8, 0.375, Z1 + 0.03], [-0.8, 0.375, Z1 + 0.03]]);
  for (let k = -3; k <= 3; k++) { const x = k * 0.215; trim.color(k % 2 ? 0x1a1d24 : CARBON).hexa([[x - 0.01, 0.085, dz + 0.12], [x + 0.01, 0.085, dz + 0.12], [x + 0.01, 0.13, Z1 + 0.12], [x - 0.01, 0.13, Z1 + 0.12]], [[x - 0.01, 0.32, dz + 0.12], [x + 0.01, 0.32, dz + 0.12], [x + 0.01, 0.33, Z1 + 0.05], [x - 0.01, 0.33, Z1 + 0.05]]); }
  brake.box(0, 0.24, Z1 + 0.1, 0.035, 0.09, 0.02);
  // Exhausts: bright lip, dark throat; the nitro flame starts here.
  const zx = Z1 + 0.09, flame = new GeoBuilder();
  for (const s of [-1, 1]) for (const [x, y, er] of B.exhausts) {
    const c = 18, at = (r: number, z: number, k: number): P3 => [s * x + Math.cos((k / c) * Math.PI * 2) * r, y + Math.sin((k / c) * Math.PI * 2) * r, z];
    for (let k = 0; k < c; k++) {
      trim.center = [s * x, y, zx - 0.1]; trim.color(0x8c8f98).quad(at(er, zx - 0.18, k), at(er, zx, k), at(er, zx, k + 1), at(er, zx - 0.18, k + 1)).color(0xd9dde4).quad(at(er, zx, k), at(er * 0.84, zx, k), at(er * 0.84, zx, k + 1), at(er, zx, k + 1));
      trim.color(0x050506).tri([s * x, y, zx - 0.03], at(er * 0.86, zx - 0.004, k), at(er * 0.86, zx - 0.004, k + 1));
      trim.center = null;
      // Two nested cones, unit length: white core, blue sheath fading to nothing.
      for (const [r, len, near0, mid] of [[er * 0.45, 0.55, 0xffffff, 0x9fe8ff], [er, 1, 0x3f9dff, 0x1a35c8]] as const) {
        flame.color(near0).quad(at(r, 0, k), at(r * 1.15, len * 0.3, k), at(r * 1.15, len * 0.3, k + 1), at(r, 0, k + 1));
        flame.color(mid).quad(at(r * 1.15, len * 0.3, k), at(r * 0.62, len * 0.7, k), at(r * 0.62, len * 0.7, k + 1), at(r * 1.15, len * 0.3, k + 1));
        flame.color(r === er ? 0x0a1050 : 0x2a50c0).tri(at(r * 0.62, len * 0.7, k), [s * x, y, len], at(r * 0.62, len * 0.7, k + 1));
      }
    }
  }

  // Cabin: glass, dark pillars and, on some cars, a painted roof.
  const za = B.roof[0][0], zb = B.roof[B.roof.length - 1][0], zs = Array.from({ length: 45 }, (_, i) => za + (i / 44) * (zb - za)), A = 14;
  for (let i = 0; i < zs.length - 1; i++) for (let k = 0; k < A; k++) {
    const m = (zs[i] + zs[i + 1]) / 2, kind = B.cover(m, ((k + 0.5) / A) * 90), g = kind === 'paint' ? body : glass;
    g.center = [0, 0.7, za + 1.05 + (m - za - 1.05) * 0.8];
    if (kind !== 'paint') glass.color(kind === 'dark' ? 0x0a0b0e : 0x121a22);
    const p = (z: number, j: number) => canopy(z, (j / A) * Math.PI / 2);
    both(g, p(zs[i], k), p(zs[i + 1], k), p(zs[i + 1], k + 1), p(zs[i], k + 1));
  }
  if (id === 'vaga') for (let k = 0; k < 6; k++) { const z = 0.72 + k * 0.17, y = roof(z), w = cabin(z) * 0.62; trim.color(0x181b22).hexa([[-w, y - 0.03, z - 0.07], [w, y - 0.03, z - 0.07], [w, y - 0.035, z + 0.06], [-w, y - 0.035, z + 0.06]], [[-w * 0.94, y + 0.012, z - 0.05], [w * 0.94, y + 0.012, z - 0.05], [w * 0.94, y + 0.03, z + 0.06], [-w * 0.94, y + 0.03, z + 0.06]]); }
  if (id === 'maresia') body.hexa([[-0.012, 0.76, 0.5], [0.012, 0.76, 0.5], [0.012, 0.72, 2.18], [-0.012, 0.72, 2.18]], [[-0.008, 0.98, 0.62], [0.008, 0.98, 0.62], [0.008, 0.98, 2.14], [-0.008, 0.98, 2.14]]);

  // Mirrors on slim stalks.
  pair(trim.color(CARBON), shift(B.mirror, [[0.68, 0.84, -0.42], [0.88, 0.9, -0.42], [0.88, 0.9, -0.39], [0.68, 0.84, -0.37]]), shift(B.mirror, [[0.68, 0.855, -0.42], [0.88, 0.915, -0.42], [0.88, 0.915, -0.39], [0.68, 0.855, -0.37]]));
  pair(body, shift(B.mirror, [[0.85, 0.89, -0.5], [1.02, 0.905, -0.4], [1.02, 0.905, -0.33], [0.85, 0.885, -0.33]]), shift(B.mirror, [[0.86, 0.965, -0.42], [1.0, 0.97, -0.37], [1.01, 0.975, -0.33], [0.86, 0.975, -0.33]]));
  // Lines of light along the folds: waist, bonnet, sills and around the arches.
  if (B.hard) {
    patch(lines, F + 0.5, Z1 - 0.06, () => 0.588, () => 0.602, 0.012, 46);
    patch(lines, F + 0.12, Math.min(B.roof[0][0] + 0.1, F + 1.1), (q) => 0.76 + q * 0.06, (q) => 0.772 + q * 0.06, 0.012, 14);
    patch(lines, FRONT + ARCH + 0.03, REAR - ARCH - 0.03, () => 0.05, () => 0.075, 0.012, 12);
    patch(lines, FRONT + ARCH + 0.1, REAR - ARCH - 0.08, (q) => 0.2 + q * 0.22, (q) => 0.212 + q * 0.225, 0.012, 10);
  }
  // Neon tubes under the sills and bumpers.
  const neon = new GeoBuilder().color(0xffffff);
  for (const s of [-1, 1]) neon.box(s * (halfWidth(0) - 0.06), 0.088, (a + b) / 2, 0.025, 0.02, b - a);
  neon.box(0, 0.088, Z0 + 0.12, 1.2, 0.02, 0.025);
  return { lines: lines.build(), body: smooth(body.build(), B.hard ? 0.16 : 0.5), trim: trim.build(), glass: smooth(glass.build(), B.hard ? 0.16 : 1.1), lights: lights.build(), brake: brake.build(), flame: flame.build(), neon: neon.build() };
});

/** Wings bolt onto any car; style 0 is the one each car comes with. */
const spoiler = cached((key: string) => {
  const [id, n] = key.split(':') as [CarId, string], B = BODIES[id], Z = B.z1, y0 = curve(...B.deck)(Z - 0.25);
  const style = n === '0' ? B.wing : (['', 'gt', 'double', 'lip'] as const)[Number(n)];
  const paint = new GeoBuilder().map(paintUV), trim = new GeoBuilder(), brake = new GeoBuilder().color(0xffffff), lines = new GeoBuilder().color(0xffffff);
  /** Aerofoil blade across the car, dropping toward the tips. */
  const blade = (half: number, y: number, z: number, chord: number, droop = 0) => {
    const foil: Array<[number, number]> = [[0, 0.02], [0.1, 0], [0.45, 0.005], [1, 0.075], [1, 0.095], [0.5, 0.045], [0.15, 0.045]];
    const S = 8, at = (k: number, [u, v]: [number, number]): P3 => { const q = -1 + (k / S) * 2; return [q * half, y + v * (chord / 0.34) - droop * q ** 4, z + u * chord]; };
    trim.color(CARBON);
    for (let k = 0; k < S; k++) { trim.center = [-half + ((k + 0.5) / S) * 2 * half, y + 0.03, z + chord * 0.45]; for (let i = 0; i < foil.length; i++) { const f = foil[i], g = foil[(i + 1) % foil.length]; trim.quad(at(k, f), at(k + 1, f), at(k + 1, g), at(k, g)); } }
    trim.center = null;
  };
  const plate = (x: number, y: number, z: number, h: number, l: number) => pair(paint, [[x, y, z], [x + 0.016, y, z], [x + 0.016, y + h * 0.15, z + l], [x, y + h * 0.15, z + l]], [[x, y + h, z + 0.05], [x + 0.016, y + h, z + 0.05], [x + 0.016, y + h * 1.12, z + l], [x, y + h * 1.12, z + l]]);
  const strut = (x: number, foot: number, top: number, z: number, lean: number) => pair(trim.color(CARBON), [[x, foot, z - 0.16], [x + 0.022, foot, z - 0.16], [x + 0.022, foot, z + 0.05], [x, foot, z + 0.05]], [[x, top, z + lean - 0.05], [x + 0.022, top, z + lean - 0.05], [x + 0.022, top, z + lean + 0.1], [x, top, z + lean + 0.1]]);
  if (style === 'swan') { blade(0.94, y0 + 0.24, Z - 0.3, 0.34, 0.05); strut(0.46, y0 - 0.04, y0 + 0.265, Z - 0.3, 0.12); plate(0.94, y0 + 0.1, Z - 0.32, 0.17, 0.42); }
  else if (style === 'gt') { blade(1.0, y0 + 0.42, Z - 0.26, 0.4); strut(0.42, y0 - 0.04, y0 + 0.45, Z - 0.34, 0.2); plate(1.0, y0 + 0.24, Z - 0.3, 0.27, 0.52); }
  else if (style === 'double') { blade(0.95, y0 + 0.2, Z - 0.3, 0.36); blade(0.95, y0 + 0.4, Z - 0.1, 0.24); strut(0.4, y0 - 0.04, y0 + 0.23, Z - 0.3, 0.12); plate(0.95, y0 + 0.08, Z - 0.34, 0.42, 0.52); }
  else if (style === 'endplate') { blade(0.97, 0.955, Z - 0.26, 0.4); plate(0.97, 0.66, Z - 0.36, 0.38, 0.54); strut(0.3, 0.68, 0.98, Z - 0.3, 0.14); }
  else if (style === 'fins') { // two canted fins, light along the trailing edge
    pair(paint, [[0.6, y0 - 0.05, Z - 1.0], [0.63, y0 - 0.05, Z - 1.0], [0.8, y0 - 0.03, Z - 0.02], [0.77, y0 - 0.03, Z - 0.02]], [[0.76, y0 + 0.34, Z - 0.2], [0.775, y0 + 0.34, Z - 0.2], [0.9, y0 + 0.36, Z + 0.16], [0.885, y0 + 0.36, Z + 0.16]]);
    pair(lines, [[0.775, y0 - 0.02, Z - 0.015], [0.795, y0 - 0.02, Z - 0.015], [0.795, y0 - 0.02, Z + 0.005], [0.775, y0 - 0.02, Z + 0.005]], [[0.885, y0 + 0.36, Z + 0.16], [0.9, y0 + 0.36, Z + 0.16], [0.9, y0 + 0.36, Z + 0.18], [0.885, y0 + 0.36, Z + 0.18]]);
    trim.color(CARBON).hexa([[-0.78, y0, Z - 0.14], [0.78, y0, Z - 0.14], [0.79, y0 - 0.01, Z + 0.04], [-0.79, y0 - 0.01, Z + 0.04]], [[-0.78, y0 + 0.02, Z - 0.14], [0.78, y0 + 0.02, Z - 0.14], [0.79, y0 + 0.06, Z + 0.07], [-0.79, y0 + 0.06, Z + 0.07]]);
  } else if (style === 'arc') { // bridge from fender to fender
    blade(1.0, y0 + 0.4, Z - 0.34, 0.34, 0.3); plate(1.0, y0 - 0.06, Z - 0.42, 0.2, 0.46);
    for (let k = 0; k < 8; k++) { const f = (j: number): P3 => { const q = -1 + (j / 8) * 2; return [q, y0 + 0.485 - 0.3 * q ** 4, Z + 0.005]; }, a = f(k), b = f(k + 1), up = (p: P3, y: number, z: number): P3 => [p[0], p[1] + y, p[2] + z]; lines.hexa([a, b, up(b, 0, 0.016), up(a, 0, 0.016)], [up(a, 0.016, 0), up(b, 0.016, 0), up(b, 0.016, 0.016), up(a, 0.016, 0.016)]); }
  } else if (style === 'edge') { // blade floating off the roof
    trim.color(CARBON).hexa([[-0.62, 1.2, 1.36], [0.62, 1.2, 1.36], [0.7, 1.21, 2.02], [-0.7, 1.21, 2.02]], [[-0.62, 1.225, 1.36], [0.62, 1.225, 1.36], [0.7, 1.25, 2.02], [-0.7, 1.25, 2.02]]);
    pair(paint, [[0.6, 1.0, 1.7], [0.62, 1.0, 1.7], [0.72, 1.0, 2.04], [0.7, 1.0, 2.04]], [[0.62, 1.22, 1.4], [0.64, 1.22, 1.4], [0.715, 1.25, 2.04], [0.695, 1.25, 2.04]]);
    lines.box(0, 1.232, 2.03, 1.36, 0.014, 0.014); brake.box(0, 1.215, 2.026, 0.5, 0.014, 0.012);
  } else if (style === 'roof') {
    paint.hexa([[-0.62, 1.255, 1.02], [0.62, 1.255, 1.02], [0.66, 1.285, 1.66], [-0.66, 1.285, 1.66]], [[-0.6, 1.295, 1.02], [0.6, 1.295, 1.02], [0.64, 1.325, 1.66], [-0.64, 1.325, 1.66]]);
    plate(0.65, 1.14, 1.3, 0.2, 0.4); trim.color(CARBON).box(0, 1.315, 1.69, 1.28, 0.05, 0.05); brake.box(0, 1.3, 1.72, 0.4, 0.016, 0.012);
  } else {
    const y = curve(...B.deck)(Z);
    trim.color(CARBON).hexa([[-0.74, y - 0.05, Z - 0.3], [0.74, y - 0.05, Z - 0.3], [0.76, y - 0.06, Z + 0.03], [-0.76, y - 0.06, Z + 0.03]], [[-0.7, y + 0.01, Z - 0.26], [0.7, y + 0.01, Z - 0.26], [0.74, y + 0.095, Z + 0.08], [-0.74, y + 0.095, Z + 0.08]]);
  }
  return { paint: paint.build(), trim: trim.build(), brake: brake.build(), lines: lines.build() };
});
/** Hoop of light on both faces of a wheel. */
const hoop = cached((_: 0) => {
  const g = new GeoBuilder().color(0xffffff), M = 40, at = (r: number, x: number, k: number): P3 => { const a = (k / M) * 6.28319; return [x, Math.cos(a) * r, Math.sin(a) * r]; };
  for (const s of [-1, 1]) { g.center = [0, 0, 0]; for (let k = 0; k < M; k++) if (k % 10 !== 9) g.quad(at(R * 0.735, s * 0.139, k), at(R * 0.785, s * 0.141, k), at(R * 0.785, s * 0.141, k + 1), at(R * 0.735, s * 0.139, k + 1)); }
  return g.build();
});

const tyreGeometry = cached((_: 0) => {
  const w = 0.142, prof: Array<[number, number]> = [[0.78, -0.92], [0.82, -1], [0.93, -0.98], [0.985, -0.84], [1, -0.6], [1, 0.6], [0.985, 0.84], [0.93, 0.98], [0.82, 1], [0.78, 0.92]];
  return new LatheGeometry(prof.map(([r, x]) => new Vector2(r * R, x * w)), 40).rotateZ(-Math.PI / 2);
});
const discGeometry = cached((_: 0) => {
  const g = new GeoBuilder(), M = 40, ring = (rad: number, x: number, a: number): P3 => [x, Math.cos(a) * rad, Math.sin(a) * rad];
  for (const s of [-1, 1]) for (let k = 0; k < M; k++) {
    const a = (k / M) * Math.PI * 2, b = ((k + 1) / M) * Math.PI * 2, q = (r0: number, x: number, r1: number) => g.quad(ring(r0, s * x, a), ring(r1, s * x, a), ring(r1, s * x, b), ring(r0, s * x, b));
    g.center = [0, 0, 0]; g.color(0x08090b); q(0, 0.008, R * 0.72); g.color(k % 4 ? 0x8d9097 : 0x5a5d64); q(R * 0.24, 0.034, R * 0.58);
  }
  return g.build();
});
/** Rims: 0 turbine, 1 five split stars, 2 fine spokes, 3 aero disc, 4 dark triads for the hoop of light. */
const rimGeometry = cached((style: number) => {
  const g = new GeoBuilder(), M = 48, r1 = R * 0.79, ring = (rad: number, x: number, a: number): P3 => [x, Math.cos(a) * rad, Math.sin(a) * rad];
  const face = style === 1 ? 0xd8b46a : style === 2 ? 0xe4e7ee : style === 3 ? 0x2a2d35 : 0x3a3e48, edge = style === 1 ? 0xf0d394 : 0xe4e7ee;
  for (const s of [-1, 1]) {
    for (let k = 0; k < M; k++) {
      const a = (k / M) * Math.PI * 2, b = ((k + 1) / M) * Math.PI * 2;
      g.center = [0, 0, 0]; g.color(edge).quad(ring(R * 0.735, s * 0.13, a), ring(r1, s * 0.137, a), ring(r1, s * 0.137, b), ring(R * 0.735, s * 0.13, b));
      g.center = [s * 0.4, 0, 0]; g.color(0x24272e).quad(ring(R * 0.735, s * 0.13, a), ring(R * 0.7, s * 0.01, a), ring(R * 0.7, s * 0.01, b), ring(R * 0.735, s * 0.13, b));
      if (style === 3) { g.center = [0, 0, 0]; g.color(k % 8 < 6 ? face : 0x08090b).quad(ring(R * 0.16, s * 0.1, a), ring(R * 0.7, s * 0.125, a), ring(R * 0.7, s * 0.125, b), ring(R * 0.16, s * 0.1, b)); }
    }
    const spoke = (a: number, h0: number, h1: number, sweep: number, col: number) => {
      const f = 0.05, q0 = ring(0.05, s * 0.1, a - h0), q1 = ring(0.05, s * 0.1, a + h0), m0 = ring(R * 0.42, s * 0.108, a + sweep * 0.45 - h1 * 1.15), m1 = ring(R * 0.42, s * 0.108, a + sweep * 0.45 + h1 * 1.15), e0 = ring(R * 0.74, s * 0.13, a + sweep - h1), e1 = ring(R * 0.74, s * 0.13, a + sweep + h1);
      const back = (p: P3): P3 => [p[0] - s * f, p[1], p[2]];
      g.center = [0, Math.cos(a) * R * 0.35, Math.sin(a) * R * 0.35]; g.color(col).quad(q0, q1, m1, m0).quad(m0, m1, e1, e0);
      g.color(0x1d2026); for (const [p, q, r] of [[q0, m0, e0], [q1, m1, e1]]) g.quad(p, q, back(q), back(p)).quad(q, r, back(r), back(q));
    };
    if (style === 4) for (let k = 0; k < 6; k++) spoke((Math.floor(k / 2) / 3) * Math.PI * 2 + (k % 2 ? 0.3 : -0.3), 0.42, 0.13, k % 2 ? 0.14 : -0.14, 0x20232b);
    if (style === 0) for (let k = 0; k < 9; k++) spoke((k / 9) * Math.PI * 2, 0.3, 0.085, 0.5 * s, k % 3 ? face : edge);
    if (style === 1) for (let k = 0; k < 10; k++) spoke((Math.floor(k / 2) / 5) * Math.PI * 2 + (k % 2 ? 0.16 : -0.16), 0.3, 0.05, 0, face);
    if (style === 2) for (let k = 0; k < 16; k++) spoke((k / 16) * Math.PI * 2, 0.15, 0.03, k % 2 ? 0.12 : -0.12, face);
    g.center = [0, 0, 0];
    for (let k = 0; k < 16; k++) g.color(0xc4081a).tri([s * 0.122, 0, 0], ring(0.034, s * 0.118, (k / 16) * 6.2832), ring(0.034, s * 0.118, ((k + 1) / 16) * 6.2832)).color(face).quad(ring(0.034, s * 0.117, (k / 16) * 6.2832), ring(0.06, s * 0.1, (k / 16) * 6.2832), ring(0.06, s * 0.1, ((k + 1) / 16) * 6.2832), ring(0.034, s * 0.117, ((k + 1) / 16) * 6.2832));
  }
  return g.build();
});

let shadowMap: CanvasTexture | null = null, glowMap: CanvasTexture | null = null, beamMap: CanvasTexture | null = null;
const beamTexture = () => canvasTexture(128, 256, (c) => {
  c.fillStyle = '#000'; c.fillRect(0, 0, 128, 256); c.globalCompositeOperation = 'lighter';
  for (const s of [-1, 1]) { const g = c.createLinearGradient(0, 256, 0, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.08, 'rgba(255,255,255,0.75)'); g.addColorStop(0.45, 'rgba(255,255,255,0.28)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.filter = 'blur(6px)'; c.fillStyle = g; c.beginPath(); c.moveTo(64 + s * 8, 256); c.lineTo(64 + s * 18, 256); c.lineTo(64 + s * 48, 12); c.lineTo(64 - s * 6, 12); c.fill(); }
});
const glowTexture = () => canvasTexture(128, 256, (c) => { c.fillStyle = '#000'; c.fillRect(0, 0, 128, 256); c.filter = 'blur(15px)'; c.fillStyle = '#fff'; c.fillRect(30, 34, 68, 188); c.filter = 'blur(9px)'; c.fillStyle = '#000'; c.fillRect(44, 58, 40, 140); });

export interface CarParts {
  chassis: Group; // everything that leaves the ground: body and wheels
  floor: Mesh[]; // shadow, neon glow and headlight pool, always on the road
  beams: Mesh;
  body: Group; // sprung mass
  wheels: Group[]; // steering pivots; child 0 spins
  brake: MeshBasicMaterial;
  flame: Mesh;
  shaded: MeshStandardMaterial[]; // reflections and light fade in tunnels
  hood: readonly [number, number]; // bonnet camera: y, z
  dispose(): void;
}

/** Fills `root` (which follows the road surface) with a car. Geometry is shared, materials are not. */
export function createCar(root: Group, id: CarId, livery: Livery, tune: Tune): CarParts {
  const g = shell(id), wing = spoiler(`${id}:${tune.wing}`), rims = rimGeometry(tune.rims), B = BODIES[id], map = paintTexture(livery, B, tune.look);
  const [metalness, roughness, clearcoat] = [[0.6, 0.32, 1], [0.35, 0.62, 0.12], [1, 0.12, 1]][tune.finish];
  const paint = new MeshPhysicalMaterial({ map, metalness, roughness, clearcoat, clearcoatRoughness: tune.finish === 1 ? 0.45 : 0.04 });
  const trim = new MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.25 });
  const glass = new MeshStandardMaterial({ vertexColors: true, roughness: 0.04, metalness: 0.55, envMapIntensity: 1.3 });
  const tyre = new MeshStandardMaterial({ color: 0x101115, roughness: 0.8 });
  const rim = new MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.9 });
  const brakes = new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.6 });
  const brake = new MeshBasicMaterial({ color: new Color(0.5, 0.01, 0.015) }), lamp = new MeshBasicMaterial({ color: new Color(3.4, 3.7, 4.2) });
  if (tune.finish !== 1) reflectLive(paint, 'clearcoatRadiance');
  reflectLive(glass, 'radiance');
  const body = new Group();
  body.add(new Mesh(g.body, paint), new Mesh(wing.paint, paint), new Mesh(g.trim, trim), new Mesh(wing.trim, trim), new Mesh(g.glass, glass), new Mesh(g.lights, lamp), new Mesh(g.brake, brake));
  if (wing.brake.attributes.position.count) body.add(new Mesh(wing.brake, brake));
  // Lines of light take the neon colour, or a cool white without neon.
  const glowing = new MeshBasicMaterial({ color: (NEON[tune.neon] ?? new Color(1.5, 1.8, 2.2)).clone().multiplyScalar(0.62) }), hoops = B.hard || tune.rims === 4;
  for (const q of [g.lines, wing.lines]) if (q.attributes.position.count) body.add(new Mesh(q, glowing));
  const chassis = new Group(), floor: Mesh[] = [];
  root.add(chassis); chassis.add(body);
  const wheels = ([[-TRACK, B.front], [TRACK, B.front], [-TRACK, B.rear], [TRACK, B.rear]] as const).map(([x, z]) => {
    const pivot = new Group(), spin = new Group();
    spin.add(new Mesh(tyreGeometry(0), tyre), new Mesh(rims, rim), new Mesh(discGeometry(0), brakes));
    if (hoops) spin.add(new Mesh(hoop(0), glowing));
    pivot.add(spin);
    pivot.position.set(x, R, z);
    chassis.add(pivot);
    return pivot;
  });
  root.traverse((o) => { if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  const fire = new MeshBasicMaterial({ vertexColors: true, color: new Color(5, 5, 5), blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const flame = new Mesh(g.flame, fire);
  flame.position.z = B.z1 + 0.07;
  flame.visible = false;
  body.add(flame);
  shadowMap ??= shadowTexture();
  const extra: MeshBasicMaterial[] = [], planes: PlaneGeometry[] = [];
  const floorPlane = (w: number, l: number, m: MeshBasicMaterial, y: number, z = 0) => {
    const p = new PlaneGeometry(w, l).rotateX(-Math.PI / 2), mesh = new Mesh(p, m);
    mesh.position.set(0, y, z); planes.push(p); extra.push(m); floor.push(mesh); root.add(mesh);
  };
  const L = B.z1 - B.z0;
  floorPlane(2.8, L * 1.2, new MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 0.05);
  const neon = NEON[tune.neon];
  if (neon) {
    glowMap ??= glowTexture();
    const tube = new MeshBasicMaterial({ color: neon.clone().multiplyScalar(2) });
    extra.push(tube); body.add(new Mesh(g.neon, tube));
    floorPlane(4.2, L * 1.45, new MeshBasicMaterial({ map: glowMap, color: neon.clone().multiplyScalar(0.55), blending: AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), 0.055, (B.z0 + B.z1) / 2);
  }
  // Headlights on wet asphalt, only after dark.
  beamMap ??= beamTexture();
  floorPlane(6.4, 15, new MeshBasicMaterial({ ...GLOW, map: beamMap, color: new Color(0.3, 0.34, 0.42), polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -60 }), 0.06, B.z0 - 7.2);
  const beams = floor[floor.length - 1];
  extra.push(glowing);
  const shaded = [paint, trim, glass, tyre, rim, brakes];
  return { chassis, floor, beams, body, wheels, brake, flame, shaded, hood: B.hood, dispose() { map.dispose(); for (const p of planes) p.dispose(); for (const m of [...shaded, ...extra, brake, lamp, fire]) m.dispose(); } };
}
