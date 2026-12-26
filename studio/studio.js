import * as THREE from 'three';
import { Engine } from '../kit/src/core/engine.js';
import { Flowmap, Wanderer } from '../kit/src/core/flowmap.js';
import { Post } from '../kit/src/core/post.js';
import { createRelief } from '../kit/src/effects/relief.js';
import { createCards } from '../kit/src/effects/cards.js';
import { createFireflies } from '../kit/src/effects/fireflies.js';
import { createFluid } from '../kit/src/effects/fluid-ink.js';
import { createFishInk } from '../kit/src/effects/fish-ink.js';
import { createRockLandscape } from '../kit/src/effects/rock-landscape.js';
import { createGLBCard } from '../kit/src/effects/glb-card.js';
import { createFooterScene } from '../kit/src/effects/footer-scene.js';
import { createMSDFTitle } from '../kit/src/effects/msdf-title.js';
import { createVideoBulge } from '../kit/src/effects/video-bulge.js';
import { createWaterRipples } from '../kit/src/effects/water-surface.js';
import { createScrollDolly } from '../kit/src/effects/scroll-dolly.js';
import { createFastScrollExtrude } from '../kit/src/effects/fast-scroll-extrude.js';
import { createDustMotes } from '../kit/src/effects/dust-motes.js';
import { createPageTransition } from '../kit/src/effects/page-transition.js';
import { createFoliage } from '../kit/src/effects/foliage.js';
import { createNightRain } from '../kit/src/effects/night-rain.js';
import { createWetGround } from '../kit/src/effects/wet-ground.js';
import { createAmbience } from '../kit/src/effects/ambience.js';
import { createCandleGlow } from '../kit/src/effects/candle-glow.js';
import { createCandleRelight } from '../kit/src/effects/candle-relight.js';
import { createSteamPlume } from '../kit/src/effects/steam-plume.js';
import { createLoader } from '../kit/src/ui/loader.js?v=13-2';
import { createTitle } from '../kit/src/ui/title.js';
import { createChapters } from '../kit/src/ui/chapters.js';
import { initFinish } from '../kit/src/ui/finish.js';
import { Grade } from '../kit/src/grade/grade.js';
import { mountGrade } from './grade-ui.js';
import { initWorkspace } from './workspace.js';

const API = 'http://127.0.0.1:8898';
const canvas = document.getElementById('stage');
const toastEl = document.getElementById('toast');
let toastTimer;
const toast = (msg) => {
  toastEl.textContent = msg;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 3200);
};

async function api(path, body) {
  const res = await fetch(API + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  return res.json();
}

// ---- engine ---------------------------------------------------------------
const engine = new Engine(canvas);
const loader = new THREE.TextureLoader();
const [plaster, noise] = await Promise.all([loader.loadAsync('/kit/assets/plaster.jpg'), loader.loadAsync('/kit/assets/mask-noise.png')]);
for (const t of [plaster, noise]) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
}

const flowmap = new Flowmap(engine.renderer, { noiseTexture: noise, falloff: 0.38, dissipation: 0.953 });
const wanderer = new Wanderer(flowmap, { enabled: true });
const pointer = new THREE.Vector2(0.5, 0.5);
const prevPointer = new THREE.Vector2(0.5, 0.5);
addEventListener('pointermove', (e) => {
  pointer.set(e.clientX / innerWidth, 1 - e.clientY / innerHeight);
  const vx = pointer.x - prevPointer.x;
  prevPointer.copy(pointer);
  flowmap.pointer(pointer.x, pointer.y);
  // Every layer that wants the pointer gets it; the cards' hover mask is one
  // consumer, the weather layers' gusts and pans are others.
  for (const l of Object.values(state.layers)) {
    if (l && l.pointer) l.pointer({ x: pointer.x, y: pointer.y }, vx);
  }
});
canvas.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const uv = { x: (e.clientX - r.left) / r.width, y: 1 - (e.clientY - r.top) / r.height };
  for (const l of Object.values(state.layers)) {
    if (l && l.pointerDown) l.pointerDown(uv);
  }
});

engine.add({
  name: 'flow',
  label: 'Pointer field',
  enabled: true,
  update(dt, t) {
    flowmap.aspect = engine.camera.aspect;
    wanderer.update(dt, t);
    flowmap.update(dt);
  },
});

// Preview defaults must match what a build ships (registry: 0.8 / 0.25), or the
// studio shows one thing and the exported page another.
const post = new Post(engine.renderer, { threshold: 0.8, bloom: 0.25, split: 0 });
engine.setPost(post);
engine.start();

// ---- state ----------------------------------------------------------------
// The four tokens a look owns. Kept at module scope: applyLook resets them, the
// scene serialiser reads them back, and a build sends them to the page.
const DEFAULT_TOKENS = { '--fx-ink': '#298c8c', '--fx-accent': '#ffdb9e', '--fx-cool': '#b8dbff', '--fx-surface': '#d9d7cf' };
const state = {
  pack: '/kit/assets/packs/demo',
  cards: ['/kit/assets/card-a.webp', '/kit/assets/card-c.webp', '/kit/assets/card-c.webp'],
  // glb-card's model is an asset slot, not a number: null means the shipped gem.
  model: null,
  active: new Set(),
  layers: {},
  params: {},
  selected: null,
  gradeSelected: null,
  look: null,
};
// The grade chain is a page-wide treatment and lives outside the scene stack.
const grade = new Grade(engine);
engine.setGrade(grade);
window.__grade = grade;
let gradeUI = null;
// Boot applies the scene before the grade panel exists; the stack parks here
// until mountGrade has run, or a reload restores an empty chain.
let pendingGrade = null;
let registry;
let staticMode = false;
// The studio API only exists on the author's machine. On a deployed copy the
// fetch to 127.0.0.1 is blocked (mixed content / Private Network Access) and can
// hang instead of rejecting, so never attempt it off-localhost.
const LOCAL_HOST = ['127.0.0.1', 'localhost'].includes(location.hostname);
if (LOCAL_HOST) {
  // The API is a convenience, not a prerequisite: a refused or hung localhost
  // fetch must not block the module (PNA/retry can hold it open for a minute).
  // Time it out, fall back to the generated registry, and let Build disable
  // itself instead of leaving a blank page.
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 1500);
    try {
      registry = await (await fetch(API + '/registry', { signal: ac.signal })).json();
    } finally {
      clearTimeout(timer);
    }
  } catch {
    staticMode = true;
  }
} else {
  staticMode = true;
}
if (!registry) {
  // Static copy: the catalogue still loads from the generated registry, but
  // Build/pack need the node server. Say so instead of failing at the click.
  registry = await (await fetch('../plugin/registry/effects.json')).json();
}
const tplRegistry = await (await fetch('../plugin/registry/templates.json')).json();
let lookRegistry = { looks: [] };
try {
  lookRegistry = await (await fetch('../plugin/registry/presets.json')).json();
} catch {}
// Which thumbnails actually exist. A look with no shipped render (two presets that
// photograph identically, a look saved after the last shoot) must fall back to its
// text row — requesting a missing file is a console error and a wasted round trip.
let thumbIndex = new Set();
try {
  const idx = await (await fetch('../plugin/registry/thumbs/index.json')).json();
  thumbIndex = new Set(idx.files || []);
} catch {}
const effects = registry.effects.filter((e) => e.status === 'built' && e.id !== 'packer' && e.id !== 'flowmap');
// Recipes are part of the product's promise: the palette says what exists AND
// what is deliberately not built yet. Hiding them made the catalogue look
// complete at 19 chips. They are never chips — clicking one explains the
// technique and what it needs.
const recipes = registry.effects.filter((e) => e.status === 'recipe');

// flowmap is the core pointer field and always running, so a template that
// lists it is fully wired — not missing a module.
const ALWAYS = new Set(['flowmap']);
const BASE_IDS = ['relief-wall', 'media-dissolve', 'fireflies'];

// ---- scenes (save / load / share) -----------------------------------------
// The studio is a composition tool; a composition that dies on reload is a demo,
// not a tool. State is autosaved to localStorage, downloadable as JSON, and
// encodable in the URL hash (a link reopens the scene on any machine).
const SCENE_KEY = 'immersive-studio-scene-v1';
const SCENE_TITLE_DEFAULT = 'Studio scene';

function currentTokens() {
  const cs = getComputedStyle(document.documentElement);
  const out = {};
  for (const k of Object.keys(DEFAULT_TOKENS)) {
    // A page with no look applied has no inline --fx-* value; fall back to the
    // default so a saved scene/look always carries a complete palette.
    out[k] = cs.getPropertyValue(k).trim() || DEFAULT_TOKENS[k];
  }
  return out;
}

// A saved scene must be reproducible: capture the EFFECTIVE value of every
// numeric param (state value, else the module default), not just the ones a
// slider happened to touch. Otherwise a saved look re-applies to different art.
function effectiveParams() {
  const out = {};
  for (const id of state.active) {
    const e = effects.find((x) => x.id === id);
    if (!e) continue;
    const cur = state.params[id] || {};
    const kv = {};
    for (const [k, spec] of Object.entries(e.params || {})) {
      if (typeof spec.default === 'number') {
        kv[k] = Number.isFinite(Number(cur[k])) ? Number(cur[k]) : spec.default;
      } else if (spec.type === 'color') {
        kv[k] = typeof cur[k] === 'string' && cur[k] ? cur[k] : spec.default;
      } else if (spec.type === 'layout') {
        if (Array.isArray(cur[k]) && cur[k].length) kv[k] = cur[k];
      }
    }
    if (Object.keys(kv).length) out[id] = kv;
  }
  return out;
}

function pageFields() {
  const get = (id) => (document.getElementById(id)?.value || '');
  return {
    description: get('p-description'),
    canonical: get('p-canonical'),
    contact: get('p-contact').trim(),
    nav: get('p-nav'),
    routes: get('p-routes'),
    chapters: get('p-chapters'),
    hud: !!(document.getElementById('p-hud')?.checked),
  };
}

// Two parsers shared by Build and "Copy MCP": nav lines are `Label | /href[ |
// current]`, route/chapter lines are `id | Title | Lede[ | Eyebrow]`.
function pageNav() {
  return (document.getElementById('p-nav')?.value || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [label, href, cur] = l.split('|').map((s) => (s || '').trim());
      return href ? { label: label || href, href, ...(cur && cur.toLowerCase() === 'current' ? { current: true } : {}) } : null;
    })
    .filter(Boolean);
}

function pageSections(id) {
  return (document.getElementById(id)?.value || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [sid, st, sl, se] = l.split('|').map((s) => (s || '').trim());
      return sid && st ? { id: sid, title: st, lede: sl || '', ...(se ? { eyebrow: se } : {}) } : null;
    })
    .filter(Boolean);
}

/** Explain the page shape: parsed counts, and the module a shape needs. */
function renderPageShape() {
  const nav = pageNav();
  const routes = pageSections('p-routes');
  const chapters = pageSections('p-chapters');
  const contact = (document.getElementById('p-contact')?.value || '').trim();
  const nh = document.getElementById('nav-hint');
  if (nh) {
    nh.innerHTML = nav.length
      ? `<b>${nav.length}</b> link${nav.length === 1 ? '' : 's'} parsed.`
      : 'One link per line: Label | /href | current';
  }
  const ch = document.getElementById('contact-hint');
  if (ch) {
    ch.innerHTML = !contact
      ? 'Footer link. A mailto: address or a URL.'
      : /^(mailto:|https?:\/\/|\/)/i.test(contact)
        ? `<b>${contact.replace(/</g, '&lt;').slice(0, 44)}</b>`
        : '<span class="miss">● Not a mailto: or URL — the footer link may not work.</span>';
  }
  const dep = (elId, on, label, fx, count, noun) => {
    const el = document.getElementById(elId);
    if (!el) return;
    if (on) {
      el.innerHTML = `<span class="ok">● ${label} is in the stack${count ? ` — ${count} ${noun}${count === 1 ? '' : 's'} parsed` : ''}.</span>`;
      return;
    }
    el.innerHTML = `<span class="miss">● ${label} is not in the stack — ${noun}s will be ignored.</span><button class="mini" type="button" data-add="${fx}">Add ${label}</button>`;
    el.querySelector('[data-add]').onclick = async () => {
      if (!(await addEffect(fx))) return;
      state.selected = fx;
      state.look = null;
      renderLooks();
      renderPalette();
      renderInspector();
    };
  };
  dep('routes-dep', state.active.has('page-transition'), 'Page transition', 'page-transition', routes.length, 'route');
  dep('chapters-dep', state.active.has('chapter-numbers'), 'Chapter numbers', 'chapter-numbers', chapters.length, 'chapter');
}

