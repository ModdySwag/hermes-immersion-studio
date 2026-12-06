// Grade panel — the ON1-derived look library, stack and mask controls.
//
// The library is a translated corpus (plugin/registry/grade-looks.json): every
// look is a real stack, so applying one is applying several ops at once. The
// stack is the product surface: reorder, bypass, mask, blend and tune.
import * as THREE from 'three';
import { OPS } from '../kit/src/grade/ops/index.js';
import { Grade } from '../kit/src/grade/grade.js';

const FAV_KEY = 'immersive-grade-favourites-v1';
const MINE_KEY = 'immersive-grade-mylooks-v1';
const CAT_ORDER = [
  'Black & White', 'B&W Modern', 'B&W Films', 'B&W Alternative', 'B&W Faded & Matte',
  'Colour Film', 'Color Film', 'Colour Grade', 'Color Grade', 'Colour Balance', 'Color Balance',
  'Colour Enhancer', 'Color Enhancer', 'Tone Enhancer', 'Split Tone', 'LUTs', 'Colour Table', 'Color Table',
  'Glow', 'HDR', 'Vintage', 'Antique', 'Retro', 'Cinema', 'Cinematic', 'Cross Process', 'Film Grain',
  'Textures', 'Borders', 'Grunge', 'Lens Blur', 'Lens Flare', 'Sun Flare', 'Sun Glow', 'Sunshine',
  'Weather', 'Sky', 'Depth Lighting', 'Photo Filter', 'Gradient', 'Pastel', 'Minimalist',
  'Light & Airy', 'Golden Autumn', 'Cold Mountain', 'Cool Ocean', 'Vivid Landscape', 'Ultimate Sunsets',
  'Instant Film', 'Sharpening', 'Landscape', 'Essentials', 'Creative', 'Light', 'Lens',
];
const GROUPS = ['Essentials', 'Creative', 'Light', 'Lens', 'Landscape'];

const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

function favourites() {
  try { return new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]')); } catch { return new Set(); }
}
function setFavourites(s) {
  try { localStorage.setItem(FAV_KEY, JSON.stringify([...s])); } catch { /* private mode */ }
}
function myLooks() {
  try { return JSON.parse(localStorage.getItem(MINE_KEY) || '[]'); } catch { return []; }
}
function setMyLooks(list) {
  try { localStorage.setItem(MINE_KEY, JSON.stringify(list)); } catch { /* private mode */ }
}
/** Keep only known ops and known keys, clamped — an imported file is untrusted. */
function sanitiseStack(stack) {
  const out = [];
  for (const s of Array.isArray(stack) ? stack.slice(0, 8) : []) {
    const spec = OPS[s && s.op];
    if (!spec) continue;
    const params = {};
    for (const [k, v] of Object.entries((s && s.params) || {})) {
      const p = spec.params[k];
      if (!p) continue;
      params[k] = p.type === 'colour' ? String(v) : p.type === 'bool' ? !!v
        : Math.min(p.max ?? 1, Math.max(p.min ?? 0, Number(v) || 0));
    }
    const entry = { op: s.op, params };
    if (s.mask && typeof s.mask === 'object') entry.mask = { ...s.mask };
    if (Number.isFinite(Number(s.opacity))) entry.opacity = Number(s.opacity);
    if (typeof s.blend === 'string') entry.blend = s.blend;
    if (typeof s.paint === 'string' && s.paint.startsWith('data:image/')) entry.paint = s.paint;
    out.push(entry);
  }
  return out;
}

/**
 * One shared offscreen rig renders look thumbnails on demand. A renderer per
 * card would be 711 WebGL contexts; this is one, at 96x60, walked in a queue.
 */
const THUMB_W = 96, THUMB_H = 60;
const thumb = { ready: false, byId: new Map(), queue: Promise.resolve(), source: null, sourceFor: null };

function paintSynthetic(ctx) {
  const g = ctx.createLinearGradient(0, 0, THUMB_W, THUMB_H);
  g.addColorStop(0, '#16323c'); g.addColorStop(0.45, '#b98f47'); g.addColorStop(0.75, '#e6dfcc'); g.addColorStop(1, '#241310');
  ctx.fillStyle = g; ctx.fillRect(0, 0, THUMB_W, THUMB_H);
  ctx.fillStyle = '#fff8e6'; ctx.beginPath(); ctx.arc(26, 20, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#0d0a08'; ctx.fillRect(62, 34, 26, 18);
}

/** Cover-crop the pack's own art into the preview source; synthetic if absent. */
function ensureSource(pack) {
  if (thumb.sourceFor === pack) return thumb.sourceReady || Promise.resolve();
  thumb.sourceFor = pack;
  thumb.byId.clear();
  const src = thumb.srcCanvas || (thumb.srcCanvas = document.createElement('canvas'));
  src.width = THUMB_W; src.height = THUMB_H;
  const ctx = src.getContext('2d');
  paintSynthetic(ctx);
  const url = pack ? String(pack).replace(/\/+$/, '') + '/albedo.webp' : '/kit/assets/card-a.webp';
  thumb.sourceReady = new Promise((res) => {
    const img = new Image();
    const done = () => { if (thumb.tex) thumb.tex.needsUpdate = true; res(); };
    img.onload = () => {
      try {
        const r = Math.max(THUMB_W / img.width, THUMB_H / img.height);
        const w = img.width * r, h = img.height * r;
        ctx.drawImage(img, (THUMB_W - w) / 2, (THUMB_H - h) / 2, w, h);
      } catch { /* keep synthetic */ }
      done();
    };
    img.onerror = done;
    img.src = url;
  });
  return thumb.sourceReady;
}

function thumbRig() {
  if (thumb.ready === true) return thumb;
  if (thumb.ready === 'failed') return thumb;
  try {
    const cv = document.createElement('canvas');
    cv.width = THUMB_W; cv.height = THUMB_H;
    const rnd = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: false });
    rnd.setPixelRatio(1);
    rnd.setSize(THUMB_W, THUMB_H, false);
    rnd.outputColorSpace = THREE.LinearSRGBColorSpace;
    rnd.autoClear = false;
    THREE.ColorManagement.enabled = false;
    const src = thumb.srcCanvas || (thumb.srcCanvas = document.createElement('canvas'));
    src.width = THUMB_W; src.height = THUMB_H;
    paintSynthetic(src.getContext('2d'));
    const tex = new THREE.CanvasTexture(src);
    thumb.tex = tex;
    tex.colorSpace = THREE.NoColorSpace;
    const mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, vUv); }',
      uniforms: { t: { value: tex } }, depthTest: false, depthWrite: false,
    });
    const sc = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false; sc.add(quad);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const gd = new Grade({ renderer: rnd });
    gd.setSize(THUMB_W, THUMB_H);
    const out = new THREE.WebGLRenderTarget(THUMB_W, THUMB_H, { depthBuffer: false });
    Object.assign(thumb, { ready: true, rnd, sc, cam, gd, out, cv });
    return thumb;
  } catch (e) {
    thumb.ready = 'failed';
    thumb.err = String((e && e.message) || e);
    return thumb;
  }
}

