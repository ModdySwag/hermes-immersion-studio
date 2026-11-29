import * as THREE from 'three';

import { Engine } from './core/engine.js';
import { Flowmap, Wanderer } from './core/flowmap.js';
import { Post } from './core/post.js';
import { createRelief } from './effects/relief.js';
import { createCards } from './effects/cards.js';
import { createFireflies } from './effects/fireflies.js';

async function boot() {
const canvas = document.getElementById('stage');
const engine = new Engine(canvas);

const loader = new THREE.TextureLoader();
const [plaster, noise] = await Promise.all([
  loader.loadAsync('assets/plaster.jpg'),
  loader.loadAsync('assets/mask-noise.png'),
]);
for (const t of [plaster, noise]) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
}

// --- pointer field ---------------------------------------------------------
const flowmap = new Flowmap(engine.renderer, {
  size: 256,
  falloff: 0.38,
  alpha: 1,
  dissipation: 0.953,
  noiseTexture: noise,
});
const wanderer = new Wanderer(flowmap);

const pointer = new THREE.Vector2(0.5, 0.5);
function setPointer(x, y) {
  pointer.set(x / window.innerWidth, 1 - y / window.innerHeight);
  flowmap.pointer(pointer.x, pointer.y);
}
window.addEventListener('pointermove', (e) => setPointer(e.clientX, e.clientY));
window.addEventListener('touchmove', (e) => e.touches[0] && setPointer(e.touches[0].clientX, e.touches[0].clientY), { passive: true });

// --- layers ---------------------------------------------------------------
const relief = await createRelief(engine, flowmap, { pack: 'assets/packs/demo', plaster });
engine.add(relief);

const cards = await createCards(engine, flowmap, {
  images: ['assets/card-a.webp', 'assets/card-b.webp', 'assets/card-c.webp'],
  noise,
});
engine.add(cards);

const flies = createFireflies(engine, { count: 240 });
engine.add(flies);

engine.add({
  name: 'flow',
  label: 'Pointer field',
  enabled: true,
  update(dt, time) {
    flowmap.aspect = engine.camera.aspect;
    wanderer.update(dt, time);
    flowmap.update(dt);
    cards.pointer(pointer);
  },
  setEnabled(v) {
    this.enabled = v;
  },
});

const post = new Post(engine.renderer, { threshold: 0.62, bloom: 0.35, split: 0 });
engine.setPost(post);

// Layers were added after the constructor's resize, so run it once now that
// every layer can lay itself out.
engine.resize();

// --- panel ----------------------------------------------------------------
const ui = {
  relief: document.getElementById('t-relief'),
  cards: document.getElementById('t-cards'),
  flies: document.getElementById('t-flies'),
  idle: document.getElementById('t-idle'),
  bloomToggle: document.getElementById('t-bloom'),
  blur: document.getElementById('t-blur'),
};

ui.relief.addEventListener('change', () => relief.setEnabled(ui.relief.checked));
ui.cards.addEventListener('change', () => cards.setEnabled(ui.cards.checked));
ui.flies.addEventListener('change', () => flies.setEnabled(ui.flies.checked));
ui.idle.addEventListener('change', () => {
  wanderer.enabled = ui.idle.checked;
});
ui.bloomToggle.addEventListener('change', () => {
  post.enabled = ui.bloomToggle.checked;
});

const sliders = [
  ['falloff', 0.05, 0.9, 0.38, (v) => flowmap.setFalloff(v)],
  ['dissipation', 0.9, 0.995, 0.953, (v) => flowmap.setDissipation(v)],
  ['strength', 0, 2, 1, (v) => (relief.uniforms.uExtrudeStrength.value = v)],
  ['bloom', 0, 1.2, 0.35, (v) => (post.bloom = v)],
  ['split', 0, 8, 0, (v) => (post.split = v)],
  ['desaturate', 0, 1, 0.92, (v) => cards.setDesaturate(v)],
];

const sliderHost = document.getElementById('sliders');
for (const [name, min, max, value, apply] of sliders) {
  const row = document.createElement('label');
  row.className = 'slider';
  row.innerHTML = `<span>${name}</span><input type="range" min="${min}" max="${max}" step="0.001" value="${value}"><output>${value}</output>`;
  const input = row.querySelector('input');
  const out = row.querySelector('output');
  input.addEventListener('input', () => {
    out.textContent = Number(input.value).toFixed(2);
    apply(parseFloat(input.value));
  });
  apply(value);
  sliderHost.appendChild(row);
}

// --- boot -----------------------------------------------------------------
engine.start();

window.__kit = {
  engine,
  flowmap,
  wanderer,
  post,
  relief,
  cards,
  flies,
  setPointer,
  toggle(name, on) {
    const map = { relief: ui.relief, cards: ui.cards, flies: ui.flies, idle: ui.idle, bloom: ui.bloomToggle };
    if (!map[name]) return;
    map[name].checked = on;
    map[name].dispatchEvent(new Event('change'));
  },
};
}

boot().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;inset:auto 0 0 0;background:#fff;color:#a00;font:12px monospace;padding:12px;z-index:9;white-space:pre-wrap">${e && e.stack ? e.stack : e}</pre>`);
});
