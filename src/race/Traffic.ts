import { TUNING } from '../config/tuning';
import { mod, rng } from '../core/math';
import type { TrackPath } from '../track/TrackPath';
import type { Vehicle } from '../vehicle/Vehicle';

const T = TUNING.traffic;
/** Half length and half width of each kind: pod, van, lorry. */
export const SIZES = [[2.1, 0.95], [2.7, 1.1], [4.6, 1.3]] as const;
const LANES = [-5.6, -1.9, 1.9, 5.6];

/** What the drivers look at when they plan a pass; racing cars and traffic both fit. */
export interface Obstacle { hit: { s: number; lat: number }; forward: number; wreck: number }

/** A civilian on the road. It keeps its lane and its speed, and is swept aside when hit. */
export class Civilian implements Obstacle {
  readonly hit = { s: 0, lat: 0 };
  forward = 0; wreck = 0;
  prevS = 0;
  // Flight after being hit, relative to the lane.
  side = 1; push = 0;
  readonly seen = new Int8Array(8); // per racing car: 1 ahead, -1 behind
  readonly touched = new Float32Array(8);
  constructor(readonly kind: number) {}
}

export interface TrafficEvents { onSweep?(car: number, v: Civilian): void; onNear?(car: number): void }

/** Slow vehicles sharing the circuit with the race. */
export class Traffic {
  readonly list: Civilian[] = [];
  private r = rng(1);
  constructor(private path: TrackPath, count: number) { for (let i = 0; i < count; i++) this.list.push(new Civilian([0, 1, 0, 2, 1][i % 5])); this.reset(); }

  /** Spread along the lap, leaving the start straight clear. */
  reset() {
    this.r = rng(4);
    const L = this.path.length, n = this.list.length;
    this.list.forEach((v, i) => this.put(v, 330 + ((L - 520) * i) / n + this.r() * 60));
  }
  private put(v: Civilian, s: number) {
    v.hit.s = v.prevS = mod(s, this.path.length); v.hit.lat = LANES[Math.floor(this.r() * 4)]; v.forward = T.speed[0] + this.r() * (T.speed[1] - T.speed[0]);
    v.wreck = 0; v.seen.fill(0); v.touched.fill(0);
  }

  step(dt: number, cars: readonly Vehicle[], events: TrafficEvents) {
    const L = this.path.length;
    for (const v of this.list) {
      v.prevS = v.hit.s;
      if (v.wreck > 0) {
        v.wreck -= dt; v.hit.s = mod(v.hit.s + v.forward * dt, L); v.forward *= 1 - 0.9 * dt;
        if (v.wreck <= 0) this.put(v, this.quiet(cars));
        continue;
      }
      v.hit.s = mod(v.hit.s + v.forward * dt, L);
      const [hl, hw] = SIZES[v.kind];
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (v.touched[i] > 0) v.touched[i] -= dt;
        const ds = mod(v.hit.s - c.hit.s + L / 2, L) - L / 2;
        if (ds > 30 || ds < -30) { v.seen[i] = 0; continue; }
        const dl = v.hit.lat - c.hit.lat, reach = hl + TUNING.vehicle.halfLength, wide = hw + TUNING.vehicle.halfWidth, closing = c.forward - v.forward;
        // Passing within a hand's breadth.
        const ahead = ds > 0 ? 1 : -1;
        if (v.seen[i] === 1 && ahead < 0 && closing > T.nearSpeed && Math.abs(dl) < wide + T.nearGap && v.touched[i] <= 0 && !c.airborne && c.wreck <= 0) events.onNear?.(i);
        v.seen[i] = ahead;
        if (Math.abs(ds) >= reach || Math.abs(dl) >= wide || c.wreck > 0 || c.y - c.hit.y > 1.9) continue;
        const deep = wide - Math.abs(dl), side = dl < 0 ? -1 : 1, nose = reach - Math.abs(ds);
        const h = c.hit.heading, rx = Math.cos(h), rz = Math.sin(h);
        if (nose > deep * 2.2 && closing < 30 && c.whirl <= 0) { // side by side: lean on each other
          c.x -= rx * side * deep; c.z -= rz * side * deep;
          const vl = c.vx * rx + c.vz * rz;
          if (vl * side > 0) { c.vx -= rx * vl * 1.2; c.vz -= rz * vl * 1.2; }
          if (v.touched[i] <= 0) c.hitAt(4, c.x + rx * side, c.z + rz * side);
          v.touched[i] = 1;
        } else if (ds < 0 && closing < 0) { continue; } // it ran into the back of a slower car: nothing to feel
        else {
          const keep = c.boosting || c.whirl > 0 ? T.keepNitro : closing > 12 ? T.keep : 0.9;
          c.vx *= keep; c.vz *= keep;
          c.hitAt(7 + closing * 0.15, c.x + Math.sin(h) * 2, c.z - Math.cos(h) * 2);
          v.wreck = T.wreck; v.side = Math.abs(dl) > 0.3 ? side : v.hit.lat > 0 ? 1 : -1; v.forward = Math.max(v.forward, c.forward * 0.85); v.push = 5 + Math.min(12, closing * 0.2);
          events.onSweep?.(i, v);
          break;
        }
      }
    }
  }

  /** A stretch of road nobody is about to see. */
  private quiet(cars: readonly Vehicle[]) {
    const L = this.path.length;
    let best = 0, room = -1;
    for (let k = 0; k < 12; k++) {
      const s = this.r() * L;
      let near = Infinity;
      for (const c of cars) { const d = mod(s - c.hit.s, L); near = Math.min(near, d, (L - d) * 2.5); }
      for (const o of this.list) near = Math.min(near, Math.abs(mod(o.hit.s - s + L / 2, L) - L / 2) * 1.6);
      if (near > room) { room = near; best = s; }
    }
    return best;
  }
}
