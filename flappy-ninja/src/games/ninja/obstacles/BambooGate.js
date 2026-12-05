import { PILLAR } from '../art/BambooForestArt.js';

/**
 * Visual + physics view of one gate: two bamboo bundles (top flipped).
 * Bodies are kinematic (`moves = false`): the engine's GateField sets positions
 * and Arcade Physics follows the sprites, so overlap tests are exact.
 */
export class BambooGateView {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} options
   * @param {Phaser.GameObjects.GameObject[]} options.colliders array shared with the scene's overlap
   * @param {Phaser.GameObjects.Layer} options.layer
   * @param {number} options.collisionWidth
   * @param {number} options.forgiveness extra vertical clearance at the cut ends
   * @param {string} [options.texture='bf-pillar']
   */
  constructor(scene, { colliders, layer, collisionWidth, forgiveness, texture = 'bf-pillar' }) {
    const { width: W, height: H, capInset } = PILLAR;
    this.capInset = capInset;
    const ox = (W - collisionWidth) / 2;
    const solid = H - capInset - forgiveness;

    this.top = scene.add.image(0, 0, texture).setOrigin(0.5, 1).setFlipY(true);
    this.bottom = scene.add.image(0, 0, texture).setOrigin(0.5, 0);
    for (const img of [this.top, this.bottom]) {
      scene.physics.add.existing(img);
      img.body.setAllowGravity(false);
      img.body.moves = false;
      img.body.setSize(collisionWidth, solid, false);
      img.setDepth(5);
      layer.add(img);
      colliders.push(img);
    }
    this.top.body.setOffset(ox, 0);
    this.bottom.body.setOffset(ox, capInset + forgiveness);
    this.hide();
  }

  show(gate) {
    for (const img of [this.top, this.bottom]) {
      img.setVisible(true).setActive(true);
      img.body.enable = true;
    }
    this.sync(gate);
  }

  sync(gate) {
    this.top.setPosition(gate.x, gate.gapTop + this.capInset);
    this.bottom.setPosition(gate.x, gate.gapBottom - this.capInset);
  }

  hide() {
    for (const img of [this.top, this.bottom]) {
      img.setVisible(false).setActive(false);
      img.body.enable = false;
    }
  }
}

/** Collectible coin view (spinning "mon" coin). */
export class CoinView {
  constructor(scene, { colliders, layer, radius }) {
    this.sprite = scene.physics.add.sprite(0, 0, 'coin', 0);
    this.sprite.body.setAllowGravity(false);
    this.sprite.body.moves = false;
    this.sprite.body.setCircle(radius, 24 - radius, 24 - radius);
    this.sprite.setDepth(6);
    this.sprite.setData('view', this);
    layer.add(this.sprite);
    colliders.push(this.sprite);
    this.hide();
  }

  show(coin) {
    this.sprite.setVisible(true).setActive(true).setScale(1).setAlpha(1);
    this.sprite.body.enable = true;
    this.sprite.play({ key: 'coin-spin', startFrame: Math.floor(Math.random() * 8) });
    this.sync(coin);
  }

  sync(coin) {
    this.sprite.setPosition(coin.x, coin.y);
  }

  hide() {
    this.sprite.stop();
    this.sprite.setVisible(false).setActive(false);
    this.sprite.body.enable = false;
  }
}
