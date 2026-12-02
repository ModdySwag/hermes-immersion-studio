#!/usr/bin/env node
/**
 * Smoke rig for built effects.
 *
 * Scene effects: scaffold via the plugin HTTP API, bundle with the repo's
 * esbuild, load headless (Edge + SwiftShader WebGL), screenshot, and assert the
 * frame is not blank and not blown out. That proves the module mounts and draws.
 *
 * DOM effects (loader, headline): their proof is a real page — the fixture in
 * plugin/dom-legs/<id>/, which is also the docs demo. The rig screenshots it and
 * dumps its DOM, then asserts the component's own state (the bar filling, the
 * weight actually sweeping), because a still of text proves nothing.
 *
 * Neither leg proves pointer interaction — that needs a real driver (studio
 * sweep + the targeted probes cover that). Run with the HTTP server up:
 *
 *   node plugin/server.mjs --http 8898 &
 *   node plugin/test-effects.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const RIG = path.join(ROOT, '_rig');
const API = process.env.PK_API || 'http://127.0.0.1:8898';
const PORT = 8901;

const EFFECTS = [
  'relief-wall', 'media-dissolve', 'fireflies', 'bloom-split', 'fluid-ink', 'fish-ink',
  'matcap-rocks', 'glb-card', 'water-ripples', 'fast-scroll-extrude', 'dust-motes',
  'page-transition', 'foliage-wind', 'footer-scene', 'msdf-title', 'video-bulge',
  'night-rain', 'wet-ground', 'candle-glow', 'candle-relight', 'steam-plume',
];
const DOM_EFFECTS = ['loader-bar', 'title-thickness', 'chapter-numbers'];

// Per-effect scaffold options. Dust motes are correctly almost invisible on a
// pale wall, so the leg that claims to prove them uses a dark surface — a leg
// that cannot see its own subject is not a gate.
const OPTS = {
  // idle:false freezes the pointer field so the wall is static — dust is then
  // the only thing moving on the frame, which is what makes the A/B leg honest.
  'dust-motes': { tokens: { '--fx-surface': '#101418', '--fx-ink': '#9fe8dc' }, 'dust-motes.count': 600, idle: false },
  // A footer scene is invisible at the top of a scrolling page by design; the
  // rig's one-shot screenshot cannot scroll, so its scaffold is a static page
  // where the vignette is simply present. The scroll reveal is proved by
  // _probe/footer-scroll.mjs, not by this leg.
  'footer-scene': { scroll: false, idle: false },
  // The reveal is time-based; a still at t=0 would be blank. Pin it complete.
  'msdf-title': { idle: false, 'msdf-title.progress': 1 },
  // Still mode + pinned progress: a moving video cannot be a deterministic frame.
  'video-bulge': { idle: false, 'video-bulge.progress': 1, 'video-bulge.still': 1 },
  // The atmosphere legs read best on a dark surface; on the pale default the
  // rain is white-on-white and the wet band is a faint tint. A leg has to see
  // its own subject.
  'night-rain': {
    tokens: { '--fx-surface': '#101821', '--fx-ink': '#8fb8c8', '--fx-cool': '#bfe4ff', '--fx-accent': '#ffcf8a' },
  },
  'wet-ground': {
    tokens: { '--fx-surface': '#101821', '--fx-ink': '#8fb8c8', '--fx-cool': '#bfe4ff', '--fx-accent': '#ffcf8a' },
    'wet-ground.coverage': 0.7,
    'wet-ground.rain': 1,
  },
  'candle-glow': {
    tokens: { '--fx-surface': '#101821', '--fx-accent': '#ffcf8a' },
    'candle-glow.intensity': 1.4,
  },
  // The relight is a surface: the default demo pack already carries the
  // relight maps. A still at the default light proves the pass draws; the
  // setter probe moves the light and checks the frame changes.
  'candle-relight': {
    tokens: { '--fx-surface': '#0b0d10', '--fx-ink': '#d8c7a8', '--fx-accent': '#ffcf8a' },
  },
  // Steam is a pale plume: on the default pale wall it would be white on
  // white. The dark surface is the leg that can see its subject.
  'steam-plume': {
    tokens: { '--fx-surface': '#0b0d10', '--fx-ink': '#d8c7a8', '--fx-accent': '#ffcf8a' },
    'steam-plume.opacity': 0.7,
  },
};

const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p));

if (!EDGE) {
  console.error('Edge not found — set an explicit path in this file.');
  process.exit(1);
}

// Static server as a CHILD process: spawnSync(Edge) blocks this event loop,
// so an in-process server would never answer the request it is waiting for.
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));

const metrics = (png) => {
  const r = spawnSync('python3', ['-c', `from PIL import Image;import numpy as np,sys;a=np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(float);print('%.2f %.1f %.1f %.4f'%(a.std(),a.mean(),np.percentile(a,99),(a.max(2)>=254).mean()))`, png], { encoding: 'utf8' });
  const p = (r.stdout || '').trim().split(/\s+/).map(Number);
  return { std: p[0] || 0, mean: p[1] || 0, p99: p[2] || 0, clip: p[3] || 0 };
};

const results = [];

// --- scene legs -------------------------------------------------------------
for (const id of EFFECTS) {
  const target = path.join(RIG, id);
  fs.rmSync(target, { recursive: true, force: true });
  const step = { id, kind: 'scene', scaffold: false, build: false, shot: false, std: 0 };

  const res = await fetch(API + '/compose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ effects: [id], target: target.replace(/\\/g, '/'), options: OPTS[id] || {} }),
  }).then((r) => r.json());
  step.scaffold = !res.error;
  if (!step.scaffold) {
    step.error = res.error;
    results.push(step);
    continue;
  }

  const build = spawnSync(process.execPath, ['-e', `require('esbuild').buildSync({entryPoints:['${target.replace(/\\/g, '/')}/src/scene.js'],bundle:true,format:'iife',target:'es2020',outfile:'${target.replace(/\\/g, '/')}/dist/scene.js',minify:true})`], { cwd: ROOT, encoding: 'utf8' });
  step.build = build.status === 0;
  if (!step.build) {
    step.error = (build.stderr || '').slice(-200);
    results.push(step);
    continue;
  }

  const png = path.join(RIG, `${id}.png`);
  fs.rmSync(png, { force: true });
  const profile = path.join(RIG, 'edge-profile');
  spawnSync(EDGE, [
    '--headless=new',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--window-size=1440,900',
    '--virtual-time-budget=8000',
    `--screenshot=${png}`,
    `http://127.0.0.1:${PORT}/_rig/${id}/`,
  ], { encoding: 'utf8', timeout: 60000 });
  step.shot = fs.existsSync(png);
  if (step.shot) Object.assign(step, metrics(png));
  // Not blank AND not blown out: the old std-only check passed a pure-white
  // bloom frame (mean 249.7, std 6.05) as green.
  step.pass = step.shot && step.std > 0.2 && step.mean < 245 && step.clip < 0.02;
  results.push(step);
}

// --- DOM legs ---------------------------------------------------------------
// The fixture is the docs demo (plugin/dom-legs/<id>/), served from the repo
// root so its /kit/ import resolves. The screenshot proves it paints; the
// --dump-dom pass proves the component's own state moved.
for (const id of DOM_EFFECTS) {
  const step = { id, kind: 'dom', shot: false, std: 0 };
  const png = path.join(RIG, `${id}.png`);
  fs.rmSync(png, { force: true });
  const profile = path.join(RIG, 'edge-profile');
  const url = `http://127.0.0.1:${PORT}/plugin/dom-legs/${id}/index.html?rig=1`;
  const base = [
    '--headless=new',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--window-size=1440,900',
  ];
  spawnSync(EDGE, [...base, '--virtual-time-budget=6000', `--screenshot=${png}`, url], { encoding: 'utf8', timeout: 60000 });
  step.shot = fs.existsSync(png);
  if (step.shot) Object.assign(step, metrics(png));

  const dump = spawnSync(EDGE, [...base, '--virtual-time-budget=6000', '--dump-dom', url], { encoding: 'utf8', timeout: 60000 });
  const dom = dump.stdout || '';
  step.dom = true;

  if (id === 'loader-bar') {
    const p = /data-progress="([0-9.]+)"/.exec(dom);
    const lit = /data-lit="([0-9.]+)"/.exec(dom);
    step.progress = p ? Number(p[1]) : null;
    step.lit = lit ? Number(lit[1]) : null;
    step.pass = step.shot && step.std > 0.2 && step.mean < 245 && step.clip < 0.02
      && step.progress != null && step.progress > 0 && step.progress <= 1
      && step.lit != null && step.lit > 0.05;
  } else if (id === 'title-thickness') {
    const fx = /<title>FX (\{.*?\})<\/title>/.exec(dom);
    let info = null;
    try { info = fx ? JSON.parse(fx[1]) : null; } catch { info = null; }
    step.fx = info;
    const swept = info && info.minSeen != null && info.maxSeen != null && info.maxSeen - info.minSeen >= 150;
    step.pass = step.shot && step.std > 0.2 && step.mean < 245 && step.clip < 0.02
      && !!info && info.supported === true && swept
      && info.minSeen <= 360 && info.maxSeen >= 500
      && info.wght >= 300 && info.wght <= 700;
  } else {
    // chapter-numbers: the rail exists with four numerals, and scroll moved the
    // active index through at least three of them (the fixture's rig mode drives
    // this deterministically with setTimeout, which virtual time does advance).
    const fx = /<title>FX (\{.*?\})<\/title>/.exec(dom);
    let info = null;
    try { info = fx ? JSON.parse(fx[1]) : null; } catch { info = null; }
    const rail = /data-chapters="(\d+)"/.exec(dom);
    step.fx = info;
    step.rail = rail ? Number(rail[1]) : null;
    const seen = info && Array.isArray(info.seen) ? new Set(info.seen).size : 0;
    step.pass = step.shot && step.std > 0.2 && step.mean < 245 && step.clip < 0.02
      && !!info && info.count === 4 && info.visible === true
      && info.active === 3 && seen >= 3
      && step.rail === 4
      && info.weight >= 100 && info.weight <= 900;
  }
  results.push(step);
}

console.log('\nSmoke rig — mount + draw (pointer interaction is stage 2)\n');
for (const r of results) {
  const extra = r.kind === 'dom'
    ? `dom=${!!r.dom} ${r.id === 'loader-bar'
      ? `progress=${r.progress} lit=${r.lit}`
      : r.id === 'chapter-numbers'
        ? `count=${r.fx && r.fx.count} active=${r.fx && r.fx.active} seen=${r.fx && r.fx.seen} rail=${r.rail} wght=${r.fx && r.fx.weight}`
        : `wght=${r.fx && r.fx.wght} range=${r.fx && r.fx.minSeen}..${r.fx && r.fx.maxSeen} supported=${r.fx && r.fx.supported}`}`
    : `scaffold=${r.scaffold} build=${r.build}`;
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(20)} ${extra} shot=${r.shot} std=${r.std} mean=${r.mean} clip=${r.clip}${r.error ? '  ' + r.error : ''}`);
}
server.kill();
const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed ? 1 : 0);
