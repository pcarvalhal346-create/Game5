/**
 * Unified input: touch / mouse / keyboard. A "tap" anywhere on the game layer
 * that is not a UI control triggers the main action.
 */
const UI_SELECTOR = 'button, a, input, select, label, [data-act], .ui-block, .sheet, .modal .panel';

export class InputManager {
  onTap: (() => void) | null = null;
  onPause: (() => void) | null = null;
  enabled = true;
  private keyDown = new Set<string>();

  constructor(private surface: HTMLElement) {
    surface.addEventListener('pointerdown', this.pointer, { passive: false });
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    // Prevent the browser from scrolling / zooming on double taps over the game
    // itself. Never on UI controls: cancelling touchstart there would also
    // cancel the click that the browser synthesises for buttons on touch screens.
    surface.addEventListener('touchstart', this.touchstart, { passive: false });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private isUi(target: EventTarget | null): boolean {
    return !!(target as HTMLElement | null)?.closest?.(UI_SELECTOR);
  }

  private touchstart = (e: TouchEvent): void => {
    if (!this.isUi(e.target)) e.preventDefault();
  };

  private pointer = (e: PointerEvent): void => {
    if (!this.enabled) return;
    if (this.isUi(e.target)) return;
    if (e.button !== undefined && e.button > 0) return;
    e.preventDefault();
    this.onTap?.();
  };

  private keydown = (e: KeyboardEvent): void => {
    if (e.repeat || this.keyDown.has(e.code)) return;
    this.keyDown.add(e.code);
    if (!this.enabled) return;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'BUTTON') (document.activeElement as HTMLElement).blur();
      e.preventDefault();
      this.onTap?.();
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      this.onPause?.();
    }
  };

  private keyup = (e: KeyboardEvent): void => {
    this.keyDown.delete(e.code);
  };

  dispose(): void {
    this.surface.removeEventListener('pointerdown', this.pointer);
    this.surface.removeEventListener('touchstart', this.touchstart);
    window.removeEventListener('keydown', this.keydown);
    window.removeEventListener('keyup', this.keyup);
  }
}
