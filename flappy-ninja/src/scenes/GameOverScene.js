import { OverlayScene } from './OverlayScene.js';
import { Button } from '../games/ninja/ui/Button.js';
import { GAME_CONFIG } from '../games/ninja/config/gameConfig.js';
import { PALETTE } from '../games/ninja/config/palette.js';
import { TEXT } from '../games/ninja/ui/theme.js';
import { services } from '../games/ninja/services.js';

/** Results overlay with instant restart (button, tap on RETRY, Space / Enter). */
export class GameOverScene extends OverlayScene {
  constructor() {
    super('GameOver');
  }

  init(summary) {
    this.summary = summary;
  }

  create() {
    const s = this.summary;
    this.closing = false;
    this.inputLocked = true;
    this.time.delayedCall(GAME_CONFIG.feel.restartInputLockMs, () => (this.inputLocked = false));

    this.createPanel({ title: 'DEFEATED', height: 860, titleColor: PALETTE.crimsonGlow });
    const p = this.panel;

    const scoreLabel = this.add.text(0, -250, 'SCORE', TEXT.label).setOrigin(0.5);
    const scoreValue = this.add.text(0, -180, '0', { ...TEXT.score, fontSize: '104px' }).setOrigin(0.5);
    p.add([scoreLabel, scoreValue]);
    this.tweens.addCounter({
      from: 0,
      to: s.score,
      duration: Math.min(900, 200 + s.score * 2),
      ease: 'Quad.easeOut',
      onUpdate: (tw) => scoreValue.setText(String(Math.round(tw.getValue()))),
    });

    if (s.newBest && s.score > 0) {
      const badge = this.add.text(0, -105, '★ NEW BEST ★', { ...TEXT.popup, color: PALETTE.gold, fontSize: '38px' }).setOrigin(0.5);
      p.add(badge);
      this.tweens.add({ targets: badge, scale: 1.12, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else {
      p.add(this.add.text(0, -105, `BEST  ${s.best}`, TEXT.hint).setOrigin(0.5));
    }

    const rows = [
      ['GATES', s.gates],
      ['NEAR MISSES', s.nearMisses],
      ['FOES DEFEATED', s.kills ?? 0],
      ['BEST CHAIN', s.bestCombo],
      ['COINS', `+${s.coins}`],
    ];
    rows.forEach(([label, value], i) => {
      const y = -40 + i * 48;
      p.add(this.add.text(-230, y, label, TEXT.label).setOrigin(0, 0.5));
      p.add(this.add.text(230, y, String(value), { ...TEXT.value, fontSize: '34px' }).setOrigin(1, 0.5));
    });

    const sound = (n) => services.audio.play(n);
    this.addToPanel(
      new Button(this, { x: 0, y: 250, texture: 'btn-primary', label: 'RETRY', icon: 'icon-retry', onClick: () => this.retry(), sound }),
      new Button(this, { x: -112, y: 362, texture: 'btn-small', icon: 'icon-home', iconScale: 0.6, onClick: () => this.menu(), sound }),
      new Button(this, { x: 112, y: 362, texture: 'btn-small', icon: 'icon-gear', iconScale: 0.6, onClick: () => this.settings(), sound }),
    );
    this.add.text(this.scale.width / 2, this.scale.height / 2 + 480, 'tap RETRY · space to fly again', TEXT.small).setOrigin(0.5).setAlpha(0.75);

    this.input.keyboard?.on('keydown', (e) => {
      if (this.scene.isActive('Settings')) return;
      if (['Space', 'Enter', 'NumpadEnter', 'ArrowUp', 'KeyW'].includes(e.code)) this.retry();
      if (e.code === 'Escape') this.menu();
    });
    window.__flappyNinja && (window.__flappyNinja.gameOverScene = this);
  }

  retry() {
    if (this.closing || this.inputLocked) return;
    this.closing = true;
    const game = this.scene.get('Game');
    this.scene.stop();
    game.scene.restart();
  }

  menu() {
    if (this.closing || this.inputLocked) return;
    this.closing = true;
    this.scene.stop('Game');
    this.scene.start('Menu');
  }

  settings() {
    if (this.inputLocked) return;
    this.scene.launch('Settings', { from: 'GameOver' });
    this.scene.pause();
  }
}
