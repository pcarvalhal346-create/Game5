import './styles/main.css';
import { GameEngine } from './core/GameEngine';

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function fatal(message: string): void {
  const el = document.getElementById('fatal')!;
  el.style.display = 'flex';
  el.innerHTML = `<div><h2>ECHO BAT</h2><p>${message}</p></div>`;
}

function boot(): void {
  const app = document.getElementById('app')!;
  if (!webglAvailable()) {
    fatal('Your device or browser does not support WebGL, which ECHO BAT needs to run.');
    return;
  }
  try {
    const engine = new GameEngine(app);
    engine.start();
    (window as unknown as { echoBat: GameEngine }).echoBat = engine;
  } catch (err) {
    console.error(err);
    fatal('Something went wrong while starting the game. Please reload.');
    return;
  }
  requestAnimationFrame(() => document.getElementById('boot')?.classList.add('hidden'));

  // Offline support for the web build (the Capacitor build is offline by nature).
  // Sandboxed hosts may forbid service workers: never let that break the game.
  try {
    if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
      window.addEventListener('load', () => {
        try {
          navigator.serviceWorker.register('./sw.js').catch(() => undefined);
        } catch {
          /* unsupported here */
        }
      });
    }
  } catch {
    /* unsupported here */
  }
}

boot();
