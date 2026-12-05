/**
 * End-to-end smoke test in a real (headless) Chromium, against the production build.
 *   npm run build && npm run test:e2e
 * Checks: no console errors, splash → menu → game, flapping, collisions & game over,
 * instant restart without duplicated listeners, pause / resume, save persistence across
 * reloads, touch input on a phone viewport. Screenshots go to ./screenshots.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const PORT = 4179;
const URL = `http://localhost:${PORT}/?test`;
mkdirSync('screenshots', { recursive: true });

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
server.stderr.on('data', (d) => process.stderr.write(d));
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('preview server did not start')), 20000);
  server.stdout.on('data', (d) => d.toString().includes(String(PORT)) && (clearTimeout(t), resolve()));
});

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const errors = [];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  const sceneActive = (key) => page.evaluate((k) => window.__flappyNinja?.game.scene.isActive(k) ?? false, key);
  const waitScene = async (key, timeout = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      if (await sceneActive(key)) return true;
      await page.waitForTimeout(100);
    }
    return false;
  };
  const gameState = () => page.evaluate(() => window.__flappyNinja.gameScene?.state);
  const tap = async (x = 360, y = 700) => {
    const box = await page.locator('canvas').boundingBox();
    await page.touchscreen.tap(box.x + (x / 720) * box.width, box.y + (y / 1280) * box.height);
  };

  await page.goto(URL);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/01-splash.png' });
  check('menu reached after splash', await waitScene('Menu'));
  const rendererType = await page.evaluate(() => window.__flappyNinja.game.renderer.type);
  check('WebGL renderer in use', rendererType === 2, `type=${rendererType}`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'screenshots/02-menu.png' });

  // PLAY via touch on the play button.
  await tap(360, 900);
  check('game scene starts from PLAY (touch)', await waitScene('Game'));
  await page.waitForTimeout(500);
  check('starts in ready state', (await gameState()) === 'ready');
  await page.screenshot({ path: 'screenshots/03-ready.png' });

  // Tap anywhere to fly; tapping should make the ninja rise.
  await tap();
  await page.waitForTimeout(60);
  const vyAfterTap = await page.evaluate(() => window.__flappyNinja.gameScene.ninja.sprite.body.velocity.y);
  const audio = await page.evaluate(() => {
    const a = window.__flappyNinja.services.audio;
    a.play('jump');
    return { unlocked: a.unlocked, state: a.ctx?.state };
  });
  check('audio unlocked by first user gesture', audio.unlocked && audio.state === 'running', JSON.stringify(audio));
  check('tap starts the run and flaps upward', (await gameState()) === 'playing' && vyAfterTap < 0, `vy=${vyAfterTap.toFixed(0)}`);

  // Stop tapping: gravity must bring the ninja down to a collision (ground or bamboo).
  check('falling ninja collides and dies', await page.waitForFunction(() => ['dying', 'over'].includes(window.__flappyNinja.gameScene.state), null, { timeout: 6000 }).then(() => true, () => false));
  check('game over overlay appears', await waitScene('GameOver', 4000));
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'screenshots/04-gameover.png' });

  const save1 = await page.evaluate(() => JSON.parse(localStorage.getItem('flappy-ninja.save')));
  check('run saved to localStorage (versioned)', save1?.version === 1 && save1.data.stats.runs === 1, `runs=${save1?.data.stats.runs}`);

  // Instant restart with keyboard; listeners must not duplicate.
  const countListeners = () =>
    page.evaluate(() => {
      const s = window.__flappyNinja.gameScene;
      const g = s.game.events;
      return { post: s.events.listenerCount('postupdate'), resume: s.events.listenerCount('resume'), blur: g.listenerCount('blur'), hidden: g.listenerCount('hidden') };
    });
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  check('Space restarts from game over', (await gameState()) === 'ready' && !(await sceneActive('GameOver')));
  const listenersBefore = await countListeners();
  for (let i = 0; i < 3; i++) {
    // Several more restarts through the pause menu.
    await page.evaluate(() => window.__flappyNinja.gameScene.pauseGame());
    await page.waitForTimeout(250);
    await page.evaluate(() => window.__flappyNinja.game.scene.getScene('Pause').restart());
    await page.waitForTimeout(350);
  }
  const listenersAfter = await countListeners();
  check('no duplicated listeners after 4 restarts', JSON.stringify(listenersBefore) === JSON.stringify(listenersAfter), `${JSON.stringify(listenersBefore)} -> ${JSON.stringify(listenersAfter)}`);

  // Autopilot run: real Arcade physics through procedurally generated gates.
  await page.goto(`${URL}&autopilot`);
  await waitScene('Menu');
  await page.keyboard.press('Enter');
  await waitScene('Game');
  await page.waitForTimeout(300);
  await page.keyboard.press('Space');
  // Measure CPU time of the game logic (update) separately from GPU-bound rendering.
  await page.evaluate(() => {
    const s = window.__flappyNinja.gameScene;
    window.__cpu = { total: 0, frames: 0, t0: 0 };
    // PRE_UPDATE → POST_UPDATE spans input, gameplay, physics and particles (not GPU rendering).
    s.events.on('preupdate', () => (window.__cpu.t0 = performance.now()));
    s.events.on('postupdate', () => {
      window.__cpu.total += performance.now() - window.__cpu.t0;
      window.__cpu.frames++;
    });
  });
  // Software GL renders slowly; wait for game progress rather than wall-clock time.
  await page.waitForFunction(() => window.__flappyNinja.gameScene.gatesPassed >= 10 || window.__flappyNinja.gameScene.state !== 'playing', null, { timeout: 90000 }).catch(() => {});
  const auto = await page.evaluate(() => {
    const s = window.__flappyNinja.gameScene;
    return { state: s.state, gates: s.gatesPassed, score: s.score.score, coins: s.runCoins, active: s.field.gates.length, pooled: s.field.gatePool.created };
  });
  check('autopilot passes gates with real physics', auto.state === 'playing' && auto.gates >= 10, JSON.stringify(auto));
  check('gate pool stays small (objects reused)', auto.pooled <= 6, `created=${auto.pooled}`);
  const fps = await page.evaluate(() => window.__flappyNinja.gameScene.perf.fps.toFixed(1));
  const cpu = await page.evaluate(() => (window.__cpu.total / window.__cpu.frames).toFixed(2));
  console.log(`      info: headless software-GL fps ${fps}; game logic ${cpu} ms/frame (budget 16.7)`);
  await page.screenshot({ path: 'screenshots/05-gameplay.png' });

  // Pause & resume (Escape) with countdown.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const yPaused = await page.evaluate(() => window.__flappyNinja.gameScene.ninja.sprite.y);
  check('Escape pauses', (await sceneActive('Pause')) && (await gameState()) === 'paused');
  await page.screenshot({ path: 'screenshots/06-pause.png' });
  await page.waitForTimeout(600);
  const yStill = await page.evaluate(() => window.__flappyNinja.gameScene.ninja.sprite.y);
  check('world frozen while paused', Math.abs(yStill - yPaused) < 0.01);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('resume shows countdown', (await gameState()) === 'countdown');
  await page.waitForTimeout(1800);
  check('countdown returns to play', (await gameState()) === 'playing');

  // Kill the run deliberately by disabling autopilot and wait for game over.
  await page.evaluate(() => (window.__flappyNinja.gameScene.autopilot = null));
  await waitScene('GameOver', 8000);
  const save2 = await page.evaluate(() => JSON.parse(localStorage.getItem('flappy-ninja.save')).data.stats);
  check('best score persisted', save2.bestScore >= auto.score && save2.runs >= 2, `best=${save2.bestScore} runs=${save2.runs} coins=${save2.coins}`);

  // Persistence across reload + settings.
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('flappy-ninja.save'));
    d.data.settings.musicVolume = 0.25;
    localStorage.setItem('flappy-ninja.save', JSON.stringify(d));
  });
  await page.reload();
  await waitScene('Menu');
  const reloaded = await page.evaluate(() => window.__flappyNinja && JSON.parse(localStorage.getItem('flappy-ninja.save')).data);
  check('save survives reload', reloaded.stats.bestScore === save2.bestScore && reloaded.settings.musicVolume === 0.25);

  // Settings overlay opens from the menu.
  await page.waitForTimeout(500);
  await tap(360, 1030);
  check('settings opens', await waitScene('Settings', 3000));
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/07-settings.png' });

  // Corrupted save is recovered.
  await page.evaluate(() => localStorage.setItem('flappy-ninja.save', '{broken json'));
  await page.reload();
  await waitScene('Menu');
  const recovered = await page.evaluate(() => ({ backup: localStorage.getItem('flappy-ninja.save.corrupt'), save: JSON.parse(localStorage.getItem('flappy-ninja.save')) }));
  check('corrupted save recovered with backup', recovered.backup === '{broken json' && recovered.save.version === 1);

  const nonBenign = errors.filter((e) => !/favicon/i.test(e));
  check('no console errors', nonBenign.length === 0, nonBenign.slice(0, 5).join(' | '));
} finally {
  await browser.close();
  server.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
