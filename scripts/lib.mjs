// Shared helpers for the capture and QA scripts (written by Grok Bot).
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url))); // fileURLToPath: also correct on Windows
export const VIEWPORT = { width: 1080, height: 1920 };
// Flags that make Chromium rasterisation reproducible on CPU-only machines.
export const CHROME_ARGS = ['--font-render-hinting=none', '--disable-lcd-text', '--force-device-scale-factor=1',
  '--disable-accelerated-2d-canvas', '--disable-gpu-rasterization', '--use-gl=angle',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.otf': 'font/otf' };

export function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : dflt;
}

export async function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      const file = resolve(ROOT, '.' + decodeURIComponent(url.pathname));
      if (!file.startsWith(ROOT + sep) || !(await stat(file)).isFile()) { res.writeHead(404).end(); return; }
      res.setHeader('Content-Type', MIME[extname(file)] || 'application/octet-stream');
      createReadStream(file).pipe(res);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

export function launch() {
  const executablePath = process.env.CHROME_PATH || undefined;
  return chromium.launch(executablePath ? { executablePath, args: CHROME_ARGS } : { channel: 'chrome', args: CHROME_ARGS });
}

// Open the kit with auto-boot disabled, load the episode JSON, pin the stage to scale(1).
export async function openProject(browser, base, project) {
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  await page.goto(`${base}/kit/index.html?manual=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.loadProject === 'function' && typeof window.renderAtFrame === 'function');
  const reported = await page.evaluate(async (data) => {
    const loaded = await window.loadProject(data);
    const root = document.getElementById('stage-root');
    root.style.transform = 'scale(1)';
    root.style.transformOrigin = 'top left';
    const wrap = document.getElementById('viewport-frame');
    if (wrap) { wrap.style.width = '1080px'; wrap.style.height = '1920px'; }
    await document.fonts.ready;
    return loaded?.totalFrames;
  }, project);
  const total = project.scenes.reduce((s, x) => s + x.durationFrames, 0);
  if (reported !== undefined && reported !== total) throw new Error(`engine reports ${reported} frames, scenes sum to ${total}`);
  return { page, total };
}

export const settle = (page, n = 2) => page.evaluate((k) => new Promise((ok) => {
  const step = (i) => (i === 0 ? ok() : requestAnimationFrame(() => step(i - 1)));
  step(k);
}), n);

// Determinism fix #2: drop the previous paint (display:none on #stage-root), let the browser
// present an empty frame, restore, let it repaint in full, then capture. Without this, partially
// repainted anti-aliased edges differ from a cold full paint.
export async function capture(page, { settleFrames = 2, repaint = 'full', fastPng = false, path } = {}) {
  if (repaint === 'full') {
    await page.evaluate(() => document.getElementById('stage-root').style.setProperty('display', 'none', 'important'));
    await settle(page, settleFrames);
    await page.evaluate(() => document.getElementById('stage-root').style.removeProperty('display'));
  }
  await settle(page, settleFrames);
  if (fastPng) {
    // CDP screenshot with optimizeForSpeed: still lossless PNG, lighter zlib setting (bigger files, same pixels).
    page.__cdp ??= await page.context().newCDPSession(page);
    const { data } = await page.__cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x: 0, y: 0, ...VIEWPORT, scale: 1 } });
    const buf = Buffer.from(data, 'base64');
    if (path) await (await import('node:fs/promises')).writeFile(path, buf);
    return buf;
  }
  return page.screenshot({ type: 'png', path, clip: { x: 0, y: 0, ...VIEWPORT }, animations: 'allow', timeout: 120000 });
}
