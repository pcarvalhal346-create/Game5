import { OverlayScene } from './OverlayScene.js';
import { Button } from '../games/ninja/ui/Button.js';
import { TEXT } from '../games/ninja/ui/theme.js';
import { services } from '../games/ninja/services.js';

export class PauseScene extends OverlayScene {
  constructor() {
    super('Pause');
  }

  create() {
    this.closing = false;
    this.createPanel({ title: 'PAUSED', height: 700 });
    const sound = (n) => services.audio.play(n);
    this.addToPanel(
      new Button(this, { x: 0, y: -110, texture: 'btn-primary', label: 'RESUME', icon: 'icon-play', onClick: () => this.resumeGame(), sound }),
      new Button(this, { x: 0, y: 10, label: 'RESTART', icon: 'icon-retry', style: TEXT.buttonSmall, onClick: () => this.restart(), sound }),
      new Button(this, { x: 0, y: 120, label: 'SETTINGS', icon: 'icon-gear', style: TEXT.buttonSmall, onClick: () => this.settings(), sound }),
      new Button(this, { x: 0, y: 230, label: 'MENU', icon: 'icon-home', style: TEXT.buttonSmall, onClick: () => this.menu(), sound }),
    );
    this.input.keyboard?.on('keydown', (e) => {
      if (this.scene.isActive('Settings')) return;
      if (['Escape', 'KeyP', 'Space', 'Enter'].includes(e.code)) this.resumeGame();
    });
  }

  resumeGame() {
    if (this.closing) return;
    this.closing = true;
    this.scene.stop();
    this.scene.resume('Game');
  }

  restart() {
    if (this.closing) return;
    this.closing = true;
    services.audio.unduckMusic();
    const game = this.scene.get('Game');
    this.scene.stop();
    game.scene.restart();
  }

  settings() {
    this.scene.launch('Settings', { from: 'Pause' });
    this.scene.pause();
  }

  menu() {
    if (this.closing) return;
    this.closing = true;
    services.audio.unduckMusic();
    this.scene.stop('Game');
    this.scene.start('Menu');
  }
}
