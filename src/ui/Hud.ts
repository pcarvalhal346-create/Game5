import { stage } from './stage';
import { TUNING } from '../config/tuning';

import type { RaceManager } from '../race/RaceManager';
import type { TrackPath } from '../track/TrackPath';

export function formatTime(t: number) {
  if (!t || !Number.isFinite(t)) return "-'--\"---";
  const ms = Math.floor(t * 1000 + 1e-6);
  return `${Math.floor(ms / 60000)}'${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}"${String(ms % 1000).padStart(3, '0')}`;
}
/** Marks where the second nitro tap is perfect, on the bar and around the phone button. */
export function zone(e: HTMLElement, level: number, from: number, to: number, stage: number) {
  e.style.setProperty('--a', from.toFixed(3)); e.style.setProperty('--b', to.toFixed(3));
  e.classList.toggle('chance', to > 0);
  e.classList.toggle('now', to > 0 && level <= to + 0.02 && level >= from - 0.02);
  e.classList.toggle('perfect', stage === 1); e.classList.toggle('shock', stage === 2);
}
const DOTS = ['#fff3d0', '#ff8a1c', '#9d8cff', '#ff5a72'];

/** Race display. DOM text is only touched when a value changes. */
export class Hud {
  readonly root: HTMLElement;
  private readonly el: Record<string, HTMLElement> = {};
  private readonly cache: Record<string, string> = {};
  private readonly dial: CanvasRenderingContext2D;
  private readonly map: CanvasRenderingContext2D;
  private readonly mapBase = document.createElement('canvas');
  private project!: (x: number, z: number) => [number, number];
  private messageUntil = 0;
  private lastDial = '';