function sceneState({ cards = true } = {}) {
  const totalCards = (state.cards || []).join('').length;
  const out = {
    v: 1,
    title: (document.getElementById('pagetitle')?.value || SCENE_TITLE_DEFAULT).trim() || SCENE_TITLE_DEFAULT,
    effects: [...state.active],
    params: effectiveParams(),
    tokens: currentTokens(),
    pack: state.pack,
    page: pageFields(),
    grade: grade.toJSON(),
    gradeSelected: state.gradeSelected || null,
  };
  // Dropped card sets are data URLs. Keep them in saves and autosaves while the
  // encoded size is sane; a link never carries them (URL limits), and a scene
  // without them falls back to the studio's default cards.
  if (cards && totalCards <= 600000) out.cards = state.cards;
  // A path, not data: the file lives under the project's assets/models and the
  // build copies it. Only worth saving when it is a dropped model.
  if (state.model) out.model = state.model;
  return out;
}

let saveTimer = 0;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(SCENE_KEY, JSON.stringify(sceneState()));
      const el = document.getElementById('status-saved');
      if (el) el.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    } catch {
      // Private mode or a full quota: autosave is a convenience, not the product.
    }
  }, 600);
}

function parseScene(text, source) {
  try {
    const s = JSON.parse(text);
    if (!s || !Array.isArray(s.effects) || !s.effects.length) throw new Error('no effects in file');
    return s;
  } catch (e) {
    toast(source + ': ' + String(e.message || e).slice(0, 80));
    return null;
  }
}

async function applyScene(s, { quiet = false } = {}) {
  for (const [k, v] of Object.entries(DEFAULT_TOKENS)) document.documentElement.style.setProperty(k, v);
  for (const [k, v] of Object.entries(s.tokens || {})) document.documentElement.style.setProperty(k, v);
  clearAll();
  state.params = JSON.parse(JSON.stringify(s.params || {}));
  state.pack = s.pack || '/kit/assets/packs/demo';
  grade.setMapsFromPack(state.pack);
  state.model = typeof s.model === 'string' && s.model ? s.model : null;
  if (Array.isArray(s.cards) && s.cards.length) state.cards = s.cards;
  if (document.getElementById('pagetitle')) document.getElementById('pagetitle').value = s.title || SCENE_TITLE_DEFAULT;
  const p = s.page || {};
  for (const key of ['description', 'canonical', 'contact', 'nav', 'routes', 'chapters']) {
    const el = document.getElementById('p-' + key);
    if (el && typeof p[key] === 'string') el.value = p[key];
  }
  const hudEl = document.getElementById('p-hud');
  if (hudEl) hudEl.checked = p.hud === true;
  const mounted = [];
  for (const id of s.effects) {
    if (effects.some((e) => e.id === id) && (await addEffect(id))) mounted.push(id);
  }
  for (const [id, kv] of Object.entries(s.params || {})) {
    for (const [k, v] of Object.entries(kv)) applyParam(id, k, v);
  }
  state.selected = mounted.find((x) => x !== 'bloom-split') || null;
  state.look = null;
  if (gradeUI) await gradeUI.sync(s.grade);
  else pendingGrade = { grade: s.grade, sel: s.gradeSelected };
  // The selection is part of the scene now: a reload keeps the layer open, and a
  // layer that no longer exists falls back to nothing instead of a stale id.
  if (gradeUI) {
    state.gradeSelected = s.gradeSelected && grade.layer(s.gradeSelected) ? s.gradeSelected : null;
    gradeUI.renderStack();
  }
  renderLooks();
  renderPalette();
  renderInspector();
  dropLabel();
  if (!quiet) toast('Scene loaded · ' + mounted.length + ' layers');
  scheduleSave();
}

const b64url = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));


// Which parameters actually reach a live setter (applyParam's branches). Anything
// else is construction-time only — instance counts and spreads — and the
// inspector marks it "rebuild" instead of offering a dead slider.
const LIVE_PARAMS = {
  'relief-wall': ['strength', 'depth', 'grain', 'grainScale'],
  'media-dissolve': ['desaturate'],
  'bloom-split': ['bloom', 'threshold', 'split', 'flicker', 'flickerRate'],
  'fluid-ink': ['strength', 'radius', 'opacity'],
  'fish-ink': ['strength', 'radius', 'opacity', 'speed'],
  'water-ripples': ['level', 'wave', 'ripple', 'opacity', 'caustics'],
  'matcap-rocks': ['explode', 'night', 'speed'],
  'glb-card': ['spin', 'tilt', 'opacity', 'size'],
  'footer-scene': ['reach', 'fade', 'tint'],
  'msdf-title': ['thickness', 'noise', 'duration'],
  'video-bulge': ['amount', 'progress'],
  'scroll-dolly': ['range', 'ease'],
  'fast-scroll-extrude': ['gain'],
  'dust-motes': ['size', 'drift'],
  'night-rain': ['intensity', 'wind', 'mist', 'mistOn', 'lightning', 'lightningOn', 'length', 'speed', 'spread', 'opacity', 'size', 'drops'],
  'wet-ground': ['coverage', 'waves', 'reflection', 'reflections', 'rain', 'autoSplash', 'darkness', 'glint', 'softness', 'opacity', 'splash'],
  'ambience': ['rain', 'hum', 'drips', 'volume', 'wind', 'thunder', 'thunderOn', 'space', 'pan', 'brightness'],
  'candle-glow': ['intensity', 'x', 'y', 'radius', 'flicker', 'speed', 'warmth'],
  'candle-relight': ['lightX', 'lightY', 'lightZ', 'intensity', 'shadow', 'relief', 'flicker', 'speed', 'roughness', 'ambient'],
  'steam-plume': ['x', 'y', 'width', 'height', 'amount', 'wind', 'opacity', 'speed', 'heat', 'swirl', 'warmth'],
  'loader-bar': ['hue', 'drift'],
  'title-thickness': ['minWght', 'maxWght', 'reach'],
  'page-transition': ['noiseScale', 'feather', 'uiSmear', 'angle'],
  'foliage-wind': ['wind', 'stiffness', 'speed', 'smooth', 'reach', 'scale', 'opacity', 'tint', 'grade', 'shade', 'offsetX', 'offsetY'],
  'chapter-numbers': ['size', 'fade', 'weight'],
};

// Params that only act while a hover mask is open (the cards' dissolve). They
// are live, but a still pointer reads them as flat — say so.
const HOVER_PARAMS = {
  'media-dissolve': ['desaturate', 'noiseScale', 'hoverRadius'],
};

