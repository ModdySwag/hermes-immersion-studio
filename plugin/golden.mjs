#!/usr/bin/env node
/**
 * Golden-image regression for the built scene modules.
 *
 * The smoke rig proves a module still DRAWS (σ / mean / clip). This proves it
 * still draws the SAME thing: one deterministic frame per module, compared
 * pixel-wise against a stored baseline.
 *
 * Determinism: before any page script runs we pin Math.random to a seeded LCG,
 * performance.now to 0 and rAF timestamps to 0, so every time- and noise-driven
 * module renders its t=0 frame. The scaffold is built with idle:false, so the
 * pointer field cannot wander between runs. A diff therefore means the shader,
 * geometry or texture changed — which is exactly what a golden is for.
 *
 *   node plugin/golden.mjs --update   # write baselines (after a deliberate change)
 *   node plugin/golden.mjs            # check every module against its baseline
 *
 * Baselines live in _probe/goldens/ (proof artefacts, not shipped). Needs the
 * plugin HTTP API on 8898 for scaffolding, like the smoke rig.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const RIG = path.join(ROOT, '_rig', 'golden');
const OUT = path.join(ROOT, '_probe', 'goldens');
const API = process.env.PK_API || 'http://127.0.0.1:8898';
const PORT = 8904;
const UPDATE = process.argv.includes('--update');
const ALL_EFFECTS = [
  'relief-wall', 'media-dissolve', 'fireflies', 'bloom-split', 'fluid-ink', 'fish-ink',
  'matcap-rocks', 'glb-card', 'water-ripples', 'fast-scroll-extrude', 'dust-motes',
  'page-transition', 'foliage-wind', 'footer-scene', 'msdf-title', 'video-bulge',
  'candle-glow', 'candle-relight', 'steam-plume',
];
// --only=id[,id] narrows a deliberate re-baseline to the modules whose art or
// shader actually changed, so one texture swap cannot silently refresh the rest.
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const EFFECTS = ONLY ? ALL_EFFECTS.filter((id) => ONLY.split(',').includes(id)) : ALL_EFFECTS;
const OPTS = {
  'dust-motes': { tokens: { '--fx-surface': '#101418', '--fx-ink': '#9fe8dc' }, 'dust-motes.count': 600 },
  // Static page: the reveal is complete at scroll 0, so the baseline contains
  // the vignette rather than the bare wall (a golden of nothing proves nothing).
  'footer-scene': { scroll: false },
  // Time-based reveal: pin it complete so the baseline is the finished title.
  'msdf-title': { 'msdf-title.progress': 1 },
  'video-bulge': { 'video-bulge.progress': 1, 'video-bulge.still': 1 },
  // The light/atmosphere chips are invisible on the pale default. Their clocks
  // are pinned by the harness, so the t=0 frame is still deterministic.
  'candle-glow': { tokens: { '--fx-surface': '#101821', '--fx-accent': '#ffcf8a' }, 'candle-glow.intensity': 1.4 },
  'candle-relight': { tokens: { '--fx-surface': '#0b0d10', '--fx-ink': '#d8c7a8', '--fx-accent': '#ffcf8a' } },
  'steam-plume': {
    tokens: { '--fx-surface': '#0b0d10', '--fx-ink': '#d8c7a8', '--fx-accent': '#ffcf8a' },
    'steam-plume.opacity': 0.7,
  },
};
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
if (!EDGE) {
  console.error('Edge not found');
  process.exit(1);
}

const PW = process.env.PW_MODULE || 'playwright';
const browser = await import(PW).then((m) => m.default.chromium.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--hide-scrollbars'],
}));

const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
fs.mkdirSync(OUT, { recursive: true });

const metrics = (a, b) => {
  const py = `from PIL import Image;import numpy as np,sys
a=np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.int16)
b=np.asarray(Image.open(sys.argv[2]).convert('RGB')).astype(np.int16)
d=np.abs(a-b)
print('%.4f %.4f %.2f %.1f %.1f'%(d.mean(), (d.max(2)>24).mean()*100, a.std(), a.mean(), b.mean()))`;
  const r = spawnSync('python3', ['-c', py, a, b], { encoding: 'utf8' });
  const p = (r.stdout || '').trim().split(/\s+/).map(Number);
  return { meanDiff: p[0] || 0, pctBig: p[1] || 0, std: p[2] || 0, meanA: p[3] || 0, meanB: p[4] || 0 };
};

const rows = [];
let failed = 0;
for (const id of EFFECTS) {
  const dir = path.join(RIG, id);
  fs.rmSync(dir, { recursive: true, force: true });
  const res = await fetch(API + '/compose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ effects: [id], target: dir.replace(/\\/g, '/'), options: { idle: false, ...(OPTS[id] || {}) } }),
  }).then((r) => r.json());
  if (res.error) {
    rows.push({ id, error: res.error });
    failed++;
    continue;
  }
  const b = spawnSync(process.execPath, ['-e', `require('esbuild').buildSync({entryPoints:['${dir.replace(/\\/g, '/')}/src/scene.js'],bundle:true,format:'iife',target:'es2020',outfile:'${dir.replace(/\\/g, '/')}/dist/scene.js',minify:true})`], { cwd: ROOT, encoding: 'utf8' });
  if (b.status !== 0) {
    rows.push({ id, error: 'esbuild failed' });
    failed++;
    continue;
  }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    // Seeded RNG: placement must not move between runs.
    let s = 123456789;
    Math.random = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    // Frozen clock: every module renders its t=0 frame, including the ones
    // that ignore reduced-motion because their input is a clock, not a toggle.
    const now = () => 0;
    try {
      Object.defineProperty(performance, 'now', { value: now, configurable: true });
    } catch {}
    // Stop the loop at an exact frame count. The fluid dye decays per update,
    // not per second, so a wall-clock wait renders a different frame every run;
    // a fixed 24th frame makes even frame-count-driven modules deterministic.
    const raf = window.requestAnimationFrame.bind(window);
    let frames = 0;
    window.requestAnimationFrame = (cb) => {
      if (frames >= 24) return 0;
      frames++;
      return raf(() => cb(0));
    };
  });
  await page.goto(`http://127.0.0.1:${PORT}/_rig/golden/${id}/`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__scene && window.__scene.stats && window.__scene.stats.frames >= 22, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(300);
  const file = path.join(OUT, `${id}.png`);
  const tmp = path.join(OUT, `_${id}.png`);
  await page.screenshot({ path: UPDATE ? file : tmp });
  await ctx.close();
  if (UPDATE) {
    rows.push({ id, updated: true });
    continue;
  }
  if (!fs.existsSync(file)) {
    rows.push({ id, error: 'no baseline (run --update)' });
    failed++;
    continue;
  }
  const m = metrics(tmp, file);
  fs.rmSync(tmp, { force: true });
  const ok = m.meanDiff <= 1.0 && m.pctBig <= 0.2;
  if (!ok) failed++;
  rows.push({ id, ok, ...m });
}
srv.kill();
await browser.close();

for (const r of rows) {
  if (r.updated) console.log(`BASE  ${r.id}`);
  else if (r.error) console.log(`FAIL  ${r.id}  ${r.error}`);
  else console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.id.padEnd(20)} meanDiff ${r.meanDiff.toFixed(3)} · big ${r.pctBig.toFixed(2)}% · std ${r.std.toFixed(1)}`);
}
console.log(UPDATE ? `baselines written to ${OUT}` : `${rows.length - failed}/${rows.length} golden${failed === 0 ? ' — all match' : ' — ' + failed + ' changed'}`);
process.exit(UPDATE ? 0 : failed ? 1 : 0);
