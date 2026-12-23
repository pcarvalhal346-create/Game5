import { clamp } from './math';
import type { Controls } from '../vehicle/Vehicle';

export type Action = 'camera' | 'reset' | 'pause' | 'confirm' | 'up' | 'down';
const KEYS: Record<string, 'up' | 'down' | 'left' | 'right' | 'hand' | 'nitro'> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hand', ShiftLeft: 'nitro', ShiftRight: 'nitro', KeyN: 'nitro',
};
const ACTIONS: Record<string, Action> = { KeyC: 'camera', KeyR: 'reset', Escape: 'pause', KeyP: 'pause' };
const PAD: Array<[number, Action]> = [[3, 'camera'], [2, 'reset'], [9, 'pause'], [0, 'confirm'], [12, 'up'], [13, 'down']];

/** Keyboard, gamepad and touch merged into one set of car controls plus one-shot actions. */
export class Input {
  private readonly held = { up: false, down: false, left: false, right: false, hand: false, nitro: false };
  /** `auto`: driving by touch, where the car accelerates by itself unless braking. */
  readonly touch = { active: false, auto: false, steer: 0, brake: false, drift: false, nitro: false }; // nitro is a tap: it stays on until spent, braked or tapped again
  private readonly padPrev = new Uint8Array(20);
  onAction: (a: Action) => void = () => {};
  onGesture: () => void = () => {};

  constructor() {
    window.addEventListener('keydown', (e) => {
      const onButton = e.target instanceof HTMLButtonElement;
      const k = KEYS[e.code];
      if (k) { this.held[k] = true; this.touch.auto = false; if (!onButton) e.preventDefault(); }
      this.onGesture();
      if (!e.repeat && ACTIONS[e.code]) this.onAction(ACTIONS[e.code]);
      if (!e.repeat && (e.code === 'ArrowUp' || e.code === 'KeyW')) this.onAction('up');
      if (!e.repeat && (e.code === 'ArrowDown' || e.code === 'KeyS')) this.onAction('down');
    });
    window.addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) this.held[k] = false; });
    window.addEventListener('blur', () => this.release());
    window.addEventListener('pointerdown', () => this.onGesture());
    window.addEventListener('pointerup', () => this.onGesture()); // iOS only unlocks audio on release
  }
  release() {
    this.held.up = this.held.down = this.held.left = this.held.right = this.held.hand = this.held.nitro = false;
    Object.assign(this.touch, { steer: 0, brake: false, drift: false, nitro: false });
  }

  /** Reads all devices into `out`. Call once per rendered frame. */
  poll(out: Controls) {
    const h = this.held, t = this.touch;
    out.throttle = h.up || (t.auto && !t.brake) ? 1 : 0;
    out.brake = h.down || t.brake ? 1 : 0;
    out.steer = clamp((h.right ? 1 : 0) - (h.left ? 1 : 0) + t.steer, -1, 1);
    out.handbrake = h.hand || t.drift;
    out.nitro = h.nitro || t.nitro;
    const pads = navigator.getGamepads?.() ?? [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const b = (i: number) => p.buttons[i]?.value ?? 0;
      const x = p.axes[0] ?? 0, dead = 0.12;
      const s = Math.abs(x) < dead ? b(15) - b(14) : Math.sign(x) * ((Math.abs(x) - dead) / (1 - dead)) ** 1.35;
      if (Math.abs(s) > Math.abs(out.steer)) out.steer = clamp(s, -1, 1);
      out.throttle = Math.max(out.throttle, b(7), b(0));
      out.brake = Math.max(out.brake, b(6));
      out.handbrake ||= b(1) > 0.5 || b(5) > 0.5;
      out.nitro ||= b(4) > 0.5;
      for (const [i, a] of PAD) { const now = b(i) > 0.5 ? 1 : 0; if (now && !this.padPrev[i]) this.onAction(a); this.padPrev[i] = now; }
      break;
    }
  }
}
