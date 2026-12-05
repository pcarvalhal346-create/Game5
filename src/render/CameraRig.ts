import * as THREE from 'three';
import { WORLD } from '../core/Config';
import { damp } from '../core/Random';

/**
 * Damped follow camera framing the corridor for any aspect ratio, with
 * trauma-based screen shake (shake = trauma²) that decays smoothly.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private trauma = 0;
  private time = 0;
  private baseZ = 14;
  halfWidth = 4;
  private targetX = 0;
  private targetY = 0;
  shakeScale = 1;
  /** Extra zoom used for the menu attract mode (1 = gameplay framing). */
  zoom = 1;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 120);
    this.camera.position.set(0, 0, 14);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const distH = WORLD.visibleHeight / 2 / tanHalf;
    const distW = WORLD.minVisibleWidth / aspect / 2 / tanHalf;
    this.baseZ = Math.max(distH, distW);
    this.halfWidth = tanHalf * this.baseZ * aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Camera x needed so that the bat sits at its fixed screen position. */
  xFor(batX: number): number {
    return batX - WORLD.batScreenOffset * this.halfWidth;
  }

  follow(batX: number, batY: number): void {
    this.targetX = this.xFor(batX);
    this.targetY = Math.max(-1.2, Math.min(1.2, batY * 0.22));
  }

  /** Menu framing: bat centred on screen. */
  followCenter(x: number, y: number): void {
    this.targetX = x;
    this.targetY = y;
  }

  snap(batX: number, batY: number): void {
    this.follow(batX, batY);
    this.camera.position.set(this.targetX, this.targetY, this.baseZ * this.zoom);
  }

  addTrauma(t: number): void {
    this.trauma = Math.min(1, this.trauma + t);
  }

  update(dt: number): void {
    this.time += dt;
    const c = this.camera;
    // X follows tightly (gameplay framing must be stable), Y is softer for a cinematic feel.
    c.position.x += (this.targetX - c.position.x) * damp(18, dt);
    c.position.y += (this.targetY - c.position.y) * damp(2.5, dt);
    c.position.z += (this.baseZ * this.zoom - c.position.z) * damp(3, dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma * this.shakeScale;
    if (s > 0) {
      const t = this.time * 38;
      c.position.x += (Math.sin(t * 1.1) + Math.sin(t * 2.3) * 0.5) * 0.12 * s;
      c.position.y += (Math.sin(t * 1.7 + 3) + Math.sin(t * 2.9) * 0.5) * 0.12 * s;
      c.rotation.z = Math.sin(t * 1.3) * 0.012 * s;
    } else {
      c.rotation.z = 0;
    }
  }
}
