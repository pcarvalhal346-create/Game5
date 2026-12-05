import * as Phaser from 'phaser';
import './styles.css';
import { GAME_CONFIG } from './games/ninja/config/gameConfig.js';
import { PALETTE } from './games/ninja/config/palette.js';
import { initServices, services } from './games/ninja/services.js';
import { BootScene } from './scenes/BootScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { GameScene } from './scenes/GameScene.js';
import { PauseScene } from './scenes/PauseScene.js';
import { GameOverScene } from './scenes/GameOverScene.js';
import { SettingsScene } from './scenes/SettingsScene.js';

const params = new URLSearchParams(location.search);

/** Blocks browser gestures that fight with gameplay (scroll, pinch / double-tap zoom, long-press menu). */
function lockBrowserGestures() {
  const prevent = (e) => e.preventDefault();
  document.addEventListener('touchmove', prevent, { passive: false });
  document.addEventListener('gesturestart', prevent);
  document.addEventListener('dblclick', prevent);
  document.addEventListener('contextmenu', prevent);
}

function showFatal(message) {
  const el = document.getElementById('fatal');
  if (el) {
    el.textContent = message;
    el.classList.add('visible');
  }
  document.getElementById('boot')?.classList.add('hidden');
}

function registerServiceWorker() {
  // eslint-disable-next-line no-undef
  if (!import.meta.env.PROD || !__ENABLE_SW__ || !('serviceWorker' in navigator)) return;
  try {
    if (window.self !== window.top) return; // sandboxed previews / iframes
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  } catch {
    /* cross-origin frame access: skip */
  }
}

function start() {
  lockBrowserGestures();
  initServices();

  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'game',
    backgroundColor: PALETTE.navy900,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: GAME_CONFIG.width,
      height: GAME_CONFIG.height,
    },
    render: { antialias: true, powerPreference: 'high-performance' },
    physics: {
      default: 'arcade',
      arcade: {
        gravity: { x: 0, y: 0 },
        // The GameScene steps the world itself (customUpdate) with a clamped,
        // variable delta so motion stays smooth on 60/90/120 Hz screens.
        customUpdate: true,
        fixedStep: false,
        debug: params.has('debug'),
      },
    },
    input: { activePointers: 3 },
    audio: { noAudio: true }, // audio is handled by the engine's Web Audio synth
    scene: [BootScene, MenuScene, GameScene, PauseScene, GameOverScene, SettingsScene],
  });

  game.registry.set('autopilot', params.has('autopilot'));
  if (import.meta.env.DEV || params.has('test')) window.__flappyNinja = { game, services };
  registerServiceWorker();
}

try {
  start();
} catch (error) {
  console.error(error);
  showFatal('Flappy Ninja needs WebGL. Please enable hardware acceleration or try another browser.');
}
