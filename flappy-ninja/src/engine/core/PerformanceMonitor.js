/**
 * Watches frame times and reports a quality level so games can scale down
 * optional effects (particle counts, ambient emitters) on slow devices.
 */
export class PerformanceMonitor {
  constructor({ sampleSeconds = 2, lowFps = 50, recoverFps = 58 } = {}) {
    this.sampleSeconds = sampleSeconds;
    this.lowFps = lowFps;
    this.recoverFps = recoverFps;
    this.elapsed = 0;
    this.frames = 0;
    this.quality = 1;
    this.fps = 60;
  }

  /** @returns {boolean} true when the quality level changed. */
  update(deltaMs) {
    this.elapsed += deltaMs / 1000;
    this.frames++;
    if (this.elapsed < this.sampleSeconds) return false;
    this.fps = this.frames / this.elapsed;
    this.elapsed = 0;
    this.frames = 0;
    const before = this.quality;
    if (this.fps < this.lowFps) this.quality = Math.max(0.4, this.quality - 0.2);
    else if (this.fps > this.recoverFps) this.quality = Math.min(1, this.quality + 0.1);
    return before !== this.quality;
  }
}
