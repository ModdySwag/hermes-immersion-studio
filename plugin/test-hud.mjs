#!/usr/bin/env node
/**
 * HUD leg — the viewer bar's own gate.
 *
 * The smoke rig proves effects; this proves the opt-in page chrome:
 *   1. the builder emits the HUD import/mount and the footer reservation only
 *      when hud:true, and bundles cleanly;
 *   2. the component mounts, names the stack, pauses/resumes the engine, closes
 *      on Escape and outside pointerdown, returns focus, and destroys itself.
 *
 * Needs the plugin HTTP API on 8898 for the builder half (like the smoke rig).
 * The static server is a child process: Edge blocks the event loop.
 *
 *   node plugin/server.mjs --http 8898 &
 *   node plugin/test-hud.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const API = process.env.PK_API || 'http://127.0.0.1:8898';
const PORT = 8903;

const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p));
if (!EDGE) {
  console.error('Edge not found — set an explicit path in this file.');
  process.exit(1);
}

const results = [];
const record = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(34)} ${detail}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- builder leg ------------------------------------------------------------
let api = null;
try {
  api = await fetch(API + '/health').then((r) => (r.ok ? r.json() : null)).catch(() => null);
} catch {
  api = null;
}
if (!api) {
  console.error(`The plugin API is not answering at ${API}. Start it, then re-run.`);
  process.exit(1);
}

for (const [name, hud] of [['hud-gate-on', true], ['hud-gate-off', false]]) {
  const target = path.join(ROOT, '_rig', name);
  fs.rmSync(target, { recursive: true, force: true });
  const res = await fetch(API + '/compose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      effects: ['relief-wall'],
      target: target.replace(/\\/g, '/'),
      title: 'HUD gate',
      options: hud ? { hud: true, hero: true } : { hero: true },
    }),
  }).then((r) => r.json());
  if (res.error) {
    record(`${name} compose`, false, res.error);
    continue;
  }
  const scene = fs.readFileSync(path.join(target, 'src', 'scene.js'), 'utf8');
  const html = fs.readFileSync(path.join(target, 'index.html'), 'utf8');
  const imported = /import \{ createHud \} from '\.\.\/kit\/ui\/hud\.js'/.test(scene);
  const mounted = /createHud\(\{ engine, effects: \["Bas-relief wall"\] \}\)/.test(scene);
  const reserved = /\.foot\{padding-right:88px\}/.test(html);
  record(
    `${name} emission`,
    hud ? imported && mounted && reserved : !imported && !mounted && !reserved,
    `import=${imported} mount=${mounted} foot=${reserved}`
  );
  if (hud) {
    const build = spawnSync(
      process.execPath,
      ['-e', `require('esbuild').buildSync({entryPoints:['${target.replace(/\\/g, '/')}/src/scene.js'],bundle:true,format:'iife',target:'es2020',outfile:'${target.replace(/\\/g, '/')}/dist/scene.js',minify:true})`],
      { cwd: ROOT, encoding: 'utf8' }
    );
    const bundle = build.status === 0 ? fs.readFileSync(path.join(target, 'dist', 'scene.js'), 'utf8') : '';
    record('hud-gate-on bundle', build.status === 0 && bundle.includes('fxhud'), build.status === 0 ? `${Math.round(bundle.length / 1024)} kB` : (build.stderr || '').slice(-120));
  }
}

// --- component leg ----------------------------------------------------------
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
await sleep(1200);

const profile = path.join(ROOT, '_rig', 'hud-gate-profile');
fs.rmSync(profile, { recursive: true, force: true });
const dump = spawnSync(EDGE, [
  '--headless=new',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-scrollbars',
  '--window-size=900,700',
  '--virtual-time-budget=12000',
  '--dump-dom',
  `http://127.0.0.1:${PORT}/plugin/hud-leg/`,
], { encoding: 'utf8', timeout: 60000 });

const m = /\{"ok".*\}/.exec(dump.stdout || '');
let out = null;
try {
  out = m ? JSON.parse(m[0]) : null;
} catch {
  out = null;
}
if (!out) {
  record('component leg', false, 'no JSON from the fixture');
} else {
  record('component mount', out.ok === true && out.mount.root === true, out.error || '');
  record('stack names', out.mount.stack === 'Bas-relief wall · Candle relight · Steam plume +1', out.mount.stack || '');
  record('summary a11y', out.mount.summaryLabel === 'Scene controls', out.mount.summaryLabel || '');
  record('reduced-motion note', out.mount.noteHiddenMatchesReduceMotion === true, String(out.mount.noteHiddenMatchesReduceMotion));
  record('pause', out.pause.paused === true && out.pause.pressed === 'true' && out.pause.label === 'Resume motion', JSON.stringify(out.pause));
  record('resume', out.resume.paused === false && out.resume.pressed === 'false' && out.resume.label === 'Pause motion', JSON.stringify(out.resume));
  record('escape closes + focus', out.escape.open === false && out.escape.focused === true, JSON.stringify(out.escape));
  record('outside click closes', out.outside.open === false, JSON.stringify(out.outside));
  record('destroy', out.destroyed.root === true && out.destroyed.style === true, JSON.stringify(out.destroyed));
}

server.kill();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} HUD legs pass`);
process.exit(failed ? 1 : 0);