// ---- layers ---------------------------------------------------------------
async function addEffect(id) {
  if (id === 'bloom-split') {
    post.enabled = true;
    state.active.add(id);
    scheduleSave();
    return true;
  }
  try {
    let layer;
    // Construct from the current params: a rebuild then carries construction-time
    // values (instance counts, spreads) that no live setter can change.
    const P0 = state.params[id] || {};
    if (id === 'relief-wall') layer = await createRelief(engine, flowmap, { pack: state.pack, plaster, ...P0 });
    else if (id === 'media-dissolve')
      layer = await createCards(engine, flowmap, { images: state.cards, noise, ...P0 });
    else if (id === 'fireflies') layer = createFireflies(engine, { count: 240, ...P0 });
    else if (id === 'fluid-ink') layer = createFluid(engine, flowmap, { ...P0 });
    else if (id === 'fish-ink') {
      // The painting is the layer's base: one texture, cover-fitted.
      const painting = await loader.loadAsync('/kit/assets/card-b.webp');
      layer = createFishInk(engine, flowmap, { painting, noise, ...P0 });
    }
    else if (id === 'matcap-rocks') layer = createRockLandscape(engine, { ...P0 });
    else if (id === 'glb-card') layer = await createGLBCard(engine, flowmap, { model: state.model || '/kit/assets/models/gem.glb', noise, ...P0 });
    else if (id === 'footer-scene') layer = await createFooterScene(engine, flowmap, { model: '/kit/assets/models/footer.glb', ...P0 });
    else if (id === 'msdf-title') layer = await createMSDFTitle(engine, flowmap, { font: '/kit/assets/fonts/dmserif-msdf.json', atlas: '/kit/assets/fonts/dmserif-msdf.png', ...P0 });
    else if (id === 'video-bulge') layer = await createVideoBulge(engine, flowmap, { src: '/kit/assets/video/loop.mp4', poster: '/kit/assets/video/loop-poster.jpg', ...P0 });
    else if (id === 'water-ripples') { layer = createWaterRipples(engine, flowmap, { ...P0 }); layer.setNoise(noise); }
    else if (id === 'scroll-dolly') layer = createScrollDolly(engine, { ...P0 });
    else if (id === 'fast-scroll-extrude') layer = createFastScrollExtrude(engine, { ...P0 });
    else if (id === 'dust-motes') layer = createDustMotes(engine, { ...P0 });
    else if (id === 'night-rain') layer = createNightRain(engine, { ...P0 });
    else if (id === 'wet-ground') layer = createWetGround(engine, { noise, ...P0 });
    else if (id === 'ambience') layer = createAmbience(engine, { ...P0 });
    else if (id === 'candle-glow') layer = createCandleGlow(engine, { ...P0 });
    else if (id === 'candle-relight') layer = await createCandleRelight(engine, { pack: state.pack, ...P0 });
    else if (id === 'steam-plume') layer = createSteamPlume(engine, { ...P0 });
    else if (id === 'foliage-wind') {
      const foliageAtlas = await loader.loadAsync('/kit/assets/foliage/atlas.png');
      foliageAtlas.colorSpace = THREE.NoColorSpace;
      let foliageMeta = null;
      try { foliageMeta = await (await fetch('/kit/assets/foliage/atlas.json')).json(); } catch {}
      layer = createFoliage(engine, { atlas: foliageAtlas, meta: foliageMeta, flowmap, ...P0 });
    }
    else if (id === 'page-transition') {
      // A presenter, not a layer. It plays one self-wipe on mount: the studio has
      // no route states, and a chip whose output is a one-shot pass has to show
      // the pass or it is a control that lies.
      layer = createPageTransition(engine, { ...P0, preview: true });
    }
    else if (id === 'chapter-numbers') {
      // DOM preview: four real [data-chapter] sections on a plate, so the rail
      // has something to describe. The scroll tracking itself is proven by the
      // docs demo, which is scrollable; the studio never scrolls.
      let host = document.getElementById('chapters-demo');
      if (!host) {
        host = document.createElement('div');
        host.id = 'chapters-demo';
        host.setAttribute('role', 'region');
        host.setAttribute('aria-label', 'Chapter numbers preview');
        host.style.cssText =
          'position:fixed;left:296px;top:16vh;width:min(44vw,480px);z-index:3;padding:16px 20px;border-radius:14px;' +
          'background:rgba(10,14,13,.55);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(6px);' +
          'color:#f2f7f5;font:400 13px/1.5 ui-serif,Georgia,serif';
        document.body.appendChild(host);
      }
      host.innerHTML = '';
      host.style.display = '';
      ['Surface', 'Material', 'Motion', 'Close'].forEach((t, i) => {
        const s = document.createElement('section');
        s.setAttribute('data-chapter', '');
        s.id = 'studio-ch-' + (i + 1);
        s.dataset.chapterTitle = t;
        s.style.cssText = 'padding:7px 0';
        const h = document.createElement('h4');
        h.textContent = `0${i + 1} — ${t}`;
        h.style.cssText = 'margin:0 0 3px;font:600 15px/1.3 ui-serif,Georgia,serif';
        const p = document.createElement('p');
        p.textContent = 'A chapter the numeral rail tracks.';
        p.style.cssText = 'margin:0;font-size:12px;opacity:.72';
        s.append(h, p);
        host.appendChild(s);
      });
      const chapters = createChapters({ root: host, inset: 296, ...P0 });
      const baseDestroy = chapters.destroy.bind(chapters);
      chapters.destroy = () => {
        baseDestroy();
        host.style.display = 'none';
        host.innerHTML = '';
      };
      layer = chapters;
    }
    else if (id === 'loader-bar') {
      // A DOM component still gets a real preview: it is the product, and a chip
      // that only toasts would be a control that lies.
      let host = document.getElementById('loader-demo');
      if (!host) {
        host = document.createElement('div');
        host.id = 'loader-demo';
        // A named region is a landmark: without one, axe's `region` rule flags
        // the progressbar as content outside every landmark (the studio has no
        // <main> — its canvas and panels are the whole app).
        host.setAttribute('role', 'region');
        host.setAttribute('aria-label', 'Loader preview');
        host.style.cssText = 'position:fixed;left:50%;bottom:60px;transform:translateX(-50%);z-index:4';
        document.body.appendChild(host);
      }
      host.innerHTML = '';
      host.style.display = '';
      // A loading overlay is a one-shot event, not an ambient loop. Demonstrate
      // one real 0→100 pass, hold briefly at full, fade, then release the DOM.
      let disposed = false;
      const hideTimers = [];
      const clearHideTimers = () => { while (hideTimers.length) clearTimeout(hideTimers.pop()); };
      const finishPreview = () => {
        if (disposed) return;
        hideTimers.push(setTimeout(() => {
          if (disposed) return;
          load.el.style.transition = 'opacity .35s ease';
          load.el.style.opacity = '0';
          hideTimers.push(setTimeout(() => {
            if (disposed) return;
            load.destroy();
            host.style.display = 'none';
          }, 380));
        }, 500));
      };
      const load = createLoader({ host, label: 'Loading scene', autoplay: true, loop: false, ...P0, onComplete: finishPreview });
      layer = {
        name: 'loader-bar',
        label: 'Shader loader',
        enabled: true,
        update() {},
        setSize() {},
        setEnabled(v) {
          this.enabled = v;
          if (!v) clearHideTimers();
          load.setEnabled(v);
        },
        setHue: (v) => load.setHue(v),
        setDrift: (v) => load.setDrift(v),
        destroy() {
          disposed = true;
          clearHideTimers();
          load.destroy();
          host.style.display = 'none';
        },
      };
    }
    else if (id === 'title-thickness') {
      let host = document.getElementById('title-demo');
      if (!host) {
        host = document.createElement('div');
        host.id = 'title-demo';
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText =
          'position:fixed;left:7vw;bottom:13vh;z-index:3;pointer-events:none;max-width:16ch;' +
          'font-family:"Segoe UI Variable Display","Segoe UI Variable Text",Segoe UI,system-ui,sans-serif;' +
          'font-size:clamp(2rem,5vw,4.2rem);line-height:.98;letter-spacing:-.02em;color:#112b2b';
        document.body.appendChild(host);
      }
      host.innerHTML = '';
      host.style.display = '';
      const demoText = document.createElement('span');
      demoText.textContent = 'Weight follows the pointer';
      host.appendChild(demoText);
      const title = createTitle(demoText, flowmap, { ...P0 });
      title.destroy = () => {
        host.style.display = 'none';
        host.innerHTML = '';
      };
      layer = title;
      if (!title.supported) toast('No variable font here — the headline is left untouched');
    }
    else return false;
    // The transition is a presenter (engine.transition), not a layer: adding it
    // to engine.layers would tick it twice per frame and double its duration.
    if (id === 'page-transition') engine.transition = layer;
    else engine.add(layer);
    // A layer added after boot never receives setSize: the engine only fans it
    // out on resize. Cards (row re-flow + group scale), rocks/water (camera-fit)
    // and the GLB card all depend on it, so they rendered at their constructor
    // layout — cards sat off-frame and read as "the look shows only the wall".
    // The generated pages do the same call after mounting.
    engine.resize();
    state.layers[id] = layer;
    state.active.add(id);
    if (id === 'foliage-wind') syncFoliageSafe();
    scheduleSave();
    return true;
  } catch (e) {
    toast('Could not add ' + id + ': ' + e.message);
    return false;
  }
}

function removeEffect(id) {
  if (id === 'bloom-split') {
    post.enabled = false;
    state.active.delete(id);
    return;
  }
  const layer = state.layers[id];
  if (!layer) return;
  layer.setEnabled(false);
  // Layers that own DOM nodes or global listeners release them here: a chip
  // toggled off must leave nothing behind (scroll-dolly's listeners, the
  // loader's rAF and element, the title demo's host). Scene layers also free
  // their geometry, materials, textures and render targets — the older modules
  // exposed dispose() instead of destroy(), so accept both.
  if (layer.destroy) layer.destroy();
  else if (layer.dispose) layer.dispose();
  engine.layers = engine.layers.filter((l) => l !== layer);
  delete state.layers[id];
  state.active.delete(id);
  scheduleSave();
}

// ---- templates ------------------------------------------------------------
function clearAll() {
  for (const id of [...state.active]) removeEffect(id);
  state.selected = null;
  renderPalette();
}

async function applyTemplate(t) {
  clearAll();
  state.params = {}; // a template must not inherit the previous one's sliders
  const skipped = [];
  for (const id of t.effects) {
    if (ALWAYS.has(id)) continue;
    if (!effects.some((x) => x.id === id)) {
      skipped.push(id);
      continue;
    }
    if (!state.active.has(id)) await addEffect(id);
  }
  // Bloom is a post pass: with no base layer the frame is legitimately empty.
  // Keep a wall, exactly like the scaffolder's BASE fallback.
  const hadBase = [...state.active].some((id) => BASE_IDS.includes(id));
  if (!hadBase) await addEffect('relief-wall');
  state.selected = [...state.active].find((x) => x !== 'bloom-split') || null;
  state.look = null;
  renderLooks();
  renderPalette();
  renderInspector();
  toast(t.name + ' loaded' + (skipped.length ? ' · recipe: ' + skipped.join(', ') : '') + (hadBase ? '' : ' · wall kept as base'));
}

function renderTemplates() {
  const el = document.getElementById('tpllist');
  el.innerHTML = '';
  for (const t of tplRegistry.templates) {
    const built = t.effects.filter((id) => ALWAYS.has(id) || effects.some((e) => e.id === id)).length;
    const row = document.createElement('div');
    row.className = 'fx';
    row.innerHTML = `<span class="dot"></span><span>${t.name}<small>${t.kind} · ${built}/${t.effects.length} wired</small></span>`;
    // No thumbnail here on purpose: a template is a look's stack plus a page
    // shape, so its still is the look's still — a duplicate image in the list.
    row.onclick = () => applyTemplate(t);
    el.appendChild(row);
  }
}

// ---- looks (named stacks + params + palette) ------------------------------
async function applyLook(p) {
  // A look owns the whole palette: reset the four effect tokens first, or the
  // previous look's ink leaks into one that does not name it (Ember's red
  // survived into every look applied after it).
  for (const [k, v] of Object.entries(DEFAULT_TOKENS)) document.documentElement.style.setProperty(k, v);
  // Tokens first: effects read them at construction, so re-paletting after the
  // layer exists would do nothing.
  for (const [k, v] of Object.entries(p.tokens || {})) document.documentElement.style.setProperty(k, v);
  clearAll();
  // Construction-time params (counts, spreads) only reach a layer when it is
  // BUILT with them. Mounting first and assigning state.params afterwards left
  // Settling dust at 400 points while the look declared 520 — and it would
  // silently do the same for any look that sets a count or a spread.
  state.params = JSON.parse(JSON.stringify(p.params || {}));
  for (const id of p.effects) {
    if (!state.active.has(id)) await addEffect(id);
  }
  // Then push the values that do have live setters (strength, opacity, ...).
  for (const [id, kv] of Object.entries(p.params || {})) {
    for (const [k, v] of Object.entries(kv)) applyParam(id, k, v);
  }
  state.selected = p.effects.find((x) => x !== 'bloom-split') || null;
  state.look = p.id;
  renderLooks();
  renderPalette();
  renderInspector();
  document.body.classList.remove('show-palette');
  toast(p.name + ' look applied · ' + p.effects.length + ' layers');
  scheduleSave();
}

// A real render of the look at chip size (_probe/look-thumbs.mjs writes the
// files). Decorative: the name carries the meaning, so alt is empty, and a look
// saved after the last shoot drops its img instead of showing a broken icon.
function thumbFor(prefix, id) {
  const name = `${prefix}${id}.webp`;
  if (!thumbIndex.has(name)) return null;
  const img = document.createElement('img');
  img.className = 'thumb';
  img.alt = '';
  img.loading = 'lazy';
  img.width = 54;
  img.height = 34;
  img.src = `../plugin/registry/thumbs/${name}`;
  img.onerror = () => img.remove();
  return img;
}

function renderLooks() {
  const list = document.getElementById('looklist');
  if (!list || !(lookRegistry.looks || []).length) return;
  const count = document.getElementById('lookcount');
  if (count) count.textContent = lookRegistry.looks.length + ' finishes';
  list.innerHTML = '';
  for (const p of lookRegistry.looks) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'look' + (state.look === p.id ? ' on' : '');
    card.setAttribute('aria-pressed', String(state.look === p.id));
    card.title = p.blurb || '';
    card.innerHTML = `<span class="lc"><b>${p.name}${state.look === p.id ? '<i class="ap">APPLIED</i>' : ''}</b><em>${p.effects.length} FX</em></span>`;
    const th = thumbFor('look-', p.id);
    if (th) card.prepend(th);
    card.onclick = () => applyLook(p);
    list.appendChild(card);
  }
  syncChrome();
}

// ---- palette --------------------------------------------------------------
const listEl = document.getElementById('fxlist');
function renderRecipes() {
  const el = document.getElementById('reclist');
  if (!el) return;
  const h = document.getElementById('rech');
  if (!recipes.length) {
    if (h) h.hidden = true;
    el.innerHTML = '';
    return;
  }
  if (h) h.hidden = false;
  el.innerHTML = '';
  for (const r of recipes) {
    const row = document.createElement('div');
    row.className = 'fx';
    row.innerHTML = `<span class="dot recipe"></span><span>${r.name}<small>recipe · ${r.oneLiner}</small></span>`;
    row.title = (r.needs && r.needs.length ? 'Needs: ' + r.needs.join(', ') + '. ' : '') + 'Returns the technique, not a module.';
    row.onclick = () =>
      toast(r.name + ' is a recipe' + (r.needs && r.needs.length ? ' — needs ' + r.needs.join(', ') : '') + '. ' + r.oneLiner);
    el.appendChild(row);
  }
}
function syncChrome() {
  const n = state.active.size;
  const title = (document.getElementById('pagetitle')?.value || '').trim() || 'Studio scene';
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  const plural = n === 1 ? ' EFFECT' : ' EFFECTS';
  set('crumbname', title);
  set('platename', title);
  set('platemeta', n + plural);
  set('crumbfx', n + plural);
  set('status-fx', String(n));
  set('stagehint', state.active.has('foliage-wind') ? 'DRAG PLANTS TO MOVE' : 'P PREVIEW');
  const c = document.getElementById('stage');
  const fmt = document.getElementById('stagefmt');
  if (c && fmt) fmt.textContent = c.width + ' × ' + c.height;
  set('status-build', state.lastBuildName ? 'BUILT ' + String(state.lastBuildName).toUpperCase() : 'NO BUILD YET');
  set('lookcount', (lookRegistry.looks || []).length + ' finishes');
  set('fxcount', effects.length + ' modules');
  const mode = document.getElementById('status-mode');
  if (mode) mode.textContent = staticMode ? 'LIVE DEMO — BUILD NEEDS THE LOCAL STUDIO' : 'LOCAL STUDIO — BUILDS WRITE TO STUDIO-BUILDS/';
  for (const id of ['status-local', 'status-install']) {
    const el = document.getElementById(id);
    if (el) el.style.display = staticMode ? '' : 'none';
  }
}

