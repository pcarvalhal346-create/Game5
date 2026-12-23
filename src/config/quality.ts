export type Quality = 'baixa' | 'media' | 'alta';
export const QUALITIES: readonly Quality[] = ['baixa', 'media', 'alta'];
/** pano: sky panorama; tiles: columns x rows drawn one per frame; march: steps through a cell, the layer and toward the light. */
export const LEVELS = {
  baixa: { pano: [1024, 320], tiles: [8, 2], march: [18, 12, 2], samples: 0, lines: 640, dpr: 1.25, shadow: 1024, bloom: false, grass: 5000, trees: 110, near: 320, rain: 1400 },
  media: { pano: [2048, 512], tiles: [8, 4], march: [28, 18, 3], samples: 2, lines: 820, dpr: 2, shadow: 1024, bloom: true, grass: 13000, trees: 170, near: 420, rain: 2600 },
  alta: { pano: [3072, 768], tiles: [12, 5], march: [40, 24, 4], samples: 4, lines: 1200, dpr: 2, shadow: 2048, bloom: true, grass: 26000, trees: 260, near: 560, rain: 4200 },
} as const satisfies Record<Quality, unknown>;
