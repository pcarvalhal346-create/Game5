import { apexHeight, stepBody } from '../physics/FlappyPhysics.js';

/**
 * Simple flap controller used for automated browser tests and attract modes.
 * Aims slightly below the centre of the next gap and flaps when a short
 * prediction says the body would sink below that target.
 */
export class AutoPilot {
  constructor(physics, { minTapInterval = 0.12, lookaheadFrames = 3 } = {}) {
    this.physics = physics;
    this.minTapInterval = minTapInterval;
    this.lookaheadFrames = lookaheadFrames;
    this.sinceTap = Infinity;
  }

  /**
   * @param {number} dt
   * @param {{y:number, vy:number}} body
   * @param {number|null} targetCenter centre of the next gap (null = hold mid-screen)
   * @param {number} fallbackY
   * @returns {boolean} true to flap this frame
   */
  shouldFlap(dt, body, targetCenter, fallbackY) {
    this.sinceTap += dt;
    if (this.sinceTap < this.minTapInterval) return false;
    const target = (targetCenter ?? fallbackY) + apexHeight(this.physics) * 0.45;
    const probe = { y: body.y, vy: body.vy };
    for (let i = 0; i < this.lookaheadFrames; i++) stepBody(probe, 1 / 60, this.physics);
    if (probe.y > target) {
      this.sinceTap = 0;
      return true;
    }
    return false;
  }
}
