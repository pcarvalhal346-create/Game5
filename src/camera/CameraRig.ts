import { PerspectiveCamera, Vector3 } from 'three';
import { TUNING } from '../config/tuning';
import { clamp, damp, lerp, wrapAngle } from '../core/math';
import { newHit, type TrackPath } from '../track/TrackPath';
import type { CarView } from '../vehicle/CarView';

const C = TUNING.camera;
export type CameraMode = 'chase' | 'hood';

/** Chase camera with corner anticipation and drift framing, plus a bonnet view. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(C.fov, 1, 0.25, 3200);
  mode: CameraMode = 'chase';
  private yaw = 0;
  private y = 0;
  private lean = 0;
  private dist: number = C.distance;
  private fov: number = C.fov;
  private shake = 0;
  private snapNext = true;
  private prey: { x: number; z: number; wreck: number } | null = null; private glance = 0;
  private readonly look = new Vector3();
  private readonly offset = new Vector3();
  private readonly hit = newHit();

  constructor(public path: TrackPath) {}

  toggle() { this.mode = this.mode === 'chase' ? 'hood' : 'chase'; this.snapNext = true; }
  snap() { this.snapNext = true; this.prey = null; this.glance = 0; }
  /** Turns toward a car that has just been wrecked. */
  watch(car: { x: number; z: number; wreck: number }) { this.prey = car; }
  bump(strength: number) { this.shake = Math.min(1, this.shake + strength * 0.07); }
  resize(aspect: number) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  /** Shifts the picture sideways so the car sits beside the title menu. */
  frameRight(on: boolean, shift = 20) {
    const w = this.camera.aspect * 1000; // setViewOffset derives the aspect from these sizes
    if (on && this.camera.aspect > 1.2) this.camera.setViewOffset(w, 1000, (-shift / 100) * w, 0, w, 1000); else this.camera.clearViewOffset();
  }

  /** @param orbit extra angle for the menu's rotating view (0 while racing) */
  update(dt: number, view: CarView, time: number, orbit: number) {
    const { car, position: p } = view, cam = this.camera;
    const v = clamp(car.speed / 69, 0, 1);
    const portrait = cam.aspect < 1 ? 1.25 : 1;
    // Aim between the nose and the direction of travel, and lean into the next bend.
    const bend = this.path.curvatureAt(car.hit.s + 12 + car.speed * 0.75);
    const target = view.heading + this.glance * 0.8 - car.slip * (1 - C.driftFollow) + (orbit ? orbit : clamp(bend * 22, -1, 1) * C.anticipation * v);
    // After a takedown the camera swings to show the victim, then comes back.
    let turn = 0;
    if (this.prey) { const a = wrapAngle(Math.atan2(this.prey.x - p.x, -(this.prey.z - p.z)) - view.heading); if (this.prey.wreck < TUNING.stunt.wreck - 0.75 || this.prey.wreck <= 0) this.prey = null; else turn = clamp(a, -0.75, 0.75); }
    this.glance = damp(this.glance, turn, this.prey ? 9 : 4, dt);
    this.shake = damp(this.shake, 0, 5, dt);
    const jitter = this.shake * 0.35 + (v > 0.8 ? Math.min(0.4, v - 0.8) * 0.05 : 0) + car.boost * 0.012;
    if (this.snapNext) { this.yaw = target; this.y = p.y; this.lean = 0; this.dist = C.distance; }
    this.yaw += wrapAngle(target - this.yaw) * (1 - Math.exp(-(orbit ? 30 : C.follow) * dt));
    this.y = damp(this.y, p.y, 16, dt);
    this.lean = damp(this.lean, clamp(-car.yawRate * v * 0.07, -0.06, 0.06), 5, dt);

    if (this.mode === 'hood' && !orbit) {
      const root = view.root;
      const [hy, hz] = view.parts.hood;
      this.offset.set(0, hy, hz).applyQuaternion(root.quaternion);
      cam.position.copy(p).add(this.offset);
      this.look.set(-car.slip * 6, hy - 0.5, hz - 14).applyQuaternion(root.quaternion).add(p);
      this.fov = damp(this.fov, C.hood.fov * portrait + C.fovSpeed * 0.7 * v + car.boost * C.fovBoost, 5, dt);
    } else {
      this.dist = damp(this.dist, (C.distance + v * 0.9 + car.boost * 0.7 - clamp(car.accelLong, -12, 9) * 0.035) * (orbit ? 1.05 : 1), 5, dt);
      const s = Math.sin(this.yaw), c = -Math.cos(this.yaw);
      let x = p.x - s * this.dist, z = p.z - c * this.dist;
      // Stay between the barriers so the view never ends up inside a wall or hill.
      const h = this.path.query(x, z, car.hit.index, this.hit); // the car is always close by
      const over = clamp(h.lat, -h.wallL + 0.5, h.wallR - 0.5) - h.lat;
      x += Math.cos(h.heading) * over; z += Math.sin(h.heading) * over;
      cam.position.set(x, Math.max(this.y + C.height, h.y + 1), z);
      this.look.set(p.x + s * C.lookAhead * (orbit ? 0.02 : 1), this.y + (orbit ? 0.7 : C.look), p.z + c * C.lookAhead * (orbit ? 0.02 : 1));
      this.fov = damp(this.fov, C.fov * portrait + C.fovSpeed * v * v + car.boost * C.fovBoost, 4, dt);
    }
    if (jitter > 0.001) {
      cam.position.x += Math.sin(time * 71) * jitter * 0.3;
      cam.position.y += Math.sin(time * 93 + 1) * jitter * 0.3;
    }
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    cam.rotateZ(orbit ? 0 : this.lean);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = lerp(cam.fov, this.fov, this.snapNext ? 1 : 0.9); cam.updateProjectionMatrix(); }
    this.snapNext = false;
  }
}
