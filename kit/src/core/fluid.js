import * as THREE from 'three';
import { quadVert } from '../shaders.js';

/**
 * Fluid — advection ink.
 *
 * Two ping-pong pairs: a 128² velocity field and a 256² dye field. Each frame
 * the velocity advects the dye (semi-Lagrangian), both dissipate, and pointer
 * motion splats velocity + colour.
 *
 * It is advection, not an incompressible Navier-Stokes solve: no curl,
 * vorticity or pressure projection. That is a deliberate trade — four passes
 * instead of eleven, and for ink/smoke behind a scene the difference is hard to
 * see. Upgrade path is in TOOLKIT.md §07.
 *
 * ENCODING — velocity lives in an RGBA8 target, so signed values are stored
 * with a 0.5 bias (0.5 = zero motion) and decoded with `* 2 - 1`. Every
 * operation on velocity must therefore happen in SIGNED space and be re-biased
 * on write. Multiplying the biased texture by a decay factor pulls 0.5 toward
 * 0, which decodes to −1 — a uniform full-speed drift that carries the dye
 * off-screen in about a second. That was the "dye reads 0" bug: one shared
 * advect material and one shared splat material served both fields, so the dye
 * path inherited the velocity encoding rules.
 *
 * Hence four materials: advectVel / advectDye, splatVel / splatDye.
 *
 * Off-field sampling: the semi-Lagrangian backtrace can land outside [0,1].
 * Clamping would smear the border texel across the frame, so both passes
 * multiply by an `inside` mask instead — that is what the continuous field
 * does.
 */
export class Fluid {
  constructor(renderer, { sim = 128, dye = 256, velDecay = 0.965, dyeDecay = 0.992 } = {}) {
    this.renderer = renderer;
    // Persistence is per-instance so labs can tune the field without changing
    // the studio effect's shipped defaults. Clamp to a positive decay: a zero
    // decay erases the field, a value above one would light it up forever.
    this.velDecay = Math.min(0.999, Math.max(0.8, Number(velDecay) || 0.965));
    this.dyeDecay = Math.min(0.9995, Math.max(0.8, Number(dyeDecay) || 0.992));
    const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, type: THREE.UnsignedByteType };
    this.simSize = sim;
    this.dyeSize = dye;
    this.velRT = [new THREE.WebGLRenderTarget(sim, sim, opts), new THREE.WebGLRenderTarget(sim, sim, opts)];
    this.dyeRT = [new THREE.WebGLRenderTarget(dye, dye, opts), new THREE.WebGLRenderTarget(dye, dye, opts)];

    const mk = (fragmentShader, uniforms) => {
      const m = new THREE.ShaderMaterial({ vertexShader: quadVert, fragmentShader, uniforms, depthTest: false, depthWrite: false });
      const scene = new THREE.Scene();
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
      quad.frustumCulled = false;
      scene.add(quad);
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      return { m, scene, camera };
    };

    // --- advection -----------------------------------------------------------
    // Backtrace by the velocity at this texel, then mask the result to the field.
    const advectBody = /* glsl */ `
      precision highp float;
      uniform sampler2D tPrev;
      uniform sampler2D tVel;
      uniform float uDt;
      uniform float uDecay;
      varying vec2 vUv;
      vec2 backtrace() {
        vec2 vel = texture2D(tVel, vUv).xy * 2.0 - 1.0;
        return vUv - vel * uDt;
      }
      float insideOf(vec2 uv) {
        return step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      }`;

    this.advectVel = mk(
      advectBody + /* glsl */ `
      void main() {
        vec2 uv = backtrace();
        vec2 v = (texture2D(tPrev, clamp(uv, 0.0, 1.0)).xy * 2.0 - 1.0) * uDecay * insideOf(uv);
        gl_FragColor = vec4(v * 0.5 + 0.5, 0.5, 1.0);
      }`,
      { tPrev: { value: null }, tVel: { value: null }, uDt: { value: 0.016 }, uDecay: { value: 0.965 } }
    );

    this.advectDye = mk(
      advectBody + /* glsl */ `
      void main() {
        vec2 uv = backtrace();
        vec3 c = texture2D(tPrev, clamp(uv, 0.0, 1.0)).rgb * uDecay * insideOf(uv);
        gl_FragColor = vec4(c, 1.0);
      }`,
      { tPrev: { value: null }, tVel: { value: null }, uDt: { value: 0.016 }, uDecay: { value: 0.992 } }
    );

    // --- splats --------------------------------------------------------------
    const splatBody = /* glsl */ `
      precision highp float;
      uniform sampler2D tPrev;
      uniform vec2 uPoint;
      uniform float uRadius;
      uniform float uAspect;
      varying vec2 vUv;
      float lobe() {
        vec2 d = vUv - uPoint;
        d.x *= uAspect;
        return exp(-dot(d, d) / (uRadius * uRadius));
      }`;

