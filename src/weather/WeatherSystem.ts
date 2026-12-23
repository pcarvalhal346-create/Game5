import { clamp, damp, lerp, rng, smoothstep } from '../core/math';

/** Fictional weather: simple rules that belong to this game, not a forecast. */
export type StateId = 'limpo' | 'nublado' | 'chuvisco' | 'chuva' | 'trovoada' | 'nevoeiro' | 'supercelula';
export interface Conditions {
  wind: number; // m/s
  rain: number; // 0..1
  cover: number; // 0..1 of the sky
  thick: number; // 0..1, how deep and dark the layer is
  visibility: number; // metres
  temperature: number; // °C, on top of the daily curve
  pressure: number; // hPa
  lightning: number; // flashes per minute in the whole region
}
export const NAMES: Record<StateId, string> = { limpo: 'Céu limpo', nublado: 'Nublado', chuvisco: 'Chuva ligeira', chuva: 'Chuva intensa', trovoada: 'Trovoada', nevoeiro: 'Nevoeiro', supercelula: 'Supercélula próxima' };
export const STATES: Record<StateId, Conditions> = {
  limpo: { wind: 3, rain: 0, cover: 0.3, thick: 0.15, visibility: 16000, temperature: 25, pressure: 1021, lightning: 0 },
  nublado: { wind: 5, rain: 0, cover: 0.62, thick: 0.45, visibility: 11000, temperature: 21, pressure: 1013, lightning: 0 },
  chuvisco: { wind: 6, rain: 0.28, cover: 0.8, thick: 0.6, visibility: 5200, temperature: 17, pressure: 1008, lightning: 0 },
  chuva: { wind: 9, rain: 0.8, cover: 0.92, thick: 0.85, visibility: 2200, temperature: 15, pressure: 1002, lightning: 0.4 },
  trovoada: { wind: 13, rain: 0.62, cover: 0.94, thick: 1, visibility: 4600, temperature: 16, pressure: 996, lightning: 9 },
  nevoeiro: { wind: 1, rain: 0, cover: 0.75, thick: 0.35, visibility: 260, temperature: 11, pressure: 1018, lightning: 0 },
  supercelula: { wind: 9, rain: 0, cover: 0.42, thick: 0.4, visibility: 13000, temperature: 24, pressure: 1003, lightning: 7 },
};
/** What may follow each state when nobody is directing the weather. */
const NEXT: Record<StateId, StateId[]> = {
  limpo: ['nublado', 'nublado', 'nevoeiro'], nublado: ['limpo', 'chuvisco', 'supercelula'], chuvisco: ['nublado', 'chuva', 'chuva'], chuva: ['trovoada', 'chuvisco'],
  trovoada: ['chuva', 'chuvisco'], nevoeiro: ['limpo', 'nublado'], supercelula: ['trovoada', 'nublado'],
};
const KEYS = Object.keys(STATES.limpo) as (keyof Conditions)[];
export const HOUR = 110; // seconds of play per hour of the game's day
const REACH = 3600; // cells live and die inside this distance of the middle of the map

/** A storm that crosses the region. */
export interface Cell { x: number; z: number; vx: number; vz: number; radius: number; top: number; strength: number; target: number; life: number }

export class WeatherSystem {
  /** Hours, 0..24. */
  time = 17.5;
  day = 1;
  readonly now: Conditions = { ...STATES.limpo };
  state: StateId = 'limpo';
  /** Direction the wind blows toward, radians from east to south. */
  windDir = -0.5;
  /** How far the clouds have drifted, metres. */
  driftX = 0; driftZ = 0;
  readonly cells: Cell[] = [];
  /** Water on the ground, 0..1; dries slowly. */
  wet = 0;
  /** Seconds a transition takes to be mostly done. */
  pace = 40;
  auto = true;
  private left = 180;
  private r: () => number;

  constructor(seed = 7) { this.r = rng(seed); }

