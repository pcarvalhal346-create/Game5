import { Color, Group, Matrix4, Quaternion, Vector3 } from 'three';
import { TUNING } from '../config/tuning';
import { clamp, damp, lerp, wrapAngle } from '../core/math';
import type { TrackPath } from '../track/TrackPath';
import { createCar, type CarParts, type Livery } from './CarModel';
import type { CarId } from './cars';
import type { Vehicle } from './Vehicle';

const S = TUNING.suspension;
const REVERSE = new Color(2.6, 2.5, 2.4), LIT = new Color(9, 0.35, 0.25), TAIL = new Color(1.1, 0.03, 0.03);
const up = new Vector3(), fwd = new Vector3(), right = new Vector3(), back = new Vector3(), basis = new Matrix4(), q = new Quaternion();

/** Turns the physics state into an animated car: springs, steering, wheel spin, lamps. */
export class CarView {
  readonly root = new Group();
  parts!: CarParts;
  readonly position = new Vector3();
  heading = 0;
  private roll = 0; private rollV = 0;
  private pitch = 0; private pitchV = 0;
  private heave = 0; private heaveV = 0;
  private spin = 0; private shade = 1;
  private first = true;

  constructor(readonly car: Vehicle, id: CarId, livery: Livery, private path: TrackPath) { this.dress(id, livery); }

  /** Swaps the body and paint; the physics car stays the same. */
  dress(id: CarId, livery: Livery) {
    this.parts?.dispose();
    this.root.clear();
    this.parts = createCar(this.root, id, livery);
  }

  snap() { this.first = true; }

  update(dt: number, alpha: number, time: number) {
    const { car, parts } = this;
    this.position.set(lerp(car.px, car.x, alpha), lerp(car.py, car.y, alpha), lerp(car.pz, car.z, alpha));
    this.heading = car.pHeading + wrapAngle(car.heading - car.pHeading) * alpha;
    this.root.position.copy(this.position);
    // Ground-aligned basis; right-handed with -Z forward.
    up.set(car.hit.nx, car.hit.ny, car.hit.nz);
    fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    right.crossVectors(fwd, up).normalize();
    fwd.crossVectors(up, right);
    q.setFromRotationMatrix(basis.makeBasis(right, up, back.copy(fwd).negate()));
    if (this.first) this.root.quaternion.copy(q); else this.root.quaternion.slerp(q, 1 - Math.exp(-22 * dt));
    this.first = false;

    // Sprung body: spring-dampers driven by the accelerations (stable sub-step).
    const h = Math.min(dt, 1 / 30) / 2;
    const rough = TUNING.surface[car.hit.surface].rough * clamp(car.speed / 25, 0, 1);
    const bump = rough * (Math.sin(time * 61 + car.x) + Math.sin(time * 43 + car.z)) * 1.4;
    for (let k = 0; k < 2; k++) {
      this.rollV += ((car.accelLat * S.roll - this.roll) * S.stiffness - this.rollV * S.damping + bump * 0.35) * h;
      this.pitchV += ((car.accelLong * S.pitch - this.pitch) * S.stiffness - this.pitchV * S.damping + bump * 0.2) * h;
      this.heaveV += (((car.airborne ? 0.06 : 0) - this.heave) * S.stiffness - this.heaveV * S.damping + bump * 0.6 - Math.min(car.impact, 10) * 0.25) * h;
      this.roll += this.rollV * h; this.pitch += this.pitchV * h; this.heave += this.heaveV * h;
    }
    parts.body.rotation.set(this.pitch, 0, this.roll);
    parts.body.position.y = clamp(this.heave, -0.05, 0.08);

    this.spin = (this.spin - (car.forward / TUNING.vehicle.wheelRadius) * dt) % (Math.PI * 2);
    const drift = car.drifting ? -car.slip * 0.75 : 0;
    const steer = clamp(car.steer * lerp(0.48, 0.16, clamp(car.speed / 60, 0, 1)) + drift, -0.5, 0.5);
    for (let i = 0; i < 4; i++) {
      const w = parts.wheels[i];
      w.position.y = TUNING.vehicle.wheelRadius + rough * 0.035 * Math.abs(Math.sin(time * 47 + i * 1.9)) - (car.airborne ? 0.05 : 0);
      if (i < 2) w.rotation.y = -steer;
      const locked = i > 1 && car.controls.handbrake && car.speed > 2;
      if (!locked) w.children[0].rotation.x = this.spin;
    }
    const lit = car.controls.brake > 0.05 && car.forward > 0.5;
    parts.brake.color.copy(car.gear === -1 ? REVERSE : lit ? LIT : TAIL);
    const f = parts.flame;
    f.visible = car.boost > 0.03;
    if (f.visible) { const flick = 0.85 + 0.15 * Math.sin(time * 97) * Math.sin(time * 61 + 1); f.scale.set(1, 1, (0.35 + car.boost * 1.05) * flick); }
    this.shade = damp(this.shade, this.path.tunnel[car.hit.index] ? 0.3 : 1, 7, dt);
    for (const m of parts.shaded) m.envMapIntensity = this.shade * (m === parts.shaded[2] ? 1.3 : 1);
  }
}
