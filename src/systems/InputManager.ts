/**
 * Unified input: touch / mouse / keyboard. A "tap" anywhere on the game layer
 * that is not a UI control triggers the main action.
 */
export class InputManager {
  onTap: (() => void) | null = null;
  onPause: (() => void) | null = null;
  enabled = true;
  private keyDown = new Set<string>();

  constructor(private surface: HTMLElement) {
    surface.addEventListener('pointerdown', this.pointer, { passive: false });
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    // Prevent the browser from scrolling / zooming on double taps.
    surface.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private pointer = (e: PointerEvent): void => {
    if (!this.enabled) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, select, .ui-block')) return;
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
    window.removeEventListener('keydown', this.keydown);
    window.removeEventListener('keyup', this.keyup);
  }
}
