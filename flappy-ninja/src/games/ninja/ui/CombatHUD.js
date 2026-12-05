import * as Phaser from 'phaser';
import { HEX, PALETTE } from '../config/palette.js';
import { TEXT } from './theme.js';

const VIOLET = 0x8f7bff;
const VIOLET_DEEP = 0x4b2fd6;

/**
 * Round, thumb-sized ability button for the equipped art. Shows, at a glance:
 *   ready      → gold ring + slow glow pulse
 *   charging   → violet ring filling with energy toward the art's cost, dim icon
 *   cooldown   → dark disc sweeping clockwise + seconds left
 *   active     → bright violet ring draining with the remaining duration
 * Activates on pointerdown (no release delay). Taps on it never make the ninja flap.
 */
export class AbilityButton {
  constructor(scene, layer, { x, y, radius = 64, onUse }) {
    this.scene = scene;
    this.radius = radius;
    this.container = scene.add.container(x, y);
    this.glow = scene.add.image(0, 0, 'fx-dot').setTint(HEX.gold).setBlendMode('ADD').setAlpha(0).setScale((radius * 3.2) / 32);
    this.disc = scene.add.graphics();
    this.disc.fillStyle(HEX.navy800, 0.88).fillCircle(0, 0, radius);
    this.disc.lineStyle(3, HEX.navy500, 1).strokeCircle(0, 0, radius);
    this.icon = scene.add.image(0, 0, 'art-dash').setScale((radius * 1.15) / 64);
    this.ring = scene.add.graphics();
    this.label = scene.add.text(0, 0, '', { ...TEXT.hud, fontSize: '40px' }).setOrigin(0.5);
    this.costText = scene.add.text(0, radius - 6, '', { ...TEXT.small, fontSize: '20px', color: PALETTE.white, stroke: PALETTE.ink, strokeThickness: 4 }).setOrigin(0.5);
    this.zone = scene.add.zone(0, 0, radius * 2.4, radius * 2.4);
    const r = radius * 1.2;
    this.zone.setInteractive({ hitArea: new Phaser.Geom.Circle(r, r, r), hitAreaCallback: Phaser.Geom.Circle.Contains, useHandCursor: true });
    this.zone.on('pointerdown', () => onUse());
    this.container.add([this.glow, this.disc, this.icon, this.ring, this.label, this.costText, this.zone]);
    this.container.setDepth(50);
    layer.add(this.container);
    this.lastKey = '';
    this.time = 0;
  }

  setArt(def) {
    this.def = def;
    this.icon.setTexture(def.icon);
    this.costText.setText(String(def.cost));
    this.lastKey = '';
  }

