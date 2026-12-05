import { SCORING } from '../core/Config';

export interface GateOutcome {
  multiplier: number;
  multiplierChanged: boolean;
  /** Echo combo count reached on this gate (multiple of echoComboStep) or 0. */
  echoCombo: number;
  /** True when this gate grants a Super Echo. */
  superEcho: boolean;
}

/**
 * Perfect Flight & Echo Combo rules.
 * - Passing gates through the centre ("perfect") builds the multiplier.
 * - Any skilful gate (perfect or near miss) extends the echo combo chain.
 * - A sloppy gate drops the multiplier one level and breaks the chain.
 */
export class ComboSystem {
  perfectStreak = 0;
  chain = 0;
  multiplier = 1;
  bestChain = 0;
  bestMultiplier = 1;
  private out: GateOutcome = { multiplier: 1, multiplierChanged: false, echoCombo: 0, superEcho: false };

  reset(): void {
    this.perfectStreak = 0;
    this.chain = 0;
    this.multiplier = 1;
    this.bestChain = 0;
    this.bestMultiplier = 1;
  }

  /** Breaks the echo chain and the perfect streak (e.g. caught in a web). */
  breakChain(): void {
    this.chain = 0;
    this.perfectStreak = 0;
    this.multiplier = Math.max(1, this.multiplier - 1);
  }

  registerGate(perfect: boolean, nearMiss: boolean): GateOutcome {
    const o = this.out;
    const prevMult = this.multiplier;
    o.echoCombo = 0;
    o.superEcho = false;
    if (perfect) {
      this.perfectStreak++;
      if (this.perfectStreak % SCORING.perfectsPerMultiplier === 0) {
        this.multiplier = Math.min(SCORING.maxMultiplier, this.multiplier + 1);
      }
    } else {
      this.perfectStreak = 0;
      if (!nearMiss) this.multiplier = Math.max(1, this.multiplier - 1);
    }
    if (perfect || nearMiss) {
      this.chain++;
      if (this.chain % SCORING.echoComboStep === 0) o.echoCombo = this.chain;
      if (this.chain % SCORING.superEchoEveryCombo === 0) o.superEcho = true;
    } else {
      this.chain = 0;
    }
    if (this.chain > this.bestChain) this.bestChain = this.chain;
    if (this.multiplier > this.bestMultiplier) this.bestMultiplier = this.multiplier;
    o.multiplier = this.multiplier;
    o.multiplierChanged = prevMult !== this.multiplier;
    return o;
  }
}