  constructor(path: TrackPath) {
    const r = (this.root = document.createElement('div'));
    r.id = 'hud';
    r.innerHTML = `
      <div class="pos"><b data-k="pos">4</b><small>/4</small><em data-k="ord">LUGAR</em></div>
      <div class="lap"><label>VOLTA</label><b data-k="lap">1/3</b></div>
      <div class="times"><p><label>TEMPO</label><b data-k="time"></b></p><p><label>VOLTA</label><b data-k="cur"></b></p><p class="best"><label>MELHOR</label><b data-k="best"></b></p></div>
      <ol class="board" data-k="board"></ol>
      <canvas class="map" width="150" height="110"></canvas>
      <div class="speed"><canvas class="dial" width="190" height="190"></canvas><b data-k="kmh">0</b><small>km/h</small><i data-k="gear">1</i><div class="tank" data-k="tank"><u></u><s></s></div></div>
      <div class="msg" data-k="msg"></div><div class="warn" data-k="warn">SENTIDO CONTRÁRIO</div>`;
    stage.el.append(r);
    r.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (this.el[e.dataset.k!] = e));
    this.dial = r.querySelector<HTMLCanvasElement>('.dial')!.getContext('2d')!;
    this.map = r.querySelector<HTMLCanvasElement>('.map')!.getContext('2d')!;
    this.setTrack(path);
  }

  /** Draws the outline of another circuit on the map. */
  setTrack(path: TrackPath) {
    const night = (this.night = path.def.city); this.lastDial = '';
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < path.n; i++) { x0 = Math.min(x0, path.x[i]); x1 = Math.max(x1, path.x[i]); z0 = Math.min(z0, path.z[i]); z1 = Math.max(z1, path.z[i]); }
    const W = 150, H = 110, k = Math.min((W - 16) / (x1 - x0), (H - 16) / (z1 - z0));
    this.project = (x, z) => [W / 2 + (x - (x0 + x1) / 2) * k, H / 2 + (z - (z0 + z1) / 2) * k];
    this.mapBase.width = W; this.mapBase.height = H;
    const c = this.mapBase.getContext('2d')!;
    for (const [w, color] of [[8, night ? '#05060f' : '#0b1b38'], [4, night ? '#19e3ff' : '#fff3d0']] as const) {
      c.beginPath(); c.lineWidth = w; c.strokeStyle = color; c.lineJoin = 'round';
      for (let i = 0; i < path.n; i += 4) c.lineTo(...this.project(path.x[i], path.z[i]));
      c.closePath(); c.stroke();
    }
    const [sx, sy] = this.project(path.x[0], path.z[0]);
    c.fillStyle = night ? '#ff2f7d' : '#ff7a1f'; c.fillRect(sx - 6, sy - 1.5, 12, 3);
  }

  private set(key: string, value: string) { if (this.cache[key] !== value) { this.cache[key] = value; this.el[key].textContent = value; } }
  show(v: boolean) { this.root.classList.toggle('on', v); }

  message(text: string, seconds: number, now: number, kind = '') {
    const e = this.el.msg;
    this.set('msg', text);
    e.className = 'msg ' + kind;
    void e.offsetWidth; // restart the pop animation
    e.classList.add('on');
    this.messageUntil = now + seconds;
  }

  /** Small bonus line; never covers a more important message. */
  bonus(text: string, now: number, kind = '') { if (!this.messageUntil || this.el.msg.classList.contains('bonus')) this.message(text, kind ? 1.4 : 1, now, 'bonus ' + kind); }
  update(race: RaceManager, now: number) {
    const p = race.player, car = p.car;
    this.set('pos', String(p.place));
    this.set('lap', `${Math.min(p.lap + 1, TUNING.race.laps)}/${TUNING.race.laps}`);
    this.set('time', formatTime(p.finishTime || Math.max(race.time, 0.0001)));
    this.set('cur', formatTime(p.finishTime ? p.lastLap : Math.max(0.0001, race.time - p.lapStart)));
    this.set('best', formatTime(p.bestLap));
    this.set('kmh', String(Math.round(Math.abs(car.kmh))));
    this.set('gear', car.gear < 0 ? 'R' : String(car.gear));
    const tank = car.nitro.toFixed(2) + car.boosting + car.stage + car.zoneTo.toFixed(2);
    if (this.cache.tank !== tank) { this.cache.tank = tank; const e = this.el.tank; e.style.setProperty('--n', car.nitro.toFixed(2)); e.classList.toggle('ready', car.nitro > TUNING.nitro.min); e.classList.toggle('lit', car.boosting); zone(e, car.nitro, car.zoneFrom, car.zoneTo, car.boosting ? car.stage : 0); }
    let board = '';
    for (const e of race.ranking) board += `${e.place}${e.name}|`;
    if (this.cache.board !== board) {
      this.cache.board = board;
      this.el.board.replaceChildren(...race.ranking.map((e) => { const li = document.createElement('li'); li.textContent = e.name; li.style.setProperty('--c', DOTS[e.id]); if (e.human) li.className = 'me'; return li; }));
    }
    this.el.warn.classList.toggle('on', race.wrongWay > 1.2 && race.phase === 'racing');
    if (this.messageUntil && now > this.messageUntil) { this.messageUntil = 0; this.el.msg.classList.remove('on'); }
    this.drawDial(car.rpm / 8000);
    this.map.clearRect(0, 0, 150, 110);
    this.map.drawImage(this.mapBase, 0, 0);
    for (let i = race.entrants.length - 1; i >= 0; i--) {
      const e = race.entrants[i], [x, y] = this.project(e.car.x, e.car.z), s = e.human ? 5 : 4;
      this.map.fillStyle = '#0b1b38'; this.map.fillRect(x - s, y - s, s * 2, s * 2);
      this.map.fillStyle = e.human ? '#19d3c5' : DOTS[e.id]; this.map.fillRect(x - s + 1.5, y - s + 1.5, s * 2 - 3, s * 2 - 3);
    }
  }

  /** Rev counter: one glowing arc with a red zone. */
  private night = false;
  private drawDial(rev: number) {
    const key = rev.toFixed(2);
    if (key === this.lastDial) return;
    this.lastDial = key;
    const c = this.dial, a0 = Math.PI * 0.78, a1 = Math.PI * 2.22, at = (t: number) => a0 + (a1 - a0) * Math.min(1, t);
    c.clearRect(0, 0, 190, 190);
    const g = c.createRadialGradient(95, 95, 20, 95, 95, 94);
    g.addColorStop(0, 'rgba(6,14,30,0.78)'); g.addColorStop(0.8, 'rgba(6,14,30,0.5)'); g.addColorStop(1, 'rgba(6,14,30,0)');
    c.fillStyle = g; c.fillRect(0, 0, 190, 190);
    const arc = (from: number, to: number, w: number, color: string) => { c.beginPath(); c.lineWidth = w; c.strokeStyle = color; c.arc(95, 95, 80, at(from), at(to)); c.stroke(); };
    arc(0, 1, 9, 'rgba(255,255,255,0.16)'); arc(0.87, 1, 9, 'rgba(255,60,50,0.5)');
    arc(0, rev, 9, rev > 0.87 ? (this.night ? '#ff2f7d' : '#ff4a3a') : this.night ? '#19e3ff' : '#22e0d0');
    if (this.night) { c.lineWidth = 1; c.strokeStyle = 'rgba(25,227,255,0.55)'; for (const [a, b] of [[0, 0.32], [0.38, 0.62], [0.68, 1]]) { c.beginPath(); c.arc(95, 95, 90, at(a), at(b)); c.stroke(); } }
    c.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i <= 8; i++) { const a = at(i / 8); c.save(); c.translate(95 + Math.cos(a) * 69, 95 + Math.sin(a) * 69); c.rotate(a); c.fillRect(-4, -1, 7, 2); c.restore(); }
  }
}
