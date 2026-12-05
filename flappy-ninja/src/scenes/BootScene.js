import * as Phaser from 'phaser';
import { createNinjaTextures } from '../games/ninja/art/NinjaArt.js';
import { createBambooForestTextures } from '../games/ninja/art/BambooForestArt.js';
import { createFxTextures } from '../games/ninja/art/FxArt.js';
import { createEnemyTextures } from '../games/ninja/art/EnemyArt.js';
import { PALETTE } from '../games/ninja/config/palette.js';
import { TEXT } from '../games/ninja/ui/theme.js';

/**
 * Generates every texture procedurally (no network, works offline), registers
 * animations, then plays the splash screen.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    createFxTextures(this);
    createNinjaTextures(this);
    createBambooForestTextures(this);
    createEnemyTextures(this);
    if (!this.anims.exists('coin-spin')) {
      this.anims.create({
        key: 'coin-spin',
        frames: Array.from({ length: 8 }, (_, i) => ({ key: 'coin', frame: i })),
        frameRate: 12,
        repeat: -1,
      });
    }
    document.getElementById('boot')?.classList.add('hidden');
    this.splash();
  }

  splash() {
    const { width: W, height: H } = this.scale;
    this.cameras.main.setBackgroundColor(PALETTE.navy900);
    const emblem = this.add.image(W / 2, H * 0.42, 'emblem').setAlpha(0).setScale(0.8);
    const title = this.add.text(W / 2, H * 0.62, 'FLAPPY NINJA', { ...TEXT.heading, fontSize: '64px' }).setOrigin(0.5).setAlpha(0);
    const sub = this.add.text(W / 2, H * 0.62 + 64, 'a shadow arcade', TEXT.small).setOrigin(0.5).setAlpha(0);
    this.tweens.add({ targets: emblem, alpha: 1, scale: 1, rotation: 0.15, duration: 900, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: [title, sub], alpha: 1, duration: 600, delay: 350 });
    let done = false;
    const next = () => {
      if (done) return;
      done = true;
      this.cameras.main.fadeOut(300, 5, 7, 15);
      this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Menu'));
    };
    this.time.delayedCall(1700, next);
    this.input.once('pointerdown', next);
    this.input.keyboard?.once('keydown', next);
  }
}
