import { expect, it } from 'vitest';
import { wrapAngle } from '../src/core/math';
import { RaceManager } from '../src/race/RaceManager';
import { TrackPath } from '../src/track/TrackPath';

const path = new TrackPath();
/** Someone who only steers, 220 ms late, and taps nitro whenever there is some. Never brakes. */
function casual(cruise: boolean, nitro: boolean) {
  const r = new RaceManager(path), car = r.player.car, c = car.controls, queue: Array<{ t: number; steer: number }> = [];
  let hits = 0, hard = 0;
  r.cruise = cruise;
  r.start();
  for (let t = 0; r.phase !== 'finished' && t < 120 * 400; t++) {
    if (t % 6 === 0) {
      const i = path.indexAt(car.hit.s + 7 + car.speed * 0.45), err = wrapAngle(Math.atan2(path.x[i] - car.x, -(path.z[i] - car.z)) - car.heading) - car.yawRate * 0.2;
      queue.push({ t: t + 26, steer: Math.max(-1, Math.min(1, err * 5)) });
    }
    while (queue.length && queue[0].t <= t) c.steer = queue.shift()!.steer;
    c.throttle = 1; c.nitro = nitro && car.nitro > (car.boosting ? 0 : 0.3);
    r.step(1 / 120);
    if (car.impact > 1.5) { hits++; if (car.impact > 6) hard++; }
    car.impact = 0;
  }
  return { time: r.player.finishTime, place: r.player.place, hits, hard };
}
it('automatic gas lets someone who never brakes race without crashing around the lap', () => {
  const without = casual(false, true), steer = casual(true, false), tap = casual(true, true);
  if (process.env.SHOW) throw new Error(JSON.stringify({ without, steer, tap }));
  for (const r of [steer, tap]) { expect(r.time).toBeGreaterThan(0); expect(r.place).toBeLessThanOrEqual(3); expect(r.hard).toBeLessThan(8); }
  expect(tap.hard).toBeLessThan(without.hard / 2);
});
