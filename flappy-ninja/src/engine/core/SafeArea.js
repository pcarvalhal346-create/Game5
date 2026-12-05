/**
 * Reads the CSS safe-area insets (notches, rounded corners, home indicator)
 * and converts them to game units for a canvas scaled with Phaser's FIT mode.
 */
export function readSafeAreaInsets() {
  if (typeof document === 'undefined') return { top: 0, right: 0, bottom: 0, left: 0 };
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const insets = {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
  probe.remove();
  return insets;
}

/**
 * @param {Phaser.Scale.ScaleManager} scale
 * @returns {{top:number,right:number,bottom:number,left:number}} insets in game pixels.
 * Only the part of an inset that actually overlaps the canvas is returned.
 */
export function getSafeAreaInGame(scale) {
  const css = readSafeAreaInsets();
  const bounds = scale.canvasBounds;
  if (!bounds || !bounds.width) return { top: 0, right: 0, bottom: 0, left: 0 };
  const ratioX = scale.width / bounds.width;
  const ratioY = scale.height / bounds.height;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  return {
    top: Math.max(0, css.top - bounds.top) * ratioY,
    bottom: Math.max(0, css.bottom - (vh - bounds.bottom)) * ratioY,
    left: Math.max(0, css.left - bounds.left) * ratioX,
    right: Math.max(0, css.right - (vw - bounds.right)) * ratioX,
  };
}
