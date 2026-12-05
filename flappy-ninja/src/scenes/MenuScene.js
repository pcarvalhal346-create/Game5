import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../games/ninja/config/gameConfig.js';
import { PALETTE } from '../games/ninja/config/palette.js';
import { BambooForest } from '../games/ninja/environments/BambooForest.js';
import { Ninja } from '../games/ninja/characters/Ninja.js';
import { Button } from '../games/ninja/ui/Button.js';
import { TEXT } from '../games/ninja/ui/theme.js';
import { services } from '../games/ninja/services.js';
import { getSafeAreaInGame } from '../engine/core/SafeArea.js';

const C = GAME_CONFIG;

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    const { width: W, height: H } = C;
    this.leaving = false;
    const layer = this.add.layer();
    this.environment = new BambooForest(this, layer, { width: W, height: H, groundY: C.layout.groundY });
    this.ninja = new Ninja(this, { x: W / 2, y: 640, physics: C.physics, layer, withBody: false });
    this.ninja.sprite.setScale(1.3);
    this.add.image(0, 0, 'vignette').setOrigin(0);

    const safe = getSafeAreaInGame(this.scale);
    const top = safe.top;
    this.add.image(W / 2, top + 250, 'ui-brush').setAlpha(0.9).setScale(1.05, 1.5);
    this.add.text(W / 2, top + 205, 'FLAPPY', { ...TEXT.title, fontSize: '96px' }).setOrigin(0.5);
    this.add.text(W / 2, top + 305, 'NINJA', { ...TEXT.title, fontSize: '112px', color: PALETTE.goldPale }).setOrigin(0.5);

    const stats = services.save.data.stats;
    this.add.text(W / 2, top + 400, `BEST  ${stats.bestScore}`, TEXT.hint).setOrigin(0.5);
    this.add.sprite(W / 2 - 60, top + 452, 'coin', 0).setScale(0.8);
    this.add.text(W / 2 - 30, top + 452, String(stats.coins), TEXT.hud).setOrigin(0, 0.5);

    const sound = (n) => services.audio.play(n);
    this.playButton = new Button(this, { x: W / 2, y: 900, texture: 'btn-primary', label: 'PLAY', icon: 'icon-play', onClick: () => this.play(), sound });
    this.tweens.add({ targets: this.playButton.container, scale: 1.04, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    new Button(this, { x: W / 2, y: 1030, texture: 'btn-secondary', label: 'SETTINGS', icon: 'icon-gear', style: TEXT.buttonSmall, onClick: () => this.openSettings(), sound });

    const footer = services.saveWarning ?? 'Phase 1 preview · more ninjas, foes & realms coming';
    this.add.text(W / 2, H - 40 - safe.bottom, footer, { ...TEXT.small, fontSize: '20px', align: 'center', wordWrap: { width: W - 80 } }).setOrigin(0.5).setAlpha(0.7);

    this.input.keyboard?.on('keydown', (e) => {
      if (['Space', 'Enter', 'NumpadEnter'].includes(e.code)) this.play();
    });
    this.onPostUpdate = (_t, delta) => this.ninja.postStep(Math.min(delta, 50) / 1000);
    this.events.on('postupdate', this.onPostUpdate);
    this.events.once('shutdown', () => this.events.off('postupdate', this.onPostUpdate));

    services.audio.setIntensity(0.2);
    services.audio.startMusic();
    this.cameras.main.fadeIn(300, 5, 7, 15);
    window.__flappyNinja && (window.__flappyNinja.menuScene = this);
  }

  play() {
    if (this.leaving || this.scene.isActive('Settings')) return;
    this.leaving = true;
    this.cameras.main.fadeOut(220, 5, 7, 15);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Game'));
  }

  openSettings() {
    if (this.scene.isActive('Settings')) return;
    this.scene.launch('Settings', { from: 'Menu' });
    this.scene.pause();
  }

  update(_time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    this.ninja.wind = 220;
    this.ninja.hover(dt, 16);
    this.environment.update(dt, 160);
  }
}
