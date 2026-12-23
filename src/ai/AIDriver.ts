import { TUNING } from '../config/tuning';
import { clamp, damp, mod, wrapAngle } from '../core/math';
import type { TrackPath } from '../track/TrackPath';
import type { Obstacle } from '../race/Traffic';
import type { Vehicle } from '../vehicle/Vehicle';
import type { RacingLine } from './RacingLine';

const A = TUNING.ai;
const V = TUNING.vehicle;

/** Drives a normal Vehicle through its controls: pure pursuit on the racing line. */
export class AIDriver {
  private pass = 0; // lateral shift used to overtake
  private stuck = 0;
  /** Lateral position to lean toward for a moment (a rival attacking the player). */
  lunge: number | null = null;
  private readonly target = { x: 0, y: 0, z: 0 };
  /** Set when the car has been stopped too long; the race manager repositions it. */
  needsReset = false;

  constructor(readonly car: Vehicle, private path: TrackPath, private line: RacingLine, public skill: number) {}

  reset() { this.pass = 0; this.stuck = 0; this.needsReset = false; this.lunge = null; }

  /** Steering that follows the racing line, moved sideways by `shift` metres. */
  aim(shift: number) {
    const { car, path } = this, v = Math.max(0, car.forward);
    const li = (car.hit.index + Math.round((A.lookBase + v * A.lookSpeed) / path.ds)) % path.n, room = TUNING.track.halfWidth - 1.4;
    path.pointAt(li * path.ds, clamp(this.line.offset[li] + shift, -room, room), this.target);
    const dx = this.target.x - car.x, dz = this.target.z - car.z;
    const nose = car.drifting ? Math.atan2(car.vx, -car.vz) : car.heading;
    const angle = wrapAngle(Math.atan2(dx, -dz) - nose);
    const yaw = (2 * Math.max(v, 4) * Math.sin(angle)) / Math.max(4, Math.hypot(dx, dz));
    const maxYaw = Math.min(Math.max(v, 4) / V.minTurnRadius, (V.latGrip * 0.96) / Math.max(v, 1));
    return clamp(yaw / maxYaw, -1, 1);
  }

  /** @param pace speed multiplier from the race manager (light rubber-banding) */
  update(dt: number, cars: readonly Vehicle[], pace: number, traffic: readonly Obstacle[] = []) {
    const { car, path } = this;
    const L = path.length;
    const idx = car.hit.index;
    const v = Math.max(0, car.forward);

    // Overtaking: shift to the freer side of a slower car just ahead.
    let want = 0, slow = Infinity;
    const lineLat = this.line.offset[idx];
    for (const o of cars) {
      if (o === car || o.wreck > 0) continue;
      const gap = mod(o.hit.s - car.hit.s + L / 2, L) - L / 2;
      if (gap < -4.5 || gap > A.passDistance) continue;
      if (Math.abs(o.hit.lat - car.hit.lat) > 4.5 && gap > 5) continue;
      if (gap > 5 && o.forward > v + 1.5) continue;
      const room = TUNING.track.halfWidth - 1.8;
      const side = Math.abs(car.hit.lat - o.hit.lat) > 0.6 ? Math.sign(car.hit.lat - o.hit.lat) : o.hit.lat > 0 ? -1 : 1;
      let lat = o.hit.lat + side * A.passOffset;
      if (Math.abs(lat) > room) lat = o.hit.lat - side * A.passOffset;
      want = clamp(lat, -room, room) - lineLat;
      if (gap > 4 && gap < 9 && Math.abs(car.hit.lat - o.hit.lat) < 1.9) slow = o.forward + 1;
    }
    // Traffic is much slower, so it is seen from further away and by where the line will be.
    let nearest = Infinity;
    for (const o of traffic) {
      const gap = mod(o.hit.s - car.hit.s + L / 2, L) - L / 2, reach = 12 + Math.max(0, v - o.forward) * TUNING.traffic.brakeRange;
      if (o.wreck > 0 || gap < -6 || gap > reach || gap > nearest) continue;
      const there = this.line.offset[path.indexAt(o.hit.s)], room = TUNING.track.halfWidth - 1.6, plan = there + this.pass;
      nearest = gap;
      if (Math.abs(there - o.hit.lat) > 3.6 && Math.abs(plan - o.hit.lat) > 3.4) continue;
      const side = Math.abs(car.hit.lat - o.hit.lat) > 0.8 ? Math.sign(car.hit.lat - o.hit.lat) : o.hit.lat > 0 ? -1 : 1;
      let lat = o.hit.lat + side * 3.5;
      if (Math.abs(lat) > room) lat = o.hit.lat - side * 3.5;
      want = clamp(lat, -room, room) - there || 0.01;
      if (gap > 5 && gap < 16 && Math.abs(car.hit.lat - o.hit.lat) < 2) slow = Math.min(slow, o.forward + gap * 1.2);
    }
    if (this.lunge !== null && nearest > 40) want = this.lunge - lineLat;
    this.pass = damp(this.pass, want, want ? 2.6 : 1.1, dt);

    const c = car.controls;
    c.steer = this.aim(this.pass);
    c.handbrake = false;

    const ahead = (idx + Math.round((v * 0.18) / path.ds)) % path.n;
    const goal = Math.min(this.line.speed[ahead] * this.skill * pace, slow);
    const diff = goal - v;
    c.throttle = diff > 0 ? clamp(diff * 0.6 + 0.25, 0, 1) : 0;
    c.brake = diff < -1.2 ? clamp(-diff * 0.22, 0, 1) : 0;
    if (v < 1) c.brake = 0;
    // Nitro only where the road allows it: straight wheel and speed to find.
    c.nitro = v > 20 && Math.abs(c.steer) < 0.35 && diff > (car.boosting ? 1 : 5) && car.nitro > (car.boosting ? 0 : 0.6);

    this.stuck = v < 2 ? this.stuck + dt : 0;
    if (this.stuck > 2.5 || Math.abs(wrapAngle(car.heading - car.hit.heading)) > 2) { this.needsReset = true; this.stuck = 0; }
  }
}
