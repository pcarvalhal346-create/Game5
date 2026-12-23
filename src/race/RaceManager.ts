import { TUNING } from '../config/tuning';
import { clamp, mod } from '../core/math';
import type { TrackPath } from '../track/TrackPath';
import { collideCars, Vehicle } from '../vehicle/Vehicle';
import { AIDriver } from '../ai/AIDriver';
import { RacingLine } from '../ai/RacingLine';

const R = TUNING.race;
export type Level = keyof typeof TUNING.ai.levels;
export type RacePhase = 'attract' | 'countdown' | 'racing' | 'finished';
export const DRIVER_NAMES = ['TU', 'MARÉ', 'BRISA', 'FAÍSCA'] as const;

export interface Entrant {
  id: number;
  name: string;
  car: Vehicle;
  ai: AIDriver;
  human: boolean;
  lap: number; // completed laps
  checkpoint: number; // next checkpoint to cross
  progress: number; // metres raced, used for the ranking
  prevS: number;
  lapStart: number;
  lastLap: number;
  bestLap: number;
  finishTime: number; // 0 until finished
  place: number;
}

export interface RaceEvents {
  onCount?(n: number): void; // 3, 2, 1, 0 = GO
  onLap?(e: Entrant, lapTime: number, best: boolean): void;
  onCheckpoint?(e: Entrant): void;
  onFinish?(e: Entrant): void;
}

/** Owns the cars, the rules (grid, countdown, checkpoints, laps, ranking) and the fixed step. */
export class RaceManager {
  phase: RacePhase = 'attract';
  time = 0;
  countdown = 0;
  wrongWay = 0;
  readonly entrants: Entrant[] = [];
  readonly ranking: Entrant[] = [];
  readonly cars: Vehicle[] = [];
  readonly line: RacingLine;
  /** Lets the AI drive the human entrant too (demo and tests). */
  autopilot = false;
  level: Level = 'normal';
  events: RaceEvents = {};

  constructor(readonly path: TrackPath) {
    this.line = new RacingLine(path);
    for (let i = 0; i <= R.opponents; i++) {
      const car = new Vehicle(path);
      this.cars.push(car);
      const skill = i === 0 ? 0.95 : TUNING.ai.skills[i - 1];
      this.entrants.push({
        id: i, name: DRIVER_NAMES[i], car, ai: new AIDriver(car, path, this.line, skill), human: i === 0,
        lap: 0, checkpoint: 1, progress: 0, prevS: 0, lapStart: 0, lastLap: 0, bestLap: 0, finishTime: 0, place: i + 1,
      });
    }
    this.ranking.push(...this.entrants);
    this.grid();
  }
  get player() { return this.entrants[0]; }

  /** The player starts at the back; the start line is s = 0. */
  private grid() {
    const order = [1, 2, 3, 0];
    order.forEach((id, slot) => {
      const e = this.entrants[id];
      const s = -8 - slot * R.gridGap;
      e.car.place(s, slot % 2 ? 3 : -3);
      e.ai.reset();
      Object.assign(e, { lap: 0, checkpoint: 1, progress: s, prevS: e.car.hit.s, lapStart: 0, lastLap: 0, bestLap: 0, finishTime: 0, place: slot + 1 });
    });
    this.time = 0; this.wrongWay = 0;
    this.rank();
  }

  attract() { this.grid(); this.phase = 'attract'; }
  start() { this.grid(); this.phase = 'countdown'; this.countdown = R.countdown + 0.6; }

  /** Puts a car back on the road, facing the right way, where it left it. */
  respawn(car: Vehicle) {
    const s = car.hit.s;
    let lat = clamp(car.hit.lat, -4, 4);
    for (const o of this.cars) {
      const gap = Math.abs(mod(o.hit.s - s + this.path.length / 2, this.path.length) - this.path.length / 2);
      if (o !== car && gap < 6 && Math.abs(o.hit.lat - lat) < 2.6) lat = o.hit.lat > 0 ? o.hit.lat - 3.2 : o.hit.lat + 3.2;
    }
    car.place(s, lat);
  }

  step(dt: number) {
    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const now = Math.ceil(this.countdown);
      if (now !== before && now <= R.countdown) this.events.onCount?.(Math.max(0, now));
      for (const e of this.entrants) {
        const c = e.car.controls;
        // Engines rev on the grid; the wheels stay put.
        e.car.savePrevious();
        const revs = e.human ? c.throttle : 0.5 + 0.5 * Math.sin(this.countdown * 5 + e.id);
        e.car.rpm += (1000 + 5200 * revs - e.car.rpm) * Math.min(1, dt * 7);
        e.car.load = revs;
      }
      if (this.countdown <= 0) this.phase = 'racing';
      return;
    }
    if (this.phase !== 'attract') this.time += dt;

    const player = this.player;
    for (const e of this.entrants) {
      if (!e.human || this.autopilot || this.phase === 'attract' || e.finishTime > 0) {
        let pace = 1;
        if (!e.human && this.phase === 'racing') {
          const gap = clamp((e.progress - player.progress) / TUNING.ai.rubberRange, -1, 1);
          pace = gap > 0 ? 1 - gap * TUNING.ai.rubberAhead : 1 - gap * TUNING.ai.rubberBehind;
        }
        if (this.phase !== 'attract' && !e.human) pace *= TUNING.ai.levels[this.level];
        if (e.finishTime > 0) pace = 0.7;
        e.ai.update(dt, this.cars, pace);
        if (e.ai.needsReset) { e.ai.needsReset = false; this.respawn(e.car); }
      }
    }
    player.car.assist = this.autopilot || this.phase !== 'racing' ? 0 : 1;
    for (const car of this.cars) car.step(dt);
    for (let i = 0; i < this.cars.length; i++) for (let j = i + 1; j < this.cars.length; j++) collideCars(this.cars[i], this.cars[j]);
    if (this.phase === 'attract') return;
    for (const e of this.entrants) this.track(e);
    this.rank();

    const c = player.car;
    const back = c.vx * Math.sin(c.hit.heading) - c.vz * Math.cos(c.hit.heading) < -4;
    this.wrongWay = back ? this.wrongWay + dt : 0;
  }

  private track(e: Entrant) {
    const L = this.path.length;
    const s = e.car.hit.s;
    const delta = mod(s - e.prevS + L / 2, L) - L / 2;
    e.prevS = s;
    e.progress += delta;
    if (e.finishTime > 0) return;
    // Checkpoints must be crossed in order. Number `checkpoints` is the finish line.
    const at = e.lap * L + (e.checkpoint / R.checkpoints) * L;
    if (e.progress < at) return;
    if (e.checkpoint < R.checkpoints) {
      e.checkpoint++;
      this.events.onCheckpoint?.(e);
      return;
    }
    e.checkpoint = 1;
    e.lap++;
    const lapTime = this.time - e.lapStart;
    e.lapStart = this.time;
    e.lastLap = lapTime;
    const best = e.bestLap === 0 || lapTime < e.bestLap;
    if (best) e.bestLap = lapTime;
    this.events.onLap?.(e, lapTime, best);
    if (e.lap >= R.laps) {
      e.finishTime = this.time;
      if (e.human) this.phase = 'finished';
      this.events.onFinish?.(e);
    }
  }

  private rank() {
    this.ranking.sort((a, b) => (a.finishTime && b.finishTime ? a.finishTime - b.finishTime : a.finishTime ? -1 : b.finishTime ? 1 : b.progress - a.progress));
    for (let i = 0; i < this.ranking.length; i++) this.ranking[i].place = i + 1;
  }
}
