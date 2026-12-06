import * as THREE from 'three';
import { quadVert } from '../shaders.js';
import { blendFrag, maskFrag, BLEND_IDS } from './blend.js';
import { OPS, FRAGS } from './ops/index.js';

/**
 * Grade — the ON1-style look stack, applied to the finished frame.
 *
 * The engine renders world + overlay + transition, then post. Grade reads that
 * frame and walks its layers in order. Each layer is one op shader plus a
 * composite: blend(base, op(base)) weighted by mask x opacity. Masks live in a
 * cache render target per layer and are only rebuilt when something changes, so
 * a still stack costs one op pass and one composite per layer per frame.
 *
 * Nothing here touches the scene graph: a grade is a page-wide treatment, so it
 * survives a stack change, a pack swap, or an empty scene.
 */
export class Grade {
  constructor(engine, opts = {}) {
    this.engine = engine;
    this.renderer = engine.renderer;
    this.layers = [];
    this.time = 0;
    this.enabled = opts.enabled !== false;
    this.compare = opts.compare || 'off';
    this.splitX = opts.splitX ?? 0.5;
    this.reduceMotion = !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    // Phones run the same chain on a weaker GPU. Rather than bolt a separate
    // path onto every caller, the chain carries its own guard: a coarse pointer
    // renders the first four enabled layers at 0.75 resolution. A build inherits
    // it with no generated code.
    const coarse = !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.coarse = coarse;
    this.budget = Number.isFinite(opts.budget) ? opts.budget : coarse ? 4 : 0;
    this.scale = Number.isFinite(opts.scale) ? opts.scale : coarse ? 0.75 : 1;
    this.size = new THREE.Vector2(2, 2);
    this.maps = { sky: null, subject: null, depth: null };
    this._seq = 0;
    this._disposed = false;

    const tOpts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
    this.rtA = new THREE.WebGLRenderTarget(2, 2, tOpts);
    this.rtB = new THREE.WebGLRenderTarget(2, 2, tOpts);
    this.rtMask = new THREE.WebGLRenderTarget(2, 2, { ...tOpts });
    // Three rotating colour targets: an op may not read and write the same
    // texture, and the composite needs a third again.
    this.pool = [new THREE.WebGLRenderTarget(2, 2, tOpts), new THREE.WebGLRenderTarget(2, 2, tOpts), new THREE.WebGLRenderTarget(2, 2, tOpts)];

    this.source = new THREE.WebGLRenderTarget(2, 2, { ...tOpts, depthBuffer: true });

    this.maskMat = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: maskFrag,
      uniforms: {
        tSrc: { value: null },
        tPaint: { value: null },
        tSky: { value: null },
        tSubject: { value: null },
        tDepth: { value: null },
        uHasSky: { value: 0 },
        uHasSubject: { value: 0 },
        uHasDepth: { value: 0 },
        uType: { value: 0 },
        uCentre: { value: new THREE.Vector2(0.5, 0.5) },
        uRadii: { value: new THREE.Vector2(0.35, 0.35) },
        uAngle: { value: 0 },
        uFeather: { value: 0.15 },
        uInvert: { value: 0 },
        uLo: { value: 0 },
        uHi: { value: 1 },
        uTarget: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
        uTolerance: { value: 0.25 },
        uLineP0: { value: new THREE.Vector2(0.15, 0.5) },
        uLineP1: { value: new THREE.Vector2(0.5, 0.5) },
        uAspect: { value: 1 },
        uTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.blendMat = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: blendFrag,
      uniforms: {
        tBase: { value: null },
        tOver: { value: null },
        tMask: { value: null },
        uMode: { value: 0 },
        uOpacity: { value: 1 },
        uHasMask: { value: 0 },
        uMix: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.presentMat = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tSrc;
        uniform sampler2D tBefore;
        uniform float uMode;   // 0 off, 1 hold, 2 split
        uniform float uSplit;
        void main() {
          vec3 c = texture2D(tSrc, vUv).rgb;
          if (uMode > 0.5 && uMode < 1.5) c = texture2D(tBefore, vUv).rgb;
          else if (uMode > 1.5) {
            c = vUv.x < uSplit ? texture2D(tBefore, vUv).rgb : c;
          }
          gl_FragColor = vec4(c, 1.0);
        }
      `,
      uniforms: { tSrc: { value: null }, tBefore: { value: null }, uMode: { value: 0 }, uSplit: { value: 0.5 } },
      depthTest: false,
      depthWrite: false,
    });

    this._quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this._quad.frustumCulled = false;
    this._quadScene = new THREE.Scene();
    this._quadScene.add(this._quad);
    this._cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    for (const l of opts.layers || []) this.add(l.op || l.id, l.params, l);
  }

  get active() {
    return this.enabled && !this._disposed && this.layers.some((l) => l.enabled !== false);
  }

  setSize(w, h) {
    const pw = Math.max(2, Math.floor(w));
    const ph = Math.max(2, Math.floor(h));
    this.size.set(pw, ph);
    const rw = Math.max(2, Math.floor(pw * this.scale));
    const rh = Math.max(2, Math.floor(ph * this.scale));
    for (const rt of [this.rtA, this.rtB, this.rtMask, this.source, ...(this.pool || [])]) rt.setSize(rw, rh);
    this.presentMat.uniforms.uSplit.value = this.splitX;
    this.maskMat.uniforms.uAspect.value = pw / ph;
    if (this.rtBefore) this.rtBefore.setSize(rw, rh);
    for (const l of this.layers) {
      if (l.paint) l.paintDirty = true;
      l.dirty = true;
    }
  }

  /** Insert a layer. `op` is an op id from the registry. */
  add(op, params = {}, opts = {}) {
    const spec = OPS[op];
    if (!spec) throw new Error('unknown grade op: ' + op);
    const id = opts.id || `g${++this._seq}`;
    const uniforms = {};
    // Custom uniforms must be declared by the shader author in GLSL; a chain
    // declaring them per op would drift from the spec, so they are generated.
    let decls = '';
    for (const [key, p] of Object.entries(spec.params)) {
      const ty = p.type === 'colour' ? 'vec3' : p.type === 'vec2' ? 'vec2' : 'float';
      decls += `uniform ${ty} u_${key};\n`;
      uniforms['u_' + key] = { value: this._initial(p) };
    }
    uniforms.tMap = { value: null };
    uniforms.uTime = { value: 0 };
    uniforms.uTexel = { value: new THREE.Vector2(1 / 512, 1 / 512) };
    const material = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: decls + FRAGS[op],
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    if (spec.defines) material.defines = spec.defines;
    // Compile now: a bad shader should fail at add time, not at the first frame.
    material.needsUpdate = true;
    const layer = {
      id,
      op,
      spec,
      material,
      params: {},
      enabled: opts.enabled !== false,
      opacity: opts.opacity ?? 1,
      blend: BLEND_IDS.includes(opts.blend) ? opts.blend : 'normal',
      mask: this._maskDefaults(opts.mask),
      paint: null,
      paintData: opts.paint || null,
      paintDirty: false,
      dirty: true,
    };
    for (const [k, p] of Object.entries(spec.params)) {
      this.setParam(id, k, params[k] ?? p.default);
    }
    this.layers.push(layer);
    // A serialised stroke sheet comes back with the layer (built pages and
    // scene loads); replay it off the caller's stack.
    if (layer.paintData) this.restorePaint(id, layer.paintData).catch(() => {});
    return id;
  }

  _initial(p) {
    if (p.type === 'colour') return new THREE.Vector3(1, 1, 1);
    if (p.type === 'vec2') return new THREE.Vector2(0.5, 0.5);
    if (p.type === 'bool') return 0;
    return Number(p.default) || 0;
  }

  _maskDefaults(mask) {
    return {
      type: 'none',
      cx: 0.5, cy: 0.5, rx: 0.35, ry: 0.35, angle: 0,
      feather: 0.15, invert: false, lo: 0.15, hi: 0.65,
      colour: '#808080', tolerance: 0.35,
      p0: { x: 0.5, y: 0.12 }, p1: { x: 0.5, y: 0.55 },
      ...(mask || {}),
    };
  }

  remove(id) {
    const i = this.layers.findIndex((l) => l.id === id);
    if (i < 0) return false;
    const [l] = this.layers.splice(i, 1);
    l.material.dispose();
    if (l.canvas && l.paint) l.paint.dispose();
    return true;
  }

  layer(id) { return this.layers.find((l) => l.id === id); }

  enable(id, on) {
    const l = this.layer(id); if (!l) return;
    l.enabled = !!on;
  }

  /** Move a layer to an index (the stack is order-critical). */
  move(id, to) {
    const i = this.layers.findIndex((l) => l.id === id);
    if (i < 0) return;
    const [l] = this.layers.splice(i, 1);
    this.layers.splice(Math.max(0, Math.min(this.layers.length, to)), 0, l);
  }

  setOpacity(id, v) {
    const l = this.layer(id); if (!l) return;
    l.opacity = Math.min(1, Math.max(0, Number(v)));
  }

  setBlend(id, mode) {
    if (!BLEND_IDS.includes(mode)) return;
    const l = this.layer(id); if (!l) return;
    l.blend = mode;
  }

  setMask(id, patch) {
    const l = this.layer(id); if (!l) return;
    Object.assign(l.mask, patch || {});
    l.dirty = true;
  }

  /**
   * Segmentation maps for the sky / background / depth masks. URLs are pack
   * files; a missing one leaves that mask on its heuristic. Textures load
   * asynchronously and every mask is rebuilt when they arrive.
   */
  setMaps(maps = {}) {
    const load = (url) => new Promise((res) => {
      if (!url) return res(null);
      new THREE.TextureLoader().load(
        url,
        (t) => { t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; res(t); },
        undefined,
        () => res(null),
      );
    });
    Promise.all([load(maps.sky), load(maps.subject), load(maps.depth)]).then(([sky, subject, depth]) => {
      for (const [k, t] of [['sky', sky], ['subject', subject], ['depth', depth]]) {
        if (this.maps[k] && this.maps[k] !== t) this.maps[k].dispose();
        this.maps[k] = t;
      }
      for (const l of this.layers) l.dirty = true;
    });
  }

  /** Read a pack's meta and attach whatever maps it names. */
  async setMapsFromPack(pack) {
    if (!pack) return this.setMaps({});
    const base = String(pack).replace(/\/+$/, '');
    try {
      const meta = await fetch(base + '/meta.json').then((r) => (r.ok ? r.json() : null));
      if (!meta) return this.setMaps({});
      this.setMaps({
        sky: meta.sky ? base + '/' + meta.sky : null,
        subject: meta.subject ? base + '/' + meta.subject : null,
        depth: meta.depthseg ? base + '/' + meta.depthseg : null,
      });
    } catch {
      this.setMaps({});
    }
  }

  setParam(id, key, v) {
    const l = this.layer(id); if (!l) return;
    const p = l.spec.params[key];
    if (!p) return;
    const val = this._coerce(p, v);
    l.params[key] = val;
    const u = l.material.uniforms['u_' + key];
    if (!u) return;
    if (p.type === 'colour') {
      const c = new THREE.Color(val);
      u.value.set(c.r, c.g, c.b);
    } else if (p.type === 'vec2') {
      u.value.set(val.x, val.y);
    } else {
      u.value = p.type === 'bool' ? (val ? 1 : 0) : val;
    }
    l.dirty = true;
  }

  _coerce(p, v) {
    if (p.type === 'bool') return !!v;
    if (p.type === 'colour') return typeof v === 'string' ? v : '#ffffff';
    if (p.type === 'vec2') return typeof v === 'object' && v ? { x: Number(v.x), y: Number(v.y) } : { x: 0.5, y: 0.5 };
    const n = Number(v);
    const min = p.min ?? 0, max = p.max ?? 1;
    return Math.min(max, Math.max(min, Number.isFinite(n) ? n : p.default));
  }

  /** One-click style from the op's styles row. */
  applyStyle(id, styleId) {
    const l = this.layer(id); if (!l) return;
    const st = (l.spec.styles || []).find((s) => s.id === styleId);
    if (!st) return;
    for (const [k, v] of Object.entries(st.params)) this.setParam(id, k, v);
  }

  /** Brush painting: `uv` in page space, radius in page units. */
  /** Create (once) the 512² paint canvas behind a brush mask. */
  _ensurePaint(l) {
    if (l.canvas) return;
    l.canvas = document.createElement('canvas');
    l.canvas.width = 512; l.canvas.height = 512;
    l.ctx = l.canvas.getContext('2d');
    l.ctx.fillStyle = '#000'; l.ctx.fillRect(0, 0, 512, 512);
    const tex = new THREE.CanvasTexture(l.canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    l.paint = tex;
    l.paintDirty = true;
  }

  /** Re-apply a serialised stroke sheet (a data URL) onto a brush layer. */
  async restorePaint(id, dataUrl) {
    const l = this.layer(id); if (!l || !dataUrl) return;
    this._ensurePaint(l);
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = dataUrl; });
    l.ctx.drawImage(img, 0, 0, 512, 512);
    l.paint.needsUpdate = true;
    l.dirty = true;
    l.mask.type = 'brush';
  }

  paint(id, uv, radius = 0.06, strength = 0.7, erase = false) {
    const l = this.layer(id); if (!l) return;
    this._ensurePaint(l);
    const c = l.ctx;
    const x = uv.x * 512;
    const y = (1 - uv.y) * 512;
    const r = Math.max(2, radius * 512);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const a = Math.min(1, strength);
    const col = erase ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalCompositeOperation = erase ? 'source-over' : 'lighter';
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    l.paintDirty = true;
    l.dirty = true;
    if (l.paint) l.paint.needsUpdate = true;
    l.mask.type = 'brush';
    // Keep the stroke sheet in the serialised state; a mask that survives a
    // reload is the difference between a tool and a demo.
    try { l.paintData = l.canvas.toDataURL('image/png'); } catch { /* tainted */ }
  }

  clearPaint(id) {
    const l = this.layer(id); if (!l || !l.ctx) return;
    l.ctx.globalCompositeOperation = 'source-over';
    l.ctx.fillStyle = '#000';
    l.ctx.fillRect(0, 0, 512, 512);
    if (l.paint) l.paint.needsUpdate = true;
    l.paintDirty = true;
  }

  _blit(mat, target) {
    this._quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.clear();
    this.renderer.render(this._quadScene, this._cam);
  }

  _buildMask(l, src) {
    const m = l.mask;
    const u = this.maskMat.uniforms;
    u.tSrc.value = src.texture;
    u.tPaint.value = l.paint || null;
    u.tSky.value = this.maps.sky || null;
    u.tSubject.value = this.maps.subject || null;
    u.tDepth.value = this.maps.depth || null;
    u.uHasSky.value = this.maps.sky ? 1 : 0;
    u.uHasSubject.value = this.maps.subject ? 1 : 0;
    u.uHasDepth.value = this.maps.depth ? 1 : 0;
    u.uType.value = { none: 0, radial: 1, linear: 2, luminance: 3, range: 4, brush: 5, sky: 6, background: 7, depth: 8 }[m.type] ?? 0;
    u.uCentre.value.set(m.cx, m.cy);
    u.uRadii.value.set(Math.max(0.01, m.rx), Math.max(0.01, m.ry));
    u.uAngle.value = (m.angle || 0) * Math.PI / 180;
    u.uFeather.value = m.feather;
    u.uInvert.value = m.invert ? 1 : 0;
    u.uLo.value = m.lo;
    u.uHi.value = m.hi;
    u.uTolerance.value = m.tolerance;
    const c = new THREE.Color(m.colour || '#808080');
    u.uTarget.value.set(c.r, c.g, c.b);
    u.uLineP0.value.set(m.p0.x, m.p0.y);
    u.uLineP1.value.set(m.p1.x, m.p1.y);
    u.uTexel.value.set(1 / this.size.x, 1 / this.size.y);
    this._blit(this.maskMat, this.rtMask);
    l.dirty = false;
    return this.rtMask;
  }

  update(dt) {
    this.time += dt;
  }

  /**
   * Walk the chain. `src` is the finished frame (a render target). Writes to
   * `target` (null = screen) through the present pass, which also carries the
   * before/after compare modes.
   */
  render(src, target) {
    if (!this.enabled || this._disposed) return false;
    const w = this.size.x, h = this.size.y;
    // The phone budget renders the first N enabled layers; the rest stay in the
    // stack (and in the file) but are held off the GPU.
    let pass = this.layers.filter((l) => l.enabled !== false);
    if (this.budget > 0) pass = pass.slice(0, this.budget);
    // No enabled layer is still a valid state: the frame passes through
    // untouched rather than the last presented frame sticking to the target.
    if (!pass.length) {
      this._blit(this._plain(src), target);
      return true;
    }

    // Keep a copy of the untreated frame for compare.
    if (this.compare !== 'off') {
      if (!this.rtBefore) {
        this.rtBefore = new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
        this.rtBefore.setSize(w, h);
      }
      this._blit(this._plain(src), this.rtBefore);
    }

    let cur = src;
    let k = 0;
    for (const l of pass) {
      const out = this.pool[k % 3];
      const dst = this.pool[(k + 1) % 3];
      k += 2;
      l.material.uniforms.tMap.value = cur.texture;
      l.material.uniforms.uTexel.value.set(1 / w, 1 / h);
      l.material.uniforms.uTime.value = this.reduceMotion ? 0 : this.time;
      this._blit(l.material, out);

      let maskTex = null;
      if (l.mask.type !== 'none') {
        if (l.dirty || !l.maskTex) l.maskTex = this._buildMask(l, src);
        maskTex = l.maskTex;
      }
      const b = this.blendMat.uniforms;
      b.tBase.value = cur.texture;
      b.tOver.value = out.texture;
      b.tMask.value = maskTex ? maskTex.texture : null;
      b.uHasMask.value = maskTex ? 1 : 0;
      b.uMode.value = BLEND_IDS.indexOf(l.blend);
      b.uOpacity.value = l.opacity;
      this._blit(this.blendMat, dst);
      cur = dst;
    }

    this.presentMat.uniforms.tSrc.value = cur.texture;
    this.presentMat.uniforms.tBefore.value = (this.rtBefore || cur).texture;
    this.presentMat.uniforms.uMode.value = this.compare === 'split' ? 2 : this.compare === 'off' ? 0 : 1;
    this.presentMat.uniforms.uSplit.value = this.splitX;
    this._blit(this.presentMat, target);
    return true;
  }

  _plain(src) {
    if (!this._plainMat) {
      this._plainMat = new THREE.ShaderMaterial({
        vertexShader: quadVert,
        fragmentShader: 'varying vec2 vUv; uniform sampler2D tMap; void main(){ gl_FragColor = texture2D(tMap, vUv); }',
        uniforms: { tMap: { value: null } },
        depthTest: false,
        depthWrite: false,
      });
    }
    this._plainMat.uniforms.tMap.value = src.texture;
    return this._plainMat;
  }

  toJSON() {
    return {
      enabled: this.enabled,
      compare: this.compare,
      layers: this.layers.map((l) => ({
        op: l.op,
        params: { ...l.params },
        enabled: l.enabled,
        opacity: l.opacity,
        blend: l.blend,
        mask: { ...l.mask },
        ...(l.mask.type === 'brush' && l.paintData ? { paint: l.paintData } : {}),
      })),
    };
  }

  destroy() {
    this._disposed = true;
    for (const l of this.layers) {
      l.material.dispose();
      if (l.paint) l.paint.dispose();
    }
    for (const rt of [this.rtA, this.rtB, this.rtMask, this.source, ...this.pool]) rt.dispose();
    if (this.rtBefore) this.rtBefore.dispose();
    this.layers = [];
  }
}

export function createGrade(engine, opts) {
  return new Grade(engine, opts);
}
