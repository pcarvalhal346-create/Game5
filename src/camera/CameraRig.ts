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
  private hint = -1;
  private snapNext = true;
  private readonly look = new Vector3();
  private readonly offset = new Vector3();
  private readonly hit = newHit();

  constructor(private path: TrackPath) {}

  toggle() { this.mode = this.mode === 'chase' ? 'hood' : 'chase'; this.snapNext = true; }
  snap() { this.snapNext = true; }
  bump(strength: number) { this.shake = Math.min(1, this.shake + strength * 0.07); }
  resize(aspect: number) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  /** Shifts the picture sideways so the car sits beside the title menu. */
  frameRight(on: boolean) { if (on && this.camera.aspect > 1.2) this.camera.setViewOffset(100, 100, -20, 0, 100, 100); else this.camera.clearViewOffset(); }

  /** @param orbit extra angle for the menu's rotating view (0 while racing) */
  update(dt: number, view: CarView, time: number, orbit: number) {
    const { car, position: p } = view, cam = this.camera;
    const v = clamp(car.speed / 69, 0, 1);
    const portrait = cam.aspect < 1 ? 1.25 : 1;
    // Aim between the nose and the direction of travel, and lean into the next bend.
    const bend = this.path.curvatureAt(car.hit.s + 12 + car.speed * 0.75);
    const target = view.heading - car.slip * (1 - C.driftFollow) + (orbit ? orbit : clamp(bend * 22, -1, 1) * C.anticipation * v);
    this.shake = damp(this.shake, 0, 5, dt);
    const jitter = this.shake * 0.35 + (v > 0.8 ? (v - 0.8) * 0.05 : 0);
    if (this.snapNext) { this.yaw = target; this.y = p.y; this.lean = 0; this.dist = C.distance; }
    this.yaw += wrapAngle(target - this.yaw) * (1 - Math.exp(-(orbit ? 30 : C.follow) * dt));
    this.y = damp(this.y, p.y, 16, dt);
    this.lean = damp(this.lean, clamp(-car.yawRate * v * 0.07, -0.06, 0.06), 5, dt);

    if (this.mode === 'hood' && !orbit) {
      const root = view.parts.root;
      this.offset.set(0, C.hood.y, C.hood.z).applyQuaternion(root.quaternion);
      cam.position.copy(p).add(this.offset);
      this.look.set(-car.slip * 6, C.hood.y - 0.5, C.hood.z - 14).applyQuaternion(root.quaternion).add(p);
      this.fov = damp(this.fov, C.hood.fov * portrait + C.fovSpeed * 0.7 * v, 5, dt);
    } else {
      this.dist = damp(this.dist, (C.distance + v * 0.9 - clamp(car.accelLong, -12, 9) * 0.035) * (orbit ? 1.05 : 1), 5, dt);
      const s = Math.sin(this.yaw), c = -Math.cos(this.yaw);
      let x = p.x - s * this.dist, z = p.z - c * this.dist;
      // Stay between the barriers so the view never ends up inside a wall or hill.
      const h = this.path.query(x, z, this.hint < 0 || this.snapNext ? -1 : this.hint, this.hit);
      this.hint = h.index;
      const over = clamp(h.lat, -h.wallL + 0.5, h.wallR - 0.5) - h.lat;
      x += Math.cos(h.heading) * over; z += Math.sin(h.heading) * over;
      cam.position.set(x, Math.max(this.y + C.height, h.y + 1), z);
      this.look.set(p.x + s * C.lookAhead * (orbit ? 0.02 : 1), this.y + (orbit ? 0.7 : C.look), p.z + c * C.lookAhead * (orbit ? 0.02 : 1));
      this.fov = damp(this.fov, C.fov * portrait + C.fovSpeed * v * v, 4, dt);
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
