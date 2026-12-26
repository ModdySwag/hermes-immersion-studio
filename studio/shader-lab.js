// Hermes Immersion Studio — Shader Lab
// A self-contained WebGL2 fragment-shader workbench. Original starter shaders
// ship in plugin/registry/shaders.json. No third-party shader source is bundled.

const DRAFT_KEY = 'immersion.shader.draft.v1';
const CUSTOM_KEY = 'immersion.shader.custom.v1';

const VERT = '#version 300 es\nin vec2 aPos;\nvoid main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

function lineCount(text) { return Math.max(1, text.split('\n').length); }
function clamp01(v) { return Math.max(0, Math.min(1, v)); }

export class ShaderLab {
  constructor(root, { registry, toast, onState } = {}) {
    this.root = root;
    this.registry = registry;
    this.toast = toast || (() => {});
    this.onState = onState || (() => {});
    this.starters = (registry.shaders || []).map((s) => ({ ...s, custom: false }));
    this.gl = null;
    this.program = null;
    this.vao = null;
    this.uniforms = {};
    this.raf = 0;
    this.open = false;
    this.playing = true;
    this.reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.time = 0;
    this.last = 0;
    this.frames = 0;
    this.fpsAt = 0;
    this.fps = 0;
    this.quality = 0.75;
    this.mouse = [0.5, 0.5];
    this.error = '';
    this.source = '';
    this.ro = null;
    this.compileTimer = 0;
    this.fpsAcc = 0;
    this.fpsN = 0;
    this.build();
  }

