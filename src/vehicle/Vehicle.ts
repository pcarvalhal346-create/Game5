import { TUNING } from '../config/tuning';
import { approach, clamp, damp, lerp, wrapAngle } from '../core/math';
import { liftByRamp, type Ramp } from '../track/stunts';
import { newHit, type TrackPath } from '../track/TrackPath';

const V = TUNING.vehicle;
const C = TUNING.collision;
const N = TUNING.nitro;
const S = TUNING.stunt;

export interface Controls {
  throttle: number; // 0..1
  brake: number; // 0..1 (reverse when stopped)
  steer: number; // -1 left .. 1 right
  handbrake: boolean;
  nitro: boolean;
}

/**
 * Arcade car physics, free on the ground plane (no rails).
 *
 * Grip:  sideways velocity is bled off up to a lateral acceleration limit, so
 *        asking for too much understeers instead of snapping.
 * Drift: a slip angle is held by a spring whose target depends on steering and
 *        throttle. Turning in deepens the slide, counter-steering closes it,
 *        and the assist handles the rest.
 *
 * Heading h: forward = (sin h, -cos h) on (x, z), right = (cos h, sin h).
 */
export class Vehicle {
  readonly controls: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
  x = 0; y = 0; z = 0;
  heading = 0;
  vx = 0; vz = 0; vy = 0;
  yawRate = 0;
  steer = 0; // smoothed
  forward = 0; // signed forward speed
  slip = 0; // body angle relative to travel, + = nose to the right
  grip = 1; // 0 sliding .. 1 hooked up
  driftDir = 0; // -1 / 0 / 1
  driftTime = 0;
  airborne = false;
  gear = 1; // -1 reverse, 0 neutral, 1..6
  rpm = 1000;
  load = 0;
  shiftTimer = 0;
  accelLong = 0; accelLat = 0; // filtered, for weight transfer
  powerScale = 1;
  topScale = 1;
  gripScale = 1;
  nitroGain = 1;
  nitro = 0; // tank, 0..1
  boosting = false;
  stage = 0; // 0 normal burn, 1 perfect, 2 shockwave
  zoneFrom = 0; zoneTo = 0; // tank levels where a second tap is perfect; both 0 when there is no chance
  private burning = 0; private fullStart = false; private pressed = false;
  // Stunts. The body turns for show only: heading and grip follow the normal rules.
  trick: 'none' | 'roll' | 'spin' | 'flat' = 'none';
  trickSide = 1; trickTime = 0; trickLength = 1;
  airTime = 0;
  whirl = 0; private whirlRest = 0; private handTap = 9; private handPrev = false; // 360 on the ground
  wreck = 0; shield = 0; // seconds
  private ramp: Ramp | null = null;
  /** Set by automatic steering; null when the driver holds the wheel. */
  wheel: number | null = null;
  boost = 0; // smoothed, for the push and the visuals
  wake = 0; // 0..1, how deep in another car's slipstream (set by the race)
  ease = 0; // 0..1, automatic lift and light braking before tight bends (phones)
  assist = 0; // 1 for people: hands off the wheel, the car settles along the road
  // One-shot events, cleared by the consumer.
  impact = 0; impactX = 0; impactZ = 0;
  shifted = false;
  ignited = false;
  staged = false; // reached a better burn
  landed = 0; // seconds in the air
  whirled = false;
  readonly hit = newHit();
  // Previous state for render interpolation.
  px = 0; py = 0; pz = 0; pHeading = 0;
  private lastTravel = 0;

  constructor(readonly path: TrackPath) {}

  get speed() { return Math.hypot(this.vx, this.vz); }
  get kmh() { return this.speed * 3.6; }
  fit(c: { power: number; top: number; grip: number; nitro: number }) { this.powerScale = c.power; this.topScale = c.top; this.gripScale = c.grip; this.nitroGain = c.nitro; }
  charge(amount: number) { this.nitro = Math.min(1, this.nitro + amount * this.nitroGain); }
  get drifting() { return this.driftDir !== 0; }

  place(s: number, lat: number) {
    this.path.pointAt(s, lat, this);
    this.heading = this.path.headingAt(s);
    this.vx = this.vz = this.vy = this.yawRate = this.steer = this.forward = this.slip = 0;
    this.accelLat = this.accelLong = 0;
    this.grip = 1; this.driftDir = 0; this.driftTime = 0; this.gear = 1; this.rpm = 1000; this.shiftTimer = 0; this.impact = 0; this.shifted = this.ignited = false; this.boosting = this.staged = this.whirled = this.pressed = this.handPrev = false; this.stage = this.zoneFrom = this.zoneTo = this.airTime = this.landed = this.whirl = this.whirlRest = this.wreck = this.shield = 0; this.trick = 'none'; this.ramp = null; this.wheel = null; this.boost = this.wake = this.ease = 0; this.airborne = false;
    this.path.query(this.x, this.z, -1, this.hit);
    this.y = this.hit.y;
    this.savePrevious();
  }

