// End-to-end check against the production build: node scripts/smoke.mjs [desktop|race|iphone]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const only = process.argv[2], port = 4500 + Math.floor(Math.random() * 400), url = `http://localhost:${port}/?test`;
mkdirSync('screenshots', { recursive: true });
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(port), '--strictPort']);
server.stderr.on('data', (d) => process.stderr.write(d));
let up = false;
for (let i = 0; i < 100 && !up; i++) up = await fetch(url).then((r) => r.ok, () => new Promise((r) => setTimeout(() => r(false), 100)));
if (!up) { console.log('FAIL preview server did not start'); process.exit(1); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=user-gesture-required'] });
let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${info}`); if (!ok) failed++; };

async function open(options) {
  const ctx = await browser.newContext(options), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('GPU stall'))) errors.push(m.text().slice(0, 200)); });
  await page.addInitScript(() => { if (!localStorage.getItem('atlantic-rush-96')) localStorage.setItem('atlantic-rush-96', JSON.stringify({ quality: 'media' })); });
  await page.goto(url);
  await page.waitForFunction(() => window.game?.menus.screen === 'main', null, { timeout: 90000 });
  // Without a GPU a frame takes most of a second: run every frame, draw one in ten.
  await page.evaluate(() => { const p = window.game.pipeline, draw = p.render.bind(p); let n = 0; p.render = (s) => { if (n++ % 10 === 0) draw(s); }; });
  return { ctx, page, errors };
}
const state = (page) => page.evaluate(() => { const g = window.game, c = g.race.player.car; return { phase: g.race.phase, screen: g.menus.screen, paused: g.paused, kmh: c.kmh, heading: c.heading, slip: c.slip, x: c.x, z: c.z, audio: g.audio.state, mode: g.rig.mode }; });
/** Software GL is slow, so skip simulated time instead of waiting for it. */
const skip = (page, seconds) => page.evaluate((s) => { const g = window.game; if (!g.race.autopilot) g.input.poll(g.race.player.car.controls); for (let i = 0; i < s * 120; i++) g.race.step(1 / 120); }, seconds);

/** Screenshot of the current moment (the race loop only draws one frame in ten here). */
const picture = async (page, name) => { await page.evaluate(() => { for (let i = 0; i < 10; i++) window.game.pipeline.render(window.game.race.phase === "attract" ? 0 : 0.4); }); await page.screenshot({ path: `screenshots/${name}.png` }); };

async function desktop() {
  const { ctx, page, errors } = await open({ viewport: { width: 960, height: 540 } });
  check('no audio before a gesture', (await state(page)).audio === 'none');
  const pressed = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);
  await pressed('[data-a=garage]');
  for (let i = 0; i < 4; i++) { await page.waitForTimeout(200); await picture(page, `garage-${i + 1}`); await pressed('[data-a=next]'); }
  await pressed('[data-a=next]'); await pressed('[data-a=paint][data-i="1"]');
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('atlantic-rush-96')));
  check('garage changes car and colour and saves them', kept.car === 'farol' && kept.paint === 1, `${kept.car} ${kept.paint}`);
  await page.keyboard.press('Escape');
  check('Esc leaves the garage', (await state(page)).screen === 'main');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  let s = await state(page);
  check('Enter starts the countdown', s.phase === 'countdown', s.phase);
  check('audio runs after the gesture', s.audio === 'running', s.audio);
  await page.keyboard.down('KeyW');
  await skip(page, 3.2);
  await page.waitForTimeout(400);
  await skip(page, 5);
  s = await state(page);
  check('W accelerates', s.phase === 'racing' && s.kmh > 100, `${s.kmh.toFixed(0)} km/h`);
  const dry = await page.evaluate(() => window.game.race.player.car.nitro);
  await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(300); await skip(page, 0.4);
  await page.waitForFunction(() => window.game.views[0].parts.flame.visible, null, { timeout: 5000 }).catch(() => {});
  const n = await page.evaluate(() => { const c = window.game.race.player.car; return { on: c.boosting, nitro: c.nitro, flame: window.game.views[0].parts.flame.visible }; });
  check('Shift burns nitro and lights the flame', n.on && n.nitro < dry && n.flame, `${dry.toFixed(2)} -> ${n.nitro.toFixed(2)}`);
  await picture(page, 'nitro');
  await page.keyboard.up('ShiftLeft'); s = await state(page);
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(300); await skip(page, 0.3);
  const t = await state(page);
  check('right arrow turns right', t.heading > s.heading + 0.02, (t.heading - s.heading).toFixed(2));
  await page.keyboard.down('Space'); await page.waitForTimeout(300); await skip(page, 0.4);
  s = await state(page);
  check('Space slides the car', Math.abs(s.slip) > 0.15, s.slip.toFixed(2));
  await page.screenshot({ path: 'screenshots/drift.png' });
  for (const k of ['Space', 'ArrowRight', 'KeyW']) await page.keyboard.up(k);
  await page.keyboard.press('KeyC');
  check('C selects the hood camera', (await state(page)).mode === 'hood');
  await page.waitForTimeout(300); await page.screenshot({ path: 'screenshots/hood.png' });
  await page.keyboard.press('KeyR');
  check('R repositions the car', (await state(page)).kmh < 60);
  await page.keyboard.press('Escape');
  s = await state(page);
  await page.waitForTimeout(400);
  const p = await state(page);
  check('Esc pauses', p.paused && p.screen === 'pause' && p.x === s.x && p.z === s.z);
  await page.screenshot({ path: 'screenshots/pause.png' });
  await page.keyboard.press('Escape');
  check('Esc resumes', !(await state(page)).paused);
  // Repeated restarts must not leak GPU objects or DOM nodes.
  const count = () => page.evaluate(() => { const m = window.game.renderer.info.memory; return [m.geometries, m.textures, document.querySelectorAll('*').length].join('/'); });
  await page.evaluate(() => window.game.start()); await page.waitForTimeout(300);
  const before = await count();
  for (let i = 0; i < 6; i++) await page.evaluate(() => window.game.start());
  await page.waitForTimeout(300);
  check('restarts do not leak', before === (await count()), `${before} -> ${await count()}`);
  const dress = (n) => page.evaluate((n) => { for (let i = 0; i < n; i++) window.game.menus.host.pick(1); }, n);
  await dress(4); await page.waitForTimeout(400); const cars = await count();
  await dress(8); await page.waitForTimeout(400);
  check('changing cars does not leak', cars === (await count()), `${cars} -> ${await count()}`);
  check('no console errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function race() {
  const { ctx, page, errors } = await open({ viewport: { width: 640, height: 360 } });
  await page.evaluate(() => { window.game.race.autopilot = true; window.game.start(); });
  for (let i = 0; i < 30 && (await state(page)).phase !== 'finished'; i++) { await skip(page, 10); await page.waitForTimeout(30); }
  await page.waitForFunction(() => window.game.menus.screen === 'result', null, { timeout: 60000 });
  const r = await page.evaluate(() => { const p = window.game.race.player; return { lap: p.lap, time: p.finishTime, best: p.bestLap, saved: JSON.parse(localStorage.getItem('atlantic-rush-96')).best, place: p.place }; });
  check('three laps finish with results', r.lap === 3 && r.time > 120, JSON.stringify(r));
  check('best lap is saved', Math.abs(r.saved - r.best) < 1e-6);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'screenshots/result.png' });
  // Main-thread cost of one frame (simulation, animation, draw submission).
  const cost = await page.evaluate(() => {
    const g = window.game, gl = g.renderer; g.race.autopilot = true; g.start(); gl.setAnimationLoop(null);
    for (let i = 0; i < 900; i++) g.race.step(1 / 120);
    let calls = 0, tris = 0;
    const draw = g.pipeline.render; g.pipeline.render = () => {};
    let t = 1e6; const a = performance.now();
    for (let i = 0; i < 600; i++) g.frame((t += 1000 / 60));
    const ms = (performance.now() - a) / 600;
    if (g.paused || g.race.time < 10) return { ms: Infinity };
    g.pipeline.render = draw; g.pipeline.render(0); calls = gl.info.render.calls; tris = gl.info.render.triangles;
    return { ms, calls, tris };
  });
  check('frame logic fits well inside 16.7 ms', cost.ms < 4, `${cost.ms.toFixed(2)} ms, ${cost.calls} draw calls, ${cost.tris} triangles`);
  check('no console errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function iphone() {
  const { ctx, page, errors } = await open({ ...devices['iPhone 13 landscape'], defaultBrowserType: undefined });
  await page.screenshot({ path: 'screenshots/iphone-menu.png' });
  check('menu fits the phone', await page.evaluate(() => { const m = document.querySelector('#menu'); return m.scrollHeight <= m.clientHeight + 1 && m.firstElementChild.getBoundingClientRect().top >= 0; }));
  await page.tap('[data-a=garage]'); await page.waitForTimeout(200); await picture(page, 'iphone-garage');
  const fits = await page.evaluate(() => { const m = document.querySelector('#menu'); return m.scrollHeight <= m.clientHeight + 1; });
  check('garage fits the phone', fits);
  await page.tap('[data-a=workshop]'); await page.waitForTimeout(150);
  for (const p of ['wing', 'rims', 'neon', 'finish']) await page.tap(`[data-p=${p}]`);
  await picture(page, 'iphone-tuning');
  check('tuning parts are fitted and saved, and the panel fits', await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('atlantic-rush-96')).tune, m = document.querySelector('#menu'); return t.wing === 1 && t.rims === 1 && t.neon === 2 && t.finish === 1 && m.scrollHeight <= m.clientHeight + 1; }));
  await page.tap('[data-a=garage]'); await page.waitForTimeout(150);
  await page.tap('[data-a=quit]');
  await page.tap('button[data-a=steer]');
  check('steering can be automatic', await page.evaluate(() => window.game.race.guided));
  await page.tap('button[data-a=steer]');
  await page.tap('button[data-a=start]');
  await skip(page, 3.3);
  const cdp = await ctx.newCDPSession(page);
  const box = async (q) => { const b = await page.locator(q).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await page.waitForTimeout(300); await skip(page, 4);
  const a = await state(page);
  check('the car accelerates by itself', a.kmh > 80, `${a.kmh.toFixed(0)} km/h`);
  const stick = { x: 130, y: 320, id: 2 };
  await touch('touchStart', [stick]); await touch('touchMove', [{ ...stick, x: 190 }]);
  await page.waitForTimeout(300); await skip(page, 0.3);
  const b = await state(page);
  check('dragging right steers right', b.heading > a.heading + 0.02, (b.heading - a.heading).toFixed(2));
  await page.screenshot({ path: 'screenshots/iphone-race.png' });
  await touch('touchEnd', []);
  await page.tap('#touch .nitro'); await page.waitForTimeout(300); await skip(page, 0.4);
  const n = await page.evaluate(() => { const c = window.game.race.player.car; return [c.boosting, c.controls.throttle, c.nitro.toFixed(2)]; });
  check('one tap fires nitro', n[0] && n[1] === 1, n.join(' '));
  await picture(page, 'iphone-nitro');
  await page.evaluate(() => { const c = window.game.race.player.car; if (c.zoneTo) c.nitro = c.zoneTo - 0.01; });
  await page.tap('#touch .nitro'); await page.waitForTimeout(400);
  check('a second tap in the zone is a perfect nitro', await page.evaluate(() => window.game.race.player.car.stage === 1));
  await skip(page, 4); await page.waitForTimeout(500);
  check('nitro switches off when the tank is empty', await page.evaluate(() => !window.game.race.player.car.boosting));
  const pedal = { ...(await box('#touch .brake')), id: 1 }, fast = (await state(page)).kmh;
  await touch('touchStart', [pedal]); await page.waitForTimeout(300); await skip(page, 1);
  const slowed = await page.evaluate(() => { const c = window.game.race.player.car; return { kmh: c.kmh, gas: c.controls.throttle }; });
  await touch('touchEnd', []); await page.waitForTimeout(300); await skip(page, 1.5);
  const again = (await state(page)).kmh;
  check('TRAVÃO cuts the gas, letting go picks it up again', slowed.gas === 0 && slowed.kmh < fast - 25 && again > slowed.kmh + 15, `${fast.toFixed(0)} -> ${slowed.kmh.toFixed(0)} -> ${again.toFixed(0)} km/h`);
  await page.tap('.corner.pause');
  check('pause button works', (await state(page)).paused);
  await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  check('upright phone still plays sideways', await page.evaluate(() => { const c = window.game.rig.camera; return c.aspect > 1.5 && document.documentElement.classList.contains('turned'); }));
  await page.tap('button[data-a=resume]'); await page.waitForTimeout(500);
  // Along the turned stage, "right" is down the physical screen.
  const u = await state(page), st = { x: 70, y: 120, id: 3 };
  await touch('touchStart', [st]); await touch('touchMove', [{ ...st, y: 182 }]);
  const steer = await page.evaluate(() => window.game.input.touch.steer);
  await touch('touchEnd', []);
  check('steering follows the turned screen', steer > 0.9 && !u.paused, steer.toFixed(2));
  await page.screenshot({ path: 'screenshots/iphone-portrait.png' });
  check('no console errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// Independent browser contexts, so the three parts run side by side.
try { await Promise.all(Object.entries({ desktop, race, iphone }).filter(([n]) => !only || only === n).map(([, f]) => f())); }
catch (e) { console.log(e); failed++; }
finally { await browser.close(); server.kill(); }
process.exit(failed ? 1 : 0);