  /** @param {{energy:number, cooldown:number, cooldownTotal:number, active:number, duration:number}} s */
  update(dt, s) {
    this.time += dt;
    const d = this.def;
    const ready = s.cooldown <= 0 && s.active <= 0 && s.energy >= d.cost;
    const state = s.active > 0 ? 'active' : s.cooldown > 0 ? 'cooldown' : ready ? 'ready' : 'charging';
    const glow = state === 'ready' ? 0.22 + 0.16 * Math.sin(this.time * 4) : state === 'active' ? 0.3 : 0;
    this.glow.setAlpha(glow).setTint(state === 'active' ? VIOLET : HEX.gold);

    // Redraw only when something visible changed (quantised).
    const frac =
      state === 'active' ? s.active / d.duration : state === 'cooldown' ? 1 - s.cooldown / s.cooldownTotal : state === 'charging' ? s.energy / d.cost : 1;
    const key = `${state}:${Math.round(frac * 90)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const R = this.radius;
    const g = this.ring;
    g.clear();
    const start = -Math.PI / 2;
    if (state === 'cooldown') {
      g.fillStyle(0x000000, 0.55);
      g.slice(0, 0, R - 3, start + Math.PI * 2 * frac, start + Math.PI * 2, false).fillPath();
      g.lineStyle(6, 0xffffff, 0.85).beginPath().arc(0, 0, R + 4, start, start + Math.PI * 2 * frac).strokePath();
      this.label.setText(Math.ceil(s.cooldown).toString());
    } else {
      this.label.setText('');
      const color = state === 'ready' ? HEX.gold : state === 'active' ? VIOLET : VIOLET_DEEP;
      g.lineStyle(state === 'charging' ? 6 : 8, color, 1).beginPath().arc(0, 0, R + 4, start, start + Math.PI * 2 * Math.min(1, frac)).strokePath();
    }
    this.icon.setAlpha(state === 'ready' || state === 'active' ? 1 : 0.4);
    this.costText.setColor(s.energy >= d.cost ? PALETTE.white : PALETTE.crimsonGlow);
  }

  /** Feedback when pressed but unavailable. */
  deny() {
    this.scene.tweens.killTweensOf(this.container);
    this.container.x = this.baseX ??= this.container.x;
    this.scene.tweens.add({ targets: this.container, x: this.baseX + 8, duration: 40, yoyo: true, repeat: 2, onComplete: () => (this.container.x = this.baseX) });
  }

  pop() {
    this.scene.tweens.killTweensOf(this.icon);
    this.icon.setScale((this.radius * 1.5) / 64);
    this.scene.tweens.add({ targets: this.icon, scale: (this.radius * 1.15) / 64, duration: 260, ease: 'Back.easeOut' });
  }

  setVisible(v) {
    this.container.setVisible(v);
  }
}

/** Horizontal shadow-energy meter with a tick at the equipped art's cost. */
export class EnergyBar {
  constructor(scene, layer, { x, y, width, height = 18 }) {
    this.scene = scene;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.label = scene.add.text(x, y - 30, 'SHADOW', { ...TEXT.small, fontSize: '20px', color: '#b9a9ff', stroke: PALETTE.ink, strokeThickness: 4 }).setOrigin(0, 0.5);
    this.g = scene.add.graphics();
    this.value = 0;
    this.shown = 0;
    this.cost = 0;
    this.time = 0;
    layer.add([this.g, this.label]);
  }

  set(value, max, cost) {
    this.value = value / max;
    this.cost = cost / max;
  }

  update(dt) {
    this.time += dt;
    this.shown += (this.value - this.shown) * Math.min(1, dt * 12);
    const { x, y, width: w, height: h } = this;
    const g = this.g;
    g.clear();
    g.fillStyle(HEX.ink, 0.7).fillRoundedRect(x - 3, y - h / 2 - 3, w + 6, h + 6, (h + 6) / 2);
    const fw = Math.max(0, w * this.shown);
    if (fw > 2) {
      const full = this.shown > 0.995;
      g.fillStyle(full ? 0xb3a4ff : VIOLET, 1).fillRoundedRect(x, y - h / 2, Math.max(h, fw), h, h / 2);
      g.fillStyle(0xffffff, full ? 0.35 + 0.25 * Math.sin(this.time * 6) : 0.18).fillRoundedRect(x + 4, y - h / 2 + 3, Math.max(4, fw - 8), h * 0.3, h * 0.15);
    }
    const cx = x + w * this.cost;
    g.fillStyle(this.shown >= this.cost ? HEX.gold : 0xffffff, 0.9).fillRect(cx - 2, y - h / 2 - 6, 4, h + 12);
  }

  setVisible(v) {
    this.g.setVisible(v);
    this.label.setVisible(v);
  }
}

/** Centre-screen announcement ("NEW FOE · DEMON BAT", art names). */
export class Banner {
  constructor(scene, layer, { x, y }) {
    this.scene = scene;
    this.container = scene.add.container(x, y).setAlpha(0).setDepth(45);
    this.bg = scene.add.image(0, 0, 'ui-brush').setTint(HEX.crimsonDark).setAlpha(0.9);
    this.small = scene.add.text(0, -26, '', { ...TEXT.small, color: PALETTE.goldPale, stroke: PALETTE.ink, strokeThickness: 4 }).setOrigin(0.5);
    this.big = scene.add.text(0, 14, '', { ...TEXT.heading, fontSize: '46px' }).setOrigin(0.5);
    this.container.add([this.bg, this.small, this.big]);
    layer.add(this.container);
  }

  show(small, big, duration = 1500) {
    const c = this.container;
    this.small.setText(small);
    this.big.setText(big);
    this.bg.setDisplaySize(Math.max(420, this.big.width + 120), 130);
    this.scene.tweens.killTweensOf(c);
    c.setAlpha(0).setScale(0.8);
    this.scene.tweens.add({ targets: c, alpha: 1, scale: 1, duration: 180, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: c, alpha: 0, delay: duration, duration: 300 });
  }
}

/**
 * Pre-run choice of the equipped art: four large chips with name + description.
 * Buttons are interactive objects, so tapping them never starts the run.
 */
export class ArtSelector {
  constructor(scene, layer, { x, y, arts, selected, onSelect, sound }) {
    this.scene = scene;
    this.arts = arts;
    this.onSelect = onSelect;
    this.sound = sound;
    this.container = scene.add.container(x, y);
    const gap = 140;
    this.chips = arts.map((art, i) => {
      const cx = (i - (arts.length - 1) / 2) * gap;
      const chip = scene.add.container(cx, 0);
      const ring = scene.add.graphics();
      const bg = scene.add.graphics();
      bg.fillStyle(HEX.navy800, 0.9).fillCircle(0, 0, 50);
      const icon = scene.add.image(0, 0, art.icon).setScale(1.05);
      const zone = scene.add.zone(0, 0, 120, 120).setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => this.select(art.id, true));
      chip.add([bg, ring, icon, zone]);
      this.container.add(chip);
      return { id: art.id, chip, ring, icon };
    });
    this.name = scene.add.text(0, 86, '', { ...TEXT.hud, fontSize: '32px', color: PALETTE.goldPale }).setOrigin(0.5);
    this.blurb = scene.add.text(0, 124, '', { ...TEXT.small, color: PALETTE.white, stroke: PALETTE.ink, strokeThickness: 4 }).setOrigin(0.5);
    this.title = scene.add.text(0, -84, 'NINJA ART', { ...TEXT.small, fontSize: '22px', color: '#b9a9ff', stroke: PALETTE.ink, strokeThickness: 4 }).setOrigin(0.5);
    this.container.add([this.name, this.blurb, this.title]);
    layer.add(this.container);
    this.select(selected, false);
  }

  select(id, byUser) {
    const art = this.arts.find((a) => a.id === id) ?? this.arts[0];
    this.selected = art.id;
    for (const c of this.chips) {
      const on = c.id === art.id;
      c.ring.clear();
      c.ring.lineStyle(on ? 6 : 3, on ? HEX.gold : HEX.navy500, 1).strokeCircle(0, 0, 52);
      c.icon.setAlpha(on ? 1 : 0.5);
      this.scene.tweens.killTweensOf(c.chip);
      this.scene.tweens.add({ targets: c.chip, scale: on ? 1.12 : 0.92, duration: 140, ease: 'Back.easeOut' });
    }
    this.name.setText(`${art.name}  ·  ${art.cost}`);
    this.blurb.setText(art.blurb);
    if (byUser) {
      this.sound?.('uiTap');
      this.onSelect(art.id);
    }
  }

  /** Cycles by keyboard index (0-based). */
  selectIndex(i) {
    if (this.arts[i]) this.select(this.arts[i].id, true);
  }

  hide() {
    this.scene.tweens.add({ targets: this.container, alpha: 0, y: this.container.y + 40, duration: 220, onComplete: () => this.container.setVisible(false) });
    for (const c of this.chips) c.chip.list[3].disableInteractive();
  }
}
