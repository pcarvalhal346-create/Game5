import { type Key, t } from '../i18n/i18n';

/** Tutorial steps as bit flags stored in `SaveData.tutorial`. */
export const TUT = {
  flap: 1,
  reveal: 2,
  energy: 4,
  perfect: 8,
  crystal: 16,
  web: 32,
} as const;
export type TutStep = keyof typeof TUT;

/** Steps that make up the first-run lesson; until all are seen the course is gentler. */
export const TUT_CORE = TUT.flap | TUT.reveal | TUT.energy | TUT.perfect;

/**
 * Contextual first-run tutorial: short hints that appear once, exactly when
 * the mechanic they explain first matters. Nothing blocks play.
 */
export class Tutorial {
  constructor(
    private get: () => number,
    private set: (v: number) => void,
    private show: (text: string, duration: number) => void,
  ) {}

  /** True while the core lesson is unfinished (enables assist gaps). */
  get active(): boolean {
    return (this.get() & TUT_CORE) !== TUT_CORE;
  }

  seen(step: TutStep): boolean {
    return (this.get() & TUT[step]) !== 0;
  }

  /** Shows the hint for a step the first time it is requested. Returns true if shown. */
  trigger(step: TutStep, duration = 4200): boolean {
    if (this.seen(step)) return false;
    this.set(this.get() | TUT[step]);
    this.show(t(`tut.${step}` as Key), duration);
    return true;
  }

  reset(): void {
    this.set(0);
  }
}