function renderThumb(look) {
  const rig = thumbRig();
  if (rig.ready !== true) return Promise.resolve(null);
  if (rig.byId.has(look.id)) return Promise.resolve(rig.byId.get(look.id));
  const job = rig.queue.then(async () => {
    try {
      await ensureSource(thumb.pack);
      rig.gd.layers.slice().forEach((l) => rig.gd.remove(l.id));
      for (const s of look.stack) rig.gd.add(s.op, s.params);
      if (look.opacity != null) for (const l of rig.gd.layers) rig.gd.setOpacity(l.id, look.opacity);
      rig.rnd.setRenderTarget(rig.gd.source);
      rig.rnd.clear(); rig.rnd.render(rig.sc, rig.cam);
      rig.gd.render(rig.gd.source, rig.out);
      const px = new Uint8Array(THUMB_W * THUMB_H * 4);
      rig.rnd.readRenderTargetPixels(rig.out, 0, 0, THUMB_W, THUMB_H, px);
      const img = new ImageData(new Uint8ClampedArray(px), THUMB_W, THUMB_H);
      // readRenderTargetPixels is bottom-up; flip into the cache canvas.
      const c2 = document.createElement('canvas');
      c2.width = THUMB_W; c2.height = THUMB_H;
      const x2 = c2.getContext('2d');
      x2.putImageData(img, 0, 0);
      const flip = document.createElement('canvas');
      flip.width = THUMB_W; flip.height = THUMB_H;
      const f2 = flip.getContext('2d');
      f2.translate(0, THUMB_H); f2.scale(1, -1); f2.drawImage(c2, 0, 0);
      const url = flip.toDataURL('image/png');
      rig.byId.set(look.id, url);
      return url;
    } catch (e) {
      thumb.err = String((e && e.message) || e);
      return null;
    }
  });
  rig.queue = job.catch(() => null);
  return job;
}

// A visible-sweep instead of IntersectionObserver: the library re-renders on
// boot restore and on every favourite, so observed nodes are replaced before
// the observer can deliver. The sweep is a rect test, capped per pass.
let sweepTimer = 0;
function sweepThumbs() {
  sweepTimer = 0;
  thumb.passes = (thumb.passes || 0) + 1;
  const host = document.getElementById('gradelooks');
  if (!host) return;
  let started = 0;
  for (const card of host.querySelectorAll('.glook[data-look]')) {
    const cv = card.querySelector('canvas.gthumb');
    if (!cv || cv.dataset.done) continue;
    const r = card.getBoundingClientRect();
    if (r.bottom < -200 || r.top > innerHeight + 200) continue;
    const look = libraryById.get(card.dataset.look);
    if (!look) continue;
    cv.dataset.done = '1';
    started++;
    renderThumb(look).then((url) => {
      if (!url) { delete cv.dataset.done; return; }
      const img = new Image();
      img.onload = () => cv.getContext('2d').drawImage(img, 0, 0, THUMB_W, THUMB_H);
      img.src = url;
    });
    if (started >= 6) break;
  }
  // Keep going while the sweep is still finding work; idle passes cost one
  // querySelectorAll and stop.
  if (started) scheduleSweep();
}

function scheduleSweep() {
  if (sweepTimer) return;
  sweepTimer = setTimeout(sweepThumbs, 60);
}

const libraryById = new Map();

