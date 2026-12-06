// Grade panel — the ON1-derived look library, stack and mask controls.
//
// The library is a translated corpus (plugin/registry/grade-looks.json): every
// look is a real stack, so applying one is applying several ops at once. The
// stack is the product surface: reorder, bypass, mask, blend and tune.
import { OPS } from '../kit/src/grade/ops/index.js';

const FAV_KEY = 'immersive-grade-favourites-v1';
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

export function mountGrade({ engine, grade, state, canvas, toast, onChange }) {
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
          renderLibrary();
        }
      })
      .catch((e) => console.error('grade library', e));
  }

  function categories() {
    const seen = new Map();
    for (const l of library.looks) seen.set(l.category, (seen.get(l.category) || 0) + 1);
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
    renderCats();
    rail.looks.innerHTML = '';
    const list = library.looks.filter(lookMatches).slice(0, 240);
    if (!list.length) {
      rail.looks.appendChild(el('div', 'note', library.looks.length ? 'No look matches that filter.' : 'Look library loading…'));
      return;
    }
    const favs = favourites();
    for (const l of list) {
      const card = el('div', 'glook');
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.title = l.stack.map((s) => OPS[s.op]?.name || s.op).join(' → ');
      const head = el('div', 'glh');
      head.appendChild(el('b', null, esc(l.name)));
      const star = el('button', 'gstar' + (favs.has(l.id) ? ' on' : ''), favs.has(l.id) ? '★' : '☆');
      star.type = 'button';
      star.title = 'Favourite';
      star.onclick = (e) => {
        e.stopPropagation();
        const f = favourites();
        f.has(l.id) ? f.delete(l.id) : f.add(l.id);
        setFavourites(f);
        renderLibrary();
      };
      head.appendChild(star);
      card.appendChild(head);
      card.appendChild(el('span', 'glc', esc(l.category)));
      const chain = el('span', 'gchain');
      for (const s of l.stack.slice(0, 6)) chain.appendChild(el('i', null, (OPS[s.op]?.name || s.op).slice(0, 1)));
      card.appendChild(chain);
      const apply = (append) => {
        if (!append) grade.layers.slice().forEach((x) => grade.remove(x.id));
        for (const s of l.stack) {
          const id = grade.add(s.op, s.params);
          if (l.opacity != null) grade.setOpacity(id, l.opacity);
        }
        state.grade = grade.toJSON();
        state.gradeSelected = grade.layers[grade.layers.length - 1]?.id || null;
        grade.enabled = true;
        markDirty(true);
        renderStack();
        onChange();
        toast((append ? 'Appended' : 'Applied') + ' “' + l.name + '” · ' + l.stack.length + (l.stack.length === 1 ? ' layer' : ' layers'));
      };
      card.onclick = (e) => apply(e.shiftKey);
      card.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apply(e.shiftKey); } };
      rail.looks.appendChild(card);
    }
    if (library.looks.length) rail.looks.appendChild(el('div', 'note', `${list.length} of ${library.looks.length} looks · shift-click appends`));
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

  // -------------------------------------------------------------------- stack
  function renderStack() {
    if (!rail.stack) return;
    rail.stack.innerHTML = '';
    const rows = grade.layers;
    rail.count.textContent = rows.length + (rows.length === 1 ? ' layer' : ' layers');
    if (!rows.length) {
      rail.stack.appendChild(el('div', 'note', 'No grade layers. Add a filter, or apply a look from the library.'));
      return;
    }
    rows.slice().reverse().forEach((l, revI) => {
      const i = rows.length - 1 - revI;
      const row = el('div', 'grow' + (state.gradeSelected === l.id ? ' on' : '') + (l.enabled === false ? ' off' : ''));
      row.draggable = true;
      row.dataset.id = l.id;

      const eye = el('button', 'geye', l.enabled === false ? '◌' : '●');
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
      name.onclick = () => { state.gradeSelected = l.id; state.selected = null; renderStack(); onChange(); };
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

      row.onclick = () => { state.gradeSelected = l.id; state.selected = null; renderStack(); onChange(); };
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
        i.oninput = () => { grade.setMask(layer.id, { [key]: Number(i.value) }); o.textContent = Number(i.value).toFixed(2); state.grade = grade.toJSON(); markDirty(); };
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
        mk.appendChild(num('From Y', 'p0y', 0, 1, 0.01));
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
  function markDirty(now) {
    if (now) onChange();
    else {
      clearTimeout(dirtyTimer);
      dirtyTimer = setTimeout(onChange, 250);
    }
  }

  // Public: called by the studio when a scene is loaded or cleared.
  function sync(sceneGrade) {
    grade.layers.slice().forEach((l) => grade.remove(l.id));
    for (const l of (sceneGrade && sceneGrade.layers) || []) {
      const id = grade.add(l.op, l.params, l);
      if (l.mask && l.mask.type === 'brush') {
        // Re-paint from the serialised strokes is not stored; a brush mask
        // degrades to its saved fallback (full frame) rather than 0%.
        grade.setMask(id, { type: 'radial' });
      }
    }
    grade.enabled = !sceneGrade || sceneGrade.enabled !== false;
    state.gradeSelected = null;
    renderStack();
    renderLibrary();
  }

  loadLibrary();
  renderStack();
  setTab('looks');
  setCompare('off');

  return { sync, renderStack, renderInspector, renderLibrary, setTab, setCompare, get library() { return library; } };
}
