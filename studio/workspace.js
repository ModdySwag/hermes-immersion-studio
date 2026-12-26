// Hermes Immersion Studio — workspace shell and command palette
// Composes the new studio surfaces without changing the Compose canvas contract.

import { Discover } from './discover.js';
import { Review } from './review.js';
import { ShaderLab } from './shader-lab.js';
import { FluidLab } from '../kit/src/lab/fluid-lab.js';

const VIEWS = [
  { id: 'compose', label: 'Compose', hint: 'Build on the live canvas' },
  { id: 'discover', label: 'Discover', hint: 'Inspiration Atlas: patterns from your tabs' },
  { id: 'shader', label: 'Shader Lab', hint: 'Write and run a fragment shader' },
  { id: 'fluid', label: 'Fluid Lab', hint: 'Interactive ink playground' },
  { id: 'review', label: 'Review', hint: 'Preflight and Agent Bridge' },
];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function initWorkspace(ctx) {
  const base = (ctx.apiBase || 'http://127.0.0.1:8898').replace(/\/$/, '');
  const j = async (url) => { try { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); return await r.json(); } catch { return null; } };
  const [atlas, shaders, fluid] = await Promise.all([
    j('../plugin/registry/inspirations.json'),
    j('../plugin/registry/shaders.json'),
    j('../plugin/registry/fluid-presets.json'),
  ]);
  if (!atlas || !shaders || !fluid) ctx.toast('Studio libraries are incomplete — check plugin/registry');

  const root = document.createElement('div');
  root.id = 'ws-root'; root.className = 'ws-root'; root.hidden = true;
  root.innerHTML = VIEWS.filter((v) => v.id !== 'compose').map((v) => `<section class="ws-screen" id="ws-${v.id}" data-view="${v.id}" hidden aria-label="${esc(v.label)}"></section>`).join('');
  document.body.appendChild(root);

  const cmdk = document.createElement('div');
  cmdk.id = 'cmdk'; cmdk.className = 'cmdk'; cmdk.hidden = true;
  cmdk.innerHTML = `
    <div class="cmdk-card" role="dialog" aria-modal="true" aria-labelledby="cmdk-title">
      <div class="cmdk-head"><span id="cmdk-title">COMMAND PALETTE</span><kbd>Esc</kbd></div>
      <input id="cmdk-input" class="cmdk-input" type="text" role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-autocomplete="list" placeholder="Jump to a workspace, effect, look, shader or action…" autocomplete="off" spellcheck="false">
      <ul id="cmdk-list" class="cmdk-list" role="listbox" aria-label="Commands"></ul>
      <div class="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>Enter</kbd> run</span><span><kbd>Ctrl</kbd>+<kbd>K</kbd> open anywhere</span></div>
    </div>`;
  document.body.appendChild(cmdk);
  const ci = cmdk.querySelector('#cmdk-input'), cl = cmdk.querySelector('#cmdk-list');

  const nav = document.createElement('nav');
  nav.className = 'wsnav'; nav.setAttribute('aria-label', 'Studio workspaces');
  nav.innerHTML = VIEWS.map((v) => `<button type="button" data-view="${v.id}" title="${esc(v.hint)}"><span>${v.label}</span></button>`).join('');
  const mast = document.querySelector('.mast'); const acts = mast?.querySelector('.acts'); if (mast) mast.insertBefore(nav, acts || null);

  let view = 'compose'; let lastView = 'discover'; let paletteOpen = false; let commands = [], hits = [], active = 0, previousFocus = null;
  const hiddenForA11y = ['palette', 'stagehost', 'inspector', 'drawers'].map((id) => document.getElementById(id)).filter(Boolean);

  const apiCtx = {
    ...ctx, openWorkspace: (id) => setView(id), shaderLab: null, fluidLab: null,
    getGrade: () => (typeof ctx.getGrade === 'function' ? ctx.getGrade() : []),
    getMcpInfo: async () => {
      if (ctx.staticMode) return null;
      const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 1800);
      try { const r = await fetch(base + '/mcp-info', { signal: ac.signal }); if (!r.ok) return null; return await r.json(); } catch { return null; } finally { clearTimeout(tm); }
    },
  };

  const discover = atlas ? new Discover(root.querySelector('#ws-discover'), apiCtx, atlas) : null;
  const shaderLab = new ShaderLab(root.querySelector('#ws-shader'), { registry: shaders || { shaders: [] }, toast: ctx.toast });
  const fluidLab = new FluidLab(root.querySelector('#ws-fluid'), { registry: fluid || { presets: [], palettes: [] }, toast: ctx.toast });
  const review = new Review(root.querySelector('#ws-review'), apiCtx);
  apiCtx.shaderLab = shaderLab; apiCtx.fluidLab = fluidLab;

  function setView(id) {
    if (!VIEWS.some((v) => v.id === id)) return;
    if (view === id) { if (id !== 'compose') { if (id === 'discover') discover?.refresh(); if (id === 'review') review.refresh(); } return; }
    const prev = view; view = id;
    // Compose's full renderer is costly; pause it while another workspace owns
    // the screen so two WebGL loops never compete for the same GPU.
    if (id === 'compose') ctx.engine?.setPaused?.(false);
    else if (prev === 'compose') ctx.engine?.setPaused?.(true);
    if (prev === 'shader') shaderLab.unmount();
    if (prev === 'fluid') fluidLab.unmount();
    const open = id !== 'compose'; if (open) lastView = id;
    root.hidden = !open; document.body.classList.toggle('ws-open', open);
    for (const s of root.querySelectorAll('.ws-screen')) s.hidden = s.dataset.view !== id;
    for (const b of nav.querySelectorAll('button[data-view]')) { const on = b.dataset.view === id; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    for (const el of hiddenForA11y) el.inert = open;
    if (id === 'discover') discover?.refresh();
    if (id === 'review') review.refresh();
    if (id === 'shader') shaderLab.mount();
    if (id === 'fluid') fluidLab.mount();
    if (id === 'compose' && ctx.syncChrome) ctx.syncChrome();
    if (open) window.scrollTo?.(0, 0);
  }
  nav.addEventListener('click', (e) => { const b = e.target.closest('button[data-view]'); if (b) setView(b.dataset.view); });

  // ---- command palette -----------------------------------------------------
  function makeCommands() {
    const list = [];
    for (const v of VIEWS) list.push({ group: 'Workspace', label: (v.id === 'compose' ? 'Go to Compose canvas' : 'Open ' + v.label), detail: v.hint, run: () => setView(v.id) });
    for (const l of (ctx.lookRegistry.looks || [])) list.push({ group: 'Look', label: 'Apply look · ' + l.name, detail: (l.effects || []).join(' + '), run: () => { setView('compose'); ctx.applyLook(l); } });
    for (const t of (ctx.tplRegistry.templates || [])) list.push({ group: 'Template', label: 'Start from · ' + t.name, detail: t.kind + ' · ' + (t.effects || []).join(' + '), run: () => { setView('compose'); ctx.applyTemplate(t); } });
    for (const e of ctx.effects) { const on = ctx.state.active.has(e.id); list.push({ group: 'Effect', label: (on ? 'Select layer · ' : 'Add layer · ') + e.name, detail: e.cost + ' cost · ' + (e.tags || []).join(', '), keywords: e.id, run: async () => { setView('compose'); if (!ctx.state.active.has(e.id)) { await ctx.addEffect(e.id); ctx.selectEffect(e.id); } else ctx.selectEffect(e.id); } }); }
    for (const s of (shaders?.shaders || [])) list.push({ group: 'Shader Lab', label: 'Open shader · ' + s.name, detail: (s.tags || []).join(' · '), run: () => { setView('shader'); shaderLab.openPreset(s.id); } });
    for (const p of (fluid?.presets || [])) list.push({ group: 'Fluid Lab', label: 'Open fluid preset · ' + p.name, detail: p.blurb, run: () => { setView('fluid'); fluidLab.applyPreset(p.id); } });
    list.push({ group: 'Action', label: 'Preview the frame', detail: 'Hide the chrome (P)', run: () => { setView('compose'); document.getElementById('previewmode')?.click(); } });
    list.push({ group: 'Action', label: 'Build project', detail: 'Write, bundle and remember studio-builds/<folder>', run: () => { setView('compose'); document.getElementById('build')?.click(); } });
    list.push({ group: 'Action', label: 'Copy MCP deploy_build call', detail: 'Hand this exact scene to an agent', run: () => { setView('compose'); document.getElementById('scene-mcp')?.click(); } });
    list.push({ group: 'Action', label: 'Save scene file', detail: 'Download the stack, page and grade as JSON', run: () => { setView('compose'); document.getElementById('scene-save')?.click(); } });
    list.push({ group: 'Action', label: 'Open Help', detail: 'Shortcuts, grade and build docs', run: () => { setView('compose'); const h=document.getElementById('helpdlg'); if (h && h.hidden) document.getElementById('help')?.click(); } });
    return list;
  }
  function filterCommands() {
    const q = ci.value.trim().toLowerCase(); const words = q.split(/\s+/).filter(Boolean);
    hits = commands.filter((c) => { const hay = (c.label + ' ' + c.detail + ' ' + c.group + ' ' + (c.keywords || '')).toLowerCase(); return words.every((w) => hay.includes(w)); });
    if (!q) hits = hits.slice(0, 45);
    active = 0; renderHits(q);
  }
  function renderHits(q) {
    cl.replaceChildren();
    if (!hits.length) { const li=document.createElement('li'); li.className='cmdk-empty'; li.textContent='No command matches “' + q + '”. Try an effect name, “shader”, “fluid” or “build”.'; cl.appendChild(li); ci.removeAttribute('aria-activedescendant'); return; }
    hits.forEach((c, i) => { const li=document.createElement('li'); li.id='cmdk-opt-'+i; li.setAttribute('role','option'); li.setAttribute('aria-selected', String(i===active)); li.className='cmdk-item'+(i===active?' on':''); li.innerHTML = `<span class="cmdk-g">${esc(c.group)}</span><span class="cmdk-t"><b>${esc(c.label)}</b><small>${esc(c.detail)}</small></span>`; li.onclick = () => runCommand(c); cl.appendChild(li); });
    markActive();
  }
  function markActive() { const items = [...cl.querySelectorAll('.cmdk-item')]; items.forEach((el, i) => { el.classList.toggle('on', i === active); el.setAttribute('aria-selected', String(i === active)); }); const on = items[active]; if (on) { ci.setAttribute('aria-activedescendant', on.id); on.scrollIntoView({ block: 'nearest' }); } }
  async function runCommand(c) { if (!c) return; closePalette(); try { await c.run(); } catch (e) { ctx.toast('Command failed: ' + String(e.message || e).slice(0, 90)); } }
  function openPalette() {
    if (paletteOpen) return; paletteOpen = true; previousFocus = document.activeElement; commands = makeCommands(); ci.value = ''; cmdk.hidden = false; document.body.classList.add('cmdk-open');
    document.querySelector('.shell')?.setAttribute('inert', ''); if (!root.hidden) root.inert = true;
    filterCommands(); ci.focus();
  }
  function closePalette() {
    if (!paletteOpen) return; paletteOpen = false; cmdk.hidden = true; document.body.classList.remove('cmdk-open');
    document.querySelector('.shell')?.removeAttribute('inert'); root.inert = false;
    if (previousFocus && previousFocus.isConnected && previousFocus.focus) { try { previousFocus.focus({ preventScroll: true }); } catch {} }
  }
  ci.addEventListener('input', filterCommands);
  ci.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); active = Math.min(hits.length - 1, active + 1); markActive(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); active = Math.max(0, active - 1); markActive(); }
    else if (ev.key === 'Enter') { ev.preventDefault(); runCommand(hits[active]); }
    else if (ev.key === 'Escape') { ev.preventDefault(); closePalette(); }
    else if (ev.key === 'Tab') { ev.preventDefault(); }
  });
  cmdk.addEventListener('pointerdown', (e) => { if (e.target === cmdk) closePalette(); });
  addEventListener('keydown', (ev) => {
    const mod = ev.ctrlKey || ev.metaKey;
    if (mod && ev.key.toLowerCase() === 'k') { ev.preventDefault(); ev.stopImmediatePropagation(); if (paletteOpen) closePalette(); else openPalette(); return; }
    if (paletteOpen) { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); closePalette(); } return; }
    if (view !== 'compose') {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); setView('compose'); return; }
      if (ev.key === 'p' || ev.key === 'P') {
        if (ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
        ev.preventDefault(); ev.stopImmediatePropagation();
        if (view === 'shader') shaderLab.setPlaying(!shaderLab.playing);
        else if (view === 'fluid') fluidLab.setPaused(!fluidLab.paused);
      }
    }
  }, true);

  window.__studioWorkspace = { get view() { return view; }, setView, openPalette, closePalette, discover, shaderLab, fluidLab, review, get commands() { return commands; } };
  return window.__studioWorkspace;
}
