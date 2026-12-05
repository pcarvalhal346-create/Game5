/**
 * Renders the store/launcher PNG sources in ./resources from vector art,
 * using headless Chromium (Playwright). Feed the result to
 *   npx @capacitor/assets generate --android
 * to produce every mipmap / splash density.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'resources');
fs.mkdirSync(out, { recursive: true });
const icon = fs.readFileSync(path.join(root, 'public/icon.svg'), 'utf8');
// Foreground only (no rounded background) for Android adaptive icons: keep art in the 66% safe zone.
const inner = icon.replace(/<rect[^>]*\/>/, '');
const fg = inner.replace('viewBox="0 0 512 512"', 'viewBox="-128 -128 768 768"');

const page = (body, w, h) => `<!doctype html><html><head><style>
html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:transparent}
svg{display:block;width:100%;height:100%}
.splash{width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;
background:radial-gradient(circle at 50% 45%,#15203a,#05060c 70%);font-family:system-ui,sans-serif}
.splash svg{width:${Math.round(Math.min(w, h) * 0.32)}px;height:auto}
.splash h1{margin:${Math.round(h * 0.02)}px 0 0;font-size:${Math.round(Math.min(w, h) * 0.085)}px;letter-spacing:.25em;font-weight:800;
background:linear-gradient(180deg,#e9fdff,#36e0ff);-webkit-background-clip:text;color:transparent;text-indent:.25em}
.splash p{margin:${Math.round(h * 0.01)}px 0 0;color:#8a93b8;letter-spacing:.4em;font-size:${Math.round(Math.min(w, h) * 0.022)}px;text-indent:.4em}
</style></head><body>${body}</body></html>`;

const jobs = [
  { file: 'icon-only.png', w: 1024, h: 1024, body: icon, transparent: false },
  { file: 'icon-foreground.png', w: 1024, h: 1024, body: fg, transparent: true },
  { file: 'icon-background.png', w: 1024, h: 1024, body: '<div style="width:100%;height:100%;background:radial-gradient(circle at 50% 45%,#15203a,#05060c 70%)"></div>', transparent: false },
  { file: 'splash.png', w: 2732, h: 2732, body: `<div class="splash">${inner}<h1>ECHO BAT</h1><p>LISTEN TO THE DARK</p></div>`, transparent: false },
  { file: 'feature-graphic.png', w: 1024, h: 500, body: `<div class="splash" style="flex-direction:row;gap:40px">${inner}<div><h1 style="font-size:84px;margin:0">ECHO BAT</h1><p style="font-size:20px">LISTEN TO THE DARK</p></div></div>`, transparent: false },
];

(async () => {
  const browser = await chromium.launch();
  for (const j of jobs) {
    const p = await browser.newPage({ viewport: { width: j.w, height: j.h }, deviceScaleFactor: 1 });
    await p.setContent(page(j.body, j.w, j.h));
    await p.screenshot({ path: path.join(out, j.file), omitBackground: j.transparent });
    await p.close();
    console.log('wrote resources/' + j.file);
  }
  await browser.close();
})();
