import { EventBus } from '../core/EventBus.js';

const DEFAULT_KEYS = {
  action: ['Space', 'ArrowUp', 'KeyW', 'Enter', 'NumpadEnter'],
  pause: ['Escape', 'KeyP'],
  ability: ['KeyE', 'ShiftLeft', 'ShiftRight'],
};

/**
 * Unifies touch, mouse and keyboard into semantic actions for one scene:
 *   'action'  – tap anywhere / Space / Up / W / Enter (the one-touch control)
 *   'pause'   – Esc / P
 *   'ability' – E / Shift (reserved for the optional ability button)
 *
 * Taps that land on interactive UI (buttons) are ignored so pressing "pause"
 * never also makes the character jump. All listeners are removed automatically
 * when the scene shuts down, which prevents duplicate handlers after restarts.
 */
export class InputController {
  /**
   * @param {Phaser.Scene} scene
   * @param {{keys?: Partial<typeof DEFAULT_KEYS>, ignoreInteractive?: boolean}} [options]
   */
  constructor(scene, { keys = {}, ignoreInteractive = true } = {}) {
    this.scene = scene;
    this.keys = { ...DEFAULT_KEYS, ...keys };
    this.ignoreInteractive = ignoreInteractive;
    this.enabled = true;
    this.bus = new EventBus();

    this.onPointerDown = (pointer, currentlyOver) => {
      if (!this.enabled) return;
      if (this.ignoreInteractive && currentlyOver && currentlyOver.length > 0) return;
      this.bus.emit('action', { source: 'pointer', pointer });
    };
    this.onKeyDown = (event) => {
      if (!this.enabled || event.repeat) return;
      for (const [action, codes] of Object.entries(this.keys)) {
        if (codes.includes(event.code)) {
          this.bus.emit(action, { source: 'keyboard', event });
          return;
        }
      }
    };

    scene.input.on('pointerdown', this.onPointerDown);
    if (scene.input.keyboard) {
      scene.input.keyboard.on('keydown', this.onKeyDown);
      // Stop the page from scrolling when these keys are pressed.
      scene.input.keyboard.addCapture('SPACE,UP,DOWN');
    }
    scene.events.once('shutdown', this.destroy, this);
  }

  /** @returns {() => void} unsubscribe */
  on(action, fn) {
    return this.bus.on(action, fn);
  }

  destroy() {
    if (!this.scene) return;
    this.scene.input?.off('pointerdown', this.onPointerDown);
    this.scene.input?.keyboard?.off('keydown', this.onKeyDown);
    this.scene.events.off('shutdown', this.destroy, this);
    this.bus.clear();
    this.scene = null;
  }
}
