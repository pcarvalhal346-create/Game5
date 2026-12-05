import { FONTS, PALETTE } from '../config/palette.js';

/** Text style presets (Phaser TextStyle objects). */
export const TEXT = {
  title: { fontFamily: FONTS.display, fontSize: '92px', fontStyle: 'bold', color: PALETTE.white, stroke: PALETTE.ink, strokeThickness: 10, resolution: 2 },
  heading: { fontFamily: FONTS.display, fontSize: '60px', fontStyle: 'bold', color: PALETTE.white, stroke: PALETTE.ink, strokeThickness: 8, resolution: 2 },
  score: { fontFamily: FONTS.ui, fontSize: '88px', fontStyle: '900', color: PALETTE.white, stroke: PALETTE.ink, strokeThickness: 10, resolution: 2 },
  button: { fontFamily: FONTS.ui, fontSize: '40px', fontStyle: '800', color: PALETTE.white, resolution: 2 },
  buttonSmall: { fontFamily: FONTS.ui, fontSize: '32px', fontStyle: '700', color: PALETTE.white, resolution: 2 },
  label: { fontFamily: FONTS.ui, fontSize: '30px', fontStyle: '700', color: PALETTE.textDim, resolution: 2 },
  value: { fontFamily: FONTS.ui, fontSize: '40px', fontStyle: '800', color: PALETTE.white, resolution: 2 },
  hud: { fontFamily: FONTS.ui, fontSize: '36px', fontStyle: '800', color: PALETTE.white, stroke: PALETTE.ink, strokeThickness: 6, resolution: 2 },
  hint: { fontFamily: FONTS.ui, fontSize: '34px', fontStyle: '700', color: PALETTE.goldPale, stroke: PALETTE.ink, strokeThickness: 6, resolution: 2 },
  popup: { fontFamily: FONTS.ui, fontSize: '34px', fontStyle: '900', color: PALETTE.goldPale, stroke: PALETTE.ink, strokeThickness: 7, resolution: 2 },
  small: { fontFamily: FONTS.ui, fontSize: '24px', fontStyle: '600', color: PALETTE.textDim, resolution: 2 },
};
