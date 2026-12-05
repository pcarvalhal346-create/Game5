import './styles/main.css';
import { GameEngine } from './core/GameEngine';
import { setLang, t } from './i18n/i18n';
import { restoreNativeSave } from './platform/Native';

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

async function boot(): Promise<void> {
  setLang('auto');
  await restoreNativeSave();
  const app = document.getElementById('app')!;
  if (!webglAvailable()) {
    fatal(t('fatal.webgl'));
    return;
  }
  try {
    const engine = new GameEngine(app);
    engine.start();
    (window as unknown as { echoBat: GameEngine }).echoBat = engine;
  } catch (err) {
    console.error(err);
    fatal(t('fatal.crash'));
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

void boot();
