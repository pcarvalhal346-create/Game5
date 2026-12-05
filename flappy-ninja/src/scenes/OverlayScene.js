import * as Phaser from 'phaser';
import { TEXT } from '../games/ninja/ui/theme.js';

/** Base for modal overlays: dimmed backdrop, animated panel, input lock. */
export class OverlayScene extends Phaser.Scene {
  /** Builds backdrop + panel; returns the panel container (centre at 0,0). */
  createPanel({ title, height = 760, titleColor }) {
    const { width: W, height: H } = this.scale;
    this.backdrop = this.add.rectangle(0, 0, W, H, 0x02030a, 0.62).setOrigin(0).setInteractive();
    this.panel = this.add.container(W / 2, H / 2);
    const bg = this.add.image(0, 0, 'ui-panel').setDisplaySize(620, height);
    this.panel.add(bg);
    if (title) {
      const t = this.add.text(0, -height / 2 + 78, title, TEXT.heading).setOrigin(0.5);
      if (titleColor) t.setColor(titleColor);
      this.panel.add(t);
    }
    this.backdrop.setAlpha(0);
    this.tweens.add({ targets: this.backdrop, alpha: 1, duration: 180 });
    this.panel.setScale(0.85).setAlpha(0);
    this.tweens.add({ targets: this.panel, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
    return this.panel;
  }

  /** Adds a Button (whose container is placed relative to the panel). */
  addToPanel(...objects) {
    for (const o of objects) this.panel.add(o.container ?? o);
  }
}
