import { Capacitor } from '@capacitor/core';
import { SAVE_KEY } from '../progression/SaveManager';

/**
 * Thin bridge to the native shell (Capacitor). Every call is optional and
 * guarded: on the web build the plugins are never loaded and the game falls
 * back to browser APIs (navigator.vibrate, localStorage only, …).
 */
export const isNative = (): boolean => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

type ImpactStyle = 'LIGHT' | 'MEDIUM' | 'HEAVY';
interface HapticsApi {
  impact(o: { style: ImpactStyle }): Promise<void>;
  vibrate(o: { duration: number }): Promise<void>;
}

let haptics: HapticsApi | null = null;

/** Chooses a richer, native haptic when available. */
export function vibrate(pattern: number | number[]): void {
  if (haptics) {
    const ms = Array.isArray(pattern) ? pattern.reduce((a, b) => a + b, 0) : pattern;
    const style: ImpactStyle = ms < 10 ? 'LIGHT' : ms < 25 ? 'MEDIUM' : 'HEAVY';
    if (Array.isArray(pattern) && pattern.length > 1) void haptics.vibrate({ duration: Math.min(ms, 160) }).catch(() => undefined);
    else void haptics.impact({ style }).catch(() => undefined);
    return;
  }
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}

function saveScore(json: string | null): number {
  if (!json) return -1;
  try {
    const d = JSON.parse(json) as { stats?: { runs?: number; playTime?: number } };
    return (d.stats?.runs ?? 0) * 1000 + (d.stats?.playTime ?? 0);
  } catch {
    return -1;
  }
}

/**
 * Android may clear WebView storage (cache cleaning, low storage). The save is
 * mirrored to native Preferences and restored here, before the game boots,
 * whenever the native copy is more advanced than the WebView one.
 */
export async function restoreNativeSave(): Promise<void> {
  if (!isNative()) return;
  try {
    const { Preferences } = await import('@capacitor/preferences');
    const { value } = await Preferences.get({ key: SAVE_KEY });
    let local: string | null = null;
    try {
      local = localStorage.getItem(SAVE_KEY);
    } catch {
      /* storage blocked */
    }
    if (value && saveScore(value) > saveScore(local)) localStorage.setItem(SAVE_KEY, value);
  } catch (e) {
    console.warn('[native] save restore failed', e);
  }
}

let mirrorTimer: ReturnType<typeof setTimeout> | null = null;
/** Debounced copy of the save into native Preferences. */
export function mirrorSave(json: string): void {
  if (!isNative()) return;
  if (mirrorTimer) clearTimeout(mirrorTimer);
  mirrorTimer = setTimeout(async () => {
    try {
      const { Preferences } = await import('@capacitor/preferences');
      await Preferences.set({ key: SAVE_KEY, value: json });
    } catch {
      /* ignore */
    }
  }, 400);
}

export interface NativeHooks {
  /** Return true when the back press was consumed by the game. */
  onBack(): boolean;
  onPause(): void;
  onResume(): void;
}

/** Wires Android back button, app lifecycle, immersive status bar and splash. */
export async function initNative(hooks: NativeHooks): Promise<void> {
  if (!isNative()) return;
  try {
    const { Haptics } = await import('@capacitor/haptics');
    haptics = {
      impact: (o) => Haptics.impact({ style: o.style as never }),
      vibrate: (o) => Haptics.vibrate(o),
    };
  } catch {
    haptics = null;
  }
  try {
    const { App } = await import('@capacitor/app');
    await App.addListener('backButton', () => {
      if (!hooks.onBack()) void App.exitApp();
    });
    await App.addListener('appStateChange', ({ isActive }) => (isActive ? hooks.onResume() : hooks.onPause()));
  } catch (e) {
    console.warn('[native] app plugin unavailable', e);
  }
  try {
    const { StatusBar } = await import('@capacitor/status-bar');
    await StatusBar.setOverlaysWebView({ overlay: true });
    await StatusBar.hide();
  } catch {
    /* not critical */
  }
  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide({ fadeOutDuration: 250 });
  } catch {
    /* not critical */
  }
}