function renderPalette() {
  listEl.innerHTML = '';
  const q = (document.getElementById('fxsearch')?.value || '').trim().toLowerCase();
  for (const e of effects) {
    if (q && !(e.name + ' ' + (e.tags || []).join(' ')).toLowerCase().includes(q)) continue;
    const row = document.createElement('div');
    row.className = 'fx' + (state.active.has(e.id) ? ' on' : '');
    row.innerHTML = `<span class="dot ${e.status}"></span><span>${e.name}<small>${e.cost} cost · ${e.tags.join(' · ')}</small></span>`;
    row.onclick = async () => {
      // Removing the selected layer must not leave its sliders in the inspector
      // pointed at a layer that no longer exists.
      if (state.active.has(e.id)) {
        removeEffect(e.id);
        state.selected = [...state.active].find((x) => x !== 'bloom-split') || null;
      } else {
        if (!(await addEffect(e.id))) return;
        state.selected = e.id;
      }
      state.look = null;
      renderLooks();
      renderPalette();
      renderInspector();
      scheduleSave();
    };
    listEl.appendChild(row);
  }
  if (!listEl.children.length) {
    const d = document.createElement('div');
    d.className = 'note';
    d.textContent = q ? 'No effects match “' + q + '”.' : 'No effects.';
    listEl.appendChild(d);
  }
  renderPageShape();
  syncChrome();
}

// ---- inspector ------------------------------------------------------------
const paramsEl = document.getElementById('params');
/** Pick a layer for the inspector (the chip handler adds/removes; a probe or
 *  a future inspector link only needs to select). */
function selectEffect(id) {
  state.gradeSelected = null;
  state.selected = id;
  renderPalette();
  renderInspector();
}
// ---- inspector: grouped, daily controls open, placement/assembly behind one row ----
// Group names come from the effect meta when it carries one; otherwise from this
// key map. Unknown keys fall through to "More" (never hidden inside a category),
// so an effect without metadata still gets an honest inspector.
const GROUP_OF = {
  wind: 'Motion', stiffness: 'Motion', speed: 'Motion', smooth: 'Motion', drift: 'Motion',
  spin: 'Motion', wave: 'Motion', ripple: 'Motion', ease: 'Motion', duration: 'Motion',
  progress: 'Motion', idle: 'Motion', explode: 'Motion',
  tint: 'Material', grade: 'Material', shade: 'Material', opacity: 'Material', contrast: 'Material',
  grain: 'Material', grainScale: 'Material',
  bloom: 'Material', threshold: 'Material', split: 'Material', hue: 'Material', desaturate: 'Material',
  warmCool: 'Material', inkLift: 'Material', caustics: 'Material', night: 'Material', gain: 'Material',
  amount: 'Material', strength: 'Material', depth: 'Material', relief: 'Material', thickness: 'Material',
  weight: 'Material', minWght: 'Material', maxWght: 'Material', feather: 'Material', noiseScale: 'Material',
  noise: 'Material', dissipation: 'Material', range: 'Material', level: 'Material', falloff: 'Material',
  uiSmear: 'Material', fish: 'Material',
  reach: 'Placement', offsetX: 'Placement', offsetY: 'Placement', scale: 'Placement', spread: 'Placement',
  radius: 'Placement', size: 'Placement', tilt: 'Placement', angle: 'Placement', fit: 'Placement',
  count: 'Assembly', seed: 'Assembly', layout: 'Assembly', rocks: 'Assembly',
};
const ADV_GROUPS = new Set(['Placement', 'Assembly']);

function inspectorNumberRow(e, key, spec) {
  const min = spec.min ?? 0;
  const max = spec.max ?? 1;
  const step = spec.step ?? 0.001;
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  const val = state.params[e.id][key] ?? spec.default;
  const live = (LIVE_PARAMS[e.id] || []).includes(key);
  const hoverOnly = (HOVER_PARAMS[e.id] || []).includes(key);
  const row = document.createElement('label');
  row.className = 'slider';
  row.innerHTML = `<span class="l">${key}${hoverOnly ? ' <i class="rebuild">Hover</i>' : ''}</span><output>${Number(val).toFixed(digits)}</output><input type="range" min="${min}" max="${max}" step="${step}" value="${val}"${live ? '' : ' disabled'}>`;
  const input = row.querySelector('input');
  const out = row.querySelector('output');
  if (!live) {
    // A slider that moves a number with no setter behind it is a lie: rebuild is
    // the only way this value reaches the layer, so the tag is the action.
    const rb = document.createElement('button');
    rb.type = 'button';
    rb.className = 'rebuild';
    rb.textContent = 'Rebuild';
    rb.title = 'Rebuild this layer with the new value';
    rb.onclick = async (ev) => {
      ev.preventDefault();
      const v = parseFloat(input.value);
      state.params[e.id][key] = v;
      const kept = { ...(state.params[e.id] || {}) };
      removeEffect(e.id);
      await addEffect(e.id);
      for (const [k2, v2] of Object.entries(kept)) applyParam(e.id, k2, v2);
      renderInspector();
      toast(e.id + ' rebuilt · ' + key + ' ' + v);
      scheduleSave();
    };
    row.querySelector('.l').appendChild(rb);
  }
  input.oninput = () => {
    const v = parseFloat(input.value);
    out.textContent = v.toFixed(digits);
    state.params[e.id][key] = v;
    applyParam(e.id, key, v);
    scheduleSave();
  };
  return row;
}

function inspectorColorRow(e, key, spec) {
  const val = state.params[e.id][key] ?? spec.default ?? '#ffffff';
  const row = document.createElement('label');
  row.className = 'slider color';
  row.innerHTML = `<span class="l">${key}</span><output>${val}</output><input type="color" value="${val}">`;
  const input = row.querySelector('input');
  const out = row.querySelector('output');
  input.oninput = () => {
    out.textContent = input.value;
    state.params[e.id][key] = input.value;
    applyParam(e.id, key, input.value);
    scheduleSave();
  };
  return row;
}


function inspectorRebuild(e, key, getValue) {
  const rb = document.createElement('button');
  rb.type = 'button';
  rb.className = 'rebuild';
  rb.textContent = 'Rebuild';
  rb.title = 'Rebuild this layer with the new value';
  rb.onclick = async (ev) => {
    ev.preventDefault();
    const v = getValue();
    state.params[e.id][key] = v;
    const kept = { ...(state.params[e.id] || {}) };
    removeEffect(e.id);
    await addEffect(e.id);
    for (const [k2, v2] of Object.entries(kept)) applyParam(e.id, k2, v2);
    renderInspector();
    toast(e.id + ' rebuilt · ' + key + ' ' + v);
    scheduleSave();
  };
  return rb;
}

function inspectorEnumRow(e, key, spec) {
  const opts = spec.enum || [];
  const val = state.params[e.id][key] ?? spec.default ?? opts[0] ?? '';
  const live = (LIVE_PARAMS[e.id] || []).includes(key);
  const row = document.createElement('label');
  row.className = 'slider enum';
  row.innerHTML = `<span class="l">${key}</span><output>${val}</output><select>${opts
    .map((o) => `<option value="${o}"${o === val ? ' selected' : ''}>${o}</option>`)
    .join('')}</select>`;
  const sel = row.querySelector('select');
  const out = row.querySelector('output');
  sel.onchange = () => {
    out.textContent = sel.value;
    state.params[e.id][key] = sel.value;
    if (live) applyParam(e.id, key, sel.value);
    scheduleSave();
  };
  if (!live) row.querySelector('.l').appendChild(inspectorRebuild(e, key, () => sel.value));
  return row;
}

function inspectorBoolRow(e, key, spec) {
  const val = !!(state.params[e.id][key] ?? spec.default);
  const live = (LIVE_PARAMS[e.id] || []).includes(key);
  const row = document.createElement('label');
  row.className = 'slider bool';
  row.innerHTML = `<span class="l">${key}</span><output>${val ? 'on' : 'off'}</output><input type="checkbox"${val ? ' checked' : ''}>`;
  const input = row.querySelector('input');
  const out = row.querySelector('output');
  input.onchange = () => {
    out.textContent = input.checked ? 'on' : 'off';
    state.params[e.id][key] = input.checked;
    if (live) applyParam(e.id, key, input.checked);
    scheduleSave();
  };
  if (!live) row.querySelector('.l').appendChild(inspectorRebuild(e, key, () => input.checked));
  return row;
}

function inspectorSection(e, label, entries, sub) {
  const sec = document.createElement('section');
  sec.className = 'mods';
  const h = document.createElement(sub ? 'h3' : 'h2');
  h.textContent = label;
  sec.appendChild(h);
  for (const [k, spec] of entries) {
    let row;
    if (spec.enum) row = inspectorEnumRow(e, k, spec);
    else if (spec.type === 'color') row = inspectorColorRow(e, k, spec);
    else if (spec.type === 'bool' || typeof spec.default === 'boolean') row = inspectorBoolRow(e, k, spec);
    else row = inspectorNumberRow(e, k, spec);
    sec.appendChild(row);
  }
  return sec;
}

