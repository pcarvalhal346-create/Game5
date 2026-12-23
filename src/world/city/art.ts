import { canvasTexture } from '../textures';

const FONT = '"Arial Black", "Helvetica Neue", Impact, sans-serif';
export const TALL = ['BIFANAS', 'HOTEL', 'FADO', 'RAMEN', 'KARAOKE', 'GINJA', 'CAFÉ 24H', 'OFICINA'] as const;
export const WIDE = ['SARDINHA 2.0', 'FADO.EXE', 'NEO ALFAMA', 'ELÉTRICO 28X', 'PASTEL & BYTE', 'MARESIA COLA', 'SAUDADE CORP', 'TASCA ORBITAL'] as const;
const INKS = ['#ff2f7d', '#19e3ff', '#ffb02e', '#5dff9b', '#b86bff', '#ff5a36', '#fff1c9', '#35a2ff'];
/** Average colour of every sign, used for the light it throws on the road. */
export const INK_RGB = INKS.map((h) => [1, 3, 5].map((k) => (parseInt(h.slice(k, k + 2), 16) / 255) ** 2.2) as [number, number, number]);

const tube = (c: CanvasRenderingContext2D, ink: string, draw: () => void) => {
  c.shadowColor = ink; c.shadowBlur = 16; c.strokeStyle = ink; c.fillStyle = ink; draw(); c.shadowBlur = 0;
};
/** 1024 square: eight upright signs (128 x 512) above eight wide ones (512 x 128). */
export const signAtlas = () => canvasTexture(1024, 1024, (c) => {
  c.fillStyle = '#05060a'; c.fillRect(0, 0, 1024, 1024);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  TALL.forEach((t, k) => {
    const x = k * 128, ink = INKS[k], solid = k % 3 === 1;
    c.fillStyle = solid ? ink : '#080a12'; c.fillRect(x + 6, 6, 116, 500);
    c.lineWidth = 5; tube(c, solid ? '#ffffff' : ink, () => c.strokeRect(x + 13, 13, 102, 486));
    const step = Math.min(96, 460 / t.length), size = Math.min(84, step * 1.02);
    c.font = `900 ${size}px ${FONT}`;
    [...t].forEach((ch, j) => { const y = 256 + (j - (t.length - 1) / 2) * step; if (solid) { c.fillStyle = '#080a12'; c.fillText(ch, x + 64, y); } else { tube(c, ink, () => c.fillText(ch, x + 64, y)); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillText(ch, x + 64, y); } });
  });
  WIDE.forEach((t, k) => {
    const x = (k % 2) * 512, y = 512 + (k >> 1) * 128, ink = INKS[(k + 1) % 8], other = INKS[(k + 4) % 8];
    c.fillStyle = '#070912'; c.fillRect(x + 4, y + 4, 504, 120);
    c.lineWidth = 4; tube(c, other, () => c.strokeRect(x + 11, y + 11, 490, 106));
    let size = 78; do c.font = `italic 900 ${size--}px ${FONT}`; while (c.measureText(t).width > 456);
    tube(c, ink, () => c.fillText(t, x + 256, y + 66)); c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillText(t, x + 256, y + 66);
  });
}, 301);

/** Four tall video adverts, 256 x 512 each. */
export const posters = () => canvasTexture(1024, 512, (c, r) => {
  const frame = (k: number, top: string, low: string) => { const g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, top); g.addColorStop(1, low); c.fillStyle = g; c.fillRect(k * 256, 0, 256, 512); };
  const title = (k: number, y: number, text: string, ink: string, max = 226) => { let s = 60; do c.font = `italic 900 ${s--}px ${FONT}`; while (c.measureText(text).width > max); c.textAlign = 'center'; tube(c, ink, () => c.fillText(text, k * 256 + 128, y)); };
  frame(0, '#1b0640', '#ff2f7d'); // striped sun over the sea
  for (let j = 0; j < 9; j++) { c.fillStyle = `hsl(${46 - j * 6} 100% 60%)`; const y = 110 + j * 20, h = 18 - j * 1.4, w = Math.sqrt(Math.max(0, 96 ** 2 - (y - 190) ** 2)); c.fillRect(128 - w, y, w * 2, h); }
  for (let j = 0; j < 10; j++) { c.fillStyle = `rgba(25,227,255,${0.9 - j * 0.07})`; c.fillRect(14 + r() * 50, 300 + j * 13, 130 + r() * 70, 5); }
  title(0, 465, 'MARESIA', '#fff1c9');
  frame(1, '#021c2e', '#0a6f8c'); // sardine tin
  c.save(); c.translate(384, 220); c.rotate(-0.5);
  for (let j = -2; j <= 2; j++) { c.fillStyle = j % 2 ? '#19e3ff' : '#d9fbff'; c.beginPath(); c.ellipse(0, j * 44, 92, 17, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(80, j * 44); c.lineTo(116, j * 44 - 18); c.lineTo(116, j * 44 + 18); c.fill(); c.fillStyle = '#021c2e'; c.beginPath(); c.arc(-68, j * 44 - 3, 4, 0, 7); c.fill(); }
  c.restore(); title(1, 440, 'SARDINHA', '#ffffff'); title(1, 484, '2.0', '#ffb02e');
  frame(2, '#0a0612', '#31106b'); // singing waveform
  for (let j = 0; j < 40; j++) { const h = 20 + Math.abs(Math.sin(j * 0.7) * Math.cos(j * 0.23)) * 190; c.fillStyle = `hsl(${285 + j * 2} 100% 65%)`; c.fillRect(520 + j * 6, 220 - h / 2, 4, h); }
  title(2, 400, 'FADO', '#ff2f7d'); title(2, 456, '.EXE', '#19e3ff');
  frame(3, '#ffb02e', '#ff3d2e'); // racer silhouette
  c.fillStyle = '#12060a'; c.beginPath(); c.moveTo(780, 300); c.lineTo(812, 262); c.lineTo(884, 250); c.lineTo(930, 222); c.lineTo(978, 232); c.lineTo(1012, 262); c.lineTo(1014, 300); c.fill();
  for (const x of [826, 966]) { c.beginPath(); c.arc(x, 300, 24, 0, 7); c.fill(); }
  for (let j = 0; j < 6; j++) { c.fillStyle = 'rgba(18,6,10,0.5)'; c.fillRect(780 + r() * 40, 340 + j * 12, 90 + r() * 120, 4); }
  c.shadowColor = 'transparent'; c.fillStyle = '#12060a'; c.textAlign = 'center'; c.font = `italic 900 62px ${FONT}`; c.fillText('RUSH', 896, 130); c.font = `italic 900 40px ${FONT}`; c.fillText('2096', 896, 460);
}, 302);

/** Running arrow for the walls of the corners; tiles along u. */
export const arrowTexture = () => canvasTexture(128, 64, (c) => {
  c.fillStyle = '#000'; c.fillRect(0, 0, 128, 64); c.strokeStyle = '#fff'; c.lineWidth = 15; c.lineJoin = 'miter';
  c.shadowColor = '#fff'; c.shadowBlur = 7; c.beginPath(); c.moveTo(38, 8); c.lineTo(76, 32); c.lineTo(38, 56); c.stroke();
});
