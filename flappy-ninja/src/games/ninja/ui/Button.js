import * as Phaser from 'phaser';
import { TEXT } from './theme.js';

/**
 * Large touch-friendly button: textured background, optional icon and label,
 * press animation, keyboard-independent. Uses pointerup inside the button so a
 * drag-off cancels the press (prevents accidental taps).
 */
export class Button {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} o
   * @param {number} o.x
   * @param {number} o.y
   * @param {string} [o.texture='btn-secondary']
   * @param {string} [o.label]
   * @param {string} [o.icon]
   * @param {object} [o.style]
   * @param {() => void} o.onClick
   * @param {(name:string) => void} [o.sound]
   */
  constructor(scene, { x, y, texture = 'btn-secondary', label = '', icon = null, style = TEXT.button, onClick, sound = null, iconScale = 0.7 }) {
    this.scene = scene;
    this.onClick = onClick;
    this.sound = sound;
    this.enabled = true;
    this.container = scene.add.container(x, y);
    this.bg = scene.add.image(0, 0, texture);
    this.container.add(this.bg);
    if (icon) {
      this.icon = scene.add.image(label ? -this.bg.width / 2 + 70 : 0, 0, icon).setScale(iconScale);
      this.container.add(this.icon);
    }
    if (label) {
      this.text = scene.add.text(icon ? 24 : 0, -2, label, style).setOrigin(0.5);
      this.container.add(this.text);
    }
    const hitW = this.bg.width - 20;
    const hitH = this.bg.height - 20;
    this.bg.setInteractive({ hitArea: new Phaser.Geom.Rectangle(10, 10, hitW, hitH), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
    this.pressed = false;
    this.bg.on('pointerdown', () => {
      if (!this.enabled) return;
      this.pressed = true;
      scene.tweens.add({ targets: this.container, scale: 0.94, duration: 70 });
    });
    this.bg.on('pointerout', () => this.release(false));
    this.bg.on('pointerup', () => this.release(true));
  }

  release(fire) {
    if (!this.pressed) return;
    this.pressed = false;
    this.scene.tweens.add({ targets: this.container, scale: 1, duration: 120, ease: 'Back.easeOut' });
    if (fire && this.enabled) {
      this.sound?.('uiTap');
      this.onClick?.();
    }
  }

  setEnabled(v) {
    this.enabled = v;
    this.container.setAlpha(v ? 1 : 0.5);
    return this;
  }

  setLabel(text) {
    this.text?.setText(text);
    return this;
  }
}