  get customs() {
    try { const a = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]'); return Array.isArray(a) ? a.filter((s) => s && s.id && s.name && typeof s.code === 'string') : []; } catch { return []; }
  }
  saveCustoms(list) { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list.slice(0, 30))); } catch { this.toast('Local storage is full or unavailable'); } }
  all() { return [...this.starters, ...this.customs.map((s) => ({ ...s, custom: true }))]; }
  current() { return this.all().find((s) => s.id === this.els.preset.value) || this.starters[0]; }

  build() {
    this.root.innerHTML = `
      <div class="lab-shell">
        <div class="lab-top">
          <div class="lab-id"><span class="lab-kicker">SHADER LAB</span><strong>Write the pixel, see it immediately.</strong></div>
          <div class="lab-top-actions">
            <label class="lab-field"><span>Preset</span><select id="sl-preset" aria-label="Shader preset"></select></label>
            <button class="lab-btn" id="sl-new" type="button">Blank</button>
            <button class="lab-btn" id="sl-apply" type="button" title="Compile (Ctrl+Enter)">Compile</button>
            <button class="lab-btn primary" id="sl-play" type="button">Pause</button>
            <button class="lab-btn" id="sl-step" type="button" title="Advance one frame while paused">Step</button>
            <button class="lab-btn" id="sl-reset" type="button">Reset time</button>
            <label class="lab-field"><span>Quality</span><select id="sl-quality" aria-label="Render quality"><option value="0.5">0.5×</option><option value="0.75" selected>0.75×</option><option value="1">1×</option></select></label>
          </div>
        </div>
        <div class="lab-body">
          <section class="lab-edit" aria-label="Shader source">
            <div class="lab-filebar"><span id="sl-title">Starter</span><span id="sl-lines">0 lines</span><span id="sl-dirty" aria-live="polite"></span></div>
            <div class="lab-code">
              <pre class="lab-gutter" id="sl-gutter" aria-hidden="true">1</pre>
              <textarea id="sl-code" spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off" aria-label="Fragment shader source (GLSL ES 3.00)"></textarea>
            </div>
            <div class="lab-console" id="sl-console" role="status" aria-live="polite"></div>
            <div class="lab-actions">
              <input class="lab-name" id="sl-name" maxlength="48" placeholder="Name this shader" aria-label="Custom shader name">
              <button class="lab-btn" id="sl-save" type="button">Save to library</button>
              <button class="lab-btn" id="sl-delete" type="button">Delete custom</button>
              <span class="lab-spacer"></span>
              <button class="lab-btn" id="sl-copy" type="button">Copy code</button>
              <button class="lab-btn" id="sl-export" type="button">Export .frag</button>
              <button class="lab-btn" id="sl-shot" type="button">Save frame .png</button>
            </div>
            <details class="lab-help"><summary>Uniforms and quick reference</summary><p><code>uTime</code> seconds · <code>uRes</code> canvas pixels · <code>uMouse</code> normalised 0–1 (origin bottom-left). GLSL ES 3.00: write <code>out vec4 fragColor</code>. Compile errors keep the last working frame alive.</p><p id="sl-blurb"></p></details>
          </section>
          <section class="lab-view" aria-label="Live shader preview">
            <canvas id="sl-canvas"></canvas>
            <div class="lab-overlay"><span id="sl-state">READY</span><span id="sl-fps">— fps</span><span id="sl-res">—</span></div>
            <div class="lab-viewhint">Move the pointer on the frame — it becomes <code>uMouse</code>.</div>
          </section>
        </div>
      </div>`;
    const q = (id) => this.root.querySelector('#' + id);
    this.els = { preset: q('sl-preset'), new: q('sl-new'), apply: q('sl-apply'), play: q('sl-play'), step: q('sl-step'), reset: q('sl-reset'), quality: q('sl-quality'), code: q('sl-code'), gutter: q('sl-gutter'), console: q('sl-console'), name: q('sl-name'), save: q('sl-save'), del: q('sl-delete'), copy: q('sl-copy'), export: q('sl-export'), shot: q('sl-shot'), title: q('sl-title'), lines: q('sl-lines'), dirty: q('sl-dirty'), state: q('sl-state'), fps: q('sl-fps'), res: q('sl-res'), blurb: q('sl-blurb'), canvas: q('sl-canvas') };

    this.fillPresets();
    this.bind();
    this.setStatus('Ready');
    // Restore the most recent draft, or the first starter.
    let restored = false;
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (d && typeof d.code === 'string' && d.code.trim()) {
        const exists = this.all().some((s) => s.id === d.id);
        this.els.preset.value = exists ? d.id : this.starters[0].id;
        this.loadCode(d.code, { quiet: true, keepSelection: true });
        restored = true;
      }
    } catch {}
    if (!restored) this.openPreset(this.starters[0].id);
  }

  fillPresets() {
    const sel = this.els.preset;
    const keep = sel.value;
    sel.replaceChildren();
    const starter = document.createElement('optgroup'); starter.label = 'Starters';
    for (const s of this.starters) { const o = document.createElement('option'); o.value = s.id; o.textContent = s.name; starter.appendChild(o); }
    sel.appendChild(starter);
    const customs = this.customs;
    if (customs.length) {
      const grp = document.createElement('optgroup'); grp.label = 'My shaders';
      for (const s of customs) { const o = document.createElement('option'); o.value = s.id; o.textContent = s.name; grp.appendChild(o); }
      sel.appendChild(grp);
    }
    if (keep && [...sel.options].some((o) => o.value === keep)) sel.value = keep;
  }

  bind() {
    const e = this.els;
    e.preset.addEventListener('change', () => { this.openPreset(e.preset.value); this.emit(); });
    e.new.addEventListener('click', () => { this.loadCode(BLANK); this.els.dirty.textContent = 'blank — not saved'; this.els.name.value = ''; this.compile(); this.emit(); });
    e.apply.addEventListener('click', () => this.compile(true));
    e.play.addEventListener('click', () => this.setPlaying(!this.playing));
    e.step.addEventListener('click', () => { this.setPlaying(false); this.time += 1 / 60; this.draw(); this.emit(); });
    e.reset.addEventListener('click', () => { this.time = 0; this.draw(); this.emit(); });
    e.quality.addEventListener('change', () => { this.quality = Number(e.quality.value) || 0.75; this.resize(); this.draw(); this.emit(); });
    let timer = 0;
    e.code.addEventListener('input', () => {
      this.source = e.code.value;
      this.updateGutter();
      e.dirty.textContent = 'edited · compiling…';
      clearTimeout(timer);
      timer = setTimeout(() => { this.compile(); }, 420);
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ id: e.preset.value, code: this.source })); } catch {}
      this.emit();
    });
    e.code.addEventListener('scroll', () => { e.gutter.scrollTop = e.code.scrollTop; });
    e.code.addEventListener('keydown', (ev) => {
      if (ev.key === 'Tab') { ev.preventDefault(); const s = e.code.selectionStart, en = e.code.selectionEnd; e.code.setRangeText('  ', s, en, 'end'); e.code.dispatchEvent(new Event('input', { bubbles: true })); }
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); this.compile(true); }
    });
    e.save.addEventListener('click', () => this.saveCustom());
    e.del.addEventListener('click', () => this.deleteCustom());
    e.copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(e.code.value); this.toast('Shader source copied'); } catch { this.toast('Clipboard blocked — select the code and copy it'); } });
    e.export.addEventListener('click', () => this.download(e.code.value, (this.current()?.id || 'shader') + '.frag', 'text/plain'));
    e.shot.addEventListener('click', () => { if (!this.gl || !this.program) return this.toast('Nothing to capture until the shader compiles'); this.draw(); e.canvas.toBlob((blob) => { if (!blob) return; const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (this.current()?.id || 'shader') + '-frame.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }, 'image/png'); });
    const move = (ev) => {
      const r = e.canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      this.mouse[0] = clamp01((ev.clientX - r.left) / r.width);
      this.mouse[1] = 1 - clamp01((ev.clientY - r.top) / r.height);
      if (!this.playing) this.draw();
    };
    e.canvas.addEventListener('pointermove', move);
    e.canvas.addEventListener('pointerdown', move);
    e.canvas.addEventListener('pointerleave', () => { this.mouse[0] = 0.5; this.mouse[1] = 0.5; if (!this.playing) this.draw(); });
  }

  download(text, name, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  emit() { this.onState({ active: this.open, playing: this.playing, preset: this.els.preset.value, error: this.error }); }
  setStatus(s, cls = '') { this.els.console.className = 'lab-console ' + cls; this.els.console.textContent = s; if (this.els.state) this.els.state.textContent = (cls === 'bad' ? 'ERROR' : cls === 'ok' ? (this.playing ? 'LIVE' : this.reduceMotion ? 'STILL · reduced motion' : 'PAUSED') : 'READY'); }
  updateGutter() {
    const n = lineCount(this.els.code.value);
    let g = ''; for (let i = 1; i <= n; i++) g += i + '\n';
    this.els.gutter.textContent = g;
    this.els.gutter.scrollTop = this.els.code.scrollTop;
    this.els.lines.textContent = n + ' lines';
    this.els.code.style.height = '100%';
  }
  loadCode(code, { quiet = false, keepSelection = false } = {}) {
    this.els.code.value = code;
    this.source = code;
    this.updateGutter();
    if (!keepSelection) this.els.dirty.textContent = 'edited';
    this.els.dirty.textContent = quiet ? 'draft restored' : 'edited';
  }
  openPreset(id) {
    const p = this.all().find((s) => s.id === id);
    if (!p) return;
    this.els.preset.value = p.id;
    this.els.name.value = p.custom ? p.name : '';
    this.els.title.textContent = p.name + (p.custom ? ' · custom' : ' · starter');
    this.els.blurb.textContent = p.blurb || '';
    this.els.del.disabled = !p.custom;
    this.loadCode(p.code, { quiet: true, keepSelection: true });
    this.els.dirty.textContent = p.custom ? 'custom' : 'starter';
    this.time = 0;
    // Compiling needs a real WebGL context. Wait until the workspace is visible
    // on first open; mount() compiles the selected starter if none exists yet.
    if (this.open) this.compile();
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ id: p.id, code: p.code })); } catch {}
  }
  saveCustom() {
    const name = this.els.name.value.trim().slice(0, 48);
    if (!name) { this.els.name.focus(); return this.toast('Name the shader before saving'); }
    const list = this.customs;
    const cur = this.current();
    if (cur && cur.custom) {
      const hit = list.find((s) => s.id === cur.id);
      if (hit) { hit.name = name; hit.code = this.els.code.value; hit.blurb = 'Saved in Shader Lab.'; }
    } else {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'shader';
      list.push({ id: 'my-' + slug + '-' + Date.now().toString(36).slice(-4), name, code: this.els.code.value, blurb: 'Saved in Shader Lab.', tags: ['custom'] });
    }
    this.saveCustoms(list);
    this.fillPresets();
    // Select the custom copy (last for a new save, first match for an overwrite).
    const saved = list[list.length - 1];
    this.els.preset.value = (cur && cur.custom) ? cur.id : saved.id;
    this.els.title.textContent = name + ' · custom';
    this.els.del.disabled = false;
    this.els.dirty.textContent = 'saved';
    this.setStatus('Saved “' + name + '” to My shaders', 'ok');
    this.toast('Shader saved');
    this.emit();
  }
  deleteCustom() {
    const cur = this.current();
    if (!cur || !cur.custom) return;
    const list = this.customs.filter((s) => s.id !== cur.id);
    this.saveCustoms(list);
    this.fillPresets();
    this.openPreset(this.starters[0].id);
    this.toast('Custom shader deleted');
    this.emit();
  }

  ensureGl() {
    if (this.gl) return true;
    const gl = this.els.canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) { this.error = 'WebGL2 is not available in this browser'; this.setStatus(this.error, 'bad'); return false; }
    this.gl = gl;
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, VERT); gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) { this.error = 'Vertex shader: ' + gl.getShaderInfoLog(vs); this.setStatus(this.error, 'bad'); return false; }
    this.vs = vs;
    return true;
  }

  compile(explicit = false) {
    const code = this.els.code.value;
    this.source = code;
    if (!code.trim()) { this.error = 'Empty shader — write a fragment program first.'; this.els.dirty.textContent = 'empty'; this.setStatus(this.error, 'bad'); this.emit(); return false; }
    if (!this.ensureGl()) { this.emit(); return false; }
    const gl = this.gl;
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, code); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(fs) || 'Fragment shader did not compile';
      gl.deleteShader(fs);
      this.error = log.trim();
      // Extract the first compiler line number so the editor can jump there.
      const m = /ERROR:\s*\d+:(\d+)/.exec(this.error);
      this.errorLine = m ? Number(m[1]) : 0;
      this.els.dirty.textContent = 'compile error';
      this.setStatus(this.error + (this.program ? '\n\nLast working program is still on screen.' : ''), 'bad');
      this.emit();
      return false;
    }
    const prog = gl.createProgram(); gl.attachShader(prog, this.vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'Program link failed';
      gl.deleteProgram(prog); this.error = log.trim(); this.els.dirty.textContent = 'link error'; this.setStatus(this.error, 'bad'); this.emit(); return false;
    }
    if (this.program) gl.deleteProgram(this.program);
    this.program = prog;
    this.uniforms = { uRes: gl.getUniformLocation(prog, 'uRes'), uTime: gl.getUniformLocation(prog, 'uTime'), uMouse: gl.getUniformLocation(prog, 'uMouse') };
    this.error = ''; this.errorLine = 0;
    this.els.dirty.textContent = 'compiled';
    this.setStatus('Compiled — ' + lineCount(code) + ' lines · GLSL ES 3.00', 'ok');
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ id: this.els.preset.value, code })); } catch {}
    this.resize(); this.draw(); this.emit();
    return true;
  }

  resize() {
    const c = this.els.canvas; const host = c.parentElement;
    const w = Math.max(2, host.clientWidth), h = Math.max(2, host.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const pw = Math.max(2, Math.round(w * dpr * this.quality)), ph = Math.max(2, Math.round(h * dpr * this.quality));
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    this.els.res.textContent = pw + ' × ' + ph;
  }

  draw() {
    if (!this.gl || !this.program) return;
    const gl = this.gl;
    this.resize();
    gl.viewport(0, 0, this.els.canvas.width, this.els.canvas.height);
    gl.useProgram(this.program); gl.bindVertexArray(this.vao);
    if (this.uniforms.uRes) gl.uniform2f(this.uniforms.uRes, this.els.canvas.width, this.els.canvas.height);
    if (this.uniforms.uTime) gl.uniform1f(this.uniforms.uTime, this.time);
    if (this.uniforms.uMouse) gl.uniform2f(this.uniforms.uMouse, this.mouse[0], this.mouse[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }

  loop(now) {
    this.raf = 0;
    if (!this.open || !this.playing) return;
    if (!this.last) this.last = now;
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (!document.hidden) {
      this.time += dt;
      this.draw();
      this.fpsAcc += dt; this.fpsN++;
      if (this.fpsAcc >= 0.5) { this.fps = Math.round(this.fpsN / this.fpsAcc); this.fpsAcc = 0; this.fpsN = 0; this.els.fps.textContent = this.fps + ' fps'; }
    }
    if (this.open && this.playing) this.raf = requestAnimationFrame((t) => this.loop(t));
  }
  setPlaying(on) {
    this.playing = !!on;
    this.els.play.textContent = this.playing ? 'Pause' : 'Play';
    this.els.play.setAttribute('aria-pressed', String(this.playing));
    if (!this.error) this.els.state.textContent = this.playing ? 'LIVE' : this.reduceMotion ? 'STILL · reduced motion' : 'PAUSED';
    if (this.playing) {
      this.last = 0;
      if (this.open && !this.raf) this.raf = requestAnimationFrame((t) => this.loop(t));
    } else {
      cancelAnimationFrame(this.raf); this.raf = 0;
      this.draw();
    }
    this.emit();
  }
  mount() {
    this.open = true;
    this.ensureGl();
    if (!this.program) this.compile();
    this.resize(); this.draw();
    // Reduced motion: show a quiet still frame and let an explicit Play click
    // start time. Never auto-animate for a visitor who asked for less motion.
    this.playing = !this.reduceMotion;
    this.els.play.textContent = this.playing ? 'Pause' : 'Play';
    this.els.play.setAttribute('aria-pressed', String(this.playing));
    if (!this.error) this.els.state.textContent = this.playing ? 'LIVE' : 'STILL · reduced motion';
    this.last = 0;
    if (!this.ro && typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => { if (this.open) { this.resize(); this.draw(); } });
      this.ro.observe(this.els.canvas.parentElement);
    }
    cancelAnimationFrame(this.raf); this.raf = 0;
    if (this.playing) this.raf = requestAnimationFrame((t) => this.loop(t));
    this.emit();
  }
  unmount() {
    this.open = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.emit();
  }
  status() { return { preset: this.els.preset.value, playing: this.playing, time: this.time, error: this.error, fps: this.fps }; }
}
export const BLANK = ['#version 300 es','precision highp float;','out vec4 fragColor;','uniform vec2 uRes;','uniform float uTime;','uniform vec2 uMouse;','','void main(){','  vec2 uv = gl_FragCoord.xy / uRes;','  vec3 col = 0.5 + 0.5 * cos(uTime + uv.xyx + vec3(0.0, 2.0, 4.0));','  fragColor = vec4(col, 1.0);','}'].join('\n');