  set(state: StateId, instant = false) {
    this.state = state;
    this.left = 150 + this.r() * 170;
    if (instant) Object.assign(this.now, STATES[state]);
    if (state === 'supercelula' && !this.cells.length) this.spawn();
  }
  /** Adds a cell; without a place it comes in over the edge of the region. */
  spawn(at?: Partial<Cell>) {
    const a = this.windDir + Math.PI + (this.r() - 0.5), speed = 5 + this.r() * 3;
    const c: Cell = { x: Math.cos(a) * REACH * 0.85, z: Math.sin(a) * REACH * 0.85, vx: Math.cos(this.windDir) * speed, vz: Math.sin(this.windDir) * speed, radius: 1020 + this.r() * 180, top: 2350 + this.r() * 350, strength: 0, target: 1, life: 900, ...at };
    if (this.cells.length > 1) this.cells.shift();
    this.cells.push(c);
    return c;
  }

  step(dt: number) {
    this.time += dt / HOUR;
    if (this.time >= 24) { this.time -= 24; this.day++; }
    const want = STATES[this.state], k = 3 / this.pace;
    for (const key of KEYS) this.now[key] = damp(this.now[key], want[key], k, dt);
    if (this.auto && (this.left -= dt) <= 0) { const n = NEXT[this.state]; this.set(n[Math.floor(this.r() * n.length)]); }
    this.windDir += Math.sin(this.time * 2.1) * 0.0006 * dt;
    const drift = 4 + this.now.wind * 1.6;
    this.driftX += Math.cos(this.windDir) * drift * dt; this.driftZ += Math.sin(this.windDir) * drift * dt;
    for (let i = this.cells.length - 1; i >= 0; i--) {
      const c = this.cells[i];
      c.x += c.vx * dt; c.z += c.vz * dt; c.life -= dt;
      if (c.life < 60 || Math.hypot(c.x, c.z) > REACH) c.target = 0;
      c.strength = damp(c.strength, c.target, 0.045, dt);
      if (c.target === 0 && c.strength < 0.02) this.cells.splice(i, 1);
    }
    this.wet = clamp(this.wet + (this.now.rain > 0.05 ? this.now.rain * 0.03 : -0.006) * dt, 0, 1);
  }

  /** Rain under one cell: heavier on the side it moves toward. 0..1 */
  private under(c: Cell, x: number, z: number) {
    const speed = Math.hypot(c.vx, c.vz) || 1, dx = x - c.x - (c.vx / speed) * c.radius * 0.35, dz = z - c.z - (c.vz / speed) * c.radius * 0.35;
    return c.strength * smoothstep(1.05, 0.25, Math.hypot(dx, dz) / c.radius);
  }
  rainAt(x: number, z: number) { let v = this.now.rain; for (const c of this.cells) v = Math.max(v, this.under(c, x, z)); return v; }
  windAt(x: number, z: number) { let v = this.now.wind; for (const c of this.cells) v += c.strength * 14 * smoothstep(2.2, 0.5, Math.hypot(x - c.x, z - c.z) / c.radius); return v; }
  /** Metres one can see from here. */
  visibilityAt(x: number, z: number) { let v = this.now.visibility; for (const c of this.cells) v = lerp(v, 420, this.under(c, x, z)); return v; }
  temperature(x: number, z: number) { return this.now.temperature + Math.sin(((this.time - 9) / 24) * Math.PI * 2) * 5 - this.rainAt(x, z) * 4; }
  pressure(x: number, z: number) { let v = this.now.pressure; for (const c of this.cells) v -= c.strength * 13 * smoothstep(3.5, 0.3, Math.hypot(x - c.x, z - c.z) / c.radius); return v; }

  /** 0 safe … 1 at the edge of the danger zone … more inside it. */
  dangerAt(x: number, z: number) { let v = 0; for (const c of this.cells) v = Math.max(v, c.strength > 0.25 ? dangerRadius(c) / Math.max(1, Math.hypot(x - c.x, z - c.z)) : 0); return v; }
  nearest(x: number, z: number) { let best: Cell | null = null, d = Infinity; for (const c of this.cells) { const k = Math.hypot(x - c.x, z - c.z); if (k < d) { d = k; best = c; } } return best ? { cell: best, distance: d } : null; }
}
export const dangerRadius = (c: Cell) => c.radius * 1.35;
/** Beyond this the pictures no longer count as an observation. */
export const observeRadius = (c: Cell) => c.radius * 3.4;
