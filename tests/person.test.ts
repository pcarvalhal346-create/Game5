import { expect, it } from 'vitest';
import { wrapAngle } from '../src/core/math';
import { RaceManager } from '../src/race/RaceManager';
import { TrackPath } from '../src/track/TrackPath';

/** A person on a keyboard: on/off keys, looks 20 times a second, reacts 120 ms late. */
it('a careful person can win on NORMAL without crashing around the lap', () => {
  const p = new TrackPath(), r = new RaceManager(p), car = r.player.car, c = car.controls, queue: Array<{ t: number; steer: number; gas: boolean; brake: boolean }> = [];
  let hard = 0, slides = 0;
  r.start();
  for (let t = 0; r.phase !== 'finished' && t < 120 * 300; t++) {
    if (t % 6 === 0) {
      const v = car.speed, s = car.hit.s, i = p.indexAt(s + 7 + v * 0.5);
      const err = wrapAngle(Math.atan2(p.x[i] - car.x, -(p.z[i] - car.z)) - car.heading) - car.yawRate * 0.2;
      let limit = 90;
      for (let d = 5; d < 12 + (v * v) / 26; d += 8) { const k = Math.abs(p.curvatureAt(s + d)); if (k > 0.002) limit = Math.min(limit, Math.sqrt(13 / k + 24 * Math.max(0, d - 15))); }
      queue.push({ t: t + 14, steer: err > 0.035 ? 1 : err < -0.035 ? -1 : 0, gas: v < limit, brake: v > limit + 3 });
    }
    while (queue.length && queue[0].t <= t) { const k = queue.shift()!; c.steer = k.steer; c.throttle = k.gas ? 1 : 0; c.brake = k.brake ? 1 : 0; }
    r.step(1 / 120);
    if (car.drifting) slides++;
    if (car.impact > 6) hard++;
    car.impact = 0;
  }
  expect(r.player.finishTime).toBeGreaterThan(0);
  expect(r.player.place).toBeLessThanOrEqual(2);
  expect(hard).toBeLessThan(5);
  expect(slides).toBe(0); // braking in a bend must never start a slide on its own
});
