export type QualitySetting = 'auto' | 'low' | 'medium' | 'high';

export interface QualityProfile {
  level: 0 | 1 | 2;
  maxPixelRatio: number;
  postFX: boolean;
  bloomScale: number;
  particles: number;
}

const PROFILES: QualityProfile[] = [
  { level: 0, maxPixelRatio: 1, postFX: false, bloomScale: 0, particles: 0.45 },
  { level: 1, maxPixelRatio: 1.5, postFX: true, bloomScale: 0.4, particles: 0.75 },
  { level: 2, maxPixelRatio: 2, postFX: true, bloomScale: 0.5, particles: 1 },
];

/**
 * Picks an initial quality preset from device hints, then adapts resolution
 * (dynamic pixel ratio) and, in "auto" mode, the preset itself based on the
 * measured frame time.
 */
export class PerformanceManager {
  setting: QualitySetting = 'auto';
  profile: QualityProfile = PROFILES[2];
  /** Resolution scale applied on top of the profile's max pixel ratio. */
  scale = 1;
  fps = 60;
  private acc = 0;
  private frames = 0;
  private slowWindows = 0;
  private fastWindows = 0;
  onChange: (() => void) | null = null;

  static detectLevel(): 0 | 1 | 2 {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const cores = navigator.hardwareConcurrency || 4;
    const mem = nav.deviceMemory ?? 4;
    if (mobile && (cores <= 4 || mem <= 3)) return 0;
    if (mobile) return 1;
    return 2;
  }

  configure(setting: QualitySetting): void {
    this.setting = setting;
    const level = setting === 'auto' ? PerformanceManager.detectLevel() : setting === 'low' ? 0 : setting === 'medium' ? 1 : 2;
    this.profile = PROFILES[level];
    this.scale = 1;
    this.slowWindows = this.fastWindows = 0;
    this.onChange?.();
  }

  pixelRatio(): number {
    const dpr = Math.min(window.devicePixelRatio || 1, this.profile.maxPixelRatio);
    return Math.max(0.6, dpr * this.scale);
  }

  /** Feed raw frame deltas. Returns true when the render resolution changed. */
  sample(dt: number): boolean {
    this.acc += dt;
    this.frames++;
    if (this.acc < 1.5) return false;
    this.fps = this.frames / this.acc;
    this.acc = 0;
    this.frames = 0;
    let changed = false;
    if (this.fps < 48) {
      this.slowWindows++;
      this.fastWindows = 0;
      if (this.scale > 0.6) {
        this.scale = Math.max(0.6, this.scale - 0.1);
        changed = true;
      } else if (this.setting === 'auto' && this.slowWindows >= 3 && this.profile.level > 0) {
        this.profile = PROFILES[this.profile.level - 1];
        this.scale = 0.9;
        this.slowWindows = 0;
        this.onChange?.();
        changed = true;
      }
    } else if (this.fps > 58) {
      this.fastWindows++;
      this.slowWindows = 0;
      if (this.fastWindows >= 3 && this.scale < 1) {
        this.scale = Math.min(1, this.scale + 0.1);
        this.fastWindows = 0;
        changed = true;
      }
    }
    return changed;
  }

  /** Throws away measurements taken while the tab was hidden / paused. */
  resetWindow(): void {
    this.acc = 0;
    this.frames = 0;
  }
}