function renderInspector() {
  // Only take the grade branch when the layer still exists: a stale id would
  // otherwise blank the whole inspector for a scene chip.
  const gradeLayer = state.gradeSelected ? grade.layer(state.gradeSelected) : null;
  if (gradeLayer && gradeUI) {
    const layer = gradeLayer;
    const nameEl = document.getElementById('insp-name');
    const metaEl = document.getElementById('insp-meta');
    const eyeEl = document.getElementById('insp-eyebrow');
    if (nameEl) nameEl.textContent = layer ? layer.spec.name : 'Grade';
    if (metaEl) metaEl.textContent = layer ? layer.spec.group.toUpperCase() + ' · GRADE LAYER' : 'GRADE';
    if (eyeEl) eyeEl.textContent = 'GRADE';
    document.getElementById('params').innerHTML = '';
    gradeUI.renderInspector(document.getElementById('params'));
    return;
  }
  const e = effects.find((x) => x.id === state.selected);
  const nameEl = document.getElementById('insp-name');
  const metaEl = document.getElementById('insp-meta');
  const eyeEl = document.getElementById('insp-eyebrow');
  if (!e) {
    if (nameEl) nameEl.textContent = 'Nothing selected';
    if (metaEl) metaEl.textContent = 'PICK AN EFFECT IN THE STACK';
    if (eyeEl) eyeEl.textContent = 'PARAMETERS';
    paramsEl.innerHTML = '<div class="note">Select an effect in the stack.</div>';
    return;
  }
  if (!state.params[e.id]) state.params[e.id] = {};
  if (nameEl) nameEl.textContent = e.name;
  if (eyeEl) eyeEl.textContent = ((e.tags && e.tags.length ? e.tags.slice(0, 2).join(' · ') : 'EFFECT')).toUpperCase();
  const entries = Object.entries(e.params || {}).filter(([, s]) => s.type !== 'layout');
  if (metaEl) metaEl.textContent = entries.length + ' PARAMETERS · ' + e.id.toUpperCase();
  paramsEl.innerHTML = '';

  const groups = new Map();
  for (const [k, s] of entries) {
    const g = s.group || GROUP_OF[k] || 'Other';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push([k, s]);
  }
  const known = [...groups.keys()].filter((g) => g !== 'Other');
  const advanced = [...groups.keys()].filter((g) => ADV_GROUPS.has(g));
  const body = document.createElement('div');

  // Daily controls: Motion and Material stay open. If an effect has no recognised
  // groups at all, its parameters stay a single open "Parameters" section.
  const openGroups = known.length ? known.filter((g) => !ADV_GROUPS.has(g)) : ['Other'];
  for (const g of openGroups) {
    body.appendChild(inspectorSection(e, !known.length ? 'Parameters' : g, groups.get(g), false));
  }

  if (advanced.length) {
    const d = document.createElement('details');
    d.className = 'adv';
    const count = advanced.reduce((n, g) => n + groups.get(g).length, 0) + (e.id === 'foliage-wind' ? 1 : 0);
    const sum = document.createElement('summary');
    sum.innerHTML = `<span>Placement + Assembly</span><em>${count} control${count === 1 ? '' : 's'}</em><i class="car"></i>`;
    d.appendChild(sum);
    const inner = document.createElement('div');
    for (const g of ['Placement', 'Assembly']) {
      if (groups.has(g)) inner.appendChild(inspectorSection(e, g, groups.get(g), true));
    }
    if (e.id === 'foliage-wind') {
      const shuffle = document.createElement('button');
      shuffle.type = 'button';
      shuffle.className = 'shuffle';
      shuffle.textContent = 'Shuffle plants';
      shuffle.title = 'A new arrangement from the same atlas (clears dragged positions)';
      shuffle.onclick = async () => {
        state.params[e.id].seed = 1 + Math.floor(Math.random() * 9998);
        state.params[e.id].layout = [];
        const kept = { ...state.params[e.id] };
        removeEffect(e.id);
        await addEffect(e.id);
        for (const [k, v] of Object.entries(kept)) applyParam(e.id, k, v);
        renderInspector();
        toast('foliage reshuffled · seed ' + kept.seed);
        scheduleSave();
      };
      inner.appendChild(shuffle);
    }
    d.appendChild(inner);
    body.appendChild(d);
  }

  if (known.length && groups.has('Other')) {
    body.appendChild(inspectorSection(e, 'More', groups.get('Other'), false));
  }
  paramsEl.appendChild(body);

  if (e.id === 'glb-card') {
    // The model is an asset slot, not a number: no slider can pick a file.
    const row = document.createElement('div');
    row.className = 'modelrow';
    const shown = state.model ? state.model.split('/').pop() : 'gem.glb · shipped';
    row.innerHTML = `<span>Model</span><b>${shown}</b>`;
    const pick = document.createElement('button');
    pick.type = 'button';
    pick.className = 'mini';
    pick.textContent = 'Choose .glb…';
    pick.onclick = (ev) => {
      ev.preventDefault();
      document.getElementById('model-file').click();
    };
    row.appendChild(pick);
    paramsEl.appendChild(row);
  }
}
function applyParam(id, key, v) {
  if (id === 'relief-wall') {
    const l = state.layers['relief-wall'];
    if (!l) return;
    if (key === 'strength') l.uniforms.uExtrudeStrength.value = v;
    if (key === 'depth') l.uniforms.uDepth.value = v;
    if (key === 'grain' && l.setGrain) l.setGrain(v);
    if (key === 'grainScale' && l.setGrainScale) l.setGrainScale(v);
  }
  if (id === 'media-dissolve') {
    const l = state.layers['media-dissolve'];
    if (l && key === 'desaturate') l.setDesaturate(v);
  }
  if (id === 'bloom-split') {
    // Post exposes three passes; each slider owns exactly one uniform.
    if (key === 'bloom') {
      post.bloom = v;
      post.composite.material.uniforms.uBloom.value = v;
    }
    if (key === 'threshold') post.bright.material.uniforms.uThreshold.value = v;
    if (key === 'split') {
      post.split = v;
      post.composite.material.uniforms.uSplit.value = v;
    }
    if (key === 'flicker') {
      post.flicker = v;
      post.composite.material.uniforms.uFlicker.value = v;
    }
    if (key === 'flickerRate') post.flickerRate = v;
  }
  if (id === 'fluid-ink') {
    const l = state.layers['fluid-ink'];
    if (!l) return;
    if (key === 'strength') l.setStrength(v);
    if (key === 'radius') l.setRadius(v);
    if (key === 'opacity') l.setOpacity(v);
  }
  if (id === 'fireflies' || id === 'flowmap') {
    if (key === 'falloff') flowmap.setFalloff(v);
    if (key === 'dissipation') flowmap.setDissipation(v);
  }
  // The new modules expose one setter per parameter. 'size' on the GLB card is
  // setCardSize because setSize is the layout contract every layer implements.
  if (id === 'fish-ink') {
    const l = state.layers['fish-ink'];
    if (!l) return;
    if (key === 'strength') l.setStrength(v);
    if (key === 'radius') l.setRadius(v);
    if (key === 'opacity') l.setOpacity(v);
    if (key === 'speed') l.setSpeed(v);
  }
  if (id === 'water-ripples') {
    const l = state.layers['water-ripples'];
    if (!l) return;
    if (key === 'level') l.setLevel(v);
    if (key === 'wave') l.setWave(v);
    if (key === 'ripple') l.setRipple(v);
    if (key === 'opacity') l.setOpacity(v);
    if (key === 'caustics') l.setCaustics(v);
  }
  if (id === 'matcap-rocks') {
    const l = state.layers['matcap-rocks'];
    if (!l) return;
    if (key === 'explode') l.setExplode(v);
    if (key === 'night') l.setNight(v);
    if (key === 'speed') l.setSpeed(v);
  }
  if (id === 'glb-card') {
    const l = state.layers['glb-card'];
    if (!l) return;
    if (key === 'spin') l.setSpin(v);
    if (key === 'tilt') l.setTilt(v);
    if (key === 'opacity') l.setOpacity(v);
    if (key === 'size') l.setCardSize(v);
  }
  if (id === 'footer-scene') {
    const l = state.layers['footer-scene'];
    if (!l) return;
    if (key === 'reach') l.setReach(v);
    if (key === 'fade') l.setFade(v);
    if (key === 'tint') l.setTint(v);
  }
  if (id === 'msdf-title') {
    const l = state.layers['msdf-title'];
    if (!l) return;
    if (key === 'thickness') l.setThickness(v);
    if (key === 'noise') l.setNoise(v);
    if (key === 'duration') l.setDuration(v);
  }
  if (id === 'video-bulge') {
    const l = state.layers['video-bulge'];
    if (!l) return;
    if (key === 'amount') l.setAmount(v);
    if (key === 'progress') l.setProgress(v);
  }
  if (id === 'scroll-dolly') {
    const l = state.layers['scroll-dolly'];
    if (!l) return;
    if (key === 'range') l.setRange(v);
    if (key === 'ease') l.setEase(v);
  }
  if (id === 'fast-scroll-extrude') {
    const l = state.layers['fast-scroll-extrude'];
    if (l && key === 'gain') l.setGain(v);
  }
  if (id === 'dust-motes') {
    const l = state.layers['dust-motes'];
    if (!l) return;
    if (key === 'size') l.setMoteSize(v);
    if (key === 'drift') l.setDrift(v);
  }
  if (id === 'night-rain') {
    const l = state.layers['night-rain'];
    if (!l) return;
    if (key === 'intensity') l.setIntensity(v);
    if (key === 'wind') l.setWind(v);
    if (key === 'mist') l.setMist(v);
    if (key === 'mistOn') l.setMistOn(v);
    if (key === 'lightning') l.setLightning(v);
    if (key === 'lightningOn') l.setLightningOn(v);
    if (key === 'length') l.setLength(v);
    if (key === 'speed') l.setSpeed(v);
    if (key === 'spread') l.setSpread(v);
    if (key === 'opacity') l.setOpacity(v);
    if (key === 'size') l.setWidthScale(v);
    if (key === 'drops') l.setDensity(v / 1500);
  }
  if (id === 'wet-ground') {
    const l = state.layers['wet-ground'];
    if (!l) return;
    if (key === 'coverage') l.setCoverage(v);
    if (key === 'waves') l.setWaves(v);
    if (key === 'reflection') l.setReflection(v);
    if (key === 'reflections') l.setReflections(v);
    if (key === 'rain') l.setRain(v);
    if (key === 'autoSplash') l.setAutoSplash(v);
    if (key === 'darkness') l.setDarkness(v);
    if (key === 'glint') l.setGlint(v);
    if (key === 'softness') l.setSoftness(v);
    if (key === 'opacity') l.setOpacity(v);
    if (key === 'splash') l.setSplash(v);
  }
  if (id === 'ambience') {
    const l = state.layers['ambience'];
    if (!l) return;
    if (key === 'rain') l.setRain(v);
    if (key === 'hum') l.setHum(v);
    if (key === 'drips') l.setDrips(v);
    if (key === 'volume') l.setVolume(v);
    if (key === 'wind') l.setWind(v);
    if (key === 'thunder') l.setThunder(v);
    if (key === 'thunderOn') l.setThunderOn(v);
    if (key === 'space') l.setSpace(v);
    if (key === 'pan') l.setPan(v);
    if (key === 'brightness') l.setBrightness(v);
  }
  if (id === 'candle-glow') {
    const l = state.layers['candle-glow'];
    if (!l) return;
    if (key === 'intensity') l.setIntensity(v);
    if (key === 'x') l.setX(v);
    if (key === 'y') l.setY(v);
    if (key === 'radius') l.setRadius(v);
    if (key === 'flicker') l.setFlicker(v);
    if (key === 'speed') l.setSpeed(v);
    if (key === 'warmth') l.setWarmth(v);
  }
  if (id === 'candle-relight') {
    const l = state.layers['candle-relight'];
    if (!l) return;
    if (key === 'lightX') l.setLightX(v);
    if (key === 'lightY') l.setLightY(v);
    if (key === 'lightZ') l.setLightZ(v);
    if (key === 'intensity') l.setIntensity(v);
    if (key === 'shadow') l.setShadow(v);
    if (key === 'relief') l.setRelief(v);
    if (key === 'flicker') l.setFlicker(v);
    if (key === 'speed') l.setSpeed(v);
    if (key === 'roughness') l.setRoughness(v);
    if (key === 'ambient') l.setAmbient(v);
  }
  if (id === 'steam-plume') {
    const l = state.layers['steam-plume'];
    if (!l) return;
    if (key === 'x') l.setX(v);
    if (key === 'y') l.setY(v);
    if (key === 'width') l.setWidth(v);
    if (key === 'height') l.setHeight(v);
    if (key === 'amount') l.setAmount(v);
    if (key === 'wind') l.setWind(v);
    if (key === 'opacity') l.setOpacity(v);
    if (key === 'speed') l.setSpeed(v);
    if (key === 'heat') l.setHeat(v);
    if (key === 'swirl') l.setSwirl(v);
    if (key === 'warmth') l.setWarmth(v);
  }
  if (id === 'loader-bar') {
    const l = state.layers['loader-bar'];
    if (!l) return;
    if (key === 'hue') l.setHue(v);
    if (key === 'drift') l.setDrift(v);
  }
  if (id === 'title-thickness') {
    const l = state.layers['title-thickness'];
    if (!l) return;
    if (key === 'minWght') l.setMinWeight(v);
    if (key === 'maxWght') l.setMaxWeight(v);
    if (key === 'reach') l.setReach(v);
  }
  if (id === 'foliage-wind') {
    const l = state.layers['foliage-wind'];
    if (!l) return;
    // applyParam can be called before the inspector has created the bag (a
    // chip mounted with no parameters touched), so create it here.
    if (!state.params['foliage-wind']) state.params['foliage-wind'] = {};
    const P = state.params['foliage-wind'];
    if (key === 'wind') l.setWind(v);
    if (key === 'stiffness') l.setStiffness(v);
    if (key === 'speed') l.setSpeed(v);
    if (key === 'smooth') l.setSmooth(v);
    if (key === 'reach') l.setReach(v);
    if (key === 'scale') l.setScale(v);
    if (key === 'opacity') l.setOpacity(v);
    if (key === 'tint') l.setTint(v);
    if (key === 'grade') l.setGrade(v);
    if (key === 'shade') l.setShade(v);
    if (key === 'offsetX') l.setOffset(v, P.offsetY ?? 0);
    if (key === 'offsetY') l.setOffset(P.offsetX ?? 0, v);
    if (key === 'layout') l.setLayout(v);
  }
  if (id === 'page-transition') {
    const l = state.layers['page-transition'];
    if (!l) return;
    if (key === 'noiseScale') l.setNoiseScale(v);
    if (key === 'feather') l.setFeather(v);
    if (key === 'uiSmear') l.setUiSmear(v);
    if (key === 'angle') l.setAngle(v);
  }
  if (id === 'chapter-numbers') {
    const l = state.layers['chapter-numbers'];
    if (!l) return;
    if (key === 'size') l.setNumeralSize(v);
    if (key === 'fade') l.setFade(v);
    if (key === 'weight') l.setWeight(v);
  }
}

