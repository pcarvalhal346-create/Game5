/** Resource meter (e.g. shadow energy). Pure. */
export class EnergyMeter {
  /**
   * @param {object} [options]
   * @param {number} [options.max=100]
   * @param {number} [options.start=0]
   * @param {(value:number, delta:number) => void} [options.onChange]
   */
  constructor({ max = 100, start = 0, onChange = () => {} } = {}) {
    this.max = max;
    this.value = Math.min(max, start);
    this.onChange = onChange;
  }

  get ratio() {
    return this.value / this.max;
  }

  add(amount) {
    const before = this.value;
    this.value = Math.max(0, Math.min(this.max, this.value + amount));
    if (this.value !== before) this.onChange(this.value, this.value - before);
    return this.value - before;
  }

  canSpend(cost) {
    return this.value >= cost;
  }

  spend(cost) {
    if (!this.canSpend(cost)) return false;
    this.add(-cost);
    return true;
  }

  reset(value = 0) {
    this.value = Math.min(this.max, value);
    this.onChange(this.value, 0);
  }
}
