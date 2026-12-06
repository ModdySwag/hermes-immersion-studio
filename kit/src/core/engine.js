import * as THREE from 'three';

/**
 * Engine — one renderer, three passes, a list of layers.
 *
 *   pass 1  world    -> render target   (background, relief, particles)
 *   pass 2  overlay  -> render target   (media cards, sampling pass 1)
 *   pass 3  post     -> screen          (bloom + chromatic split)
 *
 * Pass 2 is what lets a card dissolve into the wall behind it: it reads the
 * frame that pass 1 already drew.
 */
export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.autoClear = false;
    // Counters accumulate across the several render() calls one frame makes
    // (world RT, composite, overlay, post), and are reset once per frame in
    // tick(). Reading info.render after the frame without this gives the last
    // pass only — 1 call / 2 triangles for any scene.
    this.renderer.info.autoReset = false;
    THREE.ColorManagement.enabled = false;

    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 40);
    this.camera.position.z = 15;

    this.world = new THREE.Scene();
    this.overlay = new THREE.Scene();

    this.quadScene = new THREE.Scene();
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D tA; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tA, vUv); }',
        uniforms: { tA: { value: null } },
        depthTest: false,
        depthWrite: false,
      })
    );
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false };
    this.rtWorld = new THREE.WebGLRenderTarget(2, 2, { ...opts, depthBuffer: true });
    // The composite never needs depth: it is one fullscreen blit plus overlay
    // quads that either set depthTest false (ink, water, GLB, fish) or are
    // coplanar (cards at z=0). A depth attachment here costs ~60 MB at
    // 3440×1440 with DPR 1.75 and buys nothing.
    this.rtComposite = new THREE.WebGLRenderTarget(2, 2, { ...opts, depthBuffer: false });

    this.layers = [];
    this.time = 0;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // A viewer pause is not the same as a hidden tab: a paused page must stay
    // paused when the tab becomes visible again.
    this.paused = false;
    this.post = null;
    // Optional page-wide grade chain (see grade/grade.js). Rendered after post,
    // before the screen; null costs nothing.
    this.grade = null;
    // Optional presenter between the composite and the screen (page-transition).
    // It is not a layer: a layer draws into the world/overlay, while this reads
    // the finished frame and writes a new one. Null costs nothing.
    this.transition = null;

    this.resize = this.resize.bind(this);
    this.tick = this.tick.bind(this);
    window.addEventListener('resize', this.resize);
    this.resize();
  }

  /** layer: { name, label, update(dt, t), setEnabled(bool), setSize(w, h) } */
  add(layer) {
    this.layers.push(layer);
    // Mount at the canvas size, not the window size: in the studio shell the
    // canvas is a grid cell, and a layer that reads innerWidth on mount would
    // lay out for the window.
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (layer.setSize) layer.setSize(w, h, this.camera);
    return layer;
  }

  setPost(post) {
    this.post = post;
  }

  setGrade(grade) {
    this.grade = grade;
    // Size from the element, like resize() does: there is no engine-level size.
    if (grade) {
      const dpr = this.renderer.getPixelRatio();
      grade.setSize(
        Math.max(2, Math.floor((this.canvas.clientWidth || window.innerWidth) * dpr)),
        Math.max(2, Math.floor((this.canvas.clientHeight || window.innerHeight) * dpr)),
      );
    }
  }

  resize() {
    // The canvas is a grid cell in the studio and full-window on a built page:
    // always measure the element, not the window.
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    const dpr = this.renderer.getPixelRatio();
    const pw = Math.max(2, Math.floor(w * dpr));
    const ph = Math.max(2, Math.floor(h * dpr));
    this.rtWorld.setSize(pw, ph);
    this.rtComposite.setSize(pw, ph);
    if (this.post) this.post.setSize(pw, ph);
    if (this.grade) this.grade.setSize(pw, ph);
    if (this.transition && this.transition.setSize) this.transition.setSize(pw, ph);
    this.layers.forEach((l) => l.setSize && l.setSize(w, h, this.camera));
  }

  start() {
    this.clock = new THREE.Clock();
    this.running = true;
    // A hidden tab still wakes rAF (throttled) and keeps the last frame's GPU
    // state alive. Pause the loop outright and discard the gap on return, so a
    // slept laptop does not resume with one giant dt clamped mid-effect.
    this.onVisibility = () => {
      if (document.hidden) {
        this.running = false;
        cancelAnimationFrame(this.raf);
      } else if (!this.running && !this.paused) {
        this.running = true;
        this.clock.getDelta();
        this.raf = requestAnimationFrame(this.tick);
      }
    };
    document.addEventListener('visibilitychange', this.onVisibility);
    this.raf = requestAnimationFrame(this.tick);
  }

  /**
   * Viewer pause. Unlike a hidden tab this is deliberate, so visibilitychange
   * must not silently resume it. Pausing leaves the last frame on screen.
   */
  setPaused(v) {
    const next = !!v;
    this.paused = next;
    if (next) {
      this.running = false;
      cancelAnimationFrame(this.raf);
    } else if (this.clock && !document.hidden && !this.running) {
      // A viewer cannot resume an engine that was never started; there is no
      // clock to measure the gap against.
      this.running = true;
      this.clock.getDelta();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  tick() {
    if (!this.running) return;
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.time += dt;

    for (const l of this.layers) {
      if (l.enabled === false) continue;
      if (!l.update) continue;
      // One bad layer must not kill the frame loop for every other layer.
      try {
        l.update(dt, this.time, this.camera);
      } catch (err) {
        if (!l.__errored) {
          l.__errored = true;
          console.error('[layer ' + (l.name || '?') + ']', err);
        }
      }
    }

    if (this.transition && this.transition.update) {
      try {
        this.transition.update(dt, this.time);
      } catch (err) {
        if (!this.transition.__errored) {
          this.transition.__errored = true;
          console.error('[transition]', err);
        }
      }
    }

    if (this.post && this.post.update) {
      try {
        this.post.update(dt, this.time);
      } catch (err) {
        if (!this.post.__errored) {
          this.post.__errored = true;
          console.error('[post]', err);
        }
      }
    }

    const r = this.renderer;
    r.info.reset();

    r.setRenderTarget(this.rtWorld);
    r.clear();
    r.render(this.world, this.camera);

    r.setRenderTarget(this.rtComposite);
    r.clear();
    this.quad.material.uniforms.tA.value = this.rtWorld.texture;
    r.render(this.quadScene, this.ortho);
    r.render(this.overlay, this.camera);

    // A transition reads the frame just composited and writes the frame that is
    // presented. Post still runs once, on the transition's output, so bloom does
    // not pop off and back on at the wipe's ends.
    let finalSrc = this.rtComposite;
    if (this.transition && this.transition.active) {
      const out = this.transition.compose(r, this.rtComposite);
      if (out) finalSrc = out;
    }

    if (this.grade && this.grade.active) {
      // Grade needs the treated frame as a texture, so post writes to the
      // grade's own source target instead of the screen.
      if (this.post && this.post.enabled) this.post.render(finalSrc, this.grade.source);
      else {
        this.quad.material.uniforms.tA.value = finalSrc.texture;
        r.setRenderTarget(this.grade.source);
        r.clear();
        r.render(this.quadScene, this.ortho);
      }
      if (this.grade.update) this.grade.update(dt);
      this.grade.render(this.grade.source, null);
    } else if (this.post && this.post.enabled) {
      this.post.render(finalSrc, null);
    } else {
      this.quad.material.uniforms.tA.value = finalSrc.texture;
      r.setRenderTarget(null);
      r.clear();
      r.render(this.quadScene, this.ortho);
    }

    // True per-frame cost: every pass in this frame, not the last one.
    this.stats = {
      calls: r.info.render.calls,
      triangles: r.info.render.triangles,
      points: r.info.render.points,
      lines: r.info.render.lines,
      frames: r.info.render.frame,
    };

    this.raf = requestAnimationFrame(this.tick);
  }
}
