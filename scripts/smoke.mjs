#!/usr/bin/env node
/**
 * End-to-end smoke test: serves the production build with `vite preview`,
 * drives the real game in headless Chromium (Playwright) and fails on any
 * console error or broken flow.
 *
 *   npm run build && npm run test:e2e
 *   SMOKE_SHOTS=./shots npm run test:e2e   # also saves screenshots
 *
 * Requires the `playwright` package and a Chromium build available locally.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('playwright is not installed: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

const PORT = 4179;
const URL = `http://localhost:${PORT}/`;
const shots = process.env.SMOKE_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
const stop = () => server.kill('SIGTERM');
process.on('exit', stop);

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(URL);
      if (r.ok) return;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('preview server did not start');
}

const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
};

async function run() {
  await waitForServer();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  // Touch-enabled mobile context: buttons must react to real taps, not only mouse clicks.
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && page.screenshot({ path: join(shots, `${name}.png`) });
  const state = () => page.evaluate(() => window.echoBat.state.state);

  await page.addInitScript(() => {
    if (!sessionStorage.getItem('smoke')) {
      sessionStorage.setItem('smoke', '1');
      localStorage.setItem('echobat.save.v1', JSON.stringify({ crystals: 300, settings: { quality: 'low', language: 'pt' } }));
    }
  });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.echoBat, null, { timeout: 15000 });
  await page.waitForTimeout(800);
  check((await state()) === 'MENU', 'boots into MENU');
  check((await page.textContent('[data-act="play"]'))?.includes('JOGAR'), 'menu is localised (pt)');
  await shot('01-menu');

  // Settings: switch language to English, UI rebuilds.
  await page.click('[data-act="open-settings"]');
  await page.click('[data-act="language"][data-value="en"]');
  await page.waitForTimeout(200);
  check((await page.textContent('[data-act="play"]'))?.includes('PLAY'), 'language switch rebuilds the UI (en)');
  await shot('02-settings-en');
  await page.click('[data-screen="settings"] [data-act="close"]');

  // Shop: buy a skin.
  await page.click('[data-act="open-customize"]');
  await page.click('[data-cat="skins"][data-id="frost"]');
  const skin = await page.evaluate(() => window.echoBat.progression.data.equipped.skin);
  check(skin === 'frost', 'buying a skin equips it');
  await page.click('[data-screen="customize"] [data-act="close"]');

  // Play: first run shows the tutorial and assist gaps.
  await page.tap('[data-act="play"]');
  await page.waitForTimeout(100);
  check((await state()) === 'READY', 'tapping PLAY on a touch screen → READY');
  await page.waitForTimeout(300);
  check(await page.evaluate(() => document.querySelector('.hint')?.classList.contains('show')), 'first-run tutorial hint is visible');
  await shot('03-ready-tutorial');
  await page.mouse.click(200, 500);
  check((await state()) === 'PLAYING', 'tap → PLAYING');

  // Autopilot a few gates, aiming at the corridor centre.
  for (let i = 0; i < 400; i++) {
    const s = await page.evaluate(() => {
      const e = window.echoBat;
      const o = e.sim.obstacles.nextAhead(e.sim.body.x - 0.3);
      return { s: e.state.state, g: e.sim.score.stats.gates, y: e.sim.body.y, vy: e.sim.body.vy, gy: o ? o.gapY + o.moveOffset : 0 };
    });
    if (s.s !== 'PLAYING' || s.g >= 4) break;
    if (s.y + s.vy * 0.12 < s.gy - 0.15 && s.vy < 1.5) await page.mouse.click(200, 500);
    await page.waitForTimeout(30);
    if (i === 60) await shot('04-playing');
  }
  const gates = await page.evaluate(() => window.echoBat.sim.score.stats.gates);
  check(gates >= 1, `autopilot passed gates (${gates})`);
  const energy = await page.evaluate(() => window.echoBat.echo.energy);
  check(energy >= 0 && energy <= 1, 'echo energy within [0,1]');

  // Pause / resume.
  if ((await state()) === 'PLAYING') {
    await page.tap('[data-act="pause"]');
    check((await state()) === 'PAUSED', 'pause (tap)');
    await shot('05-pause');
    await page.tap('[data-screen="pause"] [data-act="resume"]');
    check((await state()) === 'PLAYING', 'resume');
  }

  // Force a death and use the (mock) rewarded continue.
  await page.evaluate(() => {
    const e = window.echoBat;
    if (e.state.state === 'PLAYING') e.sim.body.y = -50;
  });
  await page.waitForFunction(() => window.echoBat.state.state === 'GAME_OVER', null, { timeout: 5000 });
  await page.waitForTimeout(1600);
  await shot('06-gameover');
  check(await page.isVisible('[data-screen="gameover"]'), 'game over panel shown');
  await page.tap('[data-screen="gameover"] [data-act="home"]');
  await page.waitForTimeout(400);
  check((await state()) === 'MENU', 'home → MENU');
  const runs = await page.evaluate(() => window.echoBat.progression.data.stats.runs);
  check(runs === 1, 'run committed exactly once');

  check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
}

run()
  .catch((e) => {
    failures.push(String(e?.stack ?? e));
    console.error(e);
  })
  .finally(() => {
    stop();
    if (failures.length) {
      console.error(`\n${failures.length} check(s) failed`);
      process.exit(1);
    }
    console.log('\nsmoke test passed');
    process.exit(0);
  });
