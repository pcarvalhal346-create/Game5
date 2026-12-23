// Plays full races through the real keyboard path, like a person: on/off keys, late reactions.
// node scripts/play.mjs [careful|drift|clumsy|city] [screenshot folder]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const only = process.argv[2], out = process.argv[3] ?? 'screenshots';
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4950 }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function play(style) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const car = { careful: 'maresia', drift: 'sardinha', clumsy: 'farol', city: 'corvo' }[style], track = style === 'city' ? 'cidade' : 'costa';
  await page.addInitScript((save) => localStorage.setItem('atlantic-rush-96', JSON.stringify(save)), { quality: 'media', car, track });
  await page.goto(server.resolvedUrls.local[0] + '?test');
  await page.waitForFunction(() => window.game?.menus?.screen === 'main', null, { timeout: 90000 });
  await page.keyboard.press('Enter');
  await page.evaluate((style) => {
    const g = window.game, r = g.race, p = g.path, car = r.player.car;
    g.renderer.setAnimationLoop(null);
    const held = {};
    const key = (code, on) => { if (!!held[code] === on) return; held[code] = on; window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code })); };
    const log = (window.log = { hits: 0, hard: 0, offroad: 0, stuck: 0, resets: 0, wrong: 0, top: 0, drift: 0, nitro: 0, bursts: 0, passes: 0, swept: 0, maxSlip: 0, spins: 0, laps: [], places: [], bad: [], camera: 0 });
    const skill = { careful: { grip: 13, react: 14, look: 0.5 }, drift: { grip: 15, react: 14, look: 0.5 }, clumsy: { grip: 22, react: 30, look: 0.35 }, city: { grip: 13, react: 14, look: 0.5 } }[style];
    const over = r.events.onOvertake; r.events.onOvertake = (e) => { if (e.human) log.passes++; over(e); };
    const sweep = r.events.onSweep; r.events.onSweep = (e, v, n) => { if (e.human) log.swept++; sweep(e, v, n); };
    let aim = 0; // sideways place chosen to pass the traffic
    const queue = []; let tick = 0, slow = 0, lastLap = 0, spin = false;
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    window.drive = (seconds) => {
      for (let i = 0; i < seconds * 120 && r.phase !== 'finished'; i++, tick++) {
        if (tick % 6 === 0) { // look at the road 20 times per second, act `react` ticks later
          const v = car.speed, h = car.hit, ahead = 7 + v * skill.look, q = p.indexAt(h.s + ahead);
          let want = 0;
          for (const o of r.traffic.list) { const gap = ((o.hit.s - h.s + p.length * 1.5) % p.length) - p.length / 2; if (o.wreck <= 0 && gap > -4 && gap < 75 && Math.abs(o.hit.lat - want) < 3) want = Math.max(-6, Math.min(6, o.hit.lat + (o.hit.lat > 0 ? -3.4 : 3.4))); }
          aim += Math.max(-0.35, Math.min(0.35, want - aim));
          const err = wrap(Math.atan2(p.x[q] + p.rx[q] * aim - car.x, -(p.z[q] + p.rz[q] * aim - car.z)) - car.heading) - car.yawRate * 0.2;
          let limit = 90;
          for (let d = 5; d < 12 + v * v / 26; d += 8) { const k = Math.abs(p.curvatureAt(h.s + d)); if (k > 0.002) limit = Math.min(limit, Math.sqrt(skill.grip / k + 2 * 12 * Math.max(0, d - 15))); }
          const bend = Math.abs(p.curvatureAt(h.s + 18));
          queue.push({ at: tick + skill.react, left: err < -0.035, right: err > 0.035, gas: v < limit, brake: v > limit + 3 && style !== 'clumsy', nitro: style === 'clumsy' ? car.nitro > 0.2 : Math.abs(err) < 0.1 && limit > v + 8 && (car.boosting || car.nitro > 0.5), hand: style === 'drift' && bend > 0.008 && v > 26 && Math.abs(err) > 0.05 && Math.abs(car.slip) < 0.22 });
        }
        while (queue.length && queue[0].at <= tick) { const c = queue.shift(); key('ArrowLeft', c.left); key('ArrowRight', c.right); key('ArrowUp', c.gas); key('ArrowDown', c.brake); key('Space', c.hand); key('ShiftLeft', c.nitro); }
        g.input.poll(car.controls);
        const was = car.speed, burnt = car.boosting;
        r.step(1 / 120);
        const hit = car.impact;
        g.time += 1 / 120;
        if (car.impact > 1.5) { log.hits++; if (car.impact > 7) log.hard++; }
        g.consume(1 / 120);
        g.rig.update(1 / 120, g.views[0], g.time, 0); g.views[0].update(1 / 120, 1, g.time);
        const cam = g.rig.camera.position; if (r.phase === 'racing' && Math.hypot(cam.x - car.x, cam.z - car.z) > 14) log.bad.push('camera lost at ' + car.hit.s.toFixed(0));
        if (r.phase !== 'racing') continue;
        if (![car.x, car.y, car.z, car.vx, car.vz, car.heading].every(Number.isFinite)) { log.bad.push('NaN'); return; }
        if (car.hit.lat < -car.hit.wallL || car.hit.lat > car.hit.wallR) log.bad.push('outside at ' + car.hit.s.toFixed(0));
        if (Math.abs(car.speed - was) > 14 && hit === 0) log.bad.push('speed jump at ' + car.hit.s.toFixed(0));
        const s = car.hit.surface; if (s === 'grass' || s === 'gravel') log.offroad += 1 / 120;
        if (car.boosting) { log.nitro += 1 / 120; if (!burnt) log.bursts++; }
        if (car.drifting) log.drift += 1 / 120;
        if (car.speed > 8) log.maxSlip = Math.max(log.maxSlip, Math.abs(car.slip));
        const sp = Math.abs(wrap(car.heading - p.headingAt(car.hit.s))) > 1.7; if (sp && !spin) log.spins++; spin = sp;
        log.top = Math.max(log.top, car.kmh); if (r.wrongWay > 1.2) log.wrong += 1 / 120;
        slow = car.speed < 2 ? slow + 1 / 120 : 0;
        if (slow > 0) log.stuck += 1 / 120;
        if (slow > 2.5) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' })); log.resets++; slow = 0; }
        if (r.player.lap > lastLap) { lastLap = r.player.lap; log.laps.push(+r.player.lastLap.toFixed(2)); log.places.push(r.player.place); }
      }
      return { done: r.phase === 'finished', t: r.time, slip: car.slip };
    };
    let fake = performance.now(); // draws one frame without advancing the race
    window.shot = () => { const step = r.step; r.step = () => {}; for (let i = 0; i < 2; i++) g.frame((fake += 16)); r.step = step; };
  }, style);
  let state, n = 0;
  do {
    state = await page.evaluate(() => window.drive(4));
    if (++n === 3 || n % 14 === 0 || (style === 'drift' && Math.abs(state.slip) > 0.3 && n < 12)) { await page.evaluate(() => window.shot()); await page.screenshot({ path: `${out}/play-${style}-${String(n).padStart(2, '0')}.png` }); }
  } while (!state.done && n < (style === 'clumsy' ? 50 : 90));
  const res = await page.evaluate(() => ({ time: window.game.race.player.finishTime, place: window.game.race.player.place, nears: window.game.race.nears, takedowns: window.game.race.takedowns, rivals: window.game.race.entrants.slice(1).map((e) => +(e.finishTime || 0).toFixed(1)), ...window.log }));
  for (const k in res) if (typeof res[k] === 'number') res[k] = +res[k].toFixed(2);
  const ok = (state.done || style === 'clumsy') && !errors.length && !res.bad.length;
  res.bad = res.bad.slice(0, 6);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${style} ${JSON.stringify(res)} ${errors.join('|')}`);
  await page.close();
  return ok;
}
try { const r = await Promise.all(['careful', 'drift', 'clumsy', 'city'].filter((s) => !only || s === only).map(play)); process.exitCode = r.every(Boolean) ? 0 : 1; }
finally { await browser.close(); await server.close(); }
