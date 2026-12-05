import { HEX, PALETTE } from '../config/palette.js';
import { TEXT } from './theme.js';
import { Button } from './Button.js';

/**
 * Gameplay HUD: score, best, coins, combo multiplier with chain timer, pause.
 * Lives on the UI layer (not affected by world camera shake).
 */
export class HUD {
  constructor(scene, layer, { width, safeTop = 0, best = 0, onPause, sound }) {
    this.scene = scene;
    this.width = width;
    const top = safeTop + 20;
    const add = (o) => {
      layer.add(o);
      return o;
    };

    this.scoreText = add(scene.add.text(width / 2, top + 50, '0', TEXT.score).setOrigin(0.5));
    this.bestText = add(scene.add.text(width / 2, top + 112, `BEST ${best}`, TEXT.small).setOrigin(0.5).setAlpha(0.8));

    this.coinIcon = add(scene.add.sprite(46, top + 34, 'coin', 0).setScale(0.9));
    this.coinText = add(scene.add.text(76, top + 34, '0', TEXT.hud).setOrigin(0, 0.5));

    // Combo badge (hidden until a chain starts).
    this.combo = scene.add.container(width / 2, top + 168);
    this.comboBar = scene.add.graphics();
    this.comboText = scene.add.text(0, -6, '', TEXT.popup).setOrigin(0.5);
    this.combo.add([this.comboBar, this.comboText]);
    this.combo.setAlpha(0);
    add(this.combo);

    this.pauseButton = new Button(scene, { x: width - 58, y: top + 36, texture: 'btn-round', icon: 'icon-pause', iconScale: 0.55, onClick: onPause, sound });
    add(this.pauseButton.container);

    this.displayScore = 0;
    this.targetScore = 0;
    this.comboVisible = false;
  }

  setScore(score) {
    this.targetScore = score;
    this.scene.tweens.killTweensOf(this.scoreText);
    this.scoreText.setScale(1.18);
    this.scene.tweens.add({ targets: this.scoreText, scale: 1, duration: 200, ease: 'Quad.easeOut' });
  }

  setBest(best) {
    this.bestText.setText(`BEST ${best}`);
  }

  setCoins(coins) {
    this.coinText.setText(String(coins));
    this.scene.tweens.killTweensOf(this.coinIcon);
    this.coinIcon.setScale(1.25);
    this.scene.tweens.add({ targets: this.coinIcon, scale: 0.9, duration: 220 });
  }

  /** @param {{combo:number, multiplier:number, progress:number}} state */
  setCombo({ combo, multiplier, progress }) {
    const show = combo > 0;
    if (show !== this.comboVisible) {
      this.comboVisible = show;
      this.scene.tweens.add({ targets: this.combo, alpha: show ? 1 : 0, duration: 180 });
    }
    if (!show) return;
    this.comboText.setText(multiplier > 1 ? `x${multiplier}  ·  ${combo} CHAIN` : `${combo} CHAIN`);
    this.comboText.setColor(multiplier >= 4 ? PALETTE.crimsonGlow : multiplier >= 2 ? PALETTE.gold : PALETTE.goldPale);
    const w = 220;
    this.comboBar.clear();
    this.comboBar.fillStyle(HEX.navy700, 0.8).fillRoundedRect(-w / 2, 22, w, 8, 4);
    this.comboBar.fillStyle(multiplier >= 4 ? HEX.crimson : HEX.gold, 1).fillRoundedRect(-w / 2, 22, Math.max(8, w * progress), 8, 4);
  }

  pulseMultiplier() {
    this.combo.setScale(1.35);
    this.scene.tweens.add({ targets: this.combo, scale: 1, duration: 300, ease: 'Back.easeOut' });
  }

  update(dt) {
    if (this.displayScore !== this.targetScore) {
      const diff = this.targetScore - this.displayScore;
      this.displayScore += Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, dt * 14)));
      if (Math.abs(this.targetScore - this.displayScore) < 1) this.displayScore = this.targetScore;
      this.scoreText.setText(String(this.displayScore));
    }
  }

  setVisible(v) {
    for (const o of [this.scoreText, this.bestText, this.coinIcon, this.coinText, this.pauseButton.container]) o.setVisible(v);
    if (!v) this.combo.setAlpha(0);
  }
}

/** Pooled floating score popups ("+15 CLOSE!"). */
export class PopupTexts {
  constructor(scene, layer, size = 10) {
    this.scene = scene;
    this.items = Array.from({ length: size }, () => {
      const t = scene.add.text(0, 0, '', TEXT.popup).setOrigin(0.5).setVisible(false).setDepth(40);
      layer.add(t);
      return t;
    });
    this.index = 0;
  }

  show(x, y, text, color = PALETTE.goldPale, scale = 1) {
    const t = this.items[this.index];
    this.index = (this.index + 1) % this.items.length;
    this.scene.tweens.killTweensOf(t);
    t.setText(text).setColor(color).setPosition(x, y).setAlpha(1).setScale(0.6 * scale).setVisible(true);
    this.scene.tweens.add({ targets: t, scale: scale, duration: 160, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: t, y: y - 70, alpha: 0, delay: 380, duration: 520, ease: 'Quad.easeIn', onComplete: () => t.setVisible(false) });
  }
}
