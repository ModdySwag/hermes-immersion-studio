// Hermes Immersion Studio — Review & ship
// Live preflight for the composition in the browser, plus an Agent Bridge that
// reads the running MCP server's real tool registry (no hard-coded count).

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Review {
  constructor(root, ctx) {
    this.root = root; this.ctx = ctx; this.info = null; this.lastReport = '';
    this.root.innerHTML = `
      <div class="review">
        <header class="disc-head">
          <div class="disc-title"><span class="lab-kicker">REVIEW & SHIP</span><h2>Preflight, then hand off.</h2><p>A live read of the scene in the canvas and the tools your agent can call. Nothing here publishes anything.</p></div>
          <div class="review-headacts"><button type="button" class="lab-btn" id="rv-refresh">Refresh</button><button type="button" class="lab-btn primary" id="rv-copy-report">Copy report</button></div>
        </header>
        <div class="review-grid">
          <section class="review-card rv-preflight" aria-labelledby="rv-h-checks">
            <div class="rv-cardhead"><div><span class="lab-kicker">01 · LIVE CHECKS</span><h3 id="rv-h-checks">Preflight</h3></div><div id="rv-score" class="rv-score"></div></div>
            <ul id="rv-checks" class="rv-checks"></ul>
            <p class="rv-footnote">These are checks on the studio state before building. <a href="#help" id="rv-help">How building works</a>. A build writes locally to <code>studio-builds/</code>; publishing stays your call.</p>
          </section>
          <div class="rv-side">
            <section class="review-card" aria-labelledby="rv-h-bridge">
              <div class="rv-cardhead"><div><span class="lab-kicker">02 · AGENT BRIDGE</span><h3 id="rv-h-bridge">MCP server</h3></div><span id="rv-bridge-chip" class="rv-chip">checking…</span></div>
              <p id="rv-bridge-copy" class="rv-copy">Reading the local MCP registry…</p>
              <div class="rv-actions"><button type="button" class="lab-btn" id="rv-copy-config">Copy Hermes config</button><button type="button" class="lab-btn" id="rv-copy-mcp">Copy deploy_build call</button></div>
              <pre class="rv-config" id="rv-config" aria-label="Hermes MCP configuration"></pre>
              <details class="rv-tools"><summary id="rv-tools-sum">Tools</summary><ul id="rv-tools"></ul></details>
              <p class="rv-footnote">The stdio server is the same <code>design-effects</code> MCP package as before, with the new studio catalogs added. Restart a long-lived client after upgrading so it re-reads the tool list.</p>
            </section>
            <section class="review-card" aria-labelledby="rv-h-flow">
              <div class="rv-cardhead"><div><span class="lab-kicker">03 · SHIP LOOP</span><h3 id="rv-h-flow">From frame to hand-off</h3></div></div>
              <ol class="rv-flow">
                <li><b>Compose</b><span>Pick a look or template, tune layers, keep the palette.</span></li>
                <li><b>Capture the brief</b><span>In Compose, <code>Copy MCP</code> turns the scene into a <code>deploy_build</code> call your agent can replay.</span></li>
                <li><b>Build project</b><span>Writes a folder with page, scene source, bundle, assets and diagnostics.</span></li>
                <li><b>Review the real page</b><span>Open build or download the .zip. Audit it headless before shipping — publishing is the owner's call.</span></li>
              </ol>
              <p class="rv-footnote">Two kinds of tools live side by side: the canvas builds the page; the labs explore shaders and fluid as separate experiments and do not silently enter the scene.</p>
            </section>
          </div>
        </div>
      </div>`;
    this.els = { refresh:this.root.querySelector('#rv-refresh'), copyReport:this.root.querySelector('#rv-copy-report'), score:this.root.querySelector('#rv-score'), checks:this.root.querySelector('#rv-checks'), chip:this.root.querySelector('#rv-bridge-chip'), copy:this.root.querySelector('#rv-bridge-copy'), config:this.root.querySelector('#rv-config'), tools:this.root.querySelector('#rv-tools'), toolsSum:this.root.querySelector('#rv-tools-sum'), copyConfig:this.root.querySelector('#rv-copy-config'), copyMcp:this.root.querySelector('#rv-copy-mcp'), help:this.root.querySelector('#rv-help') };
    this.els.refresh.onclick = () => this.refresh();
    this.els.copyReport.onclick = () => this.copyReport();
    this.els.copyConfig.onclick = () => this.copyText(this.configText(), 'Hermes MCP config copied');
    this.els.copyMcp.onclick = () => { const b = document.getElementById('scene-mcp'); if (b) b.click(); };
    this.els.help.onclick = (ev) => { ev.preventDefault(); this.ctx.openWorkspace('compose'); const help=document.getElementById('help'); if (help) help.click(); };
  }

  async refresh() {
    this.renderChecks();
    this.els.chip.textContent = 'checking…';
    try {
      this.info = await this.ctx.getMcpInfo();
    } catch { this.info = null; }
    this.renderBridge();
    this.els.refresh.textContent = 'Refreshed';
    setTimeout(() => { if (this.els.refresh) this.els.refresh.textContent = 'Refresh'; }, 900);
  }

  checks() {
    const c = this.ctx, s = c.state, effects = c.effects;
    const get = (id) => (document.getElementById(id)?.value || '').trim();
    const active = [...s.active].filter((id) => id !== 'bloom-split');
    const rows = [];
    const add = (status, label, detail, fix) => rows.push({ status, label, detail, fix });
    add(active.length ? 'pass' : 'fail', 'Scene has content', active.length ? active.length + ' scene layer' + (active.length === 1 ? '' : 's') + ' mounted.' : 'The canvas is empty. Add a built effect or choose a look.', active.length ? null : { label: 'Add Bas-relief wall', run: async () => { await c.addEffect('relief-wall'); c.selectEffect('relief-wall'); } });
    const title = get('pagetitle') || 'Studio scene';
    add(title !== 'Studio scene' ? 'pass' : 'warn', 'Page title is authored', title !== 'Studio scene' ? '“' + title + '”' : 'The default “Studio scene” is fine for experiments, but a real page should name itself.', title !== 'Studio scene' ? null : { label: 'Edit title', run: () => { c.openWorkspace('compose'); document.getElementById('pagetitle')?.focus(); } });
    const desc = get('p-description');
    if (!desc) add('warn', 'Meta description', 'No description yet. Add a 50–160 character summary for search and link previews.', { label: 'Write description', run: () => { c.openWorkspace('compose'); document.getElementById('p-description')?.focus(); } });
    else add(desc.length >= 50 && desc.length <= 170 ? 'pass' : 'warn', 'Meta description', desc.length + ' characters' + (desc.length < 50 ? ' — aim for at least 50.' : desc.length > 170 ? ' — previews may truncate above `170.' : ' — good length for previews.'), desc.length >= 50 && desc.length <= 170 ? null : { label: 'Edit description', run: () => { c.openWorkspace('compose'); document.getElementById('p-description')?.focus(); } });
    const canonical = get('p-canonical');
    if (!canonical) add('warn', 'Canonical URL', 'Optional, but set it when the page goes live so previews and search know its address.', { label: 'Set canonical', run: () => { c.openWorkspace('compose'); document.getElementById('p-canonical')?.focus(); } });
    else add(/^https?:\/\/[^\s]+$/i.test(canonical) ? 'pass' : 'warn', 'Canonical URL', /^https?:\/\/[^\s]+$/i.test(canonical) ? canonical : 'Needs an absolute http(s) URL.', /^https?:\/\/[^\s]+$/i.test(canonical) ? null : { label: 'Fix URL', run: () => { c.openWorkspace('compose'); document.getElementById('p-canonical')?.focus(); } });
    const contact = get('p-contact');
    if (contact) add(/^(mailto:|https?:\/\/|\/)/i.test(contact) ? 'pass' : 'warn', 'Contact link', /^(mailto:|https?:\/\/|\/)/i.test(contact) ? contact : 'This is not a mailto:, http(s): or root-relative link.', /^(mailto:|https?:\/\/|\/)/i.test(contact) ? null : { label: 'Edit contact', run: () => { c.openWorkspace('compose'); document.getElementById('p-contact')?.focus(); } });
    else add('info', 'Contact link', 'Not set — the built page keeps its default footer link.');

    const nav = c.pageNav(), routes = c.pageSections('p-routes'), chapters = c.pageSections('p-chapters');
    if (nav.length) add('pass', 'Navigation', nav.length + ' link' + (nav.length === 1 ? '' : 's') + ' parsed for the page.');
    if (routes.length) {
      const ok = s.active.has('page-transition');
      add(ok ? 'pass' : 'fail', 'Routes have their presenter', ok ? routes.length + ' route' + (routes.length === 1 ? '' : 's') + ' will be wired.' : 'Routes are written but Page transition is not in the stack, so the build would ignore them.', ok ? null : { label: 'Add Page transition', run: async () => { await c.addEffect('page-transition'); c.renderPalette(); } });
    }
    if (chapters.length) {
      const ok = s.active.has('chapter-numbers');
      add(ok ? 'pass' : 'fail', 'Chapters have their rail', ok ? chapters.length + ' chapter' + (chapters.length === 1 ? '' : 's') + ' will be wired.' : 'Chapters are written but Chapter numbers is not in the stack, so the build would ignore them.', ok ? null : { label: 'Add Chapter numbers', run: async () => { await c.addEffect('chapter-numbers'); c.renderPalette(); } });
    }
    const missingDegrade = active.map((id) => effects.find((e) => e.id === id)).filter((e) => e && !e.degrade).map((e) => e.id);
    add(missingDegrade.length ? 'warn' : 'pass', 'Reduced-motion stories', missingDegrade.length ? 'No degrade path declared for: ' + missingDegrade.join(', ') + '.' : 'Every mounted scene layer declares how it degrades when motion is reduced.');
    const heavy = active.filter((id) => (effects.find((e) => e.id === id) || {}).cost === 'high');
    add(heavy.length ? 'info' : 'pass', 'Phone budget', heavy.length ? heavy.length + ' high-cost layer' + (heavy.length === 1 ? '' : 's') + ' (' + heavy.join(', ') + ') — the local builder gates these off on coarse pointers.' : 'No high-cost layers. The stack is safe for the phone tier.');
    const enabledGrade = (c.getGrade?.() || []).filter?.((l) => l && l.enabled !== false)?.length ?? 0;
    const gradeLayers = (c.getGrade?.() || []).length;
    add(gradeLayers > 24 ? 'fail' : gradeLayers ? 'pass' : 'info', 'Grade stack', gradeLayers ? gradeLayers + ' grade layer' + (gradeLayers === 1 ? '' : 's') + (gradeLayers > 24 ? ' — over the 24-layer build cap.' : ' on the finished frame.') : 'No grade layers. The look palette and scene post still apply.');
    const target = get('target') || 'my-scene';
    const validTarget = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(target) && target.length <= 64;
    add(validTarget ? 'pass' : 'warn', 'Build folder', validTarget ? 'studio-builds/' + target + '/' : '“' + target + '” will be normalised. Use lowercase letters, numbers and single dashes.', validTarget ? null : { label: 'Fix folder', run: () => { c.openWorkspace('compose'); targetElFix(); } });
    function targetElFix() { const el = document.getElementById('target'); if (el) { el.value = el.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'my-scene'; el.dispatchEvent(new Event('input', { bubbles: true })); } }
    add('pass', 'Assets', (s.active.has('relief-wall') || s.active.has('candle-relight')) ? 'Art pack: ' + String(s.pack || 'demo').split('/').pop() + ' · baked maps travel with the build.' : 'No pack-dependent layer mounted; the shipped assets are enough.');
    if (s.lastBuildName) add('pass', 'Last build', 'studio-builds/' + s.lastBuildName + '/ is ready to open or download.');
    else add('info', 'Last build', 'Nothing built yet in this browser. Use Build project when the frame is right.');
    add('info', 'MCP hand-off', 'Copy MCP in Compose emits a deploy_build call carrying the same stack, params, tokens, page shape and grade as this session.');
    return rows;
  }

  renderChecks() {
    const rows = this.checks();
    this.rows = rows;
    const pass = rows.filter((r) => r.status === 'pass').length, warn = rows.filter((r) => r.status === 'warn').length, fail = rows.filter((r) => r.status === 'fail').length;
    this.els.score.className = 'rv-score ' + (fail ? 'bad' : warn ? 'warn' : 'good');
    this.els.score.innerHTML = `<b>${fail ? 'Needs fixing' : warn ? 'Nearly ready' : 'Ready to build'}</b><span>${pass} pass · ${warn} warn · ${fail} fail</span>`;
    this.els.checks.replaceChildren();
    for (const r of rows) {
      const li = document.createElement('li'); li.className = 'rv-check ' + r.status;
      const icon = document.createElement('span'); icon.className='rv-ic'; icon.setAttribute('aria-hidden','true'); icon.textContent = r.status === 'pass' ? '✓' : r.status === 'fail' ? '×' : r.status === 'warn' ? '!' : 'i';
      const body = document.createElement('div'); body.className='rv-body';
      const head = document.createElement('div'); head.className='rv-head';
      const label = document.createElement('b'); label.textContent = r.label; head.appendChild(label);
      const tag = document.createElement('span'); tag.className='rv-tag'; tag.textContent = r.status === 'info' ? 'Info' : r.status === 'pass' ? 'Pass' : r.status === 'warn' ? 'Warn' : 'Fix'; head.appendChild(tag); body.appendChild(head);
      const detail = document.createElement('p'); detail.textContent = r.detail; body.appendChild(detail);
      if (r.fix) { const b = document.createElement('button'); b.type='button'; b.className='rv-fix'; b.textContent = r.fix.label; b.onclick = async () => { await r.fix.run(); this.renderChecks(); }; body.appendChild(b); }
      li.appendChild(icon); li.appendChild(body); this.els.checks.appendChild(li);
    }
    const head = this.els.score.querySelector('b')?.textContent || ''; const sub = this.els.score.querySelector('span')?.textContent || '';
    this.lastReport = ['# Immersion Studio preflight', '', head + ' — ' + sub, '', ...rows.map((r) => '- ' + (r.status === 'pass' ? 'PASS' : r.status === 'fail' ? 'FAIL' : r.status === 'warn' ? 'WARN' : 'INFO') + ' · ' + r.label + ' — ' + r.detail)].join('\n') + '\n';
  }

  configText() {
    const root = (this.info?.root || this.ctx.rootGuess || '').replace(/\\/g, '/');
    const entry = root ? root + '/plugin/server.mjs' : '/absolute/path/to/hermes-immersion-studio/plugin/server.mjs';
    return ['mcp_servers:', '  design-effects:', '    command: node', '    args: [' + JSON.stringify(entry) + ']', '    enabled: true'].join('\n') + '\n';
  }

  renderBridge() {
    const info = this.info;
    if (!info) {
      this.els.chip.textContent = this.ctx.staticMode ? 'preview only' : 'offline'; this.els.chip.className='rv-chip bad';
      this.els.copy.textContent = this.ctx.staticMode ? 'This is the static preview. Run the local API (node plugin/server.mjs --http 8898) to read the live MCP tool list.' : 'The local API did not answer. Start it with node plugin/server.mjs --http 8898 and press Refresh.';
      this.els.config.textContent = this.configText(); this.els.tools.replaceChildren();
      return;
    }
    const tools = info.tools || []; const readOnly = tools.filter((t) => t.readOnly).length;
    this.els.chip.textContent = 'connected'; this.els.chip.className='rv-chip ok';
    this.els.copy.innerHTML = `<b>${tools.length} MCP tool${tools.length === 1 ? '' : 's'}</b> registered by <code>${esc(info.name || 'design-effects')}</code> ${info.version ? 'v' + esc(info.version) : ''} · ${readOnly} read-only. New catalogs: inspirations, shaders and fluid presets.</b> `;
    this.els.config.textContent = this.configText();
    this.els.toolsSum.textContent = 'Tools in this server (' + tools.length + ')';
    this.els.tools.replaceChildren();
    for (const t of tools) {
      const li = document.createElement('li');
      const b = document.createElement('code'); b.textContent = t.name; li.appendChild(b);
      const badge = document.createElement('span'); badge.className='rv-ro'; badge.textContent = t.readOnly ? 'read' : 'write'; li.appendChild(badge);
      const p = document.createElement('p'); p.textContent = t.description || ''; li.appendChild(p);
      this.els.tools.appendChild(li);
    }
  }

  async copyText(text, okMessage) {
    try { await navigator.clipboard.writeText(text); this.ctx.toast(okMessage); }
    catch { this.ctx.toast('Clipboard blocked — select the visible text and copy it'); }
  }
  copyReport() { this.renderChecks(); this.copyText(this.lastReport, 'Preflight report copied'); }
  async refreshView() { await this.refresh(); }
}
