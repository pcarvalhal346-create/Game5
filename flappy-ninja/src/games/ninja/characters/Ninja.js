import { FlappyBodyController } from '../../../engine/physics/FlappyBodyController.js';
import { NINJA_KNOT } from '../art/NinjaArt.js';
import { Scarf } from './Scarf.js';

/**
 * The player character: an Arcade Physics sprite driven by the engine's
 * FlappyBodyController, plus a cloth scarf and pose animation.
 */
export class Ninja {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} options
   * @param {number} options.x
   * @param {number} options.y
   * @param {object} options.physics flappy physics config
   * @param {number} options.ceilingY
   * @param {Phaser.GameObjects.Layer} [options.layer]
   * @param {boolean} [options.withBody=true] false for decorative ninjas (menus)
   */
  constructor(scene, { x, y, physics, ceilingY = 0, layer = null, withBody = true }) {
    this.scene = scene;
    this.scarf = new Scarf(scene);
    this.sprite = withBody ? scene.physics.add.sprite(x, y, 'ninja', 'glide') : scene.add.sprite(x, y, 'ninja', 'glide');
    this.sprite.setDepth(10);
    if (layer) layer.add([this.scarf.graphics, this.sprite]);
    this.controller = withBody ? new FlappyBodyController(this.sprite, physics, { ceilingY }) : null;
    this.flapTimer = 0;
    this.time = 0;
    this.dead = false;
    this.hoverBaseY = y;
    this.wind = 0;
    this.scarf.reset(x + NINJA_KNOT.x, y + NINJA_KNOT.y);
  }

  get x() {
    return this.sprite.x;
  }

  get y() {
    return this.sprite.y;
  }

  /** Physics-accurate centre (updated during the physics step, before the sprite syncs). */
  get center() {
    const b = this.sprite.body;
    return b ? b.center : this.sprite;
  }

  startFlying() {
    this.controller?.setEnabled(true);
  }

  flap() {
    if (this.dead || !this.controller?.flap(this.time)) return false;
    this.flapTimer = 0.2;
    this.sprite.setFrame('flap');
    this.scene.tweens.killTweensOf(this.sprite);
    this.sprite.setScale(0.9, 1.1);
    this.scene.tweens.add({ targets: this.sprite, scaleX: 1, scaleY: 1, duration: 220, ease: 'Back.easeOut' });
    return true;
  }

  /** Floating idle motion (menus, get-ready, countdown). */
  hover(dt, amplitude = 12) {
    this.time += dt;
    this.sprite.y = this.hoverBaseY + Math.sin(this.time * 3.2) * amplitude;
    this.sprite.rotation = Math.sin(this.time * 1.6) * 0.06;
    this.sprite.setFrame(Math.sin(this.time * 3.2) < -0.6 ? 'flap' : 'glide');
  }

  /** Called before the physics step. */
  preStep(dt) {
    this.time += dt;
    if (this.dead) return;
    this.controller?.update(dt);
    if (this.flapTimer > 0) {
      this.flapTimer -= dt;
      if (this.flapTimer <= 0) this.sprite.setFrame('glide');
    } else if (this.sprite.body) {
      this.sprite.setFrame(this.sprite.body.velocity.y > 520 ? 'fall' : 'glide');
    }
  }

  /** Called after the physics step has moved the sprite (scene POST_UPDATE). */
  postStep(dt) {
    const s = this.sprite;
    const cos = Math.cos(s.rotation);
    const sin = Math.sin(s.rotation);
    const kx = NINJA_KNOT.x * s.scaleX;
    const ky = NINJA_KNOT.y * s.scaleY;
    this.scarf.update(dt, s.x + kx * cos - ky * sin, s.y + kx * sin + ky * cos, this.wind);
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.sprite.setFrame('hurt');
    const body = this.sprite.body;
    if (body) {
      this.controller.setEnabled(true);
      body.checkCollision.none = true;
      body.setVelocity(-140, -520);
      body.setAngularVelocity(-540);
      body.setAllowRotation(true);
    }
  }

  destroy() {
    this.scarf.destroy();
    this.sprite.destroy();
  }
}
