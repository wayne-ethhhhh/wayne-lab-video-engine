// Deterministic frame renderer: episode JSON -> out/<name>/frames/f0000.png ...
// usage: node scripts/render.mjs --project examples/demo-episode/episode.json --out out/demo
//        [--frames 0-299] [--workers 4] [--settle 2] [--repaint full|off] [--isolate 1|0] [--fastpng 1|0]
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { availableParallelism } from 'node:os';
import { arg, ROOT, startServer, launch, openProject, capture } from './lib.mjs';

const projectPath = resolve(arg('project', 'examples/demo-episode/episode.json'));
const outDir = resolve(arg('out', 'out/demo'));
const requestedWorkers = Number(arg('workers', String(Math.min(8, availableParallelism()))));
const settleFrames = Number(arg('settle', '2'));
const fastPng = arg('fastpng', '1') === '1'; // lossless PNG via CDP optimizeForSpeed
const repaint = arg('repaint', 'full'); // 'full' = forced full repaint before capture (default, deterministic); 'off' = benchmark only
const project = JSON.parse(await readFile(projectPath, 'utf8'));
const total = project.scenes.reduce((s, x) => s + x.durationFrames, 0);
const [a, b] = arg('frames', `0-${total - 1}`).split('-').map(Number);
if (!(a >= 0 && b < total && a <= b)) throw new Error(`--frames must lie inside 0-${total - 1}`);
const workers = Math.max(1, Math.min(requestedWorkers, b - a + 1)); // never start more browsers than frames
const framesDir = join(outDir, 'frames');
await mkdir(framesDir, { recursive: true });

const { server, base } = await startServer();
const isolate = arg('isolate', '1') === '1'; // one Chromium process per worker (default): a shared browser serialises rasterisation
const shared = isolate ? null : await launch();
const opened = [];
const t0 = Date.now();
let next = a;
try {
  await Promise.all(Array.from({ length: workers }, async () => {
    const browser = shared ?? await launch(); opened.push(browser);
    const { page } = await openProject(browser, base, project);
    for (let f = next++; f <= b; f = next++) {
      await page.evaluate((i) => window.renderAtFrame(i), f);
      await capture(page, { settleFrames, repaint, fastPng, path: join(framesDir, `f${String(f).padStart(4, '0')}.png`) });
    }
    await page.close();
  }));
} finally { await Promise.all([...new Set(opened)].map((b) => b.close())); server.close(); }
const seconds = (Date.now() - t0) / 1000;
await writeFile(join(outDir, 'render_log.json'), JSON.stringify({ project: 'episode.json', fps: project.fps, totalFrames: total, rendered: [a, b], workers, isolate, fastPng, settleFrames, repaint, wallSeconds: seconds }, null, 2));
console.log(`rendered ${b - a + 1} frames in ${seconds.toFixed(1)}s (${((b - a + 1) / seconds).toFixed(2)} fps, workers=${workers}, settle=${settleFrames}, repaint=${repaint})`);
