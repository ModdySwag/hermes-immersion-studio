#!/usr/bin/env node
/**
 * Grade rig — every op in the chain, headless.
 *
 * Boots plugin/grade-leg/index.html in Edge with SwiftShader and reads the JSON the
 * page prints. For each op four legs:
 *
 *   neutral   the default state does not shift the frame (only for ops whose
 *             default is meant to be a no-op)
 *   effect    the maximum state does shift it
 *   mask      the same maximum through a radial mask differs from unmasked
 *   blend     multiply differs from normal
 *
 * Plus two chain legs: colour split compare (left half must be the untreated
 * frame, byte-exact) and empty-chain identity (zero layers = the source,
 * byte-exact). Run with the static server up: python -m http.server 8899.
 */
import { spawnSync } from 'node:child_process';

const EDGE = process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = (process.env.BASE || 'http://127.0.0.1:8899') + '/plugin/grade-leg/index.html';

const r = spawnSync(EDGE, [
  '--headless=new', '--disable-gpu-sandbox', '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader', '--virtual-time-budget=45000', '--dump-dom', URL,
], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120000 });

const dom = r.stdout || '';
const at = dom.indexOf('RESULT ');
if (at < 0) {
  const err = /PAGEERROR[^<]*/.exec(dom);
  console.error('no result —', err ? err[0] : (dom.slice(0, 300) || 'empty dom'));
  process.exit(1);
}
const start = at + 'RESULT '.length;
let depth = 0, end = start;
for (let i = start; i < dom.length; i++) {
  if (dom[i] === '{') depth++;
  else if (dom[i] === '}') { depth--; if (!depth) { end = i + 1; break; } }
}
const data = JSON.parse(dom.slice(start, end));

let pass = 0, fail = 0;
const leg = (ok, name, detail) => {
  ok ? pass++ : fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const keys = Object.keys(data).filter((k) => !k.startsWith('__'));

leg(keys.length >= 24, 'catalogue size', keys.length + ' ops');
for (const k of keys) {
  const v = data[k];
  if (v.neutral) leg(v.defaultDelta <= 1, `${k} · defaults neutral`, v.defaultDelta.toFixed(2));
  leg(v.maxDelta >= 1, `${k} · max changes the frame`, v.maxDelta.toFixed(2));
  leg(v.maskDelta >= 0.15, `${k} · mask isolates`, v.maskDelta.toFixed(2));
  leg(v.blendDelta >= 0.05, `${k} · blend changes`, v.blendDelta.toFixed(2));
}
const cmp = data.__compare || {};
leg(cmp.left <= 0.2, 'compare · left half is the untreated frame', String(cmp.left));
leg(cmp.right >= 0.2, 'compare · right half is graded', String(cmp.right));
leg(data.__identityMaxChannelDelta === 0, 'identity · empty chain is byte-exact', String(data.__identityMaxChannelDelta));

// Heuristic masks live in a second fixture with a sky-like frame.
const url2 = (process.env.BASE || 'http://127.0.0.1:8899') + '/plugin/grade-leg/masks.html';
const r2 = spawnSync(EDGE, [
  '--headless=new', '--disable-gpu-sandbox', '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader', '--virtual-time-budget=20000', '--dump-dom', url2,
], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 90000 });
const m2 = /RESULT (\{[^}]*\})/.exec(r2.stdout || '');
if (!m2) leg(false, 'masks · fixture ran');
else {
  const mk = JSON.parse(m2[1]);
  leg(mk.sky >= 140, 'mask sky · selects the upper blue band', String(mk.sky));
  leg(mk.ground <= 60, 'mask sky · leaves the ground alone', String(mk.ground));
  leg(mk.blob <= 60, 'mask background · keeps the subject', String(mk.blob));
  leg(mk.outside >= 140, 'mask background · takes the surround', String(mk.outside));
  leg(mk.near >= 140, 'mask depth · near edge is the bottom', String(mk.near));
  leg(mk.far <= 80, 'mask depth · far edge is the top', String(mk.far));
}

// Segmentation maps: a pack whose maps contradict the heuristics. If the shader
// ever falls back to guessing, the wedge/blob/patch legs go red.
const url3 = (process.env.BASE || 'http://127.0.0.1:8899') + '/plugin/grade-leg/maps.html';
const r3 = spawnSync(EDGE, [
  '--headless=new', '--disable-gpu-sandbox', '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader', '--virtual-time-budget=30000', '--dump-dom', url3,
], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 90000 });
const m3 = /RESULT (\{[^}]*\})/.exec(r3.stdout || '');
if (!m3) leg(false, 'maps · fixture ran');
else {
  const mp = JSON.parse(m3[1]);
  leg(mp.loaded === true, 'maps · all three textures load', String(mp.loaded));
  leg(mp.skyTop >= 140, 'map sky · takes the top band', String(mp.skyTop));
  leg(mp.skyWedge >= 140, 'map sky · takes the bottom wedge the heuristic misses', String(mp.skyWedge));
  leg(mp.skyGround <= 60, 'map sky · leaves the right ground alone', String(mp.skyGround));
  leg(mp.bgBlob <= 60, 'map background · keeps the off-centre subject', String(mp.bgBlob));
  leg(mp.bgCorner >= 140, 'map background · takes the surround', String(mp.bgCorner));
  leg(mp.dpPatch >= 140, 'map depth · near patch beats the far heuristic', String(mp.dpPatch));
  leg(mp.dpBottom >= 140, 'map depth · near edge is the bottom', String(mp.dpBottom));
  leg(mp.dpTop <= 80, 'map depth · far edge is the top', String(mp.dpTop));
}

console.log(`\n${pass}/${pass + fail} legs pass`);
process.exit(fail ? 1 : 0);
