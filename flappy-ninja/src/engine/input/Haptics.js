/**
 * Thin haptics wrapper. Uses the Vibration API on the web; a Capacitor build can
 * swap `Haptics.backend` for @capacitor/haptics without touching gameplay code.
 */
export const Haptics = {
  enabled: true,
  backend: {
    vibrate(ms) {
      try {
        if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(ms);
      } catch {
        /* unsupported */
      }
    },
  },
  light() {
    if (this.enabled) this.backend.vibrate(8);
  },
  medium() {
    if (this.enabled) this.backend.vibrate(18);
  },
  heavy() {
    if (this.enabled) this.backend.vibrate([30, 30, 50]);
  },
};
