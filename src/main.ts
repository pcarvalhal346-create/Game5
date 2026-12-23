import './style.css';
import { Game } from './game/Game';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
// Let the loading screen paint before the heavy set-up.
requestAnimationFrame(() => setTimeout(() => {
try {
  const game = new Game(canvas);
  document.querySelector('#boot')?.remove();
  if (import.meta.env.DEV || location.search.includes('test')) (window as unknown as { game: Game }).game = game;
} catch (e) {
  console.error(e);
  document.querySelector('#boot')!.textContent = 'Este dispositivo não conseguiu iniciar o WebGL.';
}
}, 0));
// Stop Safari's page gestures from interrupting a race.
for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (!(e.target as HTMLElement).closest('#menu')) e.preventDefault(); }, { passive: false });
if (import.meta.env.PROD && import.meta.env.MODE !== 'artifact' && 'serviceWorker' in navigator && location.protocol === 'https:') void navigator.serviceWorker.register('./sw.js').catch(() => {});