// ---- art drop -------------------------------------------------------------
const drop = document.getElementById('drop');
const readAsDataUrl = (file) =>
  new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.readAsDataURL(file);
  });

function dropLabel() {
  const pn = document.getElementById('packnow');
  if (pn) pn.textContent = 'Current pack: ' + (String(state.pack || '').split('/').filter(Boolean).pop() || 'demo');
  if (staticMode) {
    const al = document.getElementById('artlocal');
    if (al) al.hidden = false;
    drop.hidden = true;
    return;
  }
  drop.hidden = false;
  if (state.selected === 'glb-card') {
    drop.innerHTML =
      'drop a .glb here<br><small>→ replace the model (' + (state.model ? state.model.split('/').pop() : 'gem.glb') + ')</small>';
    return;
  }
  drop.innerHTML =
    state.selected === 'media-dissolve'
      ? 'drop images here<br><small>→ replace the card set (' + state.cards.length + ')</small>'
      : 'Drop a photo, or click to choose<br><small>→ bakes a carved-wall pack</small>';
}

// A model is picked by file, not by slider. Same path whether it arrives by drag
// or from the inspector's Choose button: write it under the project's own
// assets/models (never the kit, which is the distributable), then rebuild the
// layer so the card really shows it.
async function loadModelFile(file) {
  if (staticMode) return toast('dropping a model needs the local API');
  if (/\.gltf$/i.test(file.name || '')) return toast('export as glTF-Binary (.glb) — a .gltf needs its .bin alongside');
  if (!/\.glb$/i.test(file.name || '')) return toast('expected a .glb file');
  const name =
    (file.name || 'model').replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) ||
    'model';
  toast('reading ' + file.name + '…');
  const dataUrl = await readAsDataUrl(file);
  const out = await api('/asset', { name, dataUrl });
  if (out.error) return toast('model rejected: ' + out.error.slice(0, 110));
  state.model = '/' + out.path;
  if (state.layers['glb-card']) removeEffect('glb-card');
  await addEffect('glb-card');
  state.selected = 'glb-card';
  renderPalette();
  renderInspector();
  dropLabel();
  scheduleSave();
  toast('model → ' + out.path + ' · ' + Math.round(out.bytes / 1024) + ' kB');
}

async function rebuildCards() {
  if (state.layers['media-dissolve']) removeEffect('media-dissolve');
  await addEffect('media-dissolve');
  renderPalette();
  dropLabel();
}

// A dropped photo gets a subject, not a guess: one click, SAM writes the mask.
// Esc keeps the saliency map the packer already made.
function pickSubject(pack) {
  if (staticMode) return Promise.resolve();
  const base = String(pack).replace(/^\/+/, '');
  return new Promise((resolve) => {
    const dlg = document.createElement('div');
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-label', 'Pick the subject');
    dlg.style.cssText = 'position:fixed;inset:0;z-index:40;background:rgba(10,12,11,.72);display:grid;place-items:center;padding:24px';
    const box = document.createElement('div');
    box.style.cssText = 'width:min(720px,92vw);background:var(--panel);border:1px solid var(--line2);padding:12px;display:grid;gap:8px';
    box.appendChild(Object.assign(document.createElement('b'), {
      textContent: 'CLICK THE SUBJECT — ESC KEEPS THE SALIENCY MAP',
      style: 'font:9px var(--mono);letter-spacing:.14em',
    }));
    const img = new Image();
    img.src = '/' + base + '/albedo.webp?cb=' + Date.now();
    img.alt = 'Dropped photo — click the subject';
    img.style.cssText = 'width:100%;max-height:62vh;object-fit:contain;display:block;cursor:crosshair;background:var(--ground)';
    box.appendChild(img);
    dlg.appendChild(box);
    document.body.appendChild(dlg);
    const done = () => { dlg.remove(); document.removeEventListener('keydown', esc); resolve(); };
    const esc = (e) => { if (e.key === 'Escape') done(); };
    document.addEventListener('keydown', esc);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) done(); });
    img.addEventListener('click', async (e) => {
      const r = img.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      toast('segmenting the subject…');
      const out = await api('/segment', { pack: base.split('/').pop(), x, y });
      if (out.error) { toast('subject failed: ' + String(out.error).slice(0, 90)); return; }
      grade.setMapsFromPack('/' + base);
      toast('subject mask set');
      done();
    });
  });
}

async function packArt(file) {
  if (staticMode) return toast('art packing needs the local API');
  if (!file) return;
  const name = (file.name || 'art').replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  toast('packing ' + file.name + '…');
  try {
    const dataUrl = await readAsDataUrl(file);
    const out = await api('/pack', { name, dataUrl, relief: 2.6, contrast: 1.6 });
    if (out.error) return toast('pack failed: ' + out.error.slice(0, 90));
    state.pack = '/' + out.pack;
    grade.setMapsFromPack(state.pack);
    if (state.layers['relief-wall']) removeEffect('relief-wall');
    await addEffect('relief-wall');
    state.selected = 'relief-wall';
    renderPalette();
    renderInspector();
    toast('packed → ' + out.pack);
    await pickSubject(out.pack);
  } catch (e) {
    toast('pack failed: ' + String(e.message || e).slice(0, 90));
  }
}

async function handleArtFiles(files) {
  if (!files || !files.length) return;
  if (/\.(glb|gltf)$/i.test(files[0].name || '')) return loadModelFile(files[0]);
  if (state.selected === 'media-dissolve') {
    const urls = await Promise.all(files.slice(0, 6).map(readAsDataUrl));
    state.cards = urls;
    if (!state.active.has('media-dissolve')) await addEffect('media-dissolve');
    else await rebuildCards();
    toast(urls.length + ' card(s) loaded');
    return;
  }
  return packArt(files[0]);
}

['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('hot'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('hot'); }));

drop.addEventListener('drop', async (e) => {
  handleArtFiles([...(e.dataTransfer.files || [])]);
});

// The slot says "drop an image here"; make a click or Enter do the same thing.
const artFile = document.getElementById('art-file');
drop.addEventListener('click', () => {
  if (staticMode) return toast('art packing needs the local API');
  artFile.click();
});
drop.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    drop.click();
  }
});
artFile.addEventListener('change', () => {
  const f = artFile.files && artFile.files[0];
  handleArtFiles(f ? [f] : []);
  artFile.value = '';
});

async function loadPacks() {
  if (staticMode) return; // the pack list lives on the local API
  try {
    const out = await api('/packs');
    const el = document.getElementById('packs');
    el.textContent = 'Packs: ' + (out.packs || []).map((p) => p.name).join(', ');
    for (const p of out.packs || []) {
      const b = document.createElement('div');
      b.className = 'slot';
      b.textContent = 'use ' + p.name;
      b.onclick = async () => {
        state.pack = '/' + p.path;
        grade.setMapsFromPack(state.pack);
        if (state.layers['relief-wall']) removeEffect('relief-wall');
        await addEffect('relief-wall');
        renderPalette();
        toast('pack → ' + p.path);
      };
      document.getElementById('packs').appendChild(b);
    }
  } catch {
    document.getElementById('packs').textContent = 'Packs: (start the plugin http server to list)';
  }
}

// ---- build ----------------------------------------------------------------
// The top row is a workflow: name → Build → Open/Download. Open and .zip are
// disabled until a build exists, and the last successful build is restored on
// reload so the pair still works after a refresh.
const BUILD_KEY = 'immersive-studio-build';
const sanitizeTarget = (raw) =>
  String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
let lastBuild = null;

function syncBuildButtons() {
  const o = document.getElementById('open');
  const z = document.getElementById('zip');
  if (!o || !z) return;
  const ready = !staticMode && !!(lastBuild && lastBuild.target);
  o.disabled = !ready;
  z.disabled = !ready;
  o.title = staticMode
    ? 'Build locally to enable Open build'
    : ready
      ? 'Open “' + lastBuild.name + '” in a new tab'
      : 'Build a project first';
  z.title = staticMode
    ? 'Build locally to enable Download .zip'
    : ready
      ? 'Download “' + lastBuild.name + '” as a .zip'
      : 'Build a project first';
  o.dataset.target = ready ? lastBuild.target : '';
  z.dataset.target = ready ? lastBuild.target : '';
}

function rememberBuild(out, name) {
  lastBuild = { target: out.target, name };
  state.lastBuildName = name;
  try {
    localStorage.setItem(BUILD_KEY, JSON.stringify(lastBuild));
  } catch {
    /* a private window still builds; it just forgets across reloads */
  }
  syncBuildButtons();
}

async function restoreLastBuild() {
  if (staticMode || lastBuild) return;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(BUILD_KEY) || 'null');
  } catch {
    return;
  }
  if (!saved || !saved.name) return;
  try {
    // The folder may have been deleted since; only enable the pair if the
    // static server still has it, and rebuild the target from this machine's
    // root so a scene saved on another checkout cannot point the zip elsewhere.
    if (!(await fetch('/studio-builds/' + encodeURIComponent(saved.name) + '/', { method: 'HEAD', cache: 'no-store' })).ok) return;
    const health = await api('/health');
    if (!health || !health.root) return;
    saved.target = String(health.root).replace(/\\/g, '/') + '/studio-builds/' + saved.name;
  } catch {
    return;
  }
  lastBuild = saved;
  state.lastBuildName = saved.name;
  syncBuildButtons();
  syncChrome();
}

const targetEl = document.getElementById('target');
targetEl.addEventListener('blur', () => {
  if (targetEl.disabled) return;
  targetEl.value = sanitizeTarget(targetEl.value) || 'my-scene';
});
targetEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('build').click();
});
document.getElementById('pagetitle')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('build').click();
});

