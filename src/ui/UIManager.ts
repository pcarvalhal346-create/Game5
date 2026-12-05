import { BIOMES } from '../biomes/biomes';
import { Emitter } from '../core/Events';
import type { AdManager } from '../ads/AdManager';
import { type Key, type LangSetting, achText, t } from '../i18n/i18n';
import { ACHIEVEMENTS, SKINS, TRAILS, WAVES } from '../progression/catalog';
import type { ProgressionManager, ShopCategory } from '../progression/ProgressionManager';
import type { Settings } from '../progression/SaveManager';
import type { RunStats } from '../systems/ScoreManager';
import { ICONS } from './icons';

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

export interface UIEvents {
  play: void;
  daily: void;
  retry: void;
  home: void;
  pause: void;
  resume: void;
  continueAd: void;
  doubleAd: void;
  share: void;
  settings: Settings;
  cosmetics: void;
  resetProgress: void;
  removeAds: void;
  replayTutorial: void;
  click: void;
  screen: string;
}

export interface GameOverData {
  stats: RunStats;
  best: number;
  newBest: boolean;
  crystalsEarned: number;
  canContinue: boolean;
  canDouble: boolean;
  daily: boolean;
  dailyText: string | null;
}

type ScreenId = 'menu' | 'ready' | 'hud' | 'pause' | 'gameover' | 'customize' | 'settings' | 'stats';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * DOM-based interface layered over the WebGL canvas. Lightweight, localised,
 * respects safe areas, and never blocks the main "tap anywhere" action.
 */
export class UIManager {
  readonly events = new Emitter<UIEvents>();
  private root: HTMLElement;
  private screens = new Map<ScreenId, HTMLElement>();
  private el: Record<string, HTMLElement> = {};
  private popups: HTMLElement[] = [];
  private popupCursor = 0;
  private toastQueue: Array<{ title: string; sub: string }> = [];
  private toastBusy = false;
  private shopTab: ShopCategory | 'biomes' = 'skins';
  private lastScore = -1;
  private lastMult = -1;
  private lastCrystals = -1;
  private lastEnergy = -1;
  private resetArmed = false;
  private hintTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(container: HTMLElement, private progression: ProgressionManager, private ads: AdManager) {
    this.root = document.createElement('div');
    this.root.id = 'ui';
    container.appendChild(this.root);
    this.root.addEventListener('click', this.onClick);
    this.build();
  }

  private btn(label: string, cls: string, act: string, icon = ''): string {
    return `<button class="btn ${cls}" data-act="${act}">${icon}<span>${label}</span></button>`;
  }

