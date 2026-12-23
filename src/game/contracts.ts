/**
 * How the parts of the game fit together. Parts only know each other through
 * these types; Game.ts connects them.
 *
 * World: x east, y up, z south, metres. A yaw of 0 looks north (-z) and grows
 * to the left (counter-clockwise from above), exactly like `rotation.y` in three:
 * forward = (-sin yaw, 0, -cos yaw), right = (cos yaw, 0, -sin yaw).
 */
import type { Quality } from '../config/quality';
import type { Surface } from '../world/WorldGenerator';

export type Mode = 'conduzir' | 'andar' | 'foto';

/* ---------- input ---------- */
export type Action = 'interagir' | 'camara' | 'farois' | 'radar' | 'foto' | 'pausa' | 'disparo' | 'zoomMais' | 'zoomMenos' | 'cruzeiro';
export interface Controls {
  /** Driving. brake slows down first and reverses once stopped. steer: -1 left … 1 right. */
  throttle: number; brake: number; steer: number; handbrake: boolean;
  /** Walking: right and forward, -1..1. */
  walkX: number; walkY: number; run: boolean;
  /** Radians to turn the view this frame: positive looks right / up. */
  lookX: number; lookY: number;
  /** Whether the last thing used was a touch screen. */
  touch: boolean;
}

/* ---------- vehicle ---------- */
export interface VanState {
  /** Middle of the van on the ground. */
  x: number; y: number; z: number; yaw: number; pitch: number; roll: number;
  /** Along the van, m/s, negative in reverse. */
  speed: number;
  /** Front wheels, radians, positive to the left (same sense as yaw). */
  steer: number;
  /** 0..1 of what the driver asked for, for sound and lights. */
  throttle: number; brake: number;
  /** Height of each wheel relative to rest, metres: front left, front right, rear left, rear right. */
  wheels: [number, number, number, number];
  /** Total rotation of the wheels, radians. */
  roll4: number;
  /** 0 gripping … 1 sliding. */
  slip: number;
  surface: Surface;
  /** Strength of the last collision, 0..1; set for one step only. */
  impact: number;
  lights: boolean;
}

/* ---------- photographs ---------- */
export interface Score {
  total: number; // 0..100
  framing: number; light: number; clarity: number; // 0..1 each
  lightning: boolean;
  /** What the picture shows, in Portuguese, e.g. "Supercélula com bigorna". */
  subject: string;
  /** Taken inside a danger zone: worth nothing. */
  unsafe: boolean;
  /** One short tip or compliment in Portuguese. */
  note: string;
}
export interface Photo { id: string; taken: number; day: number; hour: number; image: Blob; score: Score; place: string }

/* ---------- mission ---------- */
export interface Objective { title: string; detail: string; target: { x: number; z: number; label: string; radius: number } | null; optional?: string }
export interface Report { title: string; success: boolean; lines: Array<{ label: string; value: string; coins: number }>; coins: number; note: string }
export interface Waypoint { x: number; z: number; label: string; kind: 'objetivo' | 'estacao' | 'torre' | 'marca' }

/* ---------- settings and saved game ---------- */
export type Flashes = 'normais' | 'suaves' | 'sem';
export interface Settings { quality: Quality; flashes: Flashes; volume: number; sensitivity: number; autoDrive: boolean; invertY: boolean }
export const SETTINGS: Settings = { quality: 'media', flashes: 'normais', volume: 0.8, sensitivity: 1, autoDrive: true, invertY: false };

/* ---------- interface ---------- */
export type Screen = 'carregar' | 'menu' | 'jogo' | 'radar' | 'album' | 'definicoes' | 'pausa' | 'relatorio' | 'controlos';
export interface HudState {
  mode: Mode; kmh: number; clock: string; day: number; weather: string; wind: number; temperature: number; pressure: number; rain: number;
  objective: Objective | null;
  /** To the current target: metres, and angle from where the view points (positive = to the right). */
  distance: number | null; bearing: number;
  /** View direction as a compass bearing in degrees, 0 north, 90 east. */
  heading: number;
  /** 0 safe, 1 at the edge of the danger zone, more inside it. */
  danger: number;
  /** What the interact key would do now, e.g. "Sair da carrinha". */
  prompt: string | null;
  coins: number; cruise: boolean; lights: boolean; inside: boolean;
  /** Viewfinder, only in photo mode. */
  photo: { zoom: number; framing: number; hint: string; shots: number; room: number } | null;
}
/** What the interface may ask of the game. */
export interface UiActions {
  start(): void; resume(): void; toMenu(): void; restart(): void;
  open(screen: Screen): void; back(): void;
  action(a: Action): void;
  settings(change: Partial<Settings>): void;
  radarZoom(direction: 1 | -1): void;
  /** Where the radar picture was touched, 0..1 from its top left corner. */
  radarTap(u: number, v: number): void;
  photos(): Promise<Photo[]>; removePhoto(id: string): Promise<void>;
}