document.getElementById('build').onclick = async () => {
  if (staticMode) return;
  const name = sanitizeTarget(targetEl.value) || 'my-scene';
  targetEl.value = name;
  const title = (document.getElementById('pagetitle')?.value || 'Studio scene').trim().slice(0, 80) || 'Studio scene';
  const buildBtn = document.getElementById('build');
  const label = buildBtn.textContent;
  buildBtn.disabled = true;
  buildBtn.textContent = 'Building…';
  try {
    const root = (await api('/health')).root;
    const target = root.replace(/\\/g, '/') + '/studio-builds/' + name;
    // Namespaced per effect: `strength` exists on both the wall and the ink, and
    // flattening every panel into one bag silently gave both the same number.
    const opts = { pack: state.pack.replace(/^\//, ''), hero: true, mobileGuard: true };
    // A real built page loads once from asset progress. The loader's self-looping
    // demo is only for docs/scaffolds that explicitly ask for loader:'demo'.
    if (state.active.has('loader-bar')) opts.loaderDrive = 'assets';
    // The look palette lives as CSS custom properties on :root. A build that did
    // not carry them exported the default teal while the preview showed Ember —
    // the page and the studio disagreed about the product.
    const cs = getComputedStyle(document.documentElement);
    opts.tokens = {};
    for (const k of ['--fx-ink', '--fx-accent', '--fx-cool', '--fx-surface']) {
      const v = cs.getPropertyValue(k).trim();
      if (v) opts.tokens[k] = v;
    }
    // Hero copy must describe the stack that shipped: the template's default lede
    // names ink and bloom, which a foliage or chaptered page has neither of.
    const needsOwnLede = [...state.active].some((id) =>
      ['foliage-wind', 'chapter-numbers', 'page-transition', 'fish-ink', 'water-ripples'].includes(id)
    );
    if (needsOwnLede) {
      opts.lede =
        'Built in the studio: ' +
        [...state.active].map((id) => (effects.find((e) => e.id === id) || {}).name || id).join(', ') +
        '.';
    }
    for (const id of state.active) {
      for (const [k, v] of Object.entries(state.params[id] || {})) opts[id + '.' + k] = v;
    }
    // A dropped model is a project asset: the build copies it into the page's
    // assets/models and the scene asks for the same relative path. An unset model
    // leaves the template's shipped gem in place.
    if (state.model && state.active.has('glb-card')) opts.model = state.model.replace(/^\//, '');
    // Page shape (optional): see pageNav() / pageSections().
    const nav = pageNav();
    const routes = pageSections('p-routes');
    const chapters = pageSections('p-chapters');
    if (nav.length) opts.nav = nav;
    const contact = (document.getElementById('p-contact')?.value || '').trim();
    if (contact) opts.contact = contact;
    const description = (document.getElementById('p-description')?.value || '').trim();
    if (description) opts.description = description.slice(0, 300);
    const canonical = (document.getElementById('p-canonical')?.value || '').trim();
    if (canonical) opts.canonical = canonical;
    if (routes.length) {
      if (state.active.has('page-transition')) opts.routes = routes;
      else toast('Routes ignored — add Page transition first');
    }
    if (chapters.length) {
      if (state.active.has('chapter-numbers')) opts.chapters = chapters;
      else toast('Chapters ignored — add Chapter numbers first');
    }
    if (document.getElementById('p-hud')?.checked) opts.hud = true;
    if (grade.active) opts.grade = grade.toJSON();
    const out = await api('/compose', { effects: [...state.active], options: opts, target, title });
    if (out.error) return toast('build failed: ' + out.error.slice(0, 90));
    rememberBuild(out, name);
    toast('built → ' + name + (out.bundle ? ' · ' + Math.round(out.bundle.bytes / 1024) + ' kB' : ''));
  } catch (e) {
    toast('build failed: ' + String(e.message || e).slice(0, 90));
  } finally {
    buildBtn.textContent = label;
    buildBtn.disabled = false;
  }
};
// A top-level navigation to Content-Disposition: attachment downloads the file;
// fetch() would hold the whole archive in memory for no reason, and the API's
// CORS rule is about writes, not downloads.
document.getElementById('zip').onclick = (e) => {
  const t = e.currentTarget.dataset.target;
  if (!t) return toast('build one first');
  location.href = API + '/zip?target=' + encodeURIComponent(t);
};
document.getElementById('open').onclick = (e) => {
  const t = e.currentTarget.dataset.target;
  if (!t) return toast('build one first');
  // The built folder sits under the served root, so OPEN is a real navigation.
  const rel = String(t).split(/studio-builds[\\/]/)[1];
  if (!rel) return toast('open: ' + t);
  window.open('/studio-builds/' + rel + '/', '_blank', 'noopener');
};

// ---- preview mode ----------------------------------------------------------
// Panels float over a full-window canvas, so a wide composition runs under them.
// Hiding the chrome (not re-laying the canvas) shows the frame at the deployed
// aspect and leaves every measured frame valid. Effects that anchor to the
// frame edges read a safe area instead: they keep their composition beside the
// open panels while editing, and snap back to the true frame in preview.
function foliageSafeRect() {
  // In the shell the canvas already sits between the rails, and a drawer covers
  // the frame by design: the effect never insets itself for chrome.
  return { left: 0, right: 0, top: 0, bottom: 0 };
}
function syncFoliageSafe() {
  const l = state.layers['foliage-wind'];
  if (l && l.setSafeArea) l.setSafeArea(foliageSafeRect());
}

function setPreview(on) {
  document.body.classList.toggle('previewing', on);
  // The chrome is only hidden; without inert, Tab still reaches the buttons
  // nobody can see.
  for (const el of [
    document.querySelector('.mast'),
    document.getElementById('palette'),
    document.getElementById('inspector'),
    document.getElementById('drawers'),
    document.getElementById('statusbar'),
  ]) {
    if (el) el.inert = !!on;
  }
  syncFoliageSafe();
  engine.resize();
  syncChrome();
  // The body class change settles one frame later; resize again so the layer's
  // view size matches the canvas the user actually sees.
  requestAnimationFrame(() => { engine.resize(); syncFoliageSafe(); syncChrome(); });
}
// The studio is a canvas tool: below 1024px the panels become drawers instead of
// squeezing the stage. Say so in the status strip, not a modal.
function markNarrow() {
  document.body.classList.toggle('narrow', window.innerWidth < 1024);
  syncFoliageSafe();
  engine.resize();
  syncChrome();
}
addEventListener('resize', markNarrow);
markNarrow();
// Narrow screens: panels are drawers; one open at a time, and picking a look or a
// chip closes the palette so the frame is visible again.
function drawer(which) {
  const key = 'show-' + which;
  const on = document.body.classList.contains(key);
  document.body.classList.remove('show-palette', 'show-inspector');
  if (!on) document.body.classList.add(key);
  const l = document.getElementById('draw-looks');
  const p = document.getElementById('draw-params');
  if (l) l.classList.toggle('on', document.body.classList.contains('show-palette'));
  if (p) p.classList.toggle('on', document.body.classList.contains('show-inspector'));
}
const dl = document.getElementById('draw-looks');
const dp = document.getElementById('draw-params');
if (dl) dl.onclick = () => drawer('palette');
if (dp) dp.onclick = () => drawer('inspector');

document.getElementById('previewmode').onclick = () => { window.__studioWorkspace?.setView('compose'); setPreview(true); };
document.getElementById('exitpreview').onclick = () => setPreview(false);
const helpBtn = document.getElementById('help');
const helpDlg = document.getElementById('helpdlg');
function setHelp(on) {
  if (!helpDlg) return;
  helpDlg.hidden = !on;
  if (on) document.getElementById('helpclose')?.focus();
  else helpBtn?.focus();
}
if (helpBtn) helpBtn.addEventListener('click', () => setHelp(helpDlg.hidden));
document.getElementById('helpclose')?.addEventListener('click', () => setHelp(false));
helpDlg?.addEventListener('click', (e) => { if (e.target === helpDlg) setHelp(false); });

addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (e.key === '?' || (e.key === '/' && e.shiftKey)) { e.preventDefault(); setHelp(helpDlg.hidden); return; }
  if (e.key === 'Escape' && !helpDlg.hidden) { e.preventDefault(); setHelp(false); return; }
  if (e.key === 'p' || e.key === 'P') setPreview(!document.body.classList.contains('previewing'));
  if (e.key === 'Escape') {
    hideMode();
    setPreview(false);
  }
});

// ---- boot -----------------------------------------------------------------
// A scene arrives from the URL (a shared link), the autosave, or nowhere (the
// default wall + bloom). The URL wins: it is the explicit intent.
let initial = null;
const hashScene = (location.hash.match(/[#&]scene=([^&]+)/) || [])[1];
if (hashScene) {
  try {
    initial = parseScene(unb64url(hashScene), 'link');
  } catch {
    toast('Bad scene link');
  }
}
if (!initial) {
  try {
    const raw = localStorage.getItem(SCENE_KEY);
    if (raw) initial = parseScene(raw, 'autosave');
  } catch {
    // storage unavailable: the default scene still boots
  }
}
if (initial) {
  await applyScene(initial, { quiet: true });
  toast('Restored your last scene');
} else {
  await addEffect('relief-wall');
  await addEffect('bloom-split');
  state.selected = 'relief-wall';
  renderPalette();
}
renderRecipes();
renderTemplates();
renderLooks();
renderInspector();
dropLabel();
loadPacks();

// Scene controls: download, load, share. Autosave makes reload safe.
document.getElementById('scene-save').onclick = () => {
  const s = sceneState();
  const blob = new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'scene-' + (s.title || 'studio').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Scene saved');
};
document.getElementById('scene-load').onclick = () => document.getElementById('scene-file').click();
document.getElementById('scene-file').onchange = async (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const s = parseScene(await f.text(), 'file');
  if (s) await applyScene(s);
};
document.getElementById('model-file').onchange = async (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (f) await loadModelFile(f);
};
document.getElementById('scene-link').onclick = async () => {
  // Stroke sheets are tens of kB each and a link is a URL, not a file. If the
  // encoded scene gets long, brushes fall back to their radial shape — a link
  // that silently loses the mask entirely would be worse than a soft one.
  const build = () => {
    const s = sceneState({ cards: false });
    let enc = b64url(JSON.stringify(s));
    if (enc.length <= 55000) return { enc, stripped: false };
    for (const l of (s.grade && s.grade.layers) || []) {
      if (l.mask && l.mask.type === 'brush') {
        delete l.paint;
        l.mask = { ...l.mask, type: 'radial' };
      }
    }
    return { enc: b64url(JSON.stringify(s)), stripped: true };
  };
  const { enc, stripped } = build();
  const url = location.origin + location.pathname + '#scene=' + enc;
  try {
    await navigator.clipboard.writeText(url);
    toast('Scene link copied' + (stripped ? ' · brush masks sent as radial' : ''));
  } catch {
    location.hash = 'scene=' + enc;
    toast('Scene link is in the address bar' + (stripped ? ' · brush masks sent as radial' : ''));
  }
};
document.getElementById('scene-look').onclick = async () => {
  if (staticMode) return toast('Saving a look needs the local API');
  const name = (document.getElementById('pagetitle')?.value || '').trim();
  if (!name) return toast('Set a page title first — it becomes the look name');
  const s = sceneState();
  const out = await api('/look', {
    name,
    blurb: 'Saved from the studio: ' + s.effects.join(', ') + '.',
    effects: s.effects,
    params: s.params,
    tokens: s.tokens,
  });
  if (out.error) return toast('look save failed: ' + out.error.slice(0, 80));
  lookRegistry = await (await fetch('../plugin/registry/presets.json?ts=' + Date.now())).json();
  renderLooks();
  toast('Look "' + out.look.name + '" ' + (out.updated ? 'updated' : 'saved'));
};
document.getElementById('scene-mcp').onclick = async () => {
  const s = sceneState();
  const name = (document.getElementById('target').value || 'my-scene').replace(/[^a-z0-9-]+/gi, '-');
  const args = { out: 'deploy/studio-' + name, title: s.title, effects: s.effects, tokens: s.tokens };
  const params = {};
  for (const [id, kv] of Object.entries(s.params)) for (const [k, v] of Object.entries(kv)) params[id + '.' + k] = v;
  if (Object.keys(params).length) args.params = params;
  const nav = pageNav();
  if (nav.length) args.nav = nav;
  const pf = pageFields();
  const contact = pf.contact;
  if (contact) args.contact = contact;
  if (pf.description) args.description = pf.description.slice(0, 300);
  if (pf.canonical) args.canonical = pf.canonical;
  const routes = pageSections('p-routes');
  if (routes.length && state.active.has('page-transition')) args.routes = routes;
  const chapters = pageSections('p-chapters');
  if (chapters.length && state.active.has('chapter-numbers')) args.chapters = chapters;
  if (document.getElementById('p-hud')?.checked) args.hud = true;
  if (state.active.has('loader-bar')) args.loader = 'assets';
  if (grade.active) args.grade = grade.toJSON();
  const text = JSON.stringify({ tool: 'deploy_build', arguments: args }, null, 2);
  try {
    await navigator.clipboard.writeText(text);
    toast('deploy_build call copied — paste it to Hermes');
  } catch {
    console.log(text);
    toast('Clipboard blocked — call printed to the console');
  }
};
document.getElementById('fxsearch')?.addEventListener('input', renderPalette);
// Frame interval in the bar: the studio is a performance surface too. Average
// over 15 frames; the engine's own stats count draw calls, not time. A short
// window matters on a software renderer where 30 frames is three seconds.
const fpsEl = document.getElementById('fps');
let fLast = performance.now();
let fAcc = 0;
let fN = 0;
function fpsLoop(t) {
  const dt = t - fLast;
  fLast = t;
  if (dt > 0 && dt < 400) {
    fAcc += dt;
    fN++;
  }
  if (fN >= 15 && fpsEl) {
    const ms = fAcc / fN;
    fpsEl.textContent = ms.toFixed(1) + ' ms · ' + Math.round(1000 / ms) + ' fps';
    fAcc = 0;
    fN = 0;
  }
  requestAnimationFrame(fpsLoop);
}
requestAnimationFrame(fpsLoop);
for (const id of ['pagetitle', 'p-description', 'p-canonical', 'p-contact', 'p-nav', 'p-routes', 'p-chapters']) {
  document.getElementById(id)?.addEventListener('input', scheduleSave);
}
for (const id of ['p-contact', 'p-nav', 'p-routes', 'p-chapters']) {
  document.getElementById(id)?.addEventListener('input', renderPageShape);
}
document.getElementById('p-hud')?.addEventListener('change', scheduleSave);
// Static copy: the catalogue and previews work, Build does not. Say it on the
// button rather than letting the click fail with a toast.
if (staticMode) {
  document.body.classList.add('static');
  const b = document.getElementById('build');
  b.disabled = true;
  b.textContent = 'Build (needs local API)';
  b.title = 'Building needs the local studio API: node plugin/server.mjs --http 8898';
  const o = document.getElementById('open');
  o.disabled = true;
  o.title = 'Build locally to enable Open build';
  const z = document.getElementById('zip');
  z.disabled = true;
  z.title = 'Build locally to enable Download .zip';
  try {
    const t = document.getElementById('target');
    t.disabled = true;
    t.title = 'Build folder name — only used by a local build';
    const p = document.getElementById('pagetitle');
    p.disabled = true;
    p.title = 'Page title — only used by a local build';
  } catch {}
  const lk = document.getElementById('scene-look');
  if (lk) {
    lk.disabled = true;
    lk.title = 'Saving a look needs the local studio';
  }
}
// ---- live demo / local studio explainer -----------------------------------
const modeChip = document.getElementById('modechip');
const modePop = document.getElementById('modepop');
const firstRun = document.getElementById('firstrun');
const FR_KEY = 'immersive-studio-firstrun';
// One click from the published demo to a working local install: the prompt is
// self-contained, names the repo, the three installs, both servers and the checks.
const INSTALL_PROMPT = [
  'Install the MODDYS Immersion Studio locally so I can build pages from it.',
  '',
  'Repo: https://github.com/ModdySwag/hermes-immersion-studio',
  '1. Clone it (or download the ZIP and unzip it), then cd into the folder.',
  '2. Check Node is 20 or newer (node --version). Then run:',
  '     npm install',
  '     npm install --prefix kit',
  '     npm install --prefix plugin',
  '3. Start the static server from the project root: python3 -m http.server 8899',
  '   (Windows: python -m http.server 8899). In a second shell start the API:',
  '     node plugin/server.mjs --http 8898',
  '4. Verify: open http://127.0.0.1:8899/studio/ — the mode chip must read Local studio.',
  '   curl http://127.0.0.1:8898/health must answer ok.',
  '5. Read AGENTS.md for the full notes. Do not change the site default finish.',
  '',
  'Report the commands you ran, the two URLs and any failure. Do not claim success without the checks.',
].join('\n');
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
function hideMode() {
  if (!modePop) return;
  modePop.hidden = true;
  modeChip?.setAttribute('aria-expanded', 'false');
}
function renderMode() {
  if (!modeChip || !modePop) return;
  modeChip.textContent = staticMode ? 'Live demo' : 'Local studio';
  modeChip.classList.toggle('live', staticMode);
  modeChip.title = staticMode
    ? 'Live demo: preview only — build, art and Save look need the local studio'
    : 'Local studio: builds write to studio-builds/ on this machine';
  modePop.innerHTML = staticMode
    ? `<b>Live demo</b><p>Preview, looks and scene files work here. <strong>Build</strong>, <strong>Open build</strong>, <strong>.zip</strong>, art baking, model upload and Save look need the local studio on this machine.</p><p class="mp-take">Take it local</p><p>Copy this prompt into Claude Code, Codex, Hermes — any agent that can run commands. It clones the repo, installs the Node packages, starts both servers, then checks them.</p><p class="mp-actions"><button class="mini" type="button" data-copy-install>Copy install prompt</button><a href="https://github.com/ModdySwag/hermes-immersion-studio" target="_blank" rel="noopener">Manual install</a></p><details class="mp-prompt"><summary>Show the prompt</summary><pre data-install-text></pre></details><p class="mp-note">Needs Node 20+, a terminal and permission to run commands. Nothing runs until you paste it. Already installed? <a href="http://127.0.0.1:8899/studio/" target="_blank" rel="noopener">Open local studio</a>.</p><button class="mini" type="button" data-help>What is this?</button>`
    : `<b>Local studio</b><p>Builds write to <code>studio-builds/</code> on this machine. Use <strong>Build project</strong>, then <strong>Open build</strong> to review or <strong>Download .zip</strong> to hand over.</p><p class="mp-actions"><button class="mini" type="button" data-help>What is this?</button></p>`;
  const promptPre = modePop.querySelector('[data-install-text]');
  if (promptPre) promptPre.textContent = INSTALL_PROMPT;
  modePop.querySelector('[data-copy-install]')?.addEventListener('click', async () => {
    const ok = await copyText(INSTALL_PROMPT);
    if (ok) {
      toast('Install prompt copied — paste it into your agent');
      hideMode();
    } else {
      toast('Copy failed — open “Show the prompt” and copy it by hand');
      const d = modePop.querySelector('.mp-prompt');
      if (d) d.open = true;
    }
  });
  modePop.querySelector('[data-help]').onclick = () => {
    hideMode();
    setHelp(true);
  };
  if (firstRun) {
    let seen = false;
    try {
      seen = localStorage.getItem(FR_KEY) === '1';
    } catch {}
    firstRun.hidden = !staticMode || seen;
  }
}
modeChip?.addEventListener('click', () => {
  const show = modePop.hidden;
  modePop.hidden = !show;
  modeChip.setAttribute('aria-expanded', String(show));
});
document.addEventListener('pointerdown', (e) => {
  if (!modePop || modePop.hidden) return;
  if (modePop.contains(e.target) || modeChip?.contains(e.target)) return;
  hideMode();
});
document.getElementById('frinstall')?.addEventListener('click', async () => {
  const ok = await copyText(INSTALL_PROMPT);
  if (ok) {
    toast('Install prompt copied — paste it into your agent');
    return;
  }
  toast('Copy failed — open “Show the prompt” and copy it by hand');
  renderMode();
  if (modePop) modePop.hidden = false;
  modeChip?.setAttribute('aria-expanded', 'true');
  const d = modePop?.querySelector('.mp-prompt');
  if (d) d.open = true;
});
document.getElementById('frdismiss')?.addEventListener('click', () => {
  if (firstRun) firstRun.hidden = true;
  try {
    localStorage.setItem(FR_KEY, '1');
  } catch {}
});
renderMode();
syncBuildButtons();
initFinish();
gradeUI = window.__gradeUI = mountGrade({
  engine, grade, state, canvas, toast,
  onChange: () => renderInspector(),
  save: scheduleSave,
});
// The boot scene's grade was parsed before this panel existed; mount it now and
// persist the result, or every reload restores an empty chain.
if (pendingGrade) {
  await gradeUI.sync(pendingGrade.grade);
  state.grade = grade.toJSON();
  state.gradeSelected = pendingGrade.sel && grade.layer(pendingGrade.sel) ? pendingGrade.sel : null;
  gradeUI.renderStack();
  pendingGrade = null;
  scheduleSave();
}
if (!staticMode) restoreLastBuild();
syncChrome();
document.getElementById('pagetitle')?.addEventListener('input', syncChrome);
document.getElementById('target')?.addEventListener('input', syncChrome);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => { engine.resize(); syncChrome(); }).observe(document.getElementById('stagehost'));
}
const studioApi = {
  engine, state, effects, recipes, lookRegistry, tplRegistry, staticMode, apiBase: API, toast,
  addEffect, removeEffect, applyParam, applyLook, applyTemplate, selectEffect,
  renderLooks, renderPalette, renderInspector, scheduleSave, syncChrome, pageNav, pageSections,
  getGrade: () => (grade.toJSON().layers || []),
};
window.__studio = { ...studioApi };
// Studio 1.3 workspace shell: Discover, Shader Lab, Fluid Lab and Review & ship.
// The Compose canvas above keeps its DOM ids and automation hooks unchanged.
try {
  const workspace = await initWorkspace(studioApi);
  window.__studio.workspace = workspace;
} catch (err) {
  console.error('[workspace]', err);
  toast('Studio workspaces could not start — Compose still works');
}

// A lost GPU context must say so; a frozen frame reads as a broken tool.
const stage = engine.renderer.domElement;

// ---- foliage drag ----------------------------------------------------------
// The plants are the one thing in the frame a designer rearranges by hand.
// Pointerdown picks the topmost card; the drag is committed to the scene as
// per-card offsets, so it survives reload, Save and Build.
let foliageDrag = null;
let hoverCard = -1;
const foliageLayer = () => {
  const l = state.layers['foliage-wind'];
  return l && l.pick ? l : null;
};
stage.addEventListener('pointerdown', (e) => {
  if (document.body.classList.contains('previewing')) return;
  const l = foliageLayer();
  if (!l) return;
  const i = l.pick(e.clientX, e.clientY);
  if (i < 0) return;
  foliageDrag = l.beginDrag(i, e.clientX, e.clientY);
  if (!foliageDrag) return;
  stage.setPointerCapture?.(e.pointerId);
  stage.style.cursor = 'grabbing';
  e.preventDefault();
});
stage.addEventListener('pointermove', (e) => {
  const l = foliageLayer();
  if (!l) return;
  if (foliageDrag) {
    l.dragTo(foliageDrag, e.clientX, e.clientY);
    return;
  }
  if (document.body.classList.contains('previewing')) {
    stage.style.cursor = '';
    return;
  }
  const i = l.pick(e.clientX, e.clientY);
  if (i !== hoverCard) {
    hoverCard = i;
    stage.style.cursor = i >= 0 ? 'grab' : '';
  }
});
function endFoliageDrag(e) {
  if (!foliageDrag) return;
  const l = foliageLayer();
  if (l) {
    if (!state.params['foliage-wind']) state.params['foliage-wind'] = {};
    state.params['foliage-wind'].layout = l.getLayout();
    scheduleSave();
  }
  foliageDrag = null;
  hoverCard = -1;
  stage.style.cursor = '';
  if (e && stage.hasPointerCapture?.(e.pointerId)) stage.releasePointerCapture(e.pointerId);
}
stage.addEventListener('pointerup', endFoliageDrag);
stage.addEventListener('pointercancel', endFoliageDrag);

stage.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  document.body.classList.add('gl-lost');
  toast('Graphics paused — reload to restart the 3D preview');
});
stage.addEventListener('webglcontextrestored', () => {
  document.body.classList.remove('gl-lost');
  toast('Graphics restored');
});