  savePrevious() { this.px = this.x; this.py = this.y; this.pz = this.z; this.pHeading = this.heading; }

  step(dt: number) {
    this.savePrevious();
    const c = this.controls;
    if (this.shield > 0) this.shield -= dt;
    if (this.wreck > 0) { this.wreck = Math.max(0, this.wreck - dt); c.throttle = c.brake = c.steer = 0; c.handbrake = c.nitro = false; }
    const steer = this.wheel ?? c.steer;
    const surf = TUNING.surface[this.hit.surface];
    const rate = Math.abs(steer) > Math.abs(this.steer) && steer * this.steer >= 0 ? V.steerIn : V.steerOut;
    this.steer = damp(this.steer, steer, rate * lerp(1, V.steerCalm, clamp(this.speed / 62, 0, 1)), dt);

    let fx = Math.sin(this.heading), fz = -Math.cos(this.heading);
    let vf = this.vx * fx + this.vz * fz;
    let vl = this.vx * -fz + this.vz * fx;
    const speed = Math.hypot(vf, vl);
    const av = Math.abs(vf);

    // ── Longitudinal ──
    const lit = this.ignition(dt, vf), burn = N.stages[this.stage];
    this.whirling(dt, vf);
    this.boost = damp(this.boost, lit ? 1 : 0, lit ? 9 : 5, dt);
    if (lit) this.nitro = Math.max(0, this.nitro - burn.burn * dt);
    else if (vf > 10) this.charge(dt * (N.trickle + N.draft * this.wake + (this.driftDir ? N.drift * clamp(Math.abs(this.slip) / 0.35, 0, 1.2) : 0) + (this.airborne ? N.air : 0)));

    const reversing = c.brake > 0.1 && vf < 0.8 && c.throttle < 0.1;
    let engine = 0;
    this.updateGearbox(dt, vf, reversing);
    const gas = c.throttle * (1 - Math.min(1, this.ease * 2)), stop = Math.max(c.brake, reversing ? 0 : this.ease * V.easeBrake);
    if (gas > 0 && this.shiftTimer <= 0) engine = gas * Math.min(V.maxAccel, (V.power * lerp(1, this.topScale ** 2, clamp(av / 60, 0, 1))) / Math.max(av, 1)) * this.powerScale * (vf < -0.5 ? 1.6 : 1);
    let a = engine * lerp(surf.grip, 1, 0.35);
    if (!reversing && vf > 0) a += burn.push * this.boost * clamp((burn.top * this.topScale - vf) / 14, 0, 1) * surf.grip;
    if (reversing) a = vf > -V.reverseMax ? -V.reverseAccel * c.brake : 0;
    let resist = V.rolling + (V.airDrag / (this.topScale * this.topScale)) * vf * vf * lerp(1, N.draftDrag, this.wake) + surf.drag * clamp(av / 14, 0, 1) * (0.4 + av / 45);
    if (c.throttle < 0.05 && !reversing) resist += V.engineBrake * clamp(av / 8, 0, 1);
    if (stop > 0 && !reversing) resist += V.brake * stop * surf.grip;
    if (c.handbrake) resist += V.handbrake * (this.driftDir ? 0.45 : 1);
    if (this.wreck > 0) resist += 13;
    if (this.airborne) { a *= this.boosting ? 0.5 : 0; resist = 0; }
    const before = vf;
    vf += a * dt;
    vf = approach(vf, 0, Math.min(Math.abs(vf), resist * dt));

    // ── Drift state ──
    const slip = speed > 3 ? Math.atan2(-vl, Math.max(0.01, Math.abs(vf))) : 0;
    this.slip = slip;
    if (!this.driftDir) {
      const kick = c.handbrake && Math.abs(steer) > 0.25 && this.whirl <= 0;
      if (kick && vf > V.driftMinSpeed && !this.airborne) {
        this.driftDir = Math.sign(steer) || 1;
        this.driftTime = 0;
      }
    } else {
      this.driftTime += dt;
      const inDir = slip * this.driftDir;
      if ((this.driftTime > 0.35 && inDir < V.driftExit) || vf < 9) this.driftDir = 0;
    }
    this.grip = this.driftDir ? approach(this.grip, 0, 7 * dt) : approach(this.grip, 1, V.gripRecovery * dt);

    // ── Lateral + yaw ──
    const travelH = speed > 2 ? Math.atan2(this.vx, -this.vz) : this.heading;
    const travelRate = speed > 2 ? wrapAngle(travelH - this.lastTravel) / dt : 0;
    this.lastTravel = travelH;
    let latAccel = 0;
    if (!this.airborne) {
      const maxLat = V.latGrip * this.gripScale * surf.grip * lerp(0.62, 1, this.grip);
      if (this.driftDir) {
        // Turn the velocity vector toward the nose; scrub a little speed.
        const push = clamp(Math.abs(slip) / 0.34, 0, 1.2) * V.driftLat * this.gripScale * surf.grip * Math.sign(slip);
        vl += push * Math.cos(slip) * dt;
        vf += push * Math.sin(slip) * dt;
        vf = approach(vf, 0, V.driftScrub * Math.abs(slip) * dt);
        latAccel = push;
        const steerIn = this.steer * this.driftDir;
        const target = this.driftDir * Math.max(-0.12, V.driftBase + V.driftSteer * steerIn * (steerIn < 0 ? 1.55 : 1) - V.driftLift * (1 - c.throttle) * (c.handbrake ? 0 : 1));
        const wanted = clamp(travelRate, -1.4, 1.4) + (target - slip) * V.driftSpring;
        this.yawRate = damp(this.yawRate, clamp(wanted, -2.6, 2.6), V.driftYawResponse, dt);
      } else {
        const kill = clamp(-vl * V.slipKill * lerp(0.45, 1, this.grip), -maxLat, maxLat);
        vl += kill * dt;
        latAccel = kill;
        const turnIn = 1 + V.brakeTurnIn * c.brake - V.throttlePush * c.throttle;
        const maxYaw = Math.min(av / V.minTurnRadius, (maxLat * 0.96 * turnIn) / Math.max(av, 1));
        // Self-aligning term keeps a sliding car from spinning on.
        const wanted = this.steer * maxYaw * Math.sign(vf || 1) - slip * (1 - this.grip) * 3 * Math.sign(vf || 1);
        const limit = maxYaw * 1.05;
        this.yawRate = damp(this.yawRate, clamp(wanted + this.help(vf, steer), -limit, limit), V.yawResponse, dt);
      }
    } else {
      // In the air the flight path bends gently with the road, so a jump always lands on it.
      const turn = this.path.curvatureAt(this.hit.s) * vf + wrapAngle(this.hit.heading - this.heading) * 0.8 + this.steer * 0.12;
      this.yawRate = damp(this.yawRate, turn, 6, dt);
      vl += this.yawRate * vf * dt - vl * 3 * dt; // velocity turns with the nose
    }
    this.heading = wrapAngle(this.heading + this.yawRate * dt);
    // Rebuild world velocity from the axes used above.
    this.vx = fx * vf - fz * vl;
    this.vz = fz * vf + fx * vl;

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.path.query(this.x, this.z, this.hit.index, this.hit);
    this.collideWalls();
    const was = this.ramp;
    this.ramp = this.wreck > 0 ? null : liftByRamp(this.path.def.ramps, this.hit);

    // ── Vertical: follow the ground, leave it over sharp crests ──
    const ground = this.hit.y;
    this.vy -= V.gravity * dt;
    this.y += this.vy * dt;
    if (this.y <= ground + (this.airborne ? 0 : V.snap)) {
      if (this.airborne) { if (this.vy < -4) this.impact = Math.max(this.impact, 1.5); if (this.airTime > 0.45) this.landed = this.airTime; this.trick = 'none'; }
      this.y = ground;
      this.vy = clamp((ground - this.py) / dt, -30, S.lift); // clamped: driving into the side of a ramp hops, it does not launch
      this.airborne = false; this.airTime = 0;
    } else {
      if (!this.airborne && was && !this.ramp) this.takeOff(was, ground, c.handbrake);
      this.airborne = true; this.airTime += dt; this.trickTime += dt;
    }

    fx = Math.sin(this.heading); fz = -Math.cos(this.heading);
    this.forward = this.vx * fx + this.vz * fz;
    this.accelLong = damp(this.accelLong, (vf - before) / dt, 10, dt);
    this.accelLat = damp(this.accelLat, latAccel, 10, dt);
    this.load = damp(this.load, this.shiftTimer > 0 ? 0 : reversing ? c.brake * 0.6 : c.throttle, 12, dt);
  }

