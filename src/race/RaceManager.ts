import { TUNING } from '../config/tuning';
import { clamp, mod } from '../core/math';
import type { TrackPath } from '../track/TrackPath';
import { collideCars, Vehicle } from '../vehicle/Vehicle';
import { AIDriver } from '../ai/AIDriver';
import { RacingLine } from '../ai/RacingLine';
import { makeBottles, type Bottle } from '../track/stunts';
import { Traffic, type Civilian } from './Traffic';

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
  onOvertake?(e: Entrant): void;
  onTakedown?(e: Entrant, victim: Entrant): void;
  onBottle?(e: Entrant): void;
  onSweep?(e: Entrant, v: Civilian, nitro: boolean): void; // knocked a civilian away
  onNear?(e: Entrant): void; // passed one within a hand's breadth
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
  /** The human has no throttle pedal: the car also slows by itself for tight bends. */
  cruise = false;
  /** Automatic steering: the car follows the road and the wheel only picks a lane. */
  guided = false;
  private lane = 0;
  readonly bottles: Bottle[];
  readonly traffic: Traffic;
  takedowns = 0; stunts = 0; nears = 0;
  private anger = 0; // counts to the next attack
  level: Level = 'normal';
  events: RaceEvents = {};
  private readonly ahead = new Int8Array((R.opponents + 1) ** 2); // last known sign of progress(i) - progress(j)
  private readonly passed = new Float32Array((R.opponents + 1) ** 2); // time before the pair can score again

  constructor(readonly path: TrackPath) {
    this.line = new RacingLine(path);
    this.bottles = makeBottles(path);
    this.traffic = new Traffic(path, path.def.traffic);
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
      e.car.nitro = TUNING.nitro.start; e.car.controls.nitro = false;
      Object.assign(e, { lap: 0, checkpoint: 1, progress: s, prevS: e.car.hit.s, lapStart: 0, lastLap: 0, bestLap: 0, finishTime: 0, place: slot + 1 });
    });
    this.ahead.fill(0); this.passed.fill(0);
    this.time = 0; this.wrongWay = 0; this.lane = 0; this.takedowns = this.stunts = this.nears = 0; this.anger = 0;
    this.traffic.reset();
    for (const b of this.bottles) b.wait = 0;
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
        e.ai.update(dt, this.cars, pace, this.traffic.list);
        if (e.ai.needsReset) { e.ai.needsReset = false; this.respawn(e.car); }
      }
    }
    this.duels(dt);
    this.attack(dt);
    player.car.assist = this.autopilot || this.phase !== 'racing' ? 0 : 1;
    const c0 = player.car, v0 = c0.speed;
    c0.ease = 0;
    c0.wheel = this.guided && c0.assist ? this.steerFor(dt) : null;
    if ((this.cruise || this.guided) && c0.assist && !c0.airborne && c0.assist && !c0.drifting && !c0.controls.handbrake) {
      const safe = this.line.speed[this.path.indexAt(c0.hit.s + v0 * 0.25)] * TUNING.vehicle.easeMargin;
      c0.ease = clamp((v0 - safe) / 8, 0, 1);
    }
    for (const car of this.cars) {
      const out = car.wreck > 0;
      car.step(dt);
      if (out && car.wreck <= 0) this.rejoin(car);
    }
    for (let i = 0; i < this.cars.length; i++) for (let j = i + 1; j < this.cars.length; j++) { const hit = collideCars(this.cars[i], this.cars[j]); if (i === 0 && hit >= 0 && this.phase === 'racing') this.takedown(this.entrants[j], hit); }
    this.pickUp(dt);
    this.traffic.step(dt, this.cars, this.road);
    if (this.phase === 'attract') return;
    for (const e of this.entrants) this.track(e);
    this.rank();

    const c = player.car;
    const back = c.vx * Math.sin(c.hit.heading) - c.vz * Math.cos(c.hit.heading) < -4;
    this.wrongWay = back ? this.wrongWay + dt : 0;
  }

  private readonly road = {
    onSweep: (i: number, v: Civilian) => {
      const e = this.entrants[i], c = e.car, strong = c.boosting || c.whirl > 0;
      if (strong) c.charge(TUNING.traffic.sweep);
      if (this.phase === 'racing') this.events.onSweep?.(e, v, strong);
    },
    onNear: (i: number) => {
      const e = this.entrants[i];
      e.car.charge(TUNING.traffic.near);
      if (e.human && this.phase === 'racing') { this.nears++; this.events.onNear?.(e); }
    },
  };

  /** Every few seconds a rival running alongside swerves at the player. */
  private attack(dt: number) {
    const A = TUNING.ai, force = A.attack[this.level], p = this.player.car, L = this.path.length;
    for (let i = 1; i < this.entrants.length; i++) this.entrants[i].ai.lunge = null;
    if (!force || this.phase !== 'racing' || p.wreck > 0 || p.shield > 0) return;
    let foe: Entrant | null = null;
    for (let i = 1; i < this.entrants.length; i++) {
      const c = this.cars[i], gap = mod(c.hit.s - p.hit.s + L / 2, L) - L / 2;
      if (Math.abs(gap) < 4.5 && Math.abs(c.hit.lat - p.hit.lat) < 5 && c.wreck <= 0) foe = this.entrants[i];
    }
    if (!foe) { this.anger = Math.min(this.anger, A.attackEvery - 1); return; }
    this.anger += dt * (0.5 + force);
    if (this.anger < A.attackEvery) return;
    foe.ai.lunge = foe.car.hit.lat + (p.hit.lat - foe.car.hit.lat) * (0.5 + 0.5 * force);
    if (this.anger > A.attackEvery + A.attackTime) this.anger = 0;
  }

  private steerFor(dt: number) {
    const e = this.player, car = e.car, c = car.controls;
    this.lane = clamp(this.lane + c.steer * TUNING.stunt.lane * dt, -12, 12);
    const line = this.line.offset[car.hit.index], room = TUNING.track.halfWidth - 1.6;
    this.lane = clamp(this.lane, -room - line, room - line); // full lock always reaches the edge
    if (!c.steer) this.lane *= 1 - 0.18 * dt;
    if (c.handbrake && !car.drifting) { const k = this.path.curvatureAt(car.hit.s + 12 + car.speed * 0.3); if (Math.abs(k) > 0.004) return Math.sign(k); }
    return e.ai.aim(this.lane);
  }

  /** Contact with a rival wrecks them if the player hits hard enough for what they are doing. */
  private takedown(victim: Entrant, hit: number) {
    const a = this.player.car, b = victim.car, T = TUNING.stunt;
    if (b.shield > 0 || victim.finishTime) return;
    if (!(a.whirl > 0 || (a.boosting && a.stage === 2) || hit > (a.boosting ? T.swipe : T.ram))) return;
    // Being rammed from behind is not the player's takedown.
    const ahead = (b.x - a.x) * Math.sin(a.heading) - (b.z - a.z) * Math.cos(a.heading);
    if (ahead < -2.4 && a.whirl <= 0) return;
    const side = (b.x - a.x) * Math.cos(a.heading) + (b.z - a.z) * Math.sin(a.heading) < 0 ? -1 : 1;
    b.crash(side);
    a.charge(TUNING.nitro.takedown);
    this.takedowns++;
    this.events.onTakedown?.(this.player, victim);
  }
  private rejoin(car: Vehicle) {
    this.respawn(car);
    car.shield = TUNING.stunt.shield;
    car.vx = Math.sin(car.heading) * 24; car.vz = -Math.cos(car.heading) * 24;
  }

  private pickUp(dt: number) {
    for (const b of this.bottles) {
      if (b.wait > 0) { b.wait -= dt; continue; }
      for (const e of this.entrants) {
        const c = e.car, dx = c.x - b.x, dz = c.z - b.z;
        if (dx * dx + dz * dz > 4.4 || Math.abs(c.y + 0.7 - b.y) > 1.9 || c.wreck > 0) continue;
        b.wait = 7; c.charge(TUNING.nitro.bottle);
        this.events.onBottle?.(e);
        break;
      }
    }
  }

  /** Slipstream and overtakes, the two ways of earning nitro from other cars. */
  private duels(dt: number) {
    const n = this.entrants.length, T = TUNING.nitro, L = this.path.length;
    for (let i = 0; i < n; i++) {
      const e = this.entrants[i], a = e.car;
      let wake = 0;
      for (let j = 0; j < n; j++) {
        if (i === j || this.cars[j].wreck > 0) continue;
        const o = this.entrants[j], b = o.car, k = i * n + j;
        const gap = mod(b.hit.s - a.hit.s + L / 2, L) - L / 2;
        if (gap > 4 && gap < T.draftRange && a.forward > 25 && b.forward > 20 && Math.abs(b.hit.lat - a.hit.lat) < T.draftWidth) wake = 1;
        if (this.passed[k] > 0) this.passed[k] -= dt;
        const sign = Math.sign(e.progress - o.progress);
        if (sign > 0 && this.ahead[k] < 0 && Math.abs(gap) < 15 && this.passed[k] <= 0 && this.phase === 'racing' && !e.finishTime) {
          this.passed[k] = this.passed[j * n + i] = 5; // swapping places back and forth earns nothing
          a.charge(T.overtake);
          this.events.onOvertake?.(e);
        }
        if (sign) this.ahead[k] = sign;
      }
      a.wake += (wake - a.wake) * Math.min(1, dt * 4);
    }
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