  /** (Re)builds the DOM. Called again when the language changes. */
  build(): void {
    const visible = [...this.screens].filter(([, s]) => s.classList.contains('visible')).map(([id]) => id);
    this.screens.clear();
    this.el = {};
    this.popups = [];
    this.root.innerHTML = `
      <div class="screen menu" data-screen="menu">
        <header class="logo">
          <div class="logo-rings"><i></i><i></i><i></i></div>
          <h1><span>ECHO</span><span>BAT</span></h1>
          <p class="tagline">${t('menu.tagline')}</p>
        </header>
        <div class="menu-spacer"></div>
        <div class="menu-bottom ui-block">
          <div class="menu-stats">
            <div class="chip"><small>${t('menu.best')}</small><b data-bind="best">0</b></div>
            <div class="chip crystal">${ICONS.crystal}<b data-bind="crystals">0</b></div>
          </div>
          ${this.btn(t('menu.play'), 'primary big', 'play', ICONS.play)}
          <button class="daily-card" data-act="daily">
            <span class="daily-icon">${ICONS.calendar}</span>
            <span class="daily-text"><small>${t('menu.daily')}</small><b data-bind="dailyDesc"></b></span>
            <span class="daily-state" data-bind="dailyState"></span>
          </button>
          <nav class="icon-row">
            <button class="icon-btn" data-act="open-customize">${ICONS.palette}<span>${t('menu.style')}</span></button>
            <button class="icon-btn" data-act="open-stats">${ICONS.trophy}<span>${t('menu.records')}</span></button>
            <button class="icon-btn" data-act="open-settings">${ICONS.gear}<span>${t('menu.settings')}</span></button>
          </nav>
        </div>
      </div>

      <div class="screen hud" data-screen="hud">
        <div class="hud-top">
          <div class="hud-crystals">${ICONS.crystal}<b data-bind="runCrystals">0</b></div>
          <div class="hud-score">
            <b data-bind="score">0</b>
            <span class="mult" data-bind="mult">x1</span>
          </div>
          <button class="icon-btn small hud-pause" data-act="pause" aria-label="Pause">${ICONS.pause}</button>
        </div>
        <div class="super-bar" data-bind="superBar"><i></i><span>${t('hud.super')}</span></div>
        <div class="combo-dots" data-bind="comboDots"></div>
        <div class="energy" data-bind="energy"><span>${t('hud.echo')}</span><i><b></b></i></div>
        <div class="popups" data-bind="popups"></div>
        <div class="banner" data-bind="banner"><small></small><b></b></div>
        <div class="hint" data-bind="hint"></div>
        <div class="fps" data-bind="fps"></div>
      </div>

      <div class="screen ready" data-screen="ready">
        <div class="ready-hint">
          <div class="tap-ring"><i></i><i></i></div>
          <b>${t('ready.title')}</b>
          <small>${t('ready.sub')}</small>
        </div>
      </div>

      <div class="screen pause modal" data-screen="pause">
        <div class="panel ui-block">
          <h2>${t('pause.title')}</h2>
          ${this.btn(t('pause.resume'), 'primary big', 'resume', ICONS.play)}
          <div class="row">${this.btn(t('common.home'), 'ghost', 'home', ICONS.home)}</div>
          <div class="quick-toggles" data-bind="pauseToggles"></div>
        </div>
      </div>

      <div class="screen gameover modal" data-screen="gameover">
        <div class="panel ui-block">
          <div class="go-title" data-bind="goTitle"></div>
          <div class="go-score" data-bind="goScore">0</div>
          <div class="go-best" data-bind="goBest"></div>
          <div class="go-daily" data-bind="goDaily"></div>
          <div class="go-stats" data-bind="goStats"></div>
          <button class="btn ad" data-act="continueAd" data-bind="goContinue">${ICONS.ad}<span>${t('go.continue')}</span><small>${t('go.watchAd')}</small></button>
          ${this.btn(t('common.retry'), 'primary big', 'retry', ICONS.retry)}
          <div class="row">
            ${this.btn(t('common.home'), 'ghost', 'home', ICONS.home)}
            ${this.btn(t('common.share'), 'ghost', 'share', ICONS.share)}
            <button class="btn ghost" data-act="doubleAd" data-bind="goDouble">${ICONS.ad}<span>x2</span>${ICONS.crystal}</button>
          </div>
        </div>
      </div>

      <div class="screen sheet" data-screen="customize">
        <div class="panel ui-block">
          <div class="sheet-head"><h2>${t('shop.title')}</h2><div class="chip crystal">${ICONS.crystal}<b data-bind="shopCrystals">0</b></div><button class="icon-btn small" data-act="close" aria-label="${t('common.close')}">${ICONS.close}</button></div>
          <div class="tabs" data-bind="tabs">
            <button data-tab="skins">${t('shop.bats')}</button><button data-tab="waves">${t('shop.echo')}</button><button data-tab="trails">${t('shop.trails')}</button><button data-tab="biomes">${t('shop.biomes')}</button>
          </div>
          <div class="grid" data-bind="shopGrid"></div>
        </div>
      </div>

      <div class="screen sheet" data-screen="stats">
        <div class="panel ui-block">
          <div class="sheet-head"><h2>${t('stats.title')}</h2><button class="icon-btn small" data-act="close" aria-label="${t('common.close')}">${ICONS.close}</button></div>
          <div class="stats-list" data-bind="statsList"></div>
          <h3>${t('stats.achievements')}</h3>
          <div class="ach-list" data-bind="achList"></div>
        </div>
      </div>

      <div class="screen sheet" data-screen="settings">
        <div class="panel ui-block">
          <div class="sheet-head"><h2>${t('settings.title')}</h2><button class="icon-btn small" data-act="close" aria-label="${t('common.close')}">${ICONS.close}</button></div>
          <div class="settings-list" data-bind="settingsList"></div>
          <div class="settings-extra">
            <button class="btn ghost" data-act="replayTutorial"><span>${t('settings.tutorial')}</span></button>
            <button class="btn ghost" data-act="removeAds" data-bind="removeAdsBtn"><span></span></button>
            <button class="btn danger" data-act="resetProgress" data-bind="resetBtn"><span>${t('settings.reset')}</span></button>
            <p class="fineprint">${t('settings.privacy')}<br/>${t('settings.fine', { v: APP_VERSION })}</p>
          </div>
        </div>
      </div>

      <div class="toast" data-bind="toast"><span class="toast-icon">${ICONS.trophy}</span><span><b></b><small></small></span></div>
      <div class="fade" data-bind="fade"></div>
    `;
    this.root.querySelectorAll<HTMLElement>('[data-screen]').forEach((s) => this.screens.set(s.dataset.screen as ScreenId, s));
    this.root.querySelectorAll<HTMLElement>('[data-bind]').forEach((e) => (this.el[e.dataset.bind!] = e));
    for (let i = 0; i < 10; i++) {
      const p = document.createElement('div');
      p.className = 'popup';
      this.el.popups.appendChild(p);
      this.popups.push(p);
    }
    this.el.tabs.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest('button')?.dataset.tab;
      if (tab) {
        this.shopTab = tab as ShopCategory | 'biomes';
        this.events.emit('click', undefined);
        this.renderShop();
      }
    });
    this.lastScore = this.lastMult = this.lastCrystals = this.lastEnergy = -1;
    this.toastBusy = false;
    for (const id of visible) this.screens.get(id)?.classList.add('visible');
  }

  private onClick = (e: MouseEvent): void => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    const act = b.dataset.act!;
    this.events.emit('click', undefined);
    switch (act) {
      case 'open-customize':
        this.renderShop();
        this.open('customize');
        break;
      case 'open-stats':
        this.renderStats();
        this.open('stats');
        break;
      case 'open-settings':
        this.renderSettings();
        this.open('settings');
        break;
      case 'close':
        this.closeSheets();
        break;
      case 'resetProgress':
        if (!this.resetArmed) {
          this.resetArmed = true;
          this.el.resetBtn.querySelector('span')!.textContent = t('settings.resetConfirm');
          setTimeout(() => {
            this.resetArmed = false;
            if (this.el.resetBtn) this.el.resetBtn.querySelector('span')!.textContent = t('settings.reset');
          }, 3000);
        } else {
          this.resetArmed = false;
          this.events.emit('resetProgress', undefined);
          this.renderSettings();
        }
        break;
      case 'shop':
        void this.shopAction(b.dataset.cat as ShopCategory | 'biomes', b.dataset.id!);
        break;
      case 'toggle': {
        const key = b.dataset.key as keyof Settings;
        const s = this.progression.data.settings as unknown as Record<string, unknown>;
        s[key] = !s[key];
        this.events.emit('settings', this.progression.data.settings);
        this.renderSettings();
        this.renderPauseToggles();
        break;
      }
      case 'quality':
        this.progression.data.settings.quality = b.dataset.value as Settings['quality'];
        this.events.emit('settings', this.progression.data.settings);
        this.renderSettings();
        break;
      case 'language':
        this.progression.data.settings.language = b.dataset.value as LangSetting;
        this.events.emit('settings', this.progression.data.settings);
        break;
      default:
        this.events.emit(act as keyof UIEvents, undefined as never);
    }
  };

  // --- Screen management ------------------------------------------------------------------

  private open(id: ScreenId): void {
    this.screens.get(id)!.classList.add('visible');
    if (id === 'customize' || id === 'stats' || id === 'settings') this.root.classList.add('sheet-open');
    this.events.emit('screen', id);
  }

  private close(id: ScreenId): void {
    this.screens.get(id)!.classList.remove('visible');
  }

  get sheetOpen(): boolean {
    return this.root.classList.contains('sheet-open');
  }

  closeSheets(): void {
    this.close('customize');
    this.close('stats');
    this.close('settings');
    this.root.classList.remove('sheet-open');
    this.events.emit('screen', 'menu');
  }

  private only(...ids: ScreenId[]): void {
    this.root.classList.remove('sheet-open');
    for (const [id, s] of this.screens) s.classList.toggle('visible', ids.includes(id));
  }

  showMenu(): void {
    const d = this.progression.data;
    this.el.best.textContent = String(d.best);
    this.el.crystals.textContent = String(d.crystals);
    const ch = this.progression.daily;
    const st = this.progression.dailyState();
    this.el.dailyDesc.textContent = ch.description;
    this.el.dailyState.innerHTML = st.completed ? `${ICONS.check}` : `+${ch.reward}${ICONS.crystal}`;
    this.el.dailyState.classList.toggle('done', st.completed);
    this.only('menu');
    this.hint(null);
  }

  showReady(): void {
    this.only('hud', 'ready');
    this.root.classList.add('playing');
  }

  showPlaying(): void {
    this.only('hud');
  }

  showPause(): void {
    this.renderPauseToggles();
    this.only('hud', 'pause');
  }

  showGameOver(d: GameOverData): void {
    const s = d.stats;
    this.el.goTitle.textContent = d.newBest ? t('go.record') : d.daily ? t('go.dailyRun') : t('go.over');
    this.el.goTitle.classList.toggle('record', d.newBest);
    this.el.goScore.textContent = String(s.score);
    this.el.goBest.textContent = d.daily ? '' : t('go.best', { n: d.best });
    this.el.goDaily.textContent = d.dailyText ?? '';
    this.el.goDaily.style.display = d.dailyText ? '' : 'none';
    const chips: Array<[string, string]> = [
      [`+${d.crystalsEarned}`, t('go.crystals')],
      [String(s.gates), t('go.gates')],
      [String(s.nearMisses), t('go.near')],
      [String(s.perfects), t('go.perfect')],
      [`x${s.bestMultiplier}`, t('go.mult')],
      [fmtTime(s.time), t('go.time')],
    ];
    this.el.goStats.innerHTML = chips.map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join('');
    this.el.goContinue.style.display = d.canContinue ? '' : 'none';
    this.el.goDouble.style.display = d.canDouble ? '' : 'none';
    this.only('hud', 'gameover');
    this.root.classList.remove('playing');
    this.hint(null);
    this.screens.get('gameover')!.querySelector<HTMLButtonElement>('[data-act="retry"]')?.focus({ preventScroll: true });
  }

  updateGameOverCrystals(n: number): void {
    const first = this.el.goStats.querySelector('b');
    if (first) first.textContent = `+${n}`;
    this.el.goDouble.style.display = 'none';
  }

  // --- HUD ------------------------------------------------------------------------------

  updateHud(score: number, mult: number, crystals: number, chain: number, energy: number): void {
    if (score !== this.lastScore) {
      this.el.score.textContent = String(score);
      if (this.lastScore >= 0 && score > this.lastScore) this.bump(this.el.score);
      this.lastScore = score;
    }
    if (mult !== this.lastMult) {
      this.el.mult.textContent = `x${mult}`;
      this.el.mult.classList.toggle('on', mult > 1);
      this.el.mult.dataset.level = String(mult);
      if (mult > this.lastMult && this.lastMult > 0) this.bump(this.el.mult);
      this.lastMult = mult;
    }
    if (crystals !== this.lastCrystals) {
      this.el.runCrystals.textContent = String(crystals);
      if (this.lastCrystals >= 0 && crystals > this.lastCrystals) this.bump(this.el.runCrystals);
      this.lastCrystals = crystals;
    }
    const dots = chain > 0 ? (chain % 5 === 0 ? 5 : chain % 5) : 0;
    if (this.el.comboDots.dataset.n !== String(dots)) {
      this.el.comboDots.dataset.n = String(dots);
      let h = '';
      for (let i = 0; i < 5; i++) h += i < dots ? '<i class="on"></i>' : '<i></i>';
      this.el.comboDots.innerHTML = dots > 0 ? h : '';
    }
    const e = Math.round(energy * 50) / 50;
    if (e !== this.lastEnergy) {
      this.lastEnergy = e;
      (this.el.energy.querySelector('b') as HTMLElement).style.transform = `scaleX(${e})`;
      this.el.energy.classList.toggle('full', e >= 0.94);
    }
  }

  resetHud(): void {
    this.lastScore = this.lastMult = this.lastCrystals = this.lastEnergy = -1;
    this.updateHud(0, 1, 0, 0, 1);
    this.setSuper(0);
  }

  setSuper(v: number): void {
    this.el.superBar.classList.toggle('on', v > 0);
    (this.el.superBar.firstElementChild as HTMLElement).style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`;
  }

  private bump(e: HTMLElement): void {
    e.classList.remove('bump');
    void e.offsetWidth;
    e.classList.add('bump');
  }

  /** Floating feedback text at a screen position (CSS pixels). */
  popup(text: string, kind: 'score' | 'near' | 'perfect' | 'combo' | 'crystal' | 'super', x: number, y: number): void {
    const p = this.popups[this.popupCursor];
    this.popupCursor = (this.popupCursor + 1) % this.popups.length;
    p.className = `popup ${kind}`;
    p.textContent = text;
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    void p.offsetWidth;
    p.classList.add('show');
  }

  banner(title: string, subtitle: string): void {
    const b = this.el.banner;
    b.querySelector('b')!.textContent = title;
    b.querySelector('small')!.textContent = subtitle;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
  }

  /** Tutorial / contextual hint bubble. `null` hides it. */
  hint(text: string | null, duration = 3800): void {
    const h = this.el.hint;
    if (this.hintTimer) clearTimeout(this.hintTimer);
    this.hintTimer = null;
    if (!text) {
      h.classList.remove('show');
      return;
    }
    h.textContent = text;
    h.classList.remove('show');
    void h.offsetWidth;
    h.classList.add('show');
    this.hintTimer = setTimeout(() => h.classList.remove('show'), duration);
  }

  toast(title: string, sub: string): void {
    this.toastQueue.push({ title, sub });
    if (!this.toastBusy) this.nextToast();
  }

  private nextToast(): void {
    const item = this.toastQueue.shift();
    if (!item) {
      this.toastBusy = false;
      return;
    }
    this.toastBusy = true;
    const el = this.el.toast;
    el.querySelector('b')!.textContent = item.title;
    el.querySelector('small')!.textContent = item.sub;
    el.classList.add('show');
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => this.nextToast(), 350);
    }, 2400);
  }

  setFps(fps: number | null): void {
    this.el.fps.style.display = fps === null ? 'none' : '';
    if (fps !== null) this.el.fps.textContent = `${Math.round(fps)} fps`;
  }

  setLowFx(low: boolean): void {
    this.root.classList.toggle('low-fx', low);
  }

  /** Short black fade used to hide instant scene resets. */
  flashFade(): void {
    const f = this.el.fade;
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }

  // --- Sheets ----------------------------------------------------------------------------

  private renderShop(): void {
    const p = this.progression;
    this.el.shopCrystals.textContent = String(p.data.crystals);
    this.el.tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.tab === this.shopTab));
    let html = '';
    if (this.shopTab === 'biomes') {
      html = BIOMES.map((b, i) => {
        const unlocked = p.isBiomeUnlocked(i);
        const eq = p.data.equipped.biome === i;
        const state = eq ? `<em class="eq">${t('shop.startHere')}</em>` : unlocked ? `<em>${t('shop.select')}</em>` : `<em class="locked">${ICONS.lock} ${t('shop.reach')}</em>`;
        return `<button class="card ${eq ? 'equipped' : ''} ${unlocked ? '' : 'locked'}" data-act="shop" data-cat="biomes" data-id="${i}">
          <span class="swatch biome" style="--a:${hex(b.accent)};--b:${hex(b.skyBottom)};--c:${hex(b.accent2)}"></span>
          <b>${b.name}</b><small>${t(`biome.${b.id}` as Key)}</small>${state}</button>`;
      }).join('');
    } else {
      const list = this.shopTab === 'skins' ? SKINS : this.shopTab === 'waves' ? WAVES : TRAILS;
      const equipped = this.shopTab === 'skins' ? p.data.equipped.skin : this.shopTab === 'waves' ? p.data.equipped.wave : p.data.equipped.trail;
      html = list
        .map((item) => {
          const owned = p.owns(this.shopTab as ShopCategory, item.id);
          const eq = equipped === item.id;
          let swatch: string;
          if (this.shopTab === 'skins') {
            const c = (item as (typeof SKINS)[number]).colors;
            swatch = `<span class="swatch bat" style="--a:${hex(c.body)};--b:${hex(c.belly)};--c:${hex(c.glow)};--d:${hex(c.iris)}"><i></i><i></i></span>`;
          } else if (this.shopTab === 'waves') {
            swatch = `<span class="swatch wave" style="--a:${hex((item as (typeof WAVES)[number]).color)}"></span>`;
          } else {
            const tr = item as (typeof TRAILS)[number];
            swatch = `<span class="swatch trail ${tr.style}" style="--a:${hex(tr.color)}"></span>`;
          }
          const skin = item as (typeof SKINS)[number];
          let state: string;
          if (eq) state = `<em class="eq">${t('shop.equipped')}</em>`;
          else if (owned) state = `<em>${t('shop.equip')}</em>`;
          else if (skin.achievement) state = `<em class="locked">${ICONS.lock} ${achText(skin.achievement).desc}</em>`;
          else if (skin.premium) state = `<em class="premium">${t('shop.premium')}</em>`;
          else state = `<em class="${p.canAfford(item.cost) ? 'cost' : 'cost poor'}">${ICONS.crystal}${item.cost}</em>`;
          return `<button class="card ${eq ? 'equipped' : ''} ${owned ? '' : 'locked'}" data-act="shop" data-cat="${this.shopTab}" data-id="${item.id}">${swatch}<b>${item.name}</b>${state}</button>`;
        })
        .join('');
    }
    this.el.shopGrid.innerHTML = html;
  }

  private async shopAction(cat: ShopCategory | 'biomes', id: string): Promise<void> {
    const p = this.progression;
    if (cat === 'biomes') {
      if (p.equipBiome(Number(id))) this.events.emit('cosmetics', undefined);
      this.renderShop();
      return;
    }
    if (p.owns(cat, id)) {
      p.equip(cat, id);
    } else {
      const skin = SKINS.find((s) => s.id === id);
      if (cat === 'skins' && skin?.premium) {
        if (await this.ads.purchaseCosmetic(id)) {
          p.grant('skins', id);
          p.equip('skins', id);
        }
      } else if (cat === 'skins' && skin?.achievement) {
        this.toast(t('shop.locked'), t('shop.lockedSub'));
      } else if (p.buy(cat, id)) {
        p.equip(cat, id);
      } else {
        this.toast(t('shop.poor'), t('shop.poorSub'));
      }
    }
    this.events.emit('cosmetics', undefined);
    this.renderShop();
    this.el.crystals.textContent = String(p.data.crystals);
  }

  private renderStats(): void {
    const s = this.progression.data.stats;
    const d = this.progression.data;
    const rows: Array<[Key, string]> = [
      ['stats.best', String(d.best)],
      ['stats.runs', String(s.runs)],
      ['stats.gates', String(s.gates)],
      ['stats.crystals', String(s.crystals)],
      ['stats.near', String(s.nearMisses)],
      ['stats.perfects', String(s.perfects)],
      ['stats.chain', String(s.bestChain)],
      ['stats.mult', `x${s.bestMultiplier}`],
      ['stats.super', String(s.superEchoes)],
      ['stats.echoes', String(s.echoes)],
      ['stats.time', fmtTime(s.playTime)],
      ['stats.daily', String(s.dailyCompleted)],
    ];
    this.el.statsList.innerHTML = rows.map(([k, v]) => `<div><span>${t(k)}</span><b>${v}</b></div>`).join('');
    this.el.achList.innerHTML = ACHIEVEMENTS.map((a) => {
      const got = !!d.achievements[a.id];
      const txt = achText(a.id);
      return `<div class="ach ${got ? 'got' : ''}"><span class="ach-icon">${got ? ICONS.check : ICONS.lock}</span><span><b>${txt.name}</b><small>${txt.desc}</small></span><em>+${a.reward}</em></div>`;
    }).join('');
  }

  private toggleRow(key: keyof Settings, label: string, on: boolean): string {
    return `<button class="toggle ${on ? 'on' : ''}" data-act="toggle" data-key="${key}" role="switch" aria-checked="${on}"><span>${label}</span><i></i></button>`;
  }

  private renderSettings(): void {
    const s = this.progression.data.settings;
    const q = (v: Settings['quality'], k: Key) => `<button class="${s.quality === v ? 'active' : ''}" data-act="quality" data-value="${v}">${t(k)}</button>`;
    const l = (v: LangSetting, label: string) => `<button class="${s.language === v ? 'active' : ''}" data-act="language" data-value="${v}">${label}</button>`;
    this.el.settingsList.innerHTML = `
      ${this.toggleRow('music', t('settings.music'), s.music)}
      ${this.toggleRow('sfx', t('settings.sfx'), s.sfx)}
      ${this.toggleRow('vibration', t('settings.vibration'), s.vibration)}
      ${this.toggleRow('reducedEffects', t('settings.reduced'), s.reducedEffects)}
      ${this.toggleRow('showFps', t('settings.fps'), s.showFps)}
      <div class="segmented"><span>${t('settings.graphics')}</span><div>${q('auto', 'settings.auto')}${q('low', 'settings.low')}${q('medium', 'settings.med')}${q('high', 'settings.high')}</div></div>
      <div class="segmented"><span>${t('settings.language')}</span><div>${l('auto', t('settings.auto'))}${l('pt', 'PT')}${l('en', 'EN')}</div></div>`;
    const removed = this.progression.data.ads.removed;
    (this.el.removeAdsBtn as HTMLButtonElement).disabled = removed;
    this.el.removeAdsBtn.querySelector('span')!.textContent = removed ? t('settings.adsRemoved') : t('settings.removeAds');
  }

  private renderPauseToggles(): void {
    const s = this.progression.data.settings;
    this.el.pauseToggles.innerHTML = this.toggleRow('music', t('pause.music'), s.music) + this.toggleRow('sfx', t('pause.sounds'), s.sfx);
  }

  refreshSettings(): void {
    this.renderSettings();
  }

  /** Rebuilds the UI in a new language while keeping the visible screens. */
  relocalize(): void {
    const settingsOpen = this.screens.get('settings')?.classList.contains('visible');
    const sheet = this.sheetOpen;
    this.build();
    if (settingsOpen) this.renderSettings();
    if (sheet) this.root.classList.add('sheet-open');
    if (this.screens.get('menu')?.classList.contains('visible')) {
      const d = this.progression.data;
      this.el.best.textContent = String(d.best);
      this.el.crystals.textContent = String(d.crystals);
      const ch = this.progression.daily;
      this.el.dailyDesc.textContent = ch.description;
      const st = this.progression.dailyState();
      this.el.dailyState.innerHTML = st.completed ? `${ICONS.check}` : `+${ch.reward}${ICONS.crystal}`;
    }
  }
}
