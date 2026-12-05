import * as Phaser from 'phaser';
import { HEX } from '../config/palette.js';
import { TEXT } from './theme.js';

/** Horizontal 0..1 slider with a large drag handle (touch friendly). */
export class Slider {
  constructor(scene, { x, y, width = 420, label, value = 0.5, onChange }) {
    this.scene = scene;
    this.width = width;
    this.value = value;
    this.onChange = onChange;
    this.container = scene.add.container(x, y);
    this.label = scene.add.text(-width / 2, -46, label, TEXT.label).setOrigin(0, 0.5);
    this.valueText = scene.add.text(width / 2, -46, '', TEXT.label).setOrigin(1, 0.5);
    this.track = scene.add.graphics();
    this.handle = scene.add.circle(0, 0, 24, HEX.gold).setStrokeStyle(4, HEX.ink);
    this.container.add([this.label, this.valueText, this.track, this.handle]);

    const zone = scene.add.zone(0, 0, width + 60, 80).setInteractive({ useHandCursor: true });
    this.container.add(zone);
    const setFromPointer = (pointer) => {
      const local = pointer.x - this.container.x;
      this.set(Phaser.Math.Clamp((local + width / 2) / width, 0, 1), true);
    };
    zone.on('pointerdown', (p) => {
      this.dragging = true;
      setFromPointer(p);
    });
    scene.input.on('pointermove', (p) => this.dragging && p.isDown && setFromPointer(p));
    scene.input.on('pointerup', () => (this.dragging = false));
    this.set(value, false);
  }

  set(v, notify) {
    this.value = v;
    const w = this.width;
    this.track.clear();
    this.track.fillStyle(HEX.navy600, 1).fillRoundedRect(-w / 2, -6, w, 12, 6);
    this.track.fillStyle(HEX.crimson, 1).fillRoundedRect(-w / 2, -6, Math.max(12, w * v), 12, 6);
    this.handle.x = -w / 2 + w * v;
    this.valueText.setText(`${Math.round(v * 100)}%`);
    if (notify) this.onChange?.(v);
  }
}

/** On/off pill toggle. */
export class Toggle {
  constructor(scene, { x, y, label, value, onChange, width = 420 }) {
    this.scene = scene;
    this.value = value;
    this.onChange = onChange;
    this.container = scene.add.container(x, y);
    this.label = scene.add.text(-width / 2, 0, label, TEXT.label).setOrigin(0, 0.5);
    this.pill = scene.add.graphics();
    this.knob = scene.add.circle(0, 0, 20, 0xffffff);
    this.container.add([this.label, this.pill, this.knob]);
    this.pillX = width / 2 - 46;
    const zone = scene.add.zone(0, 0, width, 70).setInteractive({ useHandCursor: true });
    this.container.add(zone);
    zone.on('pointerup', () => {
      this.set(!this.value, true);
      scene.audio?.play('uiTap');
    });
    this.set(value, false);
  }

  set(v, notify) {
    this.value = v;
    this.pill.clear();
    this.pill.fillStyle(v ? HEX.crimson : HEX.navy600, 1).fillRoundedRect(this.pillX - 46, -24, 92, 48, 24);
    this.scene.tweens.add({ targets: this.knob, x: this.pillX + (v ? 22 : -22), duration: 120 });
    if (notify) this.onChange?.(v);
  }
}
