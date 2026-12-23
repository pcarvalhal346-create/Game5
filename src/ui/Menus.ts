import { stage } from './stage';
import type { Entrant } from '../race/RaceManager';
import { formatTime } from './Hud';

export type Setting = 'quality' | 'level' | 'sound' | 'steer' | 'track';
export interface GarageView { name: string; text: string; stats: Array<[string, number]>; paints: string[]; paint: number; parts: Array<[string, string, string]> } // part id, name, choice
export interface MenuHost {
  start(): void;
  resume(): void;
  restart(): void;
  quit(): void;
  garage(): GarageView;
  pick(step: number, paint?: number): void; // previous / next car, or a colour
  fit(part: string): void; // next choice of a workshop part
  setting(name: Setting): string; // toggles and returns the new label
  label(name: Setting): string;
  click(): void;
}
type Screen = 'main' | 'garage' | 'workshop' | 'pause' | 'result' | 'none';

/** Title, pause and result screens; keyboard, mouse, touch and gamepad friendly. */
export class Menus {
  screen: Screen = 'none';
  private readonly root = document.createElement('div');
  constructor(private host: MenuHost) {
    this.root.id = 'menu';
    stage.el.append(this.root);
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      host.click();
      const a = b.dataset.a!;
      if (a === 'track') { b.textContent = host.setting(a); this.root.querySelectorAll('button').forEach((x) => (x.disabled = true)); }
      else if (a === 'quality' || a === 'steer' || a === 'level' || a === 'sound') b.textContent = host.setting(a);
      else if (a === 'garage') this.garage();
      else if (a === 'workshop') this.workshop();
      else if (a === 'fit') { host.fit(b.dataset.p!); this.workshop(`[data-p=${b.dataset.p}]`); }
      else if (a === 'prev' || a === 'next' || a === 'paint') { if (a === 'paint') host.pick(0, Number(b.dataset.i)); else host.pick(a === 'next' ? 1 : -1); (this.screen === 'workshop' ? this.workshop : this.garage).call(this, `[data-a=${a}]` + (a === 'paint' ? `[data-i="${b.dataset.i}"]` : '')); }
      else (host[a as 'start'] as () => void)();
    });
  }
  private button(action: string, text: string, big = false) { return `<button data-a="${action}" class="${big ? 'big' : ''}">${text}</button>`; }
  private open(screen: Screen, html: string, focus = 'button') {
    this.screen = screen;
    this.root.className = 'on ' + screen;
    this.root.innerHTML = html;
    if (!document.body.classList.contains('touch')) this.root.querySelector<HTMLElement>(focus)?.focus();
  }
  close() { this.screen = 'none'; this.root.className = ''; this.root.innerHTML = ''; }

  private garage(focus = '[data-a=next]') {
    const g = this.host.garage(); // also moves the car clear of the panel
    this.open('garage', `<h2>GARAGEM</h2>
      <div class="pick"><button data-a="prev" aria-label="Carro anterior">◀</button><b>${g.name}</b><button data-a="next" aria-label="Carro seguinte">▶</button></div>
      <p class="about">${g.text}</p>
      <div class="bars">${g.stats.map(([n, v]) => `<span>${n}</span><i style="--v:${Math.round(Math.min(1, Math.max(0.08, v)) * 100)}%"></i>`).join('')}</div>
      ${this.paints(g)}
      <nav><button data-a="workshop" class="tune">TUNING</button>${this.button('quit', 'PRONTO')}</nav>`, focus);
  }
  private paints(g: GarageView) { return `<div class="paints">${g.paints.map((c, i) => `<button data-a="paint" data-i="${i}" aria-label="Cor ${i + 1}" aria-pressed="${i === g.paint}" style="--c:${c}"></button>`).join('')}</div>`; }
  private workshop(focus = '[data-a=fit]') {
    const g = this.host.garage();
    this.open('workshop', `<h2>TUNING</h2>
      <div class="parts">${g.parts.map(([id, name, value]) => `<button data-a="fit" data-p="${id}"><span>${name}</span><b>${value}</b></button>`).join('')}</div>
      ${this.paints(g)}
      <nav>${this.button('garage', 'PRONTO', true)}</nav>`, focus);
  }
  main(best: number, car: string, tag: string) {
    const h = this.host;
    this.open('main', `
      <h1><span>ATLANTIC</span><span>RUSH <em>’96</em></span></h1>
      <p class="tag">${tag} · 3 voltas · 4 pilotos</p>
      <nav>${this.button('start', 'CORRER', true)}<button data-a="track" class="wide">${h.label('track')}</button><button data-a="garage">CARRO: ${car}</button>${this.button('steer', h.label('steer'))}${this.button('level', h.label('level'))}${this.button('quality', h.label('quality'))}${this.button('sound', h.label('sound'))}</nav>
      <p class="rec">MELHOR VOLTA <b>${formatTime(best)}</b></p>
      <dl class="keys"><div><dt>W A S D / setas</dt><dd>conduzir</dd></div><div><dt>Espaço</dt><dd>drift · 2 toques: 360°</dd></div><div><dt>Shift ou N</dt><dd>nitro · 2.º toque na zona amarela</dd></div><div><dt>C</dt><dd>câmara</dd></div><div><dt>R</dt><dd>reposicionar</dd></div><div><dt>Esc</dt><dd>pausa</dd></div></dl>
      <p class="how">Toca no <b>NITRO</b> outra vez na zona amarela: nitro perfeito. Depósito cheio + 2 toques: onda de choque. 2 toques no <b>DRIFT</b>: 360°.</p>`);
  }
  pause() {
    const h = this.host;
    this.open('pause', `<h2>PAUSA</h2><nav>${this.button('resume', 'CONTINUAR', true)}${this.button('restart', 'RECOMEÇAR')}${this.button('steer', h.label('steer'))}${this.button('quality', h.label('quality'))}${this.button('sound', h.label('sound'))}${this.button('quit', 'MENU')}</nav>`);
  }
  result(ranking: readonly Entrant[], player: Entrant, record: boolean, takedowns: number, stunts: number, nears: number) {
    this.open('result', `<h2>${player.place === 1 ? 'VITÓRIA!' : `${player.place}.º LUGAR`}</h2>
      <table>${ranking.map((e) => `<tr class="${e.human ? 'me' : ''}"><td>${e.place}</td><td>${e.name}</td><td>${e.finishTime ? formatTime(e.finishTime) : 'em pista'}</td><td>${formatTime(e.bestLap)}</td></tr>`).join('')}</table>
      <p class="rec">${record ? 'NOVO RECORDE DE VOLTA ' : 'A TUA MELHOR VOLTA '}<b>${formatTime(player.bestLap)}</b> · DERRUBES <b>${takedowns}</b> · ACROBACIAS <b>${stunts}</b>${nears ? ` · RAZIAS <b>${nears}</b>` : ''}</p>
      <nav>${this.button('restart', 'CORRER DE NOVO', true)}${this.button('quit', 'MENU')}</nav>`);
  }
  /** Gamepad / arrow navigation. */
  move(dir: number) {
    const b = [...this.root.querySelectorAll('button')];
    if (b.length) b[(b.indexOf(document.activeElement as HTMLButtonElement) + dir + b.length) % b.length].focus();
  }
  confirm() { (document.activeElement instanceof HTMLButtonElement && this.root.contains(document.activeElement) ? document.activeElement : this.root.querySelector('button'))?.click(); }
}