  /** Reads nitro taps: burn, perfect, shockwave. Braking or an empty tank puts it out. */
  private ignition(dt: number, vf: number) {
    const tap = this.controls.nitro && !this.pressed;
    this.pressed = this.controls.nitro;
    if (this.boosting) {
      this.burning += dt;
      if (tap && this.fullStart && this.burning < N.quick) { this.stage = 2; this.staged = true; this.zoneFrom = this.zoneTo = 0; this.fullStart = false; }
      else if (tap && this.zoneTo) {
        if (this.nitro >= this.zoneFrom - 0.02 && this.nitro <= this.zoneTo + 0.02) { this.stage = 1; this.staged = true; }
        this.zoneFrom = this.zoneTo = 0; // one chance per burn
      } else if (this.nitro < this.zoneFrom - 0.02) this.zoneFrom = this.zoneTo = 0;
      this.boosting = this.nitro > 0 && this.controls.brake < 0.1 && vf > -1 && this.wreck <= 0;
      if (!this.boosting) this.zoneFrom = this.zoneTo = 0;
    } else if (tap && this.nitro > N.min && this.controls.brake < 0.1 && vf > -1) {
      this.boosting = this.ignited = true; this.stage = 0; this.burning = 0;
      this.fullStart = this.nitro >= N.full;
      this.zoneFrom = this.nitro * N.zone[0]; this.zoneTo = this.nitro * N.zone[1];
    }
    return this.boosting;
  }

