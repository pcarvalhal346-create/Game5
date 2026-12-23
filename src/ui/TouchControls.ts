import { stage, stageX } from './stage';
import type { Input } from '../core/Input';
import { clamp } from '../core/math';
import { zone } from './Hud';

/** On-screen controls for phones: analogue steering under the left thumb, nitro, drift and brake under the right. The car accelerates by itself. */
export class TouchControls {
  readonly root: HTMLElement;
  private readonly nitro: HTMLElement;
  private shown = '';
  constructor(input: Input) {
    const el = (this.root = document.createElement('div'));
    el.id = 'touch';
    el.innerHTML = '<div class="steer"><i></i><span>◀</span><span>▶</span></div><div class="pedals"><button class="drift" aria-label="Derrapar">DRIFT</button><button class="brake" aria-label="Travar">TRAVÃO</button><button class="nitro" aria-label="Nitro">NITRO</button></div>';
    stage.el.append(el);
    const t = input.touch;
    const zone = el.querySelector<HTMLElement>('.steer')!, knob = zone.querySelector<HTMLElement>('i')!;
    let id = -1, origin = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const range = 62, d = stageX(e) - origin;
      if (Math.abs(d) > range) origin = stageX(e) - Math.sign(d) * range; // the stick follows a long drag
      const v = clamp(d / range, -1, 1);
      t.steer = Math.sign(v) * Math.abs(v) ** 1.25;
      knob.style.transform = `translateX(${v * range}px)`;
    };
    const end = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; t.steer = 0; knob.style.transform = ''; } };
    zone.addEventListener('pointerdown', (e) => { id = e.pointerId; origin = stageX(e); zone.setPointerCapture(id); move(e); });
    zone.addEventListener('pointermove', move);
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    for (const k of ['brake', 'drift'] as const) {
      const b = el.querySelector<HTMLElement>('.' + k)!;
      const set = (v: boolean) => { t[k] = v; b.classList.toggle('on', v); };
      b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); set(true); });
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => set(false));
    }
    this.nitro = el.querySelector<HTMLElement>('.nitro')!;
    this.nitro.addEventListener('pointerdown', () => { t.nitro = true; });
    el.addEventListener('pointerdown', () => { t.auto = true; }, true);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    const coarse = matchMedia('(pointer: coarse)').matches;
    const show = () => { t.active = t.auto = true; document.body.classList.add('touch'); window.dispatchEvent(new Event('resize')); };
    if (coarse) show();
    window.addEventListener('touchstart', show, { once: true, passive: true });
  }
  /** The ring around the button is the tank. */
  tank(level: number, ready: boolean, lit: boolean, from = 0, to = 0, stage = 0) {
    const s = level.toFixed(2) + ready + lit + from.toFixed(2) + stage;
    if (s === this.shown) return;
    this.shown = s;
    this.nitro.style.setProperty('--n', level.toFixed(2));
    this.nitro.classList.toggle('ready', ready); this.nitro.classList.toggle('lit', lit);
    zone(this.nitro, level, from, to, lit ? stage : 0);
  }
}
