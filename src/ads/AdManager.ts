/**
 * Monetisation layer, designed for a later Google AdMob / Play Billing
 * integration (e.g. @capacitor-community/admob). During development only the
 * clearly-labelled MockAdProvider is used: no real ads are ever requested.
 */
export type RewardPlacement = 'continue' | 'double_crystals';

export interface AdProvider {
  readonly name: string;
  init(): Promise<void>;
  isRewardedReady(placement: RewardPlacement): boolean;
  /** Resolves true when the user watched the whole ad and earned the reward. */
  showRewarded(placement: RewardPlacement): Promise<boolean>;
  showInterstitial(): Promise<void>;
}

export interface PurchaseProvider {
  /** Resolves true when the purchase succeeded. */
  purchase(productId: string): Promise<boolean>;
}

/** Shows an obvious full-screen placeholder so testers know it is NOT a real ad. */
export class MockAdProvider implements AdProvider, PurchaseProvider {
  readonly name = 'mock';

  async init(): Promise<void> {}

  isRewardedReady(): boolean {
    return true;
  }

  private overlay(title: string, body: string, seconds: number, confirmLabel: string): Promise<boolean> {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'mock-ad ui-block';
      el.innerHTML = `
        <div class="mock-ad-card">
          <div class="mock-ad-tag">MOCK · DEV ONLY · NOT A REAL AD</div>
          <h2>${title}</h2>
          <p>${body}</p>
          <div class="mock-ad-timer"><span></span></div>
          <div class="mock-ad-actions">
            <button class="btn ghost" data-act="cancel">Cancel</button>
            <button class="btn primary" data-act="ok" disabled>${confirmLabel}</button>
          </div>
        </div>`;
      document.body.appendChild(el);
      const bar = el.querySelector('.mock-ad-timer span') as HTMLElement;
      const ok = el.querySelector('[data-act="ok"]') as HTMLButtonElement;
      const start = performance.now();
      const tick = () => {
        const t = Math.min(1, (performance.now() - start) / (seconds * 1000));
        bar.style.width = `${t * 100}%`;
        if (t < 1 && el.isConnected) requestAnimationFrame(tick);
        else ok.disabled = false;
      };
      requestAnimationFrame(tick);
      const done = (v: boolean) => {
        el.remove();
        resolve(v);
      };
      el.querySelector('[data-act="cancel"]')!.addEventListener('click', () => done(false));
      ok.addEventListener('click', () => done(true));
    });
  }

  showRewarded(placement: RewardPlacement): Promise<boolean> {
    const text = placement === 'continue' ? 'Rewarded ad placeholder — reward: one second chance.' : 'Rewarded ad placeholder — reward: double crystals.';
    return this.overlay('Rewarded Ad', text, 1.5, 'Claim reward');
  }

  async showInterstitial(): Promise<void> {
    await this.overlay('Interstitial Ad', 'Occasional interstitial placeholder.', 1, 'Close');
  }

  purchase(productId: string): Promise<boolean> {
    return this.overlay('Purchase', `Simulated purchase of “${productId}”. No payment is processed.`, 0.6, 'Confirm (mock)');
  }
}

export interface AdPolicyState {
  removed: boolean;
  runsSinceInterstitial: number;
  lastInterstitial: number;
}

/**
 * Policy wrapper: decides *when* ads may appear. Interstitials are rare and
 * never shown on early sessions, quick retries, or after "remove ads".
 */
export class AdManager {
  static readonly MIN_RUNS_BETWEEN = 5;
  static readonly MIN_SECONDS_BETWEEN = 180;
  static readonly GRACE_RUNS = 4;

  constructor(readonly provider: AdProvider & Partial<PurchaseProvider>, private state: AdPolicyState, private totalRuns: () => number, private persist: () => void) {}

  async init(): Promise<void> {
    await this.provider.init();
  }

  get adsRemoved(): boolean {
    return this.state.removed;
  }

  canShowRewarded(placement: RewardPlacement): boolean {
    return this.provider.isRewardedReady(placement);
  }

  showRewarded(placement: RewardPlacement): Promise<boolean> {
    return this.provider.showRewarded(placement);
  }

  /** Call once per game over. Returns true if an interstitial should be shown now. */
  shouldShowInterstitial(now = Date.now()): boolean {
    this.state.runsSinceInterstitial++;
    if (this.state.removed) return false;
    if (this.totalRuns() < AdManager.GRACE_RUNS) return false;
    if (this.state.runsSinceInterstitial < AdManager.MIN_RUNS_BETWEEN) return false;
    if ((now - this.state.lastInterstitial) / 1000 < AdManager.MIN_SECONDS_BETWEEN) return false;
    return true;
  }

  async showInterstitial(): Promise<void> {
    this.state.runsSinceInterstitial = 0;
    this.state.lastInterstitial = Date.now();
    this.persist();
    await this.provider.showInterstitial();
  }

  async purchaseRemoveAds(): Promise<boolean> {
    const ok = (await this.provider.purchase?.('remove_ads')) ?? false;
    if (ok) {
      this.state.removed = true;
      this.persist();
    }
    return ok;
  }

  async purchaseCosmetic(id: string): Promise<boolean> {
    return (await this.provider.purchase?.(`cosmetic_${id}`)) ?? false;
  }
}
