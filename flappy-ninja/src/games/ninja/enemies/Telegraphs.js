import { Pool } from '../../../engine/core/Pool.js';
import { HEX } from '../config/palette.js';

/**
 * Pooled attack warnings. Enemies drive them from their own update so the
 * warnings slow down with Slow Time exactly like the attacks they announce.
 *
 *   icon: pulsing "!" triangle (e.g. above a ninja about to throw)
 *   lane: full-width red strip marking a charge path
 */
export class Telegraphs {
  constructor(scene, layer) {
    this.scene = scene;
    this.active = new Set();
    this.icons = new Pool({
      prewarm: 3,
      factory: () => {
        const img = scene.add.image(0, 0, 'fx-warning').setDepth(30).setVisible(false);
        layer.add(img);
        return img;
      },
      onRelease: (img) => img.setVisible(false),
    });
    this.lanes = new Pool({
      prewarm: 2,
      factory: () => {
        const img = scene.add.image(0, 0, '__WHITE').setOrigin(0, 0.5).setDepth(3).setTint(HEX.crimson).setBlendMode('ADD').setVisible(false);
        layer.add(img);
        return img;
      },
      onRelease: (img) => img.setVisible(false),
    });
  }

  icon(x, y) {
    const img = this.icons.obtain().setPosition(x, y).setScale(0.7).setAlpha(1).setVisible(true);
    img.__pool = this.icons;
    this.active.add(img);
    return img;
  }

  lane(y, width, thickness = 56) {
    const img = this.lanes.obtain();
    img.setPosition(0, y).setDisplaySize(width, thickness).setAlpha(0.2).setVisible(true);
    img.__pool = this.lanes;
    this.active.add(img);
    return img;
  }

  /** Pulse helper: 0..1 blink at `rate` Hz. */
  static pulse(t, rate = 6) {
    return 0.5 + 0.5 * Math.sin(t * rate * Math.PI * 2);
  }

  release(img) {
    if (!img || !this.active.delete(img)) return;
    img.__pool.release(img);
  }

  clear() {
    for (const img of [...this.active]) this.release(img);
  }
}