  /** Two quick taps on DRIFT spin the car once around; it knocks rivals away meanwhile. */
  private whirling(dt: number, vf: number) {
    const tap = this.controls.handbrake && !this.handPrev;
    this.handPrev = this.controls.handbrake;
    this.handTap += dt;
    if (this.whirl > 0) this.whirl = Math.max(0, this.whirl - dt);
    if (this.whirlRest > 0) this.whirlRest -= dt;
    if (!tap) return;
    if (this.handTap < S.tapGap && this.whirlRest <= 0 && vf > 18 && !this.airborne) {
      this.whirl = S.whirl; this.whirlRest = S.whirlRest; this.whirled = true; this.driftDir = 0;
      this.trickSide = Math.sign(this.steer) || 1;
      this.charge(N.whirl);
    }
    this.handTap = 0;
  }

  /** Chooses the stunt and times it to end just before the wheels touch down. */
  private takeOff(r: Ramp, ground: number, hand: boolean) {
    const drop = Math.max(0, this.y - ground), flight = (this.vy + Math.sqrt(this.vy * this.vy + 2 * V.gravity * drop)) / V.gravity;
    this.trickTime = 0; this.trickLength = Math.max(0.35, flight * 0.88);
    this.trick = flight < 0.55 ? 'none' : r.roll ? 'roll' : hand || Math.abs(this.steer) > 0.45 ? 'spin' : 'flat';
    this.trickSide = r.roll || Math.sign(this.steer) || 1;
  }

  /** Throws the car out of the race for a moment. */
  crash(side: number) { this.wreck = S.wreck; this.trickSide = side; this.boosting = false; this.driftDir = 0; this.zoneFrom = this.zoneTo = 0; }

  /** Extra yaw rate that keeps an untrained hand on the road without steering for it. */
  private help(vf: number, steer: number) {
    if (!this.assist || this.wheel !== null || vf < 12) return 0;
    const h = this.hit, stray = wrapAngle(h.heading - this.heading);
    if (Math.abs(stray) > 0.7) return 0;
    const free = 1 - Math.min(1, Math.abs(steer) * 1.6);
    const bend = this.path.curvatureAt(h.s + vf * 0.22);
    // Follow the bend unless the player is clearly steering the other way.
    const follow = steer * bend < 0 && Math.abs(steer) > 0.6 ? 0 : bend * vf * V.assistBend;
    const side = h.lat < 0 ? -1 : 1, gap = (side < 0 ? h.wallL : h.wallR) - side * h.lat - V.halfWidth;
    const outward = -stray * side; // > 0 when the nose points at the barrier
    const edge = outward > -0.03 && gap < V.assistEdgeZone ? -side * V.assistEdge * (1 - Math.max(0, gap) / V.assistEdgeZone) : 0;
    return (follow + stray * V.assistSettle * free + edge) * this.assist;
  }

