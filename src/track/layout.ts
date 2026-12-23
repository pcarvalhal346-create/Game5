import type { Ramp } from './stunts';

export type TrackId = 'costa' | 'cidade';
/** A circuit, driven clockwise. x = east, y = up, z = south. */
export interface TrackDef {
  id: TrackId;
  name: string;
  tag: string;
  city: boolean; // a night-time viaduct instead of open country
  layout: ReadonlyArray<readonly [number, number, number]>;
  scale: number;
  /** Feature ranges, expressed between layout points (fractions allowed). */
  tunnels: ReadonlyArray<readonly [number, number]>;
  bridge: readonly [number, number] | null;
  verge: number; runoff: number; // metres beside the asphalt: on straights, and extra on the outside of corners
  ramps: readonly Ramp[];
  bottles: ReadonlyArray<readonly [number, number, number]>; // arc length, lateral offset, extra height
  traffic: number; // civilian vehicles sharing the road
}

const COSTA: TrackDef = {
  id: 'costa', name: 'COSTA DO FAROL', tag: 'pôr do sol · serra e mar', city: false,
  layout: [
    [0, 12, 200], // start / finish straight along the cliffs
    [0, 12, 60],
    [-4, 12, -90],
    [12, 13, -225], // Curva do Farol: long, wide right
    [75, 15, -325],
    [180, 18, -365],
    [300, 22, -345], // mountain tunnel
    [410, 27, -290],
    [515, 31, -245],
    [620, 34, -250], // summit right-hander
    [708, 36, -190],
    [712, 35, -85],
    [640, 33, -8], // technical esses
    [545, 30, 28],
    [508, 27, 110],
    [560, 24, 190],
    [585, 21, 275], // downhill right
    [530, 18, 352],
    [420, 15, 378], // bridge over the inlet
    [290, 13, 372],
    [180, 12, 385], // short sea tunnel
    [80, 12, 392],
    [12, 12, 335], // last corner
  ],
  scale: 1.15,
  tunnels: [[5.7, 7.75], [20.0, 20.75]],
  bridge: [18.05, 19.35],
  verge: 3.2, runoff: 11,
  // Off the fast line, so jumping is a choice.
  ramps: [
    { s: 118, lat: -3.4, length: 13, half: 2.4, height: 1.7, roll: 0 },
    { s: 318, lat: -3.2, length: 13, half: 2.4, height: 1.75, roll: -1 },
    { s: 1950, lat: -3.4, length: 12, half: 2.3, height: 1.5, roll: 0 },
    { s: 2392, lat: -3.6, length: 13, half: 2.4, height: 1.7, roll: 1 },
  ],
  // The high ones hang where a jump passes.
  bottles: [
    [60, 2, 0], [152, -3.4, 2.1], [230, -4, 0], [350, -3.2, 2.1], [430, 4.5, 0], [640, -3, 0], [840, 3.5, 0], [990, -3.5, 0], [1190, 3, 0], [1330, -2, 0], [1470, 2.5, 0], [1610, -3, 0], [1730, 3, 0], [1982, -3.3, 1.9], [2130, -2, 0], [2300, 3, 0], [2424, -3.6, 2.1], [2560, 2, 0], [2720, -3, 0], [2900, 1, 0],
  ],
  traffic: 0,
};

const CIDADE: TrackDef = {
  id: 'cidade', name: 'NEO ALFAMA 2096', tag: 'noite de chuva · néon e trânsito', city: true,
  layout: [
    [0, 14, 210], // Avenida do Néon
    [0, 14, 70],
    [0, 14, -80],
    [2, 14, -225],
    [44, 14, -305],
    [135, 15, -328],
    [260, 20, -328], // climb between the towers
    [375, 27, -322],
    [442, 29, -272],
    [462, 29, -185],
    [498, 29, -118],
    [580, 30, -100],
    [680, 31, -98],
    [748, 30, -48],
    [762, 28, 50], // tunnel of light
    [758, 24, 160],
    [728, 20, 248],
    [650, 17, 290],
    [562, 15, 262],
    [505, 14, 188],
    [428, 14, 148],
    [335, 14, 160],
    [280, 14, 222],
    [262, 14, 305],
    [205, 14, 372],
    [115, 14, 385],
    [30, 14, 345],
  ],
  scale: 1.12,
  tunnels: [[13.7, 15.4]],
  bridge: null,
  verge: 2.2, runoff: 3.4,
  ramps: [
    { s: 116, lat: -3.4, length: 13, half: 2.4, height: 1.7, roll: 0 },
    { s: 292, lat: -3.6, length: 13, half: 2.4, height: 1.75, roll: 1 },
    { s: 690, lat: -2.6, length: 13, half: 2.4, height: 1.6, roll: -1 },
    { s: 1316, lat: 3, length: 12, half: 2.3, height: 1.5, roll: 0 },
    { s: 2984, lat: -3.2, length: 13, half: 2.4, height: 1.6, roll: 0 },
  ],
  bottles: [
    [60, -2, 0], [150, -3.4, 2.1], [212, 3, 0], [326, -3.6, 2.1], [470, 4.5, 0], [640, 4, 0], [724, -2.6, 2], [840, 2, 0], [960, 4.5, 0], [1110, 3, 0], [1180, -4.5, 0], [1348, 3, 1.9], [1500, 4.5, 0], [1700, 0, 0], [1790, 4, 0], [1950, 4.5, 0], [2150, 0, 0], [2290, -4.5, 0], [2440, -4.5, 0], [2570, 1, 0], [2700, 4.5, 0], [2850, 4.5, 0], [3018, -3.2, 1.9],
  ],
  traffic: 11,
};

export const TRACKS: Record<TrackId, TrackDef> = { costa: COSTA, cidade: CIDADE };
