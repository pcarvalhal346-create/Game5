/**
 * Everything visible lives in #stage. On a phone held upright (or with rotation
 * locked) the stage is turned a quarter, so the game is always played sideways.
 */
const el = document.querySelector<HTMLElement>('#stage')!;
export const stage = { el, width: 1, height: 1, turned: false };

export function layoutStage() {
  const w = window.innerWidth, h = window.innerHeight, root = document.documentElement;
  stage.turned = h > w && document.body.classList.contains('touch');
  stage.width = stage.turned ? h : w;
  stage.height = stage.turned ? w : h;
  el.style.width = `${stage.width}px`;
  el.style.height = `${stage.height}px`;
  el.style.transform = stage.turned ? `translateX(${w}px) rotate(90deg)` : '';
  root.style.setProperty('--w', `${stage.width / 100}px`);
  root.style.setProperty('--h', `${stage.height / 100}px`);
  root.classList.toggle('turned', stage.turned);
  root.classList.toggle('short', stage.height <= 480);
}
/** Pointer position along the stage's horizontal axis. */
export const stageX = (e: PointerEvent) => (stage.turned ? e.clientY : e.clientX);
