import type { Entrant } from '../race/RaceManager';
import { formatTime } from './Hud';

export type Setting = 'quality' | 'level' | 'sound';
export interface MenuHost {
  start(): void;
  resume(): void;
  restart(): void;
  quit(): void;
  setting(name: Setting): string; // toggles and returns the new label
  label(name: Setting): string;
  click(): void;
}
type Screen = 'main' | 'pause' | 'result' | 'none';

/** Title, pause and result screens; keyboard, mouse, touch and gamepad friendly. */
export class Menus {
  screen: Screen = 'none';
  private readonly root = document.createElement('div');
  constructor(private host: MenuHost) {
    this.root.id = 'menu';
    document.body.append(this.root);
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      host.click();
      const a = b.dataset.a!;
      if (a === 'quality' || a === 'level' || a === 'sound') b.textContent = host.setting(a);
      else (host[a as 'start'] as () => void)();
    });
  }
  private button(action: string, text: string, big = false) { return `<button data-a="${action}" class="${big ? 'big' : ''}">${text}</button>`; }
  private open(screen: Screen, html: string) {
    this.screen = screen;
    this.root.className = 'on ' + screen;
    this.root.innerHTML = html;
    if (!document.body.classList.contains('touch')) this.root.querySelector('button')?.focus();
  }
  close() { this.screen = 'none'; this.root.className = ''; this.root.innerHTML = ''; }

  main(best: number) {
    const h = this.host;
    this.open('main', `
      <h1><span>ATLANTIC</span><span>RUSH <em>’96</em></span></h1>
      <p class="tag">Costa do Farol · 3 voltas · 4 pilotos</p>
      <nav>${this.button('start', 'CORRER', true)}${this.button('level', h.label('level'))}${this.button('quality', h.label('quality'))}${this.button('sound', h.label('sound'))}</nav>
      <p class="rec">MELHOR VOLTA <b>${formatTime(best)}</b></p>
      <dl class="keys"><div><dt>W A S D / setas</dt><dd>conduzir</dd></div><div><dt>Espaço</dt><dd>travão de mão / drift</dd></div><div><dt>C</dt><dd>câmara</dd></div><div><dt>R</dt><dd>reposicionar</dd></div><div><dt>Esc</dt><dd>pausa</dd></div></dl>
      <p class="how">Vira e carrega em <b>DRIFT</b>. Contravira para sair da derrapagem.</p><p class="turn">Roda o telemóvel: joga-se melhor deitado.</p>`);
  }
  pause() {
    const h = this.host;
    this.open('pause', `<h2>PAUSA</h2><nav>${this.button('resume', 'CONTINUAR', true)}${this.button('restart', 'RECOMEÇAR')}${this.button('quality', h.label('quality'))}${this.button('sound', h.label('sound'))}${this.button('quit', 'MENU')}</nav>`);
  }
  result(ranking: readonly Entrant[], player: Entrant, record: boolean) {
    this.open('result', `<h2>${player.place === 1 ? 'VITÓRIA!' : `${player.place}.º LUGAR`}</h2>
      <table>${ranking.map((e) => `<tr class="${e.human ? 'me' : ''}"><td>${e.place}</td><td>${e.name}</td><td>${e.finishTime ? formatTime(e.finishTime) : 'em pista'}</td><td>${formatTime(e.bestLap)}</td></tr>`).join('')}</table>
      <p class="rec">${record ? 'NOVO RECORDE DE VOLTA ' : 'A TUA MELHOR VOLTA '}<b>${formatTime(player.bestLap)}</b></p>
      <nav>${this.button('restart', 'CORRER DE NOVO', true)}${this.button('quit', 'MENU')}</nav>`);
  }
  /** Gamepad / arrow navigation. */
  move(dir: number) {
    const b = [...this.root.querySelectorAll('button')];
    if (b.length) b[(b.indexOf(document.activeElement as HTMLButtonElement) + dir + b.length) % b.length].focus();
  }
  confirm() { (document.activeElement instanceof HTMLButtonElement && this.root.contains(document.activeElement) ? document.activeElement : this.root.querySelector('button'))?.click(); }
}
