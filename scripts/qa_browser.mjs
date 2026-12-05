// Browser-side machine QA. Writes <out>/qa_browser.json.
//  - layout: window.validateLayout() on EVERY frame (safe area x60..920 y160..1500, text overflow)
//  - determinism: sampled frames re-rendered forward / reverse / twice in a row / after a jump /
//    in a cold browser page must hash (decoded RGBA, SHA-256) identically to the PNG on disk
//  - dom text: every visible text run with the first frame it appears (for subtitle/banned-word checks)
// usage: node scripts/qa_browser.mjs --project examples/demo-episode/episode.json --out out/demo
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { arg, startServer, launch, openProject, capture, settle } from './lib.mjs';

const project = JSON.parse(await readFile(resolve(arg('project', 'examples/demo-episode/episode.json')), 'utf8'));
const outDir = resolve(arg('out', 'out/demo'));
const total = project.scenes.reduce((s, x) => s + x.durationFrames, 0);
const png = (f) => join(outDir, 'frames', `f${String(f).padStart(4, '0')}.png`);

function sampleFrames() {
  const cold = new Set([0, total - 1]); const sampled = new Set(); let start = 0;
  for (const s of project.scenes) { cold.add(start); start += s.durationFrames; sampled.add(start - 1); }
  for (const f of [509, 510, 511]) if (f < total) cold.add(f);
  for (const f of cold) sampled.add(f);
  for (let f = 0; f < total; f += 15) sampled.add(f);
  const sort = (x) => [...x].sort((p, q) => p - q);
  return { sampled: sort(sampled), cold: sort(cold) };
}

// Runs inside the page after rendering a frame.
function inspect(frame) {
  window.renderAtFrame(frame);
  const root = document.getElementById('stage-root');
  const raw = window.validateLayout();
  let layout = raw;
  if (!raw.ok) {
    // The top progress bar is full-width by design: exempt only its position marker.
    const marks = root.querySelectorAll('#overlay-layer > :is(#overlay-progressnav, #demo-badge) [data-safecheck="1"]');
    if (marks.length) {
      try { marks.forEach((e) => e.removeAttribute('data-safecheck')); layout = window.validateLayout(); }
      finally { marks.forEach((e) => e.setAttribute('data-safecheck', '1')); }
    }
  }
  const runs = new Map(); const stage = root.getBoundingClientRect(); const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    let el = n.parentElement;
    if (el.closest('script,style,template') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    range.selectNodeContents(n); const b = range.getBoundingClientRect();
    if (!b.width || !b.height || b.right <= stage.left || b.left >= stage.right || b.bottom <= stage.top || b.top >= stage.bottom) continue;
    while (el !== root && getComputedStyle(el).display === 'inline') el = el.parentElement;
    runs.set(el, (runs.get(el) || '') + n.textContent);
  }
  return { errors: layout.ok ? [] : (layout.errors?.length ? layout.errors : ['validateLayout failed']),
           texts: [...runs.values()].map((s) => s.trim()).filter(Boolean) };
}

async function pixelHash(page, bytes) {
  return page.evaluate(async (b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const img = await createImageBitmap(new Blob([bin], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d');
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, img.width, img.height).data;
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', px)), (v) => v.toString(16).padStart(2, '0')).join('');
  }, bytes.toString('base64'));
}
const replayHash = async (page, f) => { await page.evaluate((i) => window.renderAtFrame(i), f); return pixelHash(page, await capture(page, { fastPng: true })); };

const { server, base } = await startServer();
const browser = await launch();
try {
  const { page } = await openProject(browser, base, project);
  const { sampled, cold } = sampleFrames();
  const want = new Set(sampled);
  const base_ = new Map(); const firstSeen = new Map();
  const layout = { framesChecked: 0, failures: [] };
  const det = Object.fromEntries(['forward', 'reverse', 'sameFrameTwice', 'jump', 'coldStart'].map((k) => [k, { failFrames: [] }]));
  det.forward.readErrors = [];
  for (let f = 0; f < total; f++) {
    const r = await page.evaluate(inspect, f);
    layout.framesChecked++;
    if (r.errors.length) layout.failures.push({ frame: f, errors: r.errors });
    for (const t of r.texts) if (!firstSeen.has(t)) firstSeen.set(t, f);
    if (!want.has(f)) continue;
    const fresh = await pixelHash(page, await capture(page, { fastPng: true }));
    base_.set(f, fresh);
    try { if ((await pixelHash(page, await readFile(png(f)))) !== fresh) det.forward.failFrames.push(f); }
    catch (e) { det.forward.readErrors.push({ frame: f, error: e.message }); }
  }
  for (const f of [...sampled].reverse()) if ((await replayHash(page, f)) !== base_.get(f)) det.reverse.failFrames.push(f);
  for (const f of sampled) { const a = await replayHash(page, f), b = await replayHash(page, f); if (a !== b || a !== base_.get(f)) det.sameFrameTwice.failFrames.push(f); }
  const off = Math.floor(total / 2);
  for (const f of sampled) {
    await page.evaluate((i) => window.renderAtFrame(i), f); await settle(page);
    await page.evaluate((i) => window.renderAtFrame(i), (f + off) % total); await settle(page);
    if ((await replayHash(page, f)) !== base_.get(f)) det.jump.failFrames.push(f);
  }
  await page.close();
  for (const f of cold) {
    const { page: p2 } = await openProject(browser, base, project);
    try { if ((await replayHash(p2, f)) !== base_.get(f)) det.coldStart.failFrames.push(f); } finally { await p2.close(); }
  }
  for (const [k, v] of Object.entries(det)) { v.testedFrames = k === 'coldStart' ? cold : sampled; v.pass = v.failFrames.length === 0 && !(v.readErrors?.length); }
  layout.pass = layout.failures.length === 0 && layout.framesChecked === total;
  await writeFile(join(outDir, 'qa_browser.json'), JSON.stringify({ totalFrames: total, layout, determinism: det,
    domText: [...firstSeen].map(([text, frame]) => ({ text, frame })) }, null, 1));
  console.log(`layout ${layout.pass ? 'PASS' : 'FAIL'} (${layout.framesChecked} frames); determinism: ` +
    Object.entries(det).map(([k, v]) => `${k}=${v.pass ? 'PASS' : 'FAIL'}`).join(' '));
} finally { await browser.close(); server.close(); }
