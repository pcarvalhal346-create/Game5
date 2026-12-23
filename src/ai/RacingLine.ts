import { TUNING } from '../config/tuning';
import { clamp, mod, wrapAngle } from '../core/math';
import type { TrackPath } from '../track/TrackPath';

/** Smoothed line through the corners plus the speed it can carry (pre-braking included). */
export class RacingLine {
  readonly offset: Float32Array;
  readonly speed: Float32Array;

  constructor(private path: TrackPath) {
    const n = path.n;
    const limit = TUNING.track.halfWidth - 2.2;
    const o = (this.offset = new Float32Array(n));
    // Elastic band: pull each point toward the middle of its neighbours, at
    // several scales, staying on the asphalt.
    for (const [gap, passes] of [[24, 60], [12, 120], [6, 160], [3, 60]] as const) {
      for (let pass = 0; pass < passes; pass++) for (let i = 0; i < n; i++) {
        const a = mod(i - gap, n), b = (i + gap) % n;
        const mx = (this.px(a) + this.px(b)) / 2 - path.x[i], mz = (this.pz(a) + this.pz(b)) / 2 - path.z[i];
        o[i] += (clamp(mx * path.rx[i] + mz * path.rz[i], -limit, limit) - o[i]) * 0.5;
      }
    }
    const v = (this.speed = new Float32Array(n));
    const g = 5;
    for (let i = 0; i < n; i++) {
      const a = mod(i - g, n), b = (i + g) % n;
      const x1 = this.px(i) - this.px(a), z1 = this.pz(i) - this.pz(a), x2 = this.px(b) - this.px(i), z2 = this.pz(b) - this.pz(i);
      const turn = Math.abs(wrapAngle(Math.atan2(x2, -z2) - Math.atan2(x1, -z1)));
      const k = turn / ((Math.hypot(x1, z1) + Math.hypot(x2, z2)) / 2);
      v[i] = Math.min(75, Math.sqrt(TUNING.ai.lateral / Math.max(k, 1e-4)));
    }
    // Two backward passes: slow down early enough for what comes next.
    for (let k = n * 2 - 1; k >= 0; k--) {
      const i = k % n, j = (i + 1) % n;
      v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * TUNING.ai.brake * path.ds));
    }
  }
  private px(i: number) { return this.path.x[i] + this.path.rx[i] * this.offset[i]; }
  private pz(i: number) { return this.path.z[i] + this.path.rz[i] * this.offset[i]; }
}