  private updateGearbox(dt: number, vf: number, reversing: boolean) {
    const tops = V.gearTops;
    if (this.shiftTimer > 0) this.shiftTimer -= dt;
    let g = this.gear;
    if (reversing || (vf < -0.8 && this.controls.throttle < 0.1)) g = -1;
    else if (g < 1) g = 1;
    else if (this.shiftTimer <= 0) {
      if (g < tops.length && vf > tops[g - 1] * 0.965) g++;
      else if (g > 1 && vf < tops[g - 2] * 0.8) g--;
    }
    if (g !== this.gear) {
      this.gear = g;
      this.shifted = true;
      this.shiftTimer = V.shiftTime;
    }
    const top = g === -1 ? V.reverseMax * 1.3 : tops[g - 1];
    let target = 1000 + 6600 * clamp(Math.abs(vf) / top, 0, 1.02);
    // Wheelspin / clutch slip off the line and while sliding.
    if (Math.abs(vf) < 9) target = Math.max(target, 1000 + 4200 * this.controls.throttle);
    if (this.driftDir) target = Math.min(7700, target + 700);
    this.rpm = damp(this.rpm, target, 14, dt);
  }

  private collideWalls() {
    const h = this.hit;
    const rel = wrapAngle(this.heading - h.heading); // headings either side of south differ by a full turn
    const extent = Math.abs(Math.cos(rel)) * V.halfWidth + Math.abs(Math.sin(rel)) * V.halfLength;
    const side = h.lat < 0 ? -1 : 1;
    const limit = (side < 0 ? h.wallL : h.wallR) - extent;
    const over = side * h.lat - limit;
    if (over <= 0) return;
    // Outward normal on this side.
    const nx = Math.cos(h.heading) * side, nz = Math.sin(h.heading) * side;
    this.x -= nx * over; this.z -= nz * over;
    const vn = this.vx * nx + this.vz * nz;
    if (vn > 0) {
      const tx = -nz, tz = nx;
      const vt = this.vx * tx + this.vz * tz;
      const loss = Math.min(Math.abs(vt), vn * C.wallFriction * 4);
      const nt = vt - Math.sign(vt) * loss;
      const nn = -vn * C.wallBounce;
      this.vx = nx * nn + tx * nt; this.vz = nz * nn + tz * nt;
      // Nudge the nose along the wall so a hit never leaves the car stuck in it.
      const along = Math.abs(rel) < Math.PI / 2 ? h.heading : h.heading + Math.PI;
      this.heading += wrapAngle(along - this.heading) * clamp(vn * 0.045, 0.02, 0.5);
      this.yawRate *= 0.4;
      if (vn > 7) this.driftDir = 0;
      if (vn > 0.8) this.hitAt(vn, this.x + nx * extent, this.z + nz * extent);
    }
    this.path.query(this.x, this.z, h.index, h);
  }

  hitAt(strength: number, x: number, z: number) {
    if (strength > this.impact) { this.impact = strength; this.impactX = x; this.impactZ = z; }
  }
}

/** Two circles per car (front / rear axle); equal-mass impulse with separation. Returns the closing speed, or -1 without contact. */
export function collideCars(a: Vehicle, b: Vehicle) {
  let hardest = -1;
  if (a.wreck > 0 || b.wreck > 0 || Math.abs(a.y - b.y) > 1.3) return hardest;
  const dx = b.x - a.x, dz = b.z - a.z;
  const reach = (C.carAxle + C.carRadius) * 2;
  if (dx * dx + dz * dz > reach * reach) return hardest;
  for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) {
    const oax = Math.sin(a.heading) * C.carAxle * i, oaz = -Math.cos(a.heading) * C.carAxle * i;
    const obx = Math.sin(b.heading) * C.carAxle * j, obz = -Math.cos(b.heading) * C.carAxle * j;
    let nx = b.x + obx - a.x - oax, nz = b.z + obz - a.z - oaz;
    const d = Math.hypot(nx, nz);
    const pen = C.carRadius * 2 - d;
    if (pen <= 0) continue;
    if (d < 1e-4) { nx = Math.cos(a.heading); nz = Math.sin(a.heading); } else { nx /= d; nz /= d; }
    a.x -= nx * pen * 0.5; a.z -= nz * pen * 0.5;
    b.x += nx * pen * 0.5; b.z += nz * pen * 0.5;
    const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    hardest = Math.max(hardest, rel);
    if (rel <= 0) continue;
    const imp = (rel * (1 + C.carBounce)) / 2;
    a.vx -= nx * imp; a.vz -= nz * imp;
    b.vx += nx * imp; b.vz += nz * imp;
    const cx = a.x + oax + nx * C.carRadius, cz = a.z + oaz + nz * C.carRadius;
    if (rel > 0.8) { a.hitAt(rel, cx, cz); b.hitAt(rel, cx, cz); }
  }
  return hardest;
}
