/**
 * The circuit "Costa do Farol": original layout, driven clockwise.
 * x = east, y = up, z = south. The ocean is to the west and south.
 */
export const LAYOUT: ReadonlyArray<readonly [number, number, number]> = [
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
];

/** Horizontal scale applied to the layout (brings the lap to ~3 km). */
export const LAYOUT_SCALE = 1.15;

/** Feature ranges, expressed between layout points (fractions allowed). */
export const FEATURES = {
  tunnels: [
    [5.7, 7.75],
    [20.0, 20.75],
  ],
  bridge: [18.05, 19.35],
} as const;
