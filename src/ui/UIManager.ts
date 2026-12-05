import { BIOMES } from '../biomes/biomes';
import { Emitter } from '../core/Events';
import type { AdManager } from '../ads/AdManager';
import { ACHIEVEMENTS, SKINS, TRAILS, WAVES } from '../progression/catalog';
import type { ProgressionManager, ShopCategory } from '../progression/ProgressionManager';
import type { Settings } from '../progression/SaveManager';
import type { RunStats } from '../systems/ScoreManager';
import { ICONS } from './icons';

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
 * DOM-based interface layered over the WebGL canvas. Lightweight, accessible,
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
  private resetArmed = false;

  constructor(container: HTMLElement, private progression: ProgressionManager, private ads: AdManager) {
    this.root = document.createElement('div');
    this.root.id = 'ui';
    container.appendChild(this.root);
    this.build();
  }

  private btn(label: string, cls: string, act: string, icon = ''): string {
    return `<button class="btn ${cls}" data-act="${act}">${icon}<span>${label}</span></button>`;
  }

  private build(): void {
    this.root.innerHTML = `
      <div class="screen menu" data-screen="menu">
        <header class="logo">
          <div class="logo-rings"><i></i><i></i><i></i></div>
          <h1><span>ECHO</span><span>BAT</span></h1>
          <p class="tagline">Listen to the dark</p>
        </header>
        <div class="menu-spacer"></div>
        <div class="menu-bottom ui-block">
          <div class="menu-stats">
            <div class="chip"><small>BEST</small><b data-bind="best">0</b></div>
            <div class="chip crystal">${ICONS.crystal}<b data-bind="crystals">0</b></div>
          </div>
          ${this.btn('PLAY', 'primary big', 'play', ICONS.play)}
          <button class="daily-card" data-act="daily">
            <span class="daily-icon">${ICONS.calendar}</span>
            <span class="daily-text"><small>DAILY CHALLENGE</small><b data-bind="dailyDesc"></b></span>
            <span class="daily-state" data-bind="dailyState"></span>
          </button>
          <nav class="icon-row">
            <button class="icon-btn" data-act="open-customize" aria-label="Customize">${ICONS.palette}<span>Style</span></button>
            <button class="icon-btn" data-act="open-stats" aria-label="Achievements">${ICONS.trophy}<span>Records</span></button>
            <button class="icon-btn" data-act="open-settings" aria-label="Settings">${ICONS.gear}<span>Settings</span></button>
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
        <div class="super-bar" data-bind="superBar"><i></i><span>SUPER ECHO</span></div>
        <div class="combo-dots" data-bind="comboDots"></div>
        <div class="popups" data-bind="popups"></div>
        <div class="banner" data-bind="banner"><small></small><b></b></div>
        <div class="fps" data-bind="fps"></div>
      </div>

      <div class="screen ready" data-screen="ready">
        <div class="ready-hint">
          <div class="tap-ring"><i></i><i></i></div>
          <b>TAP TO ECHO</b>
          <small>Tap · Click · Space — each pulse lifts you and reveals the cave</small>
        </div>
      </div>

      <div class="screen pause modal" data-screen="pause">
        <div class="panel ui-block">
          <h2>PAUSED</h2>
          ${this.btn('RESUME', 'primary big', 'resume', ICONS.play)}
          <div class="row">
            ${this.btn('HOME', 'ghost', 'home', ICONS.home)}
          </div>
          <div class="quick-toggles" data-bind="pauseToggles"></div>
        </div>
      </div>

      <div class="screen gameover modal" data-screen="gameover">
        <div class="panel ui-block">
          <div class="go-title" data-bind="goTitle">GAME OVER</div>
          <div class="go-score" data-bind="goScore">0</div>
          <div class="go-best" data-bind="goBest"></div>
          <div class="go-daily" data-bind="goDaily"></div>
          <div class="go-stats" data-bind="goStats"></div>
          <button class="btn ad" data-act="continueAd" data-bind="goContinue">${ICONS.ad}<span>CONTINUE</span><small>watch ad</small></button>
          ${this.btn('RETRY', 'primary big', 'retry', ICONS.retry)}
          <div class="row">
            ${this.btn('HOME', 'ghost', 'home', ICONS.home)}
            ${this.btn('SHARE', 'ghost', 'share', ICONS.share)}
            <button class="btn ghost" data-act="doubleAd" data-bind="goDouble">${ICONS.ad}<span>x2</span>${ICONS.crystal}</button>
          </div>
        </div>
      </div>

      <div class="screen sheet" data-screen="customize">
        <div class="panel ui-block">
          <div class="sheet-head"><h2>STYLE</h2><div class="chip crystal">${ICONS.crystal}<b data-bind="shopCrystals">0</b></div><button class="icon-btn small" data-act="close" aria-label="Close">${ICONS.close}</button></div>
          <div class="tabs" data-bind="tabs">
            <button data-tab="skins">Bats</button><button data-tab="waves">Echo</button><button data-tab="trails">Trails</button><button data-tab="biomes">Biomes</button>
          </div>
          <div class="grid" data-bind="shopGrid"></div>
        </div>
      </div>

      <div class="screen sheet" data-screen="stats">
        <div class="panel ui-block">
          <div class="sheet-head"><h2>RECORDS</h2><button class="icon-btn small" data-act="close" aria-label="Close">${ICONS.close}</button></div>
          <div class="stats-list" data-bind="statsList"></div>
          <h3>ACHIEVEMENTS</h3>
          <div class="ach-list" data-bind="achList"></div>
        </div>
      </div>

      <div class="screen sheet" data-screen="settings">
        <div class="panel ui-block">
          <div class="sheet-head"><h2>SETTINGS</h2><button class="icon-btn small" data-act="close" aria-label="Close">${ICONS.close}</button></div>
          <div class="settings-list" data-bind="settingsList"></div>
          <div class="settings-extra">
            <button class="btn ghost" data-act="removeAds" data-bind="removeAdsBtn"><span>Remove ads (mock purchase)</span></button>
            <button class="btn danger" data-act="resetProgress" data-bind="resetBtn"><span>Reset progress</span></button>
            <p class="fineprint">ECHO BAT v1.0 · offline · procedural audio &amp; graphics<br/>Ads and purchases are development mocks.</p>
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
    this.root.addEventListener('click', this.onClick);
    this.el.tabs.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('button')?.dataset.tab;
      if (t) {
        this.shopTab = t as ShopCategory | 'biomes';
        this.events.emit('click', undefined);
        this.renderShop();
      }
    });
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
          this.el.resetBtn.querySelector('span')!.textContent = 'Tap again to confirm reset';
          setTimeout(() => {
            this.resetArmed = false;
            this.el.resetBtn.querySelector('span')!.textContent = 'Reset progress';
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

  hideAll(): void {
    this.only();
    this.root.classList.remove('playing');
  }

  showGameOver(d: GameOverData): void {
    const s = d.stats;
    this.el.goTitle.textContent = d.newBest ? 'NEW RECORD' : d.daily ? 'DAILY RUN' : 'GAME OVER';
    this.el.goTitle.classList.toggle('record', d.newBest);
    this.el.goScore.textContent = String(s.score);
    this.el.goBest.textContent = d.daily ? '' : `BEST ${d.best}`;
    this.el.goDaily.textContent = d.dailyText ?? '';
    this.el.goDaily.style.display = d.dailyText ? '' : 'none';
    const chips: Array<[string, string]> = [
      [`+${d.crystalsEarned}`, 'crystals'],
      [String(s.gates), 'gates'],
      [String(s.nearMisses), 'near miss'],
      [String(s.perfects), 'perfect'],
      [`x${s.bestMultiplier}`, 'best mult'],
      [fmtTime(s.time), 'time'],
    ];
    this.el.goStats.innerHTML = chips.map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join('');
    this.el.goContinue.style.display = d.canContinue ? '' : 'none';
    this.el.goDouble.style.display = d.canDouble ? '' : 'none';
    this.only('hud', 'gameover');
    this.root.classList.remove('playing');
    const retry = this.screens.get('gameover')!.querySelector<HTMLButtonElement>('[data-act="retry"]');
    retry?.focus({ preventScroll: true });
  }

  updateGameOverCrystals(n: number): void {
    const first = this.el.goStats.querySelector('b');
    if (first) first.textContent = `+${n}`;
    this.el.goDouble.style.display = 'none';
  }

  hideContinue(): void {
    this.el.goContinue.style.display = 'none';
  }

  // --- HUD ------------------------------------------------------------------------------

  updateHud(score: number, mult: number, crystals: number, chain: number): void {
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
  }

  resetHud(): void {
    this.lastScore = this.lastMult = this.lastCrystals = -1;
    this.updateHud(0, 1, 0, 0);
    this.setSuper(0);
  }

  setSuper(t: number): void {
    this.el.superBar.classList.toggle('on', t > 0);
    (this.el.superBar.firstElementChild as HTMLElement).style.transform = `scaleX(${Math.max(0, Math.min(1, t))})`;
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

  toast(title: string, sub: string): void {
    this.toastQueue.push({ title, sub });
    if (!this.toastBusy) this.nextToast();
  }

  private nextToast(): void {
    const t = this.toastQueue.shift();
    if (!t) {
      this.toastBusy = false;
      return;
    }
    this.toastBusy = true;
    const el = this.el.toast;
    el.querySelector('b')!.textContent = t.title;
    el.querySelector('small')!.textContent = t.sub;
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
        const state = eq ? '<em class="eq">Start here</em>' : unlocked ? '<em>Select</em>' : `<em class="locked">${ICONS.lock} Reach it in a run</em>`;
        return `<button class="card ${eq ? 'equipped' : ''} ${unlocked ? '' : 'locked'}" data-act="shop" data-cat="biomes" data-id="${i}">
          <span class="swatch biome" style="--a:${hex(b.accent)};--b:${hex(b.skyBottom)};--c:${hex(b.accent2)}"></span>
          <b>${b.name}</b><small>${b.subtitle}</small>${state}</button>`;
      }).join('');
    } else {
      const list = this.shopTab === 'skins' ? SKINS : this.shopTab === 'waves' ? WAVES : TRAILS;
      const equipped = this.shopTab === 'skins' ? p.data.equipped.skin : this.shopTab === 'waves' ? p.data.equipped.wave : p.data.equipped.trail;
      html = list
        .map((item) => {
          const owned = p.owns(this.shopTab as ShopCategory, item.id);
          const eq = equipped === item.id;
          let swatch = '';
          if (this.shopTab === 'skins') {
            const c = (item as (typeof SKINS)[number]).colors;
            swatch = `<span class="swatch bat" style="--a:${hex(c.body)};--b:${hex(c.belly)};--c:${hex(c.glow)};--d:${hex(c.iris)}"><i></i><i></i></span>`;
          } else if (this.shopTab === 'waves') {
            swatch = `<span class="swatch wave" style="--a:${hex((item as (typeof WAVES)[number]).color)}"></span>`;
          } else {
            const t = item as (typeof TRAILS)[number];
            swatch = `<span class="swatch trail ${t.style}" style="--a:${hex(t.color)}"></span>`;
          }
          const skin = item as (typeof SKINS)[number];
          let state: string;
          if (eq) state = '<em class="eq">Equipped</em>';
          else if (owned) state = '<em>Equip</em>';
          else if (skin.achievement) {
            const a = ACHIEVEMENTS.find((x) => x.id === skin.achievement);
            state = `<em class="locked">${ICONS.lock} ${a?.desc ?? 'Achievement'}</em>`;
          } else if (skin.premium) state = '<em class="premium">Premium · mock</em>';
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
        this.toast('Locked', 'Unlock it through its achievement');
      } else if (p.buy(cat, id)) {
        p.equip(cat, id);
      } else {
        this.toast('Not enough crystals', 'Collect Echo Crystals while flying');
      }
    }
    this.events.emit('cosmetics', undefined);
    this.renderShop();
    this.el.crystals.textContent = String(p.data.crystals);
  }

  private renderStats(): void {
    const s = this.progression.data.stats;
    const d = this.progression.data;
    const rows: Array<[string, string]> = [
      ['Best score', String(d.best)],
      ['Runs', String(s.runs)],
      ['Obstacles passed', String(s.gates)],
      ['Crystals collected', String(s.crystals)],
      ['Near misses', String(s.nearMisses)],
      ['Perfect gates', String(s.perfects)],
      ['Best echo combo', String(s.bestChain)],
      ['Best multiplier', `x${s.bestMultiplier}`],
      ['Super Echoes', String(s.superEchoes)],
      ['Echo pulses', String(s.echoes)],
      ['Time flying', fmtTime(s.playTime)],
      ['Daily challenges', String(s.dailyCompleted)],
    ];
    this.el.statsList.innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    this.el.achList.innerHTML = ACHIEVEMENTS.map((a) => {
      const got = !!d.achievements[a.id];
      return `<div class="ach ${got ? 'got' : ''}"><span class="ach-icon">${got ? ICONS.check : ICONS.lock}</span><span><b>${a.name}</b><small>${a.desc}</small></span><em>+${a.reward}</em></div>`;
    }).join('');
  }

  private toggleRow(key: keyof Settings, label: string, on: boolean): string {
    return `<button class="toggle ${on ? 'on' : ''}" data-act="toggle" data-key="${key}" role="switch" aria-checked="${on}"><span>${label}</span><i></i></button>`;
  }

  private renderSettings(): void {
    const s = this.progression.data.settings;
    const q = (v: Settings['quality'], l: string) => `<button class="${s.quality === v ? 'active' : ''}" data-act="quality" data-value="${v}">${l}</button>`;
    this.el.settingsList.innerHTML = `
      ${this.toggleRow('music', 'Music & ambience', s.music)}
      ${this.toggleRow('sfx', 'Sound effects', s.sfx)}
      ${this.toggleRow('vibration', 'Vibration', s.vibration)}
      ${this.toggleRow('reducedEffects', 'Reduce intense effects', s.reducedEffects)}
      ${this.toggleRow('showFps', 'Show FPS', s.showFps)}
      <div class="segmented"><span>Graphics</span><div>${q('auto', 'Auto')}${q('low', 'Low')}${q('medium', 'Med')}${q('high', 'High')}</div></div>`;
    const removed = this.progression.data.ads.removed;
    (this.el.removeAdsBtn as HTMLButtonElement).disabled = removed;
    this.el.removeAdsBtn.querySelector('span')!.textContent = removed ? 'Ads removed' : 'Remove ads (mock purchase)';
  }

  private renderPauseToggles(): void {
    const s = this.progression.data.settings;
    this.el.pauseToggles.innerHTML = this.toggleRow('music', 'Music', s.music) + this.toggleRow('sfx', 'Sounds', s.sfx);
  }

  refreshSettings(): void {
    this.renderSettings();
  }
}