    // Velocity: signed add in decoded space, clamped to unit length so the
    // biased encoding never clips (clipping in encoded space is one-sided).
    this.splatVel = mk(
      splatBody + /* glsl */ `
      uniform vec2 uDelta;
      void main() {
        vec2 v = (texture2D(tPrev, vUv).xy * 2.0 - 1.0) + uDelta * lobe();
        float m = length(v);
        if (m > 1.0) v /= m;
        gl_FragColor = vec4(v * 0.5 + 0.5, 0.5, 1.0);
      }`,
      { tPrev: { value: null }, uPoint: { value: new THREE.Vector2(0.5, 0.5) }, uDelta: { value: new THREE.Vector2() }, uRadius: { value: 0.06 }, uAspect: { value: 1 } }
    );

    // Dye: additive colour, stored straight (no encoding).
    this.splatDye = mk(
      splatBody + /* glsl */ `
      uniform vec3 uColor;
      void main() {
        vec4 prev = texture2D(tPrev, vUv);
        gl_FragColor = vec4(prev.rgb + uColor * lobe(), 1.0);
      }`,
      { tPrev: { value: null }, uPoint: { value: new THREE.Vector2(0.5, 0.5) }, uColor: { value: new THREE.Vector3() }, uRadius: { value: 0.06 }, uAspect: { value: 1 } }
    );

    // Velocity buffers must START at 0.5 (= zero): an untouched pixel that reads
    // 0 decodes to −1 and drags the whole dye field off-screen.
    const prevColor = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x808080, 1);
    for (const rt of this.velRT) {
      renderer.setRenderTarget(rt);
      renderer.clear();
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(prevColor, prevAlpha);

    this.index = 0;
    this.dyeIndex = 0;
    this.texture = this.dyeRT[0].texture;
    this.aspect = 1;
  }

  /** Release every render target and pass material. Layers that own a Fluid
   *  must call this from destroy(); without it a chip toggle keeps two sim
   *  targets and a dye target alive for the rest of the session. */
  dispose() {
    for (const rt of [...this.velRT, ...this.dyeRT]) rt.dispose();
    for (const pass of [this.advectVel, this.advectDye, this.splatVel, this.splatDye]) {
      pass.scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
  }

  /** Kept for callers that reach into the dye splat's uniforms. */
  get splatPass() {
    return this.splatDye;
  }

  setAspect(a) {
    this.aspect = a;
    this.splatVel.m.uniforms.uAspect.value = a;
    this.splatDye.m.uniforms.uAspect.value = a;
  }

  _pass(pass, target) {
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(target);
    this.renderer.render(pass.scene, pass.camera);
    this.renderer.setRenderTarget(prev);
  }

  splat(x, y, dx, dy, color, radius = 0.06) {
    const u = this.splatVel.m.uniforms;
    u.uPoint.value.set(x, y);
    u.uRadius.value = radius;
    u.uDelta.value.set(dx, dy);
    u.uAspect.value = this.aspect;
    u.tPrev.value = this.velRT[this.index].texture;
    this._pass(this.splatVel, this.velRT[1 - this.index]);
    this.index = 1 - this.index;

    const d = this.splatDye.m.uniforms;
    d.uPoint.value.set(x, y);
    d.uRadius.value = radius;
    d.uColor.value.set(color[0], color[1], color[2]);
    d.uAspect.value = this.aspect;
    d.tPrev.value = this.dyeRT[this.dyeIndex].texture;
    this._pass(this.splatDye, this.dyeRT[1 - this.dyeIndex]);
    this.dyeIndex = 1 - this.dyeIndex;
    this.texture = this.dyeRT[this.dyeIndex].texture;
  }

  update(dt) {
    const h = Math.min(Math.max(dt, 0.0005), 0.05);

    const a = this.advectVel.m.uniforms;
    a.uDt.value = h * 4.0;
    a.uDecay.value = this.velDecay;
    a.tPrev.value = this.velRT[this.index].texture;
    a.tVel.value = this.velRT[this.index].texture;
    this._pass(this.advectVel, this.velRT[1 - this.index]);
    this.index = 1 - this.index;

    const b = this.advectDye.m.uniforms;
    b.uDt.value = h * 4.0;
    b.uDecay.value = this.dyeDecay;
    b.tPrev.value = this.dyeRT[this.dyeIndex].texture;
    b.tVel.value = this.velRT[this.index].texture;
    this._pass(this.advectDye, this.dyeRT[1 - this.dyeIndex]);
    this.dyeIndex = 1 - this.dyeIndex;
    this.texture = this.dyeRT[this.dyeIndex].texture;
  }
}
