import { OverlayScene } from './OverlayScene.js';
import { Button } from '../games/ninja/ui/Button.js';
import { Slider, Toggle } from '../games/ninja/ui/Slider.js';
import { PALETTE } from '../games/ninja/config/palette.js';
import { TEXT } from '../games/ninja/ui/theme.js';
import { services, settings } from '../games/ninja/services.js';

/** Settings overlay: volumes, haptics, screen shake, progress reset. Persists immediately. */
export class SettingsScene extends OverlayScene {
  constructor() {
    super('Settings');
  }

  init(data) {
    this.from = data?.from ?? 'Menu';
  }

  create() {
    this.audio = services.audio;
    this.createPanel({ title: 'SETTINGS', height: 940 });
    const s = settings();
    const save = () => services.save.save();
    const p = this.panel;

    const music = new Slider(this, {
      x: 0,
      y: -200,
      label: 'MUSIC',
      value: s.musicVolume,
      onChange: (v) => {
        s.musicVolume = v;
        services.audio.setVolume('music', v);
        save();
      },
    });
    const sfx = new Slider(this, {
      x: 0,
      y: -80,
      label: 'EFFECTS',
      value: s.sfxVolume,
      onChange: (v) => {
        s.sfxVolume = v;
        services.audio.setVolume('sfx', v);
        services.audio.play('coin');
        save();
      },
    });
    const haptics = new Toggle(this, {
      x: 0,
      y: 20,
      label: 'VIBRATION',
      value: s.haptics,
      onChange: (v) => {
        s.haptics = v;
        services.haptics.enabled = v;
        if (v) services.haptics.medium();
        save();
      },
    });
    const shake = new Toggle(this, {
      x: 0,
      y: 100,
      label: 'SCREEN SHAKE',
      value: s.screenShake,
      onChange: (v) => {
        s.screenShake = v;
        save();
      },
    });
    p.add([music.container, sfx.container, haptics.container, shake.container]);

    this.resetArmed = false;
    const sound = (n) => services.audio.play(n);
    this.resetButton = new Button(this, { x: 0, y: 215, texture: 'btn-secondary', label: 'RESET PROGRESS', style: TEXT.buttonSmall, onClick: () => this.reset(), sound });
    this.addToPanel(this.resetButton, new Button(this, { x: 0, y: 330, texture: 'btn-primary', label: 'DONE', icon: 'icon-back', onClick: () => this.close(), sound }));
    const note = services.save.persistent ? 'Progress is saved on this device.' : 'Storage unavailable: progress is not saved.';
    p.add(this.add.text(0, 418, note, { ...TEXT.small, fontSize: '20px' }).setOrigin(0.5).setAlpha(0.7));

    this.input.keyboard?.on('keydown', (e) => e.code === 'Escape' && this.close());
  }

  reset() {
    if (!this.resetArmed) {
      this.resetArmed = true;
      this.resetButton.setLabel('TAP AGAIN TO CONFIRM');
      this.resetButton.text.setColor(PALETTE.crimsonGlow);
      this.time.delayedCall(2500, () => {
        if (!this.resetArmed) return;
        this.resetArmed = false;
        this.resetButton.setLabel('RESET PROGRESS');
        this.resetButton.text.setColor(PALETTE.white);
      });
      return;
    }
    this.resetArmed = false;
    const keep = { ...settings() };
    services.save.reset();
    Object.assign(services.save.data.settings, keep);
    services.save.data.profile.createdAt = Date.now();
    services.save.save();
    this.progressReset = true;
    this.resetButton.setLabel('PROGRESS RESET');
    this.resetButton.text.setColor(PALETTE.white);
  }

  close() {
    services.audio.play('uiBack');
    this.scene.stop();
    if (this.from === 'Menu' && this.progressReset) this.scene.get('Menu').scene.restart();
    else this.scene.resume(this.from);
  }
}
