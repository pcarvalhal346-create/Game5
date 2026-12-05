/**
 * Generic object pool. Objects are created lazily by `factory`, handed out by
 * `obtain()` and returned with `release()`. `onObtain` / `onRelease` hooks let
 * callers reset state (e.g. enable / disable physics bodies).
 */
export class Pool {
  /**
   * @param {object} options
   * @param {() => any} options.factory
   * @param {(item: any) => void} [options.onObtain]
   * @param {(item: any) => void} [options.onRelease]
   * @param {number} [options.prewarm=0] objects created up front (avoids mid-run allocation hitches)
   * @param {number} [options.max=Infinity] hard cap on live + free objects
   */
  constructor({ factory, onObtain, onRelease, prewarm = 0, max = Infinity }) {
    this.factory = factory;
    this.onObtain = onObtain;
    this.onRelease = onRelease;
    this.max = max;
    this.free = [];
    this.active = new Set();
    this.created = 0;
    for (let i = 0; i < prewarm; i++) {
      const item = this.factory();
      this.created++;
      this.onRelease?.(item);
      this.free.push(item);
    }
  }

  /** @returns {any|null} null when the pool is at its cap. */
  obtain() {
    let item = this.free.pop();
    if (!item) {
      if (this.created >= this.max) return null;
      item = this.factory();
      this.created++;
    }
    this.active.add(item);
    this.onObtain?.(item);
    return item;
  }

  release(item) {
    if (!this.active.delete(item)) return false;
    this.onRelease?.(item);
    this.free.push(item);
    return true;
  }

  releaseAll() {
    for (const item of [...this.active]) this.release(item);
  }

  forEachActive(fn) {
    for (const item of this.active) fn(item);
  }

  get activeCount() {
    return this.active.size;
  }
}
