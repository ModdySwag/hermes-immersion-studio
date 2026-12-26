// Hermes Immersion Studio — Discover / Inspiration Atlas
// A local, source-linked index of patterns distilled from the owner's open
// WebGL inspiration tabs. It ships with the studio: no network fetch at runtime.

const FAV_KEY = 'immersion.atlas.favorites.v1';
const STATUS = {
  studio: { label: 'In studio', cls: 'studio', order: 0 },
  next: { label: 'Roadmap', cls: 'next', order: 1 },
  reference: { label: 'Reference', cls: 'ref', order: 2 },
};
const KIND = {
  'live-observed': 'Live site observed',
  'gallery-reported': 'Gallery editorial',
  'gallery-observed': 'Gallery listing observed',
  'fluid-source': 'Upstream source + live GUI observed',
  'tab-open': 'Open tab in Brave',
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Discover {
  constructor(root, ctx, registry) {
    this.root = root; this.ctx = ctx; this.reg = registry || { patterns: [], sources: [] };
    this.patterns = this.reg.patterns || [];
    this.selected = this.patterns.find((p) => p.status === 'studio')?.id || this.patterns[0]?.id || null;
    this.filter = { q: '', category: 'All', status: 'all', favs: false };
    this.favs = new Set();
    try { this.favs = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]')); } catch {}
    this.build();
    this.render();
  }

  build() {
    const statuses = [...new Set(this.patterns.map((p) => p.status))].sort((a,b) => (STATUS[a]?.order ?? 9) - (STATUS[b]?.order ?? 9));
    this.root.innerHTML = `
      <div class="disc">
        <header class="disc-head">
          <div class="disc-title">
            <span class="lab-kicker">DISCOVER</span>
            <h2>Inspiration Atlas</h2>
            <p>Patterns from the ten WebGL tabs you had open, plus the works those galleries linked to. Every card names where the idea came from and whether it is in this build.</p>
          </div>
          <div class="disc-stats" id="disc-stats"></div>
        </header>
        <div class="disc-tools">
          <label class="disc-search"><span class="sr-only">Search the atlas</span><input id="disc-q" type="search" placeholder="Search patterns, sites, or capabilities…" autocomplete="off"></label>
          <div class="disc-status" role="group" aria-label="Filter by delivery status">
            <button type="button" data-status="all" class="on">All</button>
            ${statuses.map((s) => `<button type="button" data-status="${esc(s)}">${esc(STATUS[s]?.label || s)}</button>`).join('')}
          </div>
          <button type="button" id="disc-favs" class="disc-favbtn" aria-pressed="false">★ Favourites <span id="disc-favcount"></span></button>
        </div>
        <div class="disc-cats" id="disc-cats" role="group" aria-label="Filter by category"></div>
        <div class="disc-body">
          <div class="disc-listwrap"><div class="disc-count" id="disc-count" role="status" aria-live="polite"></div><div class="disc-grid" id="disc-grid"></div></div>
          <aside class="disc-detail" id="disc-detail" aria-label="Selected pattern" tabindex="-1"></aside>
        </div>
      </div>`;
    const q = (id) => this.root.querySelector('#' + id);
    this.els = { q:q('disc-q'), status:this.root.querySelector('.disc-status'), favsBtn:q('disc-favs'), favCount:q('disc-favcount'), cats:q('disc-cats'), grid:q('disc-grid'), detail:q('disc-detail'), count:q('disc-count'), stats:q('disc-stats') };
    this.els.q.addEventListener('input', () => { this.filter.q = this.els.q.value.trim().toLowerCase(); this.renderGrid(); this.renderDetail(); });
    this.els.status.addEventListener('click', (ev) => { const b = ev.target.closest('button[data-status]'); if (!b) return; this.filter.status = b.dataset.status; this.render(); });
    this.els.favsBtn.addEventListener('click', () => { this.filter.favs = !this.filter.favs; this.render(); });
    const total = this.patterns.length, live = this.patterns.filter((p) => p.status === 'studio').length, src = new Set(this.patterns.flatMap((p) => (p.evidence || []).map((e) => e.url))).size;
    this.els.stats.innerHTML = `<b>${total}</b><span>patterns</span><b>${live}</b><span>in studio</span><b>${src}</b><span>source links</span>`;
    const cats = ['All', ...new Set(this.patterns.map((p) => p.category))];
    this.els.cats.replaceChildren(...cats.map((c) => { const b = document.createElement('button'); b.type='button'; b.className='disc-cat'; b.dataset.category=c; b.textContent = c === 'All' ? 'All patterns' : c + '  ' + this.patterns.filter((p) => p.category === c).length; b.onclick=()=>{this.filter.category=c;this.render();}; return b; }));
  }

  matches(p) {
    const f = this.filter;
    if (f.status !== 'all' && p.status !== f.status) return false;
    if (f.category !== 'All' && p.category !== f.category) return false;
    if (f.favs && !this.favs.has(p.id)) return false;
    if (!f.q) return true;
    const hay = [p.title, p.category, p.summary, p.why || '', p.next || '', ...(p.evidence || []).flatMap((e) => [e.label || '', e.detail || '']), ...(p.tags || [])].join(' ').toLowerCase();
    return f.q.split(/\s+/).every((w) => hay.includes(w));
  }

  toggleFav(id) { if (this.favs.has(id)) this.favs.delete(id); else this.favs.add(id); try { localStorage.setItem(FAV_KEY, JSON.stringify([...this.favs])); } catch {} this.render(); }

  render() {
    for (const b of this.root.querySelectorAll('.disc-status button')) { const on = b.dataset.status === this.filter.status; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    for (const b of this.root.querySelectorAll('.disc-cat')) { const on = b.dataset.category === this.filter.category; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    this.els.favsBtn.classList.toggle('on', this.filter.favs); this.els.favsBtn.setAttribute('aria-pressed', String(this.filter.favs));
    this.els.favCount.textContent = this.favs.size ? '(' + this.favs.size + ')' : '';
    this.renderGrid(); this.renderDetail();
  }

  renderGrid() {
    const list = this.patterns.filter((p) => this.matches(p)).sort((a,b) => (STATUS[a.status]?.order ?? 9) - (STATUS[b.status]?.order ?? 9));
    this.els.count.textContent = list.length + ' of ' + this.patterns.length + ' patterns' + (this.filter.q ? ' matching “' + this.filter.q + '”' : '');
    this.els.grid.replaceChildren();
    if (!list.length) {
      const d = document.createElement('div'); d.className = 'disc-empty';
      d.innerHTML = '<b>Nothing matches those filters.</b><span>Clear the search, pick All patterns, or turn Favourites off.</span>';
      const clear=document.createElement('button'); clear.type='button'; clear.className='lab-btn'; clear.textContent='Clear filters'; clear.onclick=()=>{this.filter={q:'',category:'All',status:'all',favs:false};this.els.q.value='';this.render();}; d.appendChild(clear);
      this.els.grid.appendChild(d); return;
    }
    for (const p of list) {
      const card = document.createElement('article'); card.className = 'pat' + (p.id === this.selected ? ' on' : '') + (this.favs.has(p.id) ? ' fav' : ''); card.dataset.id = p.id;
      const st = STATUS[p.status] || { label: p.status, cls: 'ref' };
      card.innerHTML = `<button type="button" class="pat-main" aria-label="Read ${esc(p.title)}"><span class="pat-meta"><span class="pat-cat">${esc(p.category)}</span><span class="pat-status ${st.cls}">${esc(st.label)}</span></span><strong>${esc(p.title)}</strong><span class="pat-sum">${esc(p.summary)}</span><span class="pat-foot">${(p.evidence || []).length} source${(p.evidence || []).length === 1 ? '' : 's'}${p.try ? ' · try it →' : ''}</span></button><button type="button" class="pat-star" aria-label="${this.favs.has(p.id) ? 'Remove from' : 'Add to'} favourites: ${esc(p.title)}" aria-pressed="${this.favs.has(p.id)}">★</button>`;
      card.querySelector('.pat-main').onclick = () => { this.selected = p.id; this.renderGrid(); this.renderDetail(); this.els.detail.focus({ preventScroll: true }); };
      card.querySelector('.pat-star').onclick = () => this.toggleFav(p.id);
      this.els.grid.appendChild(card);
    }
  }

  actionLabel(t) {
    if (!t) return '';
    if (t.kind === 'workspace') return t.label || 'Open this workspace';
    if (t.kind === 'shader') return 'Open in Shader Lab';
    if (t.kind === 'fluid') return 'Open in Fluid Lab';
    if (t.kind === 'look') return 'Try this look on the canvas';
    if (t.kind === 'template') return 'Use this starting point';
    if (t.kind === 'add' || t.kind === 'effect') return 'Add to the canvas';
    return t.label || 'Try it';
  }

  async tryPattern(p) {
    const t = p.try; if (!t) return;
    try {
      if (t.kind === 'shader') { this.ctx.openWorkspace('shader'); if (t.id && this.ctx.shaderLab) this.ctx.shaderLab.openPreset(t.id); }
      else if (t.kind === 'fluid') { if (t.id && this.ctx.fluidLab) this.ctx.fluidLab.applyPreset(t.id); this.ctx.openWorkspace('fluid'); }
      else if (t.kind === 'workspace') this.ctx.openWorkspace(t.id);
      else if (t.kind === 'look') { const look = (this.ctx.lookRegistry.looks || []).find((x) => x.id === t.id); if (!look) return this.ctx.toast('Look not found: ' + t.id); this.ctx.openWorkspace('compose'); await this.ctx.applyLook(look); }
      else if (t.kind === 'template') { const tpl = (this.ctx.tplRegistry.templates || []).find((x) => x.id === t.id); if (!tpl) return this.ctx.toast('Template not found: ' + t.id); this.ctx.openWorkspace('compose'); await this.ctx.applyTemplate(tpl); }
      else if (t.kind === 'add' || t.kind === 'effect') { this.ctx.openWorkspace('compose'); const ids = t.ids || [t.id]; for (const id of ids) { if (!this.ctx.state.active.has(id)) await this.ctx.addEffect(id); } const last = ids[ids.length-1]; if (last) this.ctx.selectEffect(last); }
    } catch (e) { this.ctx.toast('Could not open that pattern: ' + String(e.message || e).slice(0, 80)); }
  }

  renderDetail() {
    const p = this.patterns.find((x) => x.id === this.selected);
    if (!p) { this.els.detail.innerHTML = '<div class="disc-empty"><b>Pick a pattern to read its sources.</b></div>'; return; }
    const st = STATUS[p.status] || { label: p.status, cls: 'ref' };
    const ev = (p.evidence || []).map((e) => `<li><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.label || e.url)} ↗</a><span class="ev-kind">${esc(KIND[e.kind] || e.kind || 'Source')}</span>${e.detail ? `<p>${esc(e.detail)}</p>` : ''}</li>`).join('');
    this.els.detail.innerHTML = `
      <div class="dt-top"><span class="pat-cat">${esc(p.category)}</span><span class="pat-status ${st.cls}">${esc(st.label)}</span></div>
      <button type="button" class="dt-star${this.favs.has(p.id) ? ' on' : ''}" aria-pressed="${this.favs.has(p.id)}" aria-label="Toggle favourite">★</button>
      <h3>${esc(p.title)}</h3>
      <p class="dt-summary">${esc(p.summary)}</p>
      ${p.why ? `<h4>Why it belongs</h4><p>${esc(p.why)}</p>` : ''}
      ${p.next ? `<h4>Build note</h4><p class="dt-next">${esc(p.next)}</p>` : ''}
      <h4>Where it came from</h4><ol class="dt-ev">${ev}</ol>
      <div class="dt-actions">
        ${p.try ? `<button type="button" class="dt-try" data-try>${esc(this.actionLabel(p.try))} →</button>` : ''}
        <button type="button" class="dt-copy">Copy brief</button>
      </div>
      <p class="dt-note">Evidence labels are kept honest: “gallery editorial” is the gallery’s own description and has not been independently verified. Nothing third-party is copied into your page.</p>`;
    const star = this.els.detail.querySelector('.dt-star'); if (star) star.onclick = () => this.toggleFav(p.id);
    const b = this.els.detail.querySelector('[data-try]'); if (b) b.onclick = () => this.tryPattern(p);
    const copy = this.els.detail.querySelector('.dt-copy'); if (copy) copy.onclick = async () => { const md = ['# ' + p.title, '', p.summary, '', 'Why: ' + (p.why || ''), '', 'Sources:', ...(p.evidence || []).map((e) => '- ' + (e.label || '') + ' — ' + e.url + (e.detail ? ' — ' + e.detail : ''))].join('\n'); try { await navigator.clipboard.writeText(md); this.ctx.toast('Pattern brief copied'); } catch { this.ctx.toast('Clipboard blocked — select the text and copy manually'); } };
  }
  refresh() { this.render(); }
}
