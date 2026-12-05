import { clamp, damp } from '../core/math.js';

/**
 * Applies flappy movement to a Phaser Arcade Physics body.
 * Game-agnostic: any sprite with an Arcade body can be driven by it.
 */
export class FlappyBodyController {
  /**
   * @param {Phaser.Types.Physics.Arcade.SpriteWithDynamicBody} sprite
   * @param {object} physics see DEFAULT_FLAPPY_PHYSICS
   * @param {object} [options]
   * @param {number} [options.ceilingY=0] y the body cannot rise above (non-lethal)
   * @param {number} [options.tiltUp=-0.45] rotation (rad) when rising fast
   * @param {number} [options.tiltDown=1.1] rotation (rad) at terminal velocity
   */
  constructor(sprite, physics, { ceilingY = 0, tiltUp = -0.45, tiltDown = 1.1 } = {}) {
    this.sprite = sprite;
    this.body = sprite.body;
    this.physics = physics;
    this.ceilingY = ceilingY;
    this.tiltUp = tiltUp;
    this.tiltDown = tiltDown;
    this.enabled = false;
    this.flapCount = 0;
    this.lastFlapTime = -Infinity;

    const r = physics.hitboxRadius;
    this.body.setCircle(r, sprite.width / 2 - r, sprite.height / 2 - r);
    this.body.setMaxVelocity(10000, Math.max(physics.maxFallSpeed, physics.maxRiseSpeed));
    this.body.setAllowGravity(true);
    this.body.setGravityY(0);
    this.setEnabled(false);
  }

  /** Enables gravity. Disabled = the body floats (menus, countdowns, "get ready"). */
  setEnabled(enabled) {
    this.enabled = enabled;
    this.body.setGravityY(enabled ? this.physics.gravity : 0);
    if (!enabled) this.body.setVelocity(0, 0);
  }

  flap(now = 0) {
    if (!this.enabled) return false;
    this.body.setVelocityY(-this.physics.flapVelocity);
    this.flapCount++;
    this.lastFlapTime = now;
    return true;
  }

  get velocityY() {
    return this.body.velocity.y;
  }

  /**
   * Call once per frame BEFORE the physics step: clamps to the ceiling and eases the tilt.
   * (Arcade re-syncs the body from the sprite at the start of its step.)
   */
  update(dt) {
    const body = this.body;
    if (body.velocity.y > this.physics.maxFallSpeed) body.velocity.y = this.physics.maxFallSpeed;
    const r = this.physics.hitboxRadius;
    if (this.sprite.y - r < this.ceilingY) {
      this.sprite.y = this.ceilingY + r;
      if (body.velocity.y < 0) body.velocity.y = 0;
    }
    const t = clamp(body.velocity.y / this.physics.maxFallSpeed, -1, 1);
    const target = t < 0 ? -t * this.tiltUp : t * this.tiltDown;
    this.sprite.rotation = damp(this.sprite.rotation, target, t < 0 ? 18 : 6, dt);
  }
}