export function mountGrade({ engine, grade, state, canvas, toast, onChange, save }) {
  const rail = {
    box: document.getElementById('gradebox'),
    tabs: document.getElementById('gradetabs'),
    lib: document.getElementById('gradelib'),
    cats: document.getElementById('gradecats'),
    search: document.getElementById('gradesearch'),
    looks: document.getElementById('gradelooks'),
    stack: document.getElementById('gradestack'),
    stackt: document.getElementById('gradestackwrap'),
    count: document.getElementById('gradestackcount'),
    pickerBtn: document.getElementById('gradeadd'),
    favOnly: document.getElementById('gradefav'),
    picker: document.getElementById('gradepicker'),
    clear: document.getElementById('gradeclear'),
    rec: document.getElementById('graderec'),
    save: document.getElementById('gradesave'),
    exportBtn: document.getElementById('gradeexport'),
    importBtn: document.getElementById('gradeimport'),
    importFile: document.getElementById('gradeimportfile'),
  };
  let library = { looks: [] };
  let tab = 'looks';
  let cat = 'All';
  let query = '';
  let favOnly = false;
  let dragId = null;

  grade.compare = 'off';

  // ---------------------------------------------------------------- library
  function loadLibrary() {
    fetch('../plugin/registry/grade-looks.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && Array.isArray(j.looks)) {
          library = j;
          libraryById.clear();
          for (const l of library.looks) libraryById.set(l.id, l);
          renderLibrary();
        }
      })
      .catch((e) => console.error('grade library', e));
  }

  function categories() {
    const seen = new Map();
    for (const l of library.looks) seen.set(l.category, (seen.get(l.category) || 0) + 1);
    if (myLooks().length && !seen.has('My looks')) seen.set('My looks', myLooks().length);
    const names = [...seen.keys()];
    names.sort((a, b) => {
      const ia = CAT_ORDER.indexOf(a), ib = CAT_ORDER.indexOf(b);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
      return a.localeCompare(b);
    });
    return names;
  }

  function renderCats() {
    if (!rail.cats) return;
    rail.cats.innerHTML = '';
    const all = el('button', 'gcat' + (cat === 'All' ? ' on' : ''), 'All');
    all.type = 'button';
    all.onclick = () => { cat = 'All'; renderCats(); renderLibrary(); };
    rail.cats.appendChild(all);
    for (const name of categories()) {
      const b = el('button', 'gcat' + (cat === name ? ' on' : ''), esc(name));
      b.type = 'button';
      b.onclick = () => { cat = name; renderCats(); renderLibrary(); };
      rail.cats.appendChild(b);
    }
  }

  function lookMatches(l) {
    if (favOnly && !favourites().has(l.id)) return false;
    if (cat !== 'All' && l.category !== cat) return false;
    if (query && !(l.name + ' ' + l.category).toLowerCase().includes(query)) return false;
    return true;
  }

  function renderLibrary() {
    if (!rail.looks) return;
    thumb.pack = state.pack;
    renderCats();
    rail.looks.innerHTML = '';
    const mine = myLooks();
    const pool = mine.concat(library.looks);
    const list = pool.filter(lookMatches).slice(0, 240);
    if (!list.length) {
      rail.looks.appendChild(el('div', 'note', library.looks.length ? 'No look matches that filter.' : 'Look library loading…'));
      return;
    }
    const favs = favourites();
    for (const l of list) {
      const card = el('div', 'glook');
      card.title = l.stack.map((s) => OPS[s.op]?.name || s.op).join(' → ');
      const head = el('div', 'glh');
      // The card itself is a plain div; the NAME is the real button, so the
      // favourite star is not a button inside a role=button (axe:
      // nested-interactive, 240 nodes).
      const nameBtn = el('button', 'gnamebtn', esc(l.name));
      nameBtn.type = 'button';
      nameBtn.setAttribute('aria-label', 'Apply ' + l.name);
      nameBtn.onclick = (e) => { e.stopPropagation(); apply(e.shiftKey); };
      head.appendChild(nameBtn);
      const star = el('button', 'gstar' + (favs.has(l.id) ? ' on' : ''), favs.has(l.id) ? '★' : '☆');
      star.type = 'button';
      star.title = 'Favourite';
      star.setAttribute('aria-pressed', String(favs.has(l.id)));
      star.setAttribute('aria-label', 'Favourite ' + l.name);
      star.onclick = (e) => {
        e.stopPropagation();
        const f = favourites();
        f.has(l.id) ? f.delete(l.id) : f.add(l.id);
        setFavourites(f);
        renderLibrary();
      };
      head.appendChild(star);
      if (l.mine) {
        const del = el('button', 'gdel2', '✕');
        del.type = 'button';
        del.title = 'Delete this look';
        del.onclick = (e) => {
          e.stopPropagation();
          setMyLooks(myLooks().filter((x) => x.id !== l.id));
          renderLibrary();
        };
        head.appendChild(del);
      }
      card.appendChild(head);
      card.appendChild(el('span', 'glc', l.mine ? 'MY LOOKS' : esc(l.category)));
      const thumbCanvas = el('canvas', 'gthumb');
      thumbCanvas.width = THUMB_W;
      thumbCanvas.height = THUMB_H;
      card.appendChild(thumbCanvas);
      const apply = (append) => {
        if (!append) grade.layers.slice().forEach((x) => grade.remove(x.id));
        for (const s of l.stack) {
          const id = grade.add(s.op, s.params, { mask: s.mask, opacity: s.opacity, blend: s.blend, paint: s.paint });
          if (l.opacity != null && s.opacity == null) grade.setOpacity(id, l.opacity);
        }
        state.grade = grade.toJSON();
        state.gradeSelected = grade.layers[grade.layers.length - 1]?.id || null;
        grade.enabled = true;
        markDirty(true);
        renderStack();
        onChange();
        toast((append ? 'Appended' : 'Applied') + ' “' + l.name + '” · ' + l.stack.length + (l.stack.length === 1 ? ' layer' : ' layers'));
      };
      card.dataset.look = l.id;
      card.onclick = (e) => apply(e.shiftKey);
      card.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apply(e.shiftKey); } };
      rail.looks.appendChild(card);
    }
    if (library.looks.length) rail.looks.appendChild(el('div', 'note', `${list.length} of ${library.looks.length} looks · shift-click appends`));
    scheduleSweep();
  }

  // ------------------------------------------------------------------ op picker
  function renderPicker() {
    if (!rail.picker) return;
    rail.picker.innerHTML = '';
    const q = el('input');
    q.type = 'search';
    q.placeholder = 'Find a filter…';
    q.className = 'gsearch';
    rail.picker.appendChild(q);
    const grid = el('div', 'gops');
    const paint = () => {
      grid.innerHTML = '';
      const term = q.value.toLowerCase();
      for (const [id, spec] of Object.entries(OPS)) {
        if (term && !(spec.name + ' ' + spec.group).toLowerCase().includes(term)) continue;
        const b = el('button', 'gop', `<b>${esc(spec.name)}</b><em>${esc(spec.group)}</em>`);
        b.type = 'button';
        b.title = spec.oneliner;
        b.onclick = () => {
          const lid = grade.add(id, {});
          state.gradeSelected = lid;
          state.grade = grade.toJSON();
          grade.enabled = true;
          markDirty(true);
          rail.picker.hidden = true;
          renderStack();
          onChange();
        };
        grid.appendChild(b);
      }
      if (!grid.children.length) grid.appendChild(el('div', 'note', 'No filter by that name.'));
    };
    q.oninput = paint;
    paint();
    rail.picker.appendChild(grid);
  }

  /** Suggest a next filter from the last layer's group; never repeat one. */
  function refreshRecommends() {
    if (!rail.rec) return;
    const last = grade.layers[grade.layers.length - 1];
    const group = last ? last.spec.group : 'Essentials';
    const have = new Set(grade.layers.map((l) => l.op));
    const picks = Object.entries(OPS).filter(([id, s]) => !have.has(id) && s.group === group).slice(0, 5);
    const extra = Object.entries(OPS).filter(([id, s]) => !have.has(id) && s.group !== group).slice(0, 3);
    rail.rec.innerHTML = '';
    const head = el('option', null, 'Recommends…');
    head.value = '';
    rail.rec.appendChild(head);
    for (const [id, spec] of [...picks, ...extra]) {
      const o = el('option', null, spec.name);
      o.value = id;
      rail.rec.appendChild(o);
    }
    rail.rec.value = '';
  }

  // -------------------------------------------------------------------- stack
  function renderStack() {
    if (!rail.stack) return;
    rail.stack.innerHTML = '';
    const rows = grade.layers;
    rail.count.textContent = rows.length + (rows.length === 1 ? ' layer' : ' layers');
    refreshRecommends();
    if (!rows.length) {
      rail.stack.appendChild(el('div', 'note', 'No grade layers. Add a filter, or apply a look from the library.'));
      syncHandles();
      return;
    }
    rows.slice().reverse().forEach((l, revI) => {
      const i = rows.length - 1 - revI;
      const row = el('div', 'grow' + (state.gradeSelected === l.id ? ' on' : '') + (l.enabled === false ? ' off' : ''));
      row.draggable = true;
      row.dataset.id = l.id;

      const eye = el('button', 'geye', l.enabled === false ? '◌' : '●');
      eye.setAttribute('aria-pressed', String(l.enabled !== false));
      eye.setAttribute('aria-label', (l.enabled === false ? 'Enable ' : 'Bypass ') + l.spec.name);
      eye.type = 'button';
      eye.title = l.enabled === false ? 'Enable' : 'Bypass';
      eye.onclick = (e) => {
        e.stopPropagation();
        grade.enable(l.id, l.enabled === false);
        state.grade = grade.toJSON();
        markDirty(true);
        renderStack();
      };
      row.appendChild(eye);

      const name = el('button', 'gname', esc(l.spec.name));
      name.type = 'button';
      name.onclick = () => { state.gradeSelected = l.id; state.selected = null; persist(); renderStack(); onChange(); };
      row.appendChild(name);

      if (l.mask.type !== 'none') row.appendChild(el('span', 'gmask', 'MASK'));
      if (l.opacity !== 1) row.appendChild(el('span', 'gop', Math.round(l.opacity * 100) + '%'));

      const del = el('button', 'gdel', '✕');
      del.type = 'button';
      del.title = 'Remove';
      del.onclick = (e) => {
        e.stopPropagation();
        grade.remove(l.id);
        if (state.gradeSelected === l.id) state.gradeSelected = null;
        state.grade = grade.toJSON();
        markDirty(true);
        renderStack();
        onChange();
      };
      row.appendChild(del);

      row.onclick = () => {
        if (state.gradeSelected === l.id) return;
        state.gradeSelected = l.id; state.selected = null; persist(); renderStack(); onChange();
      };
      // Keyboard: the row is the control. Up/Down reorder (Bypass on B,
      // Delete removes), so the stack is usable without a pointer.
      row.tabIndex = 0;
      row.setAttribute('role', 'listitem');
      row.setAttribute('aria-label', l.spec.name + (l.enabled === false ? ', bypassed' : '') + (l.mask.type !== 'none' ? ', masked' : ''));
      row.onfocus = () => {
        if (state.gradeSelected === l.id) return;
        state.gradeSelected = l.id; state.selected = null; persist(); renderStack(); onChange();
      };
      row.onkeydown = (e) => {
        const k = e.key;
        if (k === 'ArrowUp' && i < grade.layers.length - 1) { grade.move(l.id, i + 1); }
        else if (k === 'ArrowDown' && i > 0) { grade.move(l.id, i - 1); }
        else if (k === 'b' || k === 'B') { grade.enable(l.id, l.enabled === false); }
        else if (k === 'Delete' || k === 'Backspace') {
          e.preventDefault();
          grade.remove(l.id);
          if (state.gradeSelected === l.id) state.gradeSelected = null;
          state.grade = grade.toJSON();
          markDirty(true);
          renderStack();
          rail.stack.querySelector('.grow')?.focus();
          onChange();
          return;
        } else if (k === 'Enter' || k === ' ') { e.preventDefault(); }
        else return;
        e.preventDefault();
        state.grade = grade.toJSON();
        markDirty(true);
        renderStack();
        rail.stack.querySelector('.grow[data-id="' + l.id + '"]')?.focus();
      };
      row.ondragstart = () => { dragId = l.id; row.classList.add('dragging'); };
      row.ondragend = () => { dragId = null; row.classList.remove('dragging'); renderStack(); };
      row.ondragover = (e) => e.preventDefault();
      row.ondrop = (e) => {
        e.preventDefault();
        if (!dragId || dragId === l.id) return;
        const from = grade.layers.findIndex((x) => x.id === dragId);
        const to = i;
        if (from < 0) return;
        grade.move(dragId, to);
        state.grade = grade.toJSON();
        markDirty(true);
        renderStack();
      };
      rail.stack.appendChild(row);
    });
    const enabledCount = grade.layers.filter((l) => l.enabled !== false).length;
    if (grade.budget > 0 && enabledCount > grade.budget) {
      rail.stack.appendChild(el('div', 'note', 'Phone: first ' + grade.budget + ' layers render; ' + (enabledCount - grade.budget) + ' held. Reorder to choose which.'));
    }
    syncHandles();
  }

  function setTab(next) {
    tab = next;
    rail.lib.hidden = next !== 'looks';
    rail.stackt.hidden = next !== 'stack';
    for (const b of rail.tabs.querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === next);
  }

  // ------------------------------------------------------------------ inspector
  function row(label, key, layer) {
    const p = layer.spec.params[key];
    const wrap = el('div', 'slider');
    const lab = el('label', 'l', esc(p.label || key));
    lab.htmlFor = 'gp-' + key;
    const out = el('output');
    const val = layer.params[key];
    out.textContent = p.type === 'bool' ? (val ? 'ON' : 'OFF') : (typeof val === 'number' ? (Math.abs(val) < 1 && p.max <= 1 ? val.toFixed(2) : Math.round(val)) : val);
    wrap.appendChild(lab);
    wrap.appendChild(out);
    let input;
    if (p.type === 'enum') {
      wrap.classList.add('enum');
      input = el('select');
      for (const o of p.options) {
        const opt = el('option', null, esc(o.label));
        opt.value = o.v;
        if (Number(val) === Number(o.v)) opt.selected = true;
        input.appendChild(opt);
      }
    } else if (p.type === 'colour') {
      wrap.classList.add('color');
      input = el('input');
      input.type = 'color';
      input.value = val;
    } else if (p.type === 'bool') {
      wrap.classList.add('bool');
      input = el('input');
      input.type = 'checkbox';
      input.checked = !!val;
    } else {
      input = el('input');
      input.type = 'range';
      input.min = p.min;
      input.max = p.max;
      input.step = p.max - p.min > 8 ? 1 : 0.01;
      input.value = val;
    }
    input.id = 'gp-' + key;
    input.oninput = () => {
      const v = p.type === 'colour' ? input.value : p.type === 'bool' ? input.checked : Number(input.value);
      grade.setParam(layer.id, key, v);
      out.textContent = p.type === 'bool' ? (v ? 'ON' : 'OFF') : (typeof v === 'number' ? (Math.abs(v) < 1 && p.max <= 1 ? v.toFixed(2) : Math.round(v)) : v);
      state.grade = grade.toJSON();
      markDirty();
      renderStack();
    };
    wrap.appendChild(input);
    return wrap;
  }

  const MASKS = [
    ['none', 'Everything'], ['radial', 'Radial'], ['linear', 'Linear'],
    ['luminance', 'Luminance'], ['range', 'Colour range'], ['brush', 'Brush'],
    ['sky', 'Sky (heuristic)'], ['background', 'Background'], ['depth', 'Depth (heuristic)'],
  ];

  function renderInspector(host) {
    host.innerHTML = '';
    const layer = grade.layer(state.gradeSelected);
    if (!layer) {
      host.appendChild(el('div', 'note', 'Select a grade layer.'));
      return;
    }
    if (layer.spec.oneliner) host.appendChild(el('p', 'meta', esc(layer.spec.oneliner)));

    if ((layer.spec.styles || []).length) {
      const st = el('div', 'gstyles');
      st.appendChild(el('span', 'glab', 'Styles'));
      for (const s of layer.spec.styles) {
        const b = el('button', 'gstyle', esc(s.name));
        b.type = 'button';
        b.onclick = () => {
          grade.applyStyle(layer.id, s.id);
          state.grade = grade.toJSON();
          markDirty(true);
          renderStack();
          onChange();
        };
        st.appendChild(b);
      }
      host.appendChild(st);
    }

    const blend = el('div', 'slider enum');
    blend.appendChild(el('label', 'l', 'Opacity'));
    const bo = el('output', null, Math.round(layer.opacity * 100) + '%');
    blend.appendChild(bo);
    const bi = el('input');
    bi.type = 'range'; bi.min = 0; bi.max = 1; bi.step = 0.01; bi.value = layer.opacity;
    bi.oninput = () => {
      grade.setOpacity(layer.id, Number(bi.value));
      bo.textContent = Math.round(Number(bi.value) * 100) + '%';
      state.grade = grade.toJSON(); markDirty(); renderStack();
    };
    blend.appendChild(bi);
    host.appendChild(blend);

    const bm = el('div', 'slider enum');
    bm.appendChild(el('label', 'l', 'Blend'));
    const bs = el('select');
    for (const m of ['normal', 'multiply', 'screen', 'overlay', 'soft-light', 'hard-light', 'darken', 'lighten', 'colour', 'luminosity']) {
      const o = el('option', null, m); o.value = m;
      if (layer.blend === m) o.selected = true;
      bs.appendChild(o);
    }
    bs.onchange = () => { grade.setBlend(layer.id, bs.value); state.grade = grade.toJSON(); markDirty(); };
    bm.appendChild(bs);
    host.appendChild(bm);

    const applyTo = el('div', 'slider enum');
    applyTo.appendChild(el('label', 'l', 'Apply to'));
    const as = el('select');
    for (const [v, label] of MASKS) {
      const o = el('option', null, label); o.value = v;
      if (layer.mask.type === v) o.selected = true;
      as.appendChild(o);
    }
    as.onchange = () => {
      grade.setMask(layer.id, { type: as.value });
      state.grade = grade.toJSON();
      markDirty(true);
      renderStack();
      onChange();
    };
    applyTo.appendChild(as);
    host.appendChild(applyTo);

    const mp = layer.mask;
    if (mp.type !== 'none') {
      const mk = el('div', 'gmaskbox');
      const num = (label, key, min, max, step) => {
        const w = el('div', 'slider');
        w.appendChild(el('label', 'l', label));
        const o = el('output', null, (+mp[key]).toFixed(2));
        w.appendChild(o);
        const i = el('input');
        i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = mp[key];
        i.dataset.mkey = key;
        i.oninput = () => { grade.setMask(layer.id, { [key]: Number(i.value) }); o.textContent = Number(i.value).toFixed(2); state.grade = grade.toJSON(); markDirty(); syncHandles(); };
        w.appendChild(i);
        return w;
      };
      if (mp.type === 'radial') {
        mk.appendChild(num('Centre X', 'cx', 0, 1, 0.01));
        mk.appendChild(num('Centre Y', 'cy', 0, 1, 0.01));
        mk.appendChild(num('Radius X', 'rx', 0.02, 1, 0.01));
        mk.appendChild(num('Radius Y', 'ry', 0.02, 1, 0.01));
        mk.appendChild(num('Angle', 'angle', -180, 180, 1));
        mk.appendChild(num('Feather', 'feather', 0, 1, 0.01));
      } else if (mp.type === 'linear') {
        mk.appendChild(num('From X', 'p0x', 0, 1, 0.01));
        mk.appendChild(num('From Y', 'p0y', 0, 1, 0.01));
        mk.appendChild(num('To X', 'p1x', 0, 1, 0.01));
        mk.appendChild(num('To Y', 'p1y', 0, 1, 0.01));
        mk.appendChild(num('Feather', 'feather', 0, 1, 0.01));
      } else if (mp.type === 'luminance') {
        mk.appendChild(num('From', 'lo', 0, 1, 0.01));
        mk.appendChild(num('To', 'hi', 0, 1, 0.01));
      } else if (mp.type === 'range') {
        const col = el('div', 'slider color');
        col.appendChild(el('label', 'l', 'Target colour'));
        const ci = el('input');
        ci.type = 'color'; ci.value = mp.colour;
        ci.oninput = () => { grade.setMask(layer.id, { colour: ci.value }); state.grade = grade.toJSON(); markDirty(); };
        col.appendChild(ci);
        mk.appendChild(col);
        mk.appendChild(num('Tolerance', 'tolerance', 0.02, 1, 0.01));
      } else if (mp.type === 'sky') {
        mk.appendChild(el('div', 'note', grade.maps.sky ? 'Segmentation map from this pack.' : 'Heuristic: high, blue and bright. No map in this pack.'));
        mk.appendChild(num('Horizon', 'lo', 0, 0.9, 0.01));
        mk.appendChild(num('Colour affinity', 'hi', 0, 1, 0.01));
      } else if (mp.type === 'background') {
        mk.appendChild(el('div', 'note', grade.maps.subject ? 'Subject map from this pack, inverted.' : 'Heuristic: everything outside a soft centre ellipse. No map in this pack.'));
        mk.appendChild(num('Centre X', 'cx', 0, 1, 0.01));
        mk.appendChild(num('Centre Y', 'cy', 0, 1, 0.01));
        mk.appendChild(num('Radius X', 'rx', 0.05, 1, 0.01));
        mk.appendChild(num('Radius Y', 'ry', 0.05, 1, 0.01));
        mk.appendChild(num('Feather', 'feather', 0.01, 1, 0.01));
      } else if (mp.type === 'depth') {
        mk.appendChild(el('div', 'note', grade.maps.depth ? 'Depth map from this pack.' : 'Heuristic: lower frame and fine detail read as near. No map in this pack.'));
        mk.appendChild(num('Far', 'lo', 0, 0.95, 0.01));
        mk.appendChild(num('Near', 'hi', 0.05, 1, 0.01));
      } else if (mp.type === 'brush') {
        mk.appendChild(el('div', 'note', 'Drag on the stage to paint the mask. Shift-drag erases.'));
        const cb = el('button', 'mini', 'Clear mask');
        cb.type = 'button';
        cb.onclick = () => { grade.clearPaint(layer.id); state.grade = grade.toJSON(); markDirty(); };
        mk.appendChild(cb);
      }
      const inv = el('label', 'chk');
      const ib = el('input');
      ib.type = 'checkbox'; ib.checked = !!mp.invert;
      ib.onchange = () => { grade.setMask(layer.id, { invert: ib.checked }); state.grade = grade.toJSON(); markDirty(); };
      inv.appendChild(ib);
      inv.appendChild(document.createTextNode(' Invert'));
      mk.appendChild(inv);
      host.appendChild(mk);
    }

    const body = el('div', 'gparams');
    for (const key of Object.keys(layer.spec.params)) body.appendChild(row(layer.spec.params[key].label || key, key, layer));
    host.appendChild(body);
  }

  // ------------------------------------------------------------------- compare
  function setCompare(mode) {
    grade.compare = mode;
    for (const b of document.querySelectorAll('#gradecompare button')) b.classList.toggle('on', b.dataset.cmp === mode);
    document.body.classList.toggle('comparing', mode !== 'off');
    syncHandles();
  }

  // ------------------------------------------------------------------- painting
  let painting = false;
  let erase = false;
  function uvFrom(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: 1 - (e.clientY - r.top) / r.height };
  }
  canvas.addEventListener('pointerdown', (e) => {
    const layer = grade.layer(state.gradeSelected);
    if (!layer || layer.mask.type !== 'brush' || e.button !== 0) return;
    painting = true;
    erase = e.shiftKey;
    canvas.setPointerCapture(e.pointerId);
    grade.paint(layer.id, uvFrom(e), 0.09, 0.8, erase);
    markDirty();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!painting) return;
    const layer = grade.layer(state.gradeSelected);
    if (!layer) return;
    const uv = uvFrom(e);
    grade.paint(layer.id, uv, 0.09, 0.45, erase);
    markDirty();
  });
  const stop = () => { painting = false; };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointerleave', stop);

  // ------------------------------------------------------------- mask handles
  // Without this a masked layer is set blind from sliders. The overlay draws the
  // actual ring or line on the stage; each handle is a pointer target and a
  // focusable control (arrows nudge, Shift is coarse). UV y is up, SVG y is down.
  const host = canvas.parentElement;
  const overlay = document.createElement('div');
  overlay.className = 'gmaskhandle';
  overlay.innerHTML = '<svg aria-hidden="true"></svg>';
  overlay.hidden = true;
  host.appendChild(overlay);
  const svg = overlay.querySelector('svg');
  const NS = 'http://www.w3.org/2000/svg';
  const mkSvg = (tag) => { const n = document.createElementNS(NS, tag); svg.appendChild(n); return n; };
  const ring = mkSvg('ellipse'); ring.setAttribute('class', 'gm-ring');
  const ringF = mkSvg('ellipse'); ringF.setAttribute('class', 'gm-ring');
  const axisX = mkSvg('line'); axisX.setAttribute('class', 'gm-axis');
  const axisY = mkSvg('line'); axisY.setAttribute('class', 'gm-axis');
  const line = mkSvg('line'); line.setAttribute('class', 'gm-axis');
  const mkBtn = (cls, label) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.setAttribute('aria-label', label); b.title = label; b.hidden = true;
    overlay.appendChild(b);
    return b;
  };
  const hCentre = mkBtn('gm-dot', 'Move mask centre');
  const hX = mkBtn('gm-edge', 'Mask width');
  const hY = mkBtn('gm-edge y', 'Mask height');
  const hF = mkBtn('gm-edge f', 'Mask feather');
  const hRot = mkBtn('gm-rot', 'Rotate mask');
  const h0 = mkBtn('gm-end', 'First mask point');
  const h1 = mkBtn('gm-end', 'Second mask point');
  const HANDLES = [hCentre, hX, hY, hF, hRot, h0, h1];

  const pc = (v) => (v * 100).toFixed(2) + '%';
  const svgY = (y) => 1 - y;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const place = (b, x, y) => { b.style.left = pc(x); b.style.top = pc(svgY(y)); };
  let maskDrag = null;

  function syncHandles() {
    const l = grade.layer(state.gradeSelected);
    const t = l && l.mask.type;
    const ell = t === 'radial' || t === 'background';
    const lin = t === 'linear';
    const on = !!(ell || lin) && !document.body.classList.contains('comparing');
    overlay.hidden = !on;
    for (const b of HANDLES) b.hidden = true;
    for (const n of [ring, ringF, axisX, axisY, line]) n.style.display = 'none';
    if (!on) return;
    const m = l.mask;
    if (ell) {
      const a = m.angle || 0;
      const rot = 'rotate(' + (-a).toFixed(2) + ' ' + pc(m.cx) + ' ' + pc(svgY(m.cy)) + ')';
      ring.setAttribute('cx', pc(m.cx)); ring.setAttribute('cy', pc(svgY(m.cy)));
      ring.setAttribute('rx', pc(m.rx)); ring.setAttribute('ry', pc(m.ry));
      ring.setAttribute('transform', rot); ring.style.display = '';
      ringF.setAttribute('cx', pc(m.cx)); ringF.setAttribute('cy', pc(svgY(m.cy)));
      ringF.setAttribute('rx', pc(Math.min(1, m.rx + m.feather))); ringF.setAttribute('ry', pc(Math.min(1, m.ry + m.feather)));
      ringF.setAttribute('transform', rot); ringF.style.display = '';
      const co = Math.cos((a * Math.PI) / 180), si = Math.sin((a * Math.PI) / 180);
      axisX.setAttribute('x1', pc(m.cx - m.rx * co)); axisX.setAttribute('y1', pc(svgY(m.cy - m.rx * si)));
      axisX.setAttribute('x2', pc(m.cx + m.rx * co)); axisX.setAttribute('y2', pc(svgY(m.cy + m.rx * si)));
      axisX.style.display = '';
      axisY.setAttribute('x1', pc(m.cx + m.ry * si)); axisY.setAttribute('y1', pc(svgY(m.cy - m.ry * co)));
      axisY.setAttribute('x2', pc(m.cx - m.ry * si)); axisY.setAttribute('y2', pc(svgY(m.cy + m.ry * co)));
      axisY.style.display = '';
      place(hCentre, m.cx, m.cy);
      place(hX, m.cx + m.rx * co, m.cy + m.rx * si);
      place(hY, m.cx - m.ry * si, m.cy + m.ry * co);
      place(hF, m.cx - (m.ry + m.feather) * si, m.cy + (m.ry + m.feather) * co);
      place(hRot, m.cx - (m.ry + m.feather + 0.06) * si, m.cy + (m.ry + m.feather + 0.06) * co);
      hCentre.hidden = hX.hidden = hY.hidden = hF.hidden = hRot.hidden = false;
    } else {
      line.setAttribute('x1', pc(m.p0.x)); line.setAttribute('y1', pc(svgY(m.p0.y)));
      line.setAttribute('x2', pc(m.p1.x)); line.setAttribute('y2', pc(svgY(m.p1.y)));
      line.style.display = '';
      place(h0, m.p0.x, m.p0.y); place(h1, m.p1.x, m.p1.y);
      h0.hidden = h1.hidden = false;
    }
  }

  // Keep the slider in step while a handle moves, without rebuilding the panel
  // (a rebuild mid-drag would drop pointer capture).
  function nudgeInput(key, value) {
    const put = (k, v) => {
      const i = document.querySelector('.insp input[data-mkey="' + k + '"]');
      if (!i) return;
      i.value = v;
      const o = i.parentElement.querySelector('output');
      if (o) o.textContent = Number(v).toFixed(2);
    };
    if (key === 'p0' || key === 'p1') { put(key + 'x', value.x); put(key + 'y', value.y); return; }
    put(key, value);
  }

  function setMask(key, value, layer) {
    grade.setMask(layer.id, { [key]: value });
    state.grade = grade.toJSON();
    markDirty();
    syncHandles();
    nudgeInput(key, value);
  }

  function dragHandle(btn, kind) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const l = grade.layer(state.gradeSelected);
      if (!l) return;
      btn.setPointerCapture(e.pointerId);
      maskDrag = { kind, id: l.id };
    });
    btn.addEventListener('pointermove', (e) => {
      if (!maskDrag || maskDrag.kind !== kind) return;
      const l = grade.layer(maskDrag.id);
      if (!l) return;
      const p = uvFrom(e);
      const m = l.mask;
      if (kind === 'centre') { setMask('cx', clamp(p.x, 0, 1), l); setMask('cy', clamp(p.y, 0, 1), l); }
      else if (kind === 'p0') setMask('p0', { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) }, l);
      else if (kind === 'p1') setMask('p1', { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) }, l);
      else if (kind === 'rot') {
        const a = Math.atan2(p.y - m.cy, p.x - m.cx) * 180 / Math.PI;
        setMask('angle', Math.round(a), l);
      } else {
        const a = (m.angle || 0) * Math.PI / 180;
        const co = Math.cos(a), si = Math.sin(a);
        const dx = p.x - m.cx, dy = p.y - m.cy;
        if (kind === 'x') setMask('rx', clamp(Math.abs(dx * co + dy * si), 0.02, 1), l);
        if (kind === 'y') setMask('ry', clamp(Math.abs(-dx * si + dy * co), 0.02, 1), l);
        if (kind === 'f') setMask('feather', clamp(Math.abs(-dx * si + dy * co) - m.ry, 0, 1), l);
      }
    });
    const end = () => { if (maskDrag && maskDrag.kind === kind) { maskDrag = null; onChange(); } };
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
  }

  // Arrows nudge; Tab reaches every handle even while it is under the pointer.
  function keyHandle(btn, kind) {
    btn.addEventListener('keydown', (e) => {
      const l = grade.layer(state.gradeSelected);
      if (!l) return;
      const step = e.shiftKey ? 0.05 : 0.005;
      const m = l.mask;
      let used = true;
      if (kind === 'p0' || kind === 'p1') {
        const p = kind === 'p0' ? { ...m.p0 } : { ...m.p1 };
        if (e.key === 'ArrowLeft') p.x = clamp(p.x - step, 0, 1);
        else if (e.key === 'ArrowRight') p.x = clamp(p.x + step, 0, 1);
        else if (e.key === 'ArrowUp') p.y = clamp(p.y + step, 0, 1);
        else if (e.key === 'ArrowDown') p.y = clamp(p.y - step, 0, 1);
        else used = false;
        if (used) setMask(kind, p, l);
      } else if (kind === 'centre') {
        if (e.key === 'ArrowLeft') setMask('cx', clamp(m.cx - step, 0, 1), l);
        else if (e.key === 'ArrowRight') setMask('cx', clamp(m.cx + step, 0, 1), l);
        else if (e.key === 'ArrowUp') setMask('cy', clamp(m.cy + step, 0, 1), l);
        else if (e.key === 'ArrowDown') setMask('cy', clamp(m.cy - step, 0, 1), l);
        else used = false;
      } else if (kind === 'rot') {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setMask('angle', clamp((m.angle || 0) - (e.shiftKey ? 15 : 2), -180, 180), l);
        else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setMask('angle', clamp((m.angle || 0) + (e.shiftKey ? 15 : 2), -180, 180), l);
        else used = false;
      } else {
        const key = kind === 'x' ? 'rx' : kind === 'y' ? 'ry' : 'feather';
        const min = kind === 'f' ? 0 : 0.02;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setMask(key, clamp(m[key] - step, min, 1), l);
        else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setMask(key, clamp(m[key] + step, min, 1), l);
        else used = false;
      }
      if (used) { e.preventDefault(); e.stopPropagation(); }
    });
  }

  dragHandle(hCentre, 'centre'); keyHandle(hCentre, 'centre');
  dragHandle(hX, 'x'); keyHandle(hX, 'x');
  dragHandle(hY, 'y'); keyHandle(hY, 'y');
  dragHandle(hF, 'f'); keyHandle(hF, 'f');
  dragHandle(hRot, 'rot'); keyHandle(hRot, 'rot');
  dragHandle(h0, 'p0'); keyHandle(h0, 'p0');
  dragHandle(h1, 'p1'); keyHandle(h1, 'p1');
  window.addEventListener('resize', syncHandles);


  // ------------------------------------------------------------------- wiring
  rail.tabs.onclick = (e) => {
    const b = e.target.closest('button[data-tab]');
    if (b) setTab(b.dataset.tab);
  };
  rail.search.oninput = () => { query = rail.search.value.toLowerCase().trim(); renderLibrary(); };
  rail.favOnly.onclick = () => {
    favOnly = !favOnly;
    rail.favOnly.classList.toggle('on', favOnly);
    rail.favOnly.setAttribute('aria-pressed', String(favOnly));
    renderLibrary();
  };
  rail.pickerBtn.onclick = () => {
    rail.picker.hidden = !rail.picker.hidden;
    if (!rail.picker.hidden) renderPicker();
  };
  rail.save.onclick = () => {
    if (!grade.layers.length) return toast('Nothing to save — add a filter first');
    const name = (window.prompt('Name this look') || '').trim().slice(0, 48);
    if (!name) return;
    const list = myLooks();
    list.unshift({
      id: 'mine-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 999),
      name,
      category: 'My looks',
      mine: true,
      stack: sanitiseStack(grade.toJSON().layers),
    });
    setMyLooks(list.slice(0, 60));
    cat = 'My looks';
    renderLibrary();
    toast('Saved “' + name + '” to My looks');
  };
  rail.exportBtn.onclick = () => {
    const list = myLooks();
    if (!list.length) return toast('No saved looks yet');
    const blob = new Blob([JSON.stringify({ schema: 1, looks: list }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'immersion-looks.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(list.length + ' look' + (list.length === 1 ? '' : 's') + ' exported');
  };
  rail.importBtn.onclick = () => rail.importFile.click();
  rail.importFile.onchange = async () => {
    const f = rail.importFile.files && rail.importFile.files[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const incoming = (Array.isArray(j) ? j : j.looks) || [];
      const clean = [];
      for (const l of incoming.slice(0, 100)) {
        const stack = sanitiseStack(l.stack || l.layers);
        if (!stack.length) continue;
        clean.push({ id: 'mine-' + Date.now().toString(36) + '-' + clean.length, name: String(l.name || 'Imported').slice(0, 48), category: 'My looks', mine: true, stack });
      }
      if (!clean.length) return toast('No usable looks in that file');
      setMyLooks(clean.concat(myLooks()).slice(0, 60));
      renderLibrary();
      toast(clean.length + ' look' + (clean.length === 1 ? '' : 's') + ' imported');
    } catch (e) {
      toast('Import failed: ' + String(e.message || e).slice(0, 60));
    } finally {
      rail.importFile.value = '';
    }
  };
  rail.rec.onchange = () => {
    if (!rail.rec.value) return;
    const id = grade.add(rail.rec.value, {});
    state.gradeSelected = id;
    state.grade = grade.toJSON();
    grade.enabled = true;
    markDirty(true);
    renderStack();
    onChange();
  };
  rail.clear.onclick = () => {
    grade.layers.slice().forEach((l) => grade.remove(l.id));
    state.gradeSelected = null;
    state.grade = grade.toJSON();
    markDirty(true);
    renderStack();
    onChange();
  };
  const cmp = document.getElementById('gradecompare');
  if (cmp) {
    cmp.onclick = (e) => {
      const b = e.target.closest('button[data-cmp]');
      if (b) setCompare(grade.compare === b.dataset.cmp ? 'off' : b.dataset.cmp);
    };
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'g' && !/input|textarea|select/i.test(e.target.tagName)) setCompare(grade.compare === 'split' ? 'off' : 'split');
  });

  let dirtyTimer = 0;
  const persist = save || (() => {});
  function markDirty(now) {
    // Every grade edit is a scene edit: persist it (scheduleSave debounces).
    state.grade = grade.toJSON();
    persist();
    if (now) onChange();
    else {
      clearTimeout(dirtyTimer);
      dirtyTimer = setTimeout(onChange, 250);
    }
  }

  // Public: called by the studio when a scene is loaded or cleared.
  async function sync(sceneGrade) {
    grade.layers.slice().forEach((l) => grade.remove(l.id));
    const pending = [];
    for (const l of (sceneGrade && sceneGrade.layers) || []) {
      const id = grade.add(l.op, l.params, l);
      if (l.paint && l.mask && l.mask.type === 'brush') pending.push(grade.restorePaint(id, l.paint));
    }
    await Promise.all(pending);
    grade.enabled = !sceneGrade || sceneGrade.enabled !== false;
    state.gradeSelected = null;
    renderStack();
    renderLibrary();
  }

  // The library scrolls inside the rail; new rows need their thumbs too.
  document.querySelector('.rail')?.addEventListener('scroll', scheduleSweep, { passive: true });
  window.addEventListener('resize', scheduleSweep);
  // Scroll events are unreliable when the rail is piloted programmatically;
  // the sweep is cheap and exits immediately once the visible rows are done.
  setInterval(scheduleSweep, 400);

  loadLibrary();
  renderStack();
  setTab('looks');
  setCompare('off');

  return { sync, renderStack, renderInspector, renderLibrary, setTab, setCompare, thumb, sweepThumbs, get library() { return library; } };
}
