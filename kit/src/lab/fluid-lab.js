// Hermes Immersion Studio — Fluid Lab
// A live ink playground over the studio's own advection fluid. The reference
// tab inspired the tuning-panel vocabulary (force, radius, diffusion, colourful,
// capture) but this is the kit's lighter field, not a copied solver.

import * as THREE from 'three';
import { Fluid } from '../core/fluid.js';
import { quadVert } from '../shaders.js';

const KEY = 'immersion.fluid.settings.v1';
const DEFAULTS = { force: 1.15, radius: 0.075, flow: 0.9, velDecay: 0.974, dyeDecay: 0.994, exposure: 1.55, palette: 'lagoon', colorful: true, auto: true };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class FluidLab {
  constructor(root, { registry, toast, onState } = {}) {
    this.root = root;
    this.reg = registry;
    this.toast = toast || (() => {});
    this.onState = onState || (() => {});
    this.palettes = new Map((registry.palettes || []).map((p) => [p.id, { ...p, rgb: p.colors.map(hex) }]));
    this.settings = { ...DEFAULTS };
    this.currentPresetId = (this.reg.presets || [])[0]?.id || null;
    try {
      const stored = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
      const remembered = stored.presetId;
      if ((this.reg.presets || []).some((p) => p.id === remembered)) {
        this.currentPresetId = remembered;
        delete stored.presetId;
        Object.assign(this.settings, stored);
      }
    } catch {}
    if (!this.palettes.has(this.settings.palette)) this.settings.palette = this.palettes.keys().next().value;
    this.open = false; this.paused = false; this.raf = 0; this.last = 0; this.fpsAcc = 0; this.fpsN = 0; this.fps = 0;
    this.autoAcc = 0; this.down = false; this.lastPt = null; this.frameCount = 0;
    this.reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.build();
  }

  build() {
    this.root.innerHTML = `
      <div class="fl-shell">
        <div class="lab-top">
          <div class="lab-id"><span class="lab-kicker">FLUID LAB</span><strong>Push ink around. Tune the field live.</strong></div>
          <div class="lab-top-actions">
            <label class="lab-field"><span>Preset</span><select id="fl-preset" aria-label="Fluid preset"></select></label>
            <button class="lab-btn primary" id="fl-random" type="button" title="Space">Random splats</button>
            <button class="lab-btn" id="fl-pause" type="button" title="P">Pause</button>
            <button class="lab-btn" id="fl-clear" type="button">Clear</button>
            <button class="lab-btn" id="fl-shot" type="button">Save frame .png</button>
          </div>
        </div>
        <div class="fl-body">
          <section class="fl-stage" aria-label="Interactive fluid canvas">
            <canvas id="fl-canvas"></canvas>
            <div class="lab-overlay"><span id="fl-state">LIVE</span><span id="fl-fps">— fps</span></div>
            <div class="lab-viewhint">Drag or touch to inject ink. Every pointer gets its own velocity splat.</div>
          </section>
          <aside class="fl-panel" aria-label="Fluid tuning controls">
            <div class="fl-note"><b>Advection ink</b><p>Semi-Lagrangian advection with live persistence. This is the studio's light fluid, not a pressure-projected Navier–Stokes solver.</p></div>
            <div class="fl-sliders">
              <label class="fl-slider"><span>Force <output id="fl-force-v"></output></span><input id="fl-force" type="range" min="0.2" max="4" step="0.01"></label>
              <label class="fl-slider"><span>Splat radius <output id="fl-radius-v"></output></span><input id="fl-radius" type="range" min="0.02" max="0.26" step="0.005"></label>
              <label class="fl-slider"><span>Flow speed <output id="fl-flow-v"></output></span><input id="fl-flow" type="range" min="0.25" max="2" step="0.01"></label>
              <label class="fl-slider"><span>Velocity retention <output id="fl-velDecay-v"></output></span><input id="fl-velDecay" type="range" min="0.90" max="0.995" step="0.001"></label>
              <label class="fl-slider"><span>Dye fade <output id="fl-dyeDecay-v"></output></span><input id="fl-dyeDecay" type="range" min="0.95" max="0.999" step="0.001"></label>
              <label class="fl-slider"><span>Exposure <output id="fl-exposure-v"></output></span><input id="fl-exposure" type="range" min="0.5" max="2.6" step="0.01"></label>
            </div>
            <label class="lab-field fl-wide"><span>Palette</span><select id="fl-palette" aria-label="Ink palette"></select></label>
            <div class="fl-checks">
              <label class="chk"><input id="fl-colorful" type="checkbox"> Colourful splats</label>
              <label class="chk"><input id="fl-auto" type="checkbox"> Ambient auto-splats</label>
            </div>
            <p class="fl-hint">Keys while this lab is open: <kbd>P</kbd> pause · <kbd>Space</kbd> random splats. Settings and the last preset are remembered on this machine.</p>
            <p class="fl-source">Reference pattern: <a href="https://paveldogreat.github.io/WebGL-Fluid-Simulation/" target="_blank" rel="noopener">WebGL Fluid Simulation</a> (Pavel Dobryakov). Original code and palettes here are the studio’s own.</p>
          </aside>
        </div>
      </div>`;
    const q = (id) => this.root.querySelector('#' + id);
    this.els = { preset:q('fl-preset'), random:q('fl-random'), pause:q('fl-pause'), clear:q('fl-clear'), shot:q('fl-shot'), canvas:q('fl-canvas'), state:q('fl-state'), fps:q('fl-fps'), palette:q('fl-palette'), colorful:q('fl-colorful'), auto:q('fl-auto') };
    for (const id of ['force','radius','flow','velDecay','dyeDecay','exposure']) this.els[id] = q('fl-' + id);
    for (const s of this.reg.presets || []) { const o = document.createElement('option'); o.value=s.id; o.textContent=s.name; this.els.preset.appendChild(o); }
    for (const p of this.palettes.values()) { const o = document.createElement('option'); o.value=p.id; o.textContent=p.name; this.els.palette.appendChild(o); }
    this.bind();
    this.syncControls();
  }

  bind() {
    const e = this.els;
    e.preset.addEventListener('change', () => { const p = (this.reg.presets || []).find((x) => x.id === e.preset.value); if (p) this.applySettings(p.settings, false); });
    for (const id of ['force','radius','flow','velDecay','dyeDecay','exposure']) {
      e[id].addEventListener('input', () => { this.settings[id] = Number(e[id].value); this.syncControls(); this.persist(); this.drawOnly(); });
    }
    e.palette.addEventListener('change', () => { this.settings.palette = e.palette.value; this.persist(); if (this.paused) this.drawOnly(); });
    e.colorful.addEventListener('change', () => { this.settings.colorful = e.colorful.checked; this.persist(); });
    e.auto.addEventListener('change', () => { this.settings.auto = e.auto.checked; this.persist(); });
    e.random.addEventListener('click', () => this.randomSplats(10));
    e.pause.addEventListener('click', () => this.setPaused(!this.paused));
    e.clear.addEventListener('click', () => this.clear());
    e.shot.addEventListener('click', () => this.saveShot());
    const cv = e.canvas;
    const pt = (ev) => { const r = cv.getBoundingClientRect(); return { x: clamp((ev.clientX - r.left) / Math.max(1, r.width), 0, 1), y: clamp(1 - (ev.clientY - r.top) / Math.max(1, r.height), 0, 1) }; };
    cv.addEventListener('pointerdown', (ev) => { ev.preventDefault(); this.down = true; this.lastPt = pt(ev); cv.setPointerCapture?.(ev.pointerId); if (this.fluid) { const c = this.color(); this.fluid.splat(this.lastPt.x, this.lastPt.y, (Math.random()-0.5)*1.5*this.settings.force, (Math.random()-0.5)*1.5*this.settings.force, c.map((v)=>v*0.6), this.settings.radius*1.5); this.drawOnly(); } });
    cv.addEventListener('pointermove', (ev) => { if (!this.down || !this.fluid) return; const p = pt(ev); const dx=p.x-this.lastPt.x, dy=p.y-this.lastPt.y; if (Math.abs(dx)+Math.abs(dy)>0.0005) { const rgb=this.color(); const shade=this.settings.colorful ? (0.55+Math.random()*0.5) : 0.8; this.fluid.splat(p.x,p.y,dx*26*this.settings.force,dy*26*this.settings.force,rgb.map((v)=>v*shade),this.settings.radius); this.lastPt=p; if (this.paused) this.drawOnly(); } });
    const up = (ev) => { this.down = false; try { cv.releasePointerCapture?.(ev.pointerId); } catch {} };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    this.keyHandler = (ev) => {
      if (!this.open || ev.target && /^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName)) return;
      if (ev.key === 'p' || ev.key === 'P') { ev.preventDefault(); this.setPaused(!this.paused); }
      if (ev.key === ' ' || ev.code === 'Space') { ev.preventDefault(); this.randomSplats(10); }
    };
    addEventListener('keydown', this.keyHandler);
  }

  syncControls() {
    const e = this.els, s = this.settings;
    for (const id of ['force','radius','flow','velDecay','dyeDecay','exposure']) { if (!e[id]) continue; e[id].value = s[id]; const out = this.root.querySelector('#fl-' + id + '-v'); if (out) out.textContent = id === 'radius' ? Number(s[id]).toFixed(3) : id === 'velDecay' || id === 'dyeDecay' ? Number(s[id]).toFixed(3) : Number(s[id]).toFixed(2); }
    if (e.palette) e.palette.value = s.palette; if (e.colorful) e.colorful.checked = !!s.colorful; if (e.auto) e.auto.checked = !!s.auto;
    // A preset is "selected" only when settings still match it; any manual
    // tweak keeps the name but marks it custom in the title.
    const preset = (this.reg.presets || []).find((p) => p.id === this.currentPresetId);
    if (e.preset && [...e.preset.options].some((o) => o.value === this.currentPresetId)) e.preset.value = this.currentPresetId;
    if (preset) e.preset.title = 'Loaded preset: ' + preset.name;
  }
  applyPreset(id) {
    const p = (this.reg.presets || []).find((x) => x.id === id);
    if (!p) return false;
    this.currentPresetId = p.id; this.applySettings(p.settings, false); this.emit(); return true;
  }
  applySettings(settings, announce = true) {
    Object.assign(this.settings, DEFAULTS, settings || {});
    if (!this.palettes.has(this.settings.palette)) this.settings.palette = this.palettes.keys().next().value;
    this.currentPresetId = (this.reg.presets || []).find((p) => JSON.stringify(p.settings) === JSON.stringify(settings))?.id || this.currentPresetId;
    this.syncControls(); this.persist(); this.clear(false); if (announce) this.toast('Fluid preset applied');
    this.emit();
  }
  persist() { try { localStorage.setItem(KEY, JSON.stringify({ ...this.settings, presetId: this.currentPresetId })); } catch {} }
  color() { const p = this.palettes.get(this.settings.palette) || this.palettes.values().next().value; return this.settings.colorful ? p.rgb[Math.floor(Math.random()*p.rgb.length)] : p.rgb[0]; }
  setPaused(v) {
    this.paused = !!v; this.els.pause.textContent = this.paused ? 'Resume' : 'Pause'; this.els.pause.setAttribute('aria-pressed', String(this.paused));
    this.els.state.textContent = this.paused ? (this.reduceMotion ? 'STILL · reduced motion' : 'PAUSED') : 'LIVE';
    if (this.paused) { cancelAnimationFrame(this.raf); this.raf = 0; this.drawOnly(); }
    else if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame((t) => this.loop(t)); }
    this.emit();
  }

  ensure() {
    if (this.renderer) return true;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.els.canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
      this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      this.scene = new THREE.Scene(); this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.material = new THREE.ShaderMaterial({
        vertexShader: quadVert,
        fragmentShader: [
          'precision highp float;',
          'uniform sampler2D tDye; uniform float uExposure; varying vec2 vUv;',
          'void main(){',
          '  vec3 d = texture2D(tDye, vUv).rgb;',
          '  float peak = max(d.r, max(d.g, d.b));',
          '  vec3 tint = d / max(peak, 1e-4);',
          '  float density = 1.0 - exp(-peak * uExposure * 3.35);',
          '  vec3 c = pow(tint * density + vec3(pow(density, 4.0)) * 0.08, vec3(0.82));',
          '  float haze = 0.018 + 0.022 * (1.0 - smoothstep(0.0, 0.9, length(vUv - 0.5)));',
          '  vec3 bg = vec3(0.020,0.027,0.040) + vec3(0.02,0.035,0.05) * haze + vec3(haze*0.4);',
          '  float vignette = 0.74 + 0.26 * smoothstep(1.05, 0.15, length(vUv - 0.5));',
          '  c = pow(c, vec3(0.86));',
          '  gl_FragColor = vec4(bg * vignette + c, 1.0);',
          '}'
        ].join('\n'),
        uniforms: { tDye: { value: null }, uExposure: { value: this.settings.exposure } }, depthTest: false, depthWrite: false,
      });
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material); this.quad.frustumCulled = false; this.scene.add(this.quad);
    } catch (err) { this.toast('Fluid Lab needs WebGL: ' + String(err.message || err).slice(0, 80)); return false; }
    this.newFluid();
    return true;
  }
  newFluid() {
    if (this.fluid) this.fluid.dispose();
    this.fluid = new Fluid(this.renderer, { sim: 128, dye: 512, velDecay: this.settings.velDecay, dyeDecay: this.settings.dyeDecay });
    this.fluid.aspect = 1; this.material.uniforms.tDye.value = this.fluid.texture;
    // Seed a small palette constellation rather than two giant blobs, so the
    // first frame already shows the field's colour range and directionality.
    const p = this.palettes.get(this.settings.palette);
    const seeds = [[0.34,0.56,-0.9,0.35],[0.45,0.43,0.7,0.55],[0.58,0.57,0.45,-0.4],[0.66,0.44,-0.5,0.75]];
    for (let i=0;i<seeds.length;i++) {
      const [x,y,vx,vy]=seeds[i]; const c=p.rgb[i % p.rgb.length];
      this.fluid.splat(x,y,vx*this.settings.force,vy*this.settings.force,c.map((v)=>v*0.48),0.062+0.012*(i%2));
    }
  }
  resize() {
    const host = this.els.canvas.parentElement; const w = Math.max(2, host.clientWidth), h = Math.max(2, host.clientHeight);
    if (this.renderer) { this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1)); this.renderer.setSize(w, h, false); }
    if (this.fluid) this.fluid.setAspect(w / h);
  }
  drawOnly() { if (!this.renderer || !this.fluid) return; this.material.uniforms.tDye.value = this.fluid.texture; this.material.uniforms.uExposure.value = this.settings.exposure; this.renderer.render(this.scene, this.camera); }
  clear(announce = true) { if (!this.ensure()) return; this.resize(); this.newFluid(); this.drawOnly(); if (announce) { this.toast('Fluid field cleared'); this.emit(); } }
  randomSplats(n = 10) {
    if (!this.ensure()) return; n = clamp(Math.round(n || 10), 1, 24);
    for (let i=0;i<n;i++) { const x=0.08+Math.random()*0.84, y=0.08+Math.random()*0.84, a=Math.random()*Math.PI*2, v=(0.8+Math.random()*2.0)*this.settings.force; this.fluid.splat(x,y,Math.cos(a)*v,Math.sin(a)*v,this.color().map((c)=>c*(0.55+Math.random()*0.3)),this.settings.radius*(0.7+Math.random()*0.8)); }
    this.drawOnly(); this.emit();
  }
  saveShot() { if (!this.renderer) return; this.drawOnly(); this.els.canvas.toBlob((blob) => { if (!blob) return; const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='immersion-fluid.png'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); this.toast('Fluid frame saved'); }, 'image/png'); }
  loop(now) {
    this.raf = 0;
    if (!this.open || this.paused) return;
    if (!this.last) this.last = now;
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000)); this.last = now;
    if (this.fluid) {
      const dt = rawDt;
      if (this.settings.auto) { this.autoAcc += dt; if (this.autoAcc > 1.25) { this.autoAcc = 0; this.ambientSplat(); } }
      this.fluid.velDecay = this.settings.velDecay; this.fluid.dyeDecay = this.settings.dyeDecay;
      this.fluid.update(dt * this.settings.flow); this.drawOnly();
      this.fpsAcc += dt; this.fpsN++; if (this.fpsAcc > 0.5) { this.fps = Math.round(this.fpsN / this.fpsAcc); this.fpsAcc = 0; this.fpsN = 0; this.els.fps.textContent = this.fps + ' fps'; }
    }
    if (this.open && !this.paused) this.raf = requestAnimationFrame((t) => this.loop(t));
  }
  ambientSplat() { if (!this.fluid) return; const t=performance.now()*0.0001; const x=0.5+0.32*Math.sin(t*1.7)*Math.cos(t*0.57), y=0.5+0.28*Math.sin(t*1.1+1.2); const p=this.palettes.get(this.settings.palette); const c=p.rgb[Math.floor(Math.random()*p.rgb.length)]; this.fluid.splat(x,y,Math.cos(t*9)*0.6*this.settings.force,Math.sin(t*7)*0.6*this.settings.force,c.map((v)=>v*0.34),this.settings.radius*1.1); }
  emit() { this.onState({ active:this.open, paused:this.paused, preset:this.currentPresetId, settings:{...this.settings}, fps:this.fps }); }
  mount() {
    this.open = true;
    if (!this.ensure()) { this.els.state.textContent = 'NO WEBGL'; return; }
    this.resize(); this.drawOnly(); this.last = 0; this.fpsAcc = 0; this.fpsN = 0;
    // Reduced motion: hold a still seeded frame. The Resume button is the
    // explicit opt-in to live time; nothing animates automatically before it.
    this.paused = this.reduceMotion;
    this.els.pause.textContent = this.paused ? 'Resume' : 'Pause'; this.els.pause.setAttribute('aria-pressed', String(this.paused));
    this.els.state.textContent = this.paused ? 'STILL · reduced motion' : 'LIVE';
    if (!this.ro && typeof ResizeObserver !== 'undefined') { this.ro = new ResizeObserver(() => { if (this.open) { this.resize(); this.drawOnly(); } }); this.ro.observe(this.els.canvas.parentElement); }
    cancelAnimationFrame(this.raf); this.raf = 0;
    if (!this.paused) this.raf = requestAnimationFrame((t) => this.loop(t));
    this.emit();
  }
  unmount() { this.open = false; this.down = false; cancelAnimationFrame(this.raf); this.raf = 0; this.emit(); }
  status() { return { preset:this.currentPresetId || (this.reg.presets[0]||{}).id, paused:this.paused, fps:this.fps, settings:{...this.settings} }; }
}

export const FLUID_LAB_DEFAULTS = DEFAULTS;