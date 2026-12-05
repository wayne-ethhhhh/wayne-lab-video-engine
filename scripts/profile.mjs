// Per-stage timing of one capture worker over a frame range (ms per frame, mean).
// usage: node scripts/profile.mjs [--frames 200-319]
import { readFile } from 'node:fs/promises';
import { arg, startServer, launch, openProject, settle, VIEWPORT } from './lib.mjs';
const project = JSON.parse(await readFile('examples/demo-episode/episode.json', 'utf8'));
const [a, b] = arg('frames', '200-319').split('-').map(Number);
const { server, base } = await startServer(); const browser = await launch();
const { page } = await openProject(browser, base, project);
const T = { renderAtFrame: 0, hide_settle: 0, show_settle: 0, screenshot_png: 0, screenshot_jpeg100: 0 };
const now = () => performance.now();
for (let f = a; f <= b; f++) {
  let t = now(); await page.evaluate((i) => window.renderAtFrame(i), f); T.renderAtFrame += now() - t;
  t = now(); await page.evaluate(() => document.getElementById('stage-root').style.setProperty('display', 'none', 'important')); await settle(page); T.hide_settle += now() - t;
  t = now(); await page.evaluate(() => document.getElementById('stage-root').style.removeProperty('display')); await settle(page); T.show_settle += now() - t;
  t = now(); await page.screenshot({ type: 'png', clip: { x: 0, y: 0, ...VIEWPORT } }); T.screenshot_png += now() - t;
  t = now(); await page.screenshot({ type: 'jpeg', quality: 100, clip: { x: 0, y: 0, ...VIEWPORT } }); T.screenshot_jpeg100 += now() - t;
}
const n = b - a + 1;
console.log(Object.entries(T).map(([k, v]) => `${k}: ${(v / n).toFixed(1)} ms`).join('\n'));
await browser.close(); server.close();
