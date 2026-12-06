import * as THREE from 'three';
import { quadVert, wipeFrag } from '../shaders.js';
import { readTokens, tokenVec3 } from '../core/tokens.js';

/**
 * createPageTransition — a noise-wipe between two states of the SAME page.
 *
 * The reference renders two views to a background and a UI target and blends
 * them with a noise mask. A one-page site has one WebGL view, so this module
 * captures the composite at the moment a route change begins (rtFrom), keeps
 * rendering the live composite (rtLive), and wipes between the two on a
 * fullscreen pass. The pass sits between the engine's composite and its post
 * chain: `engine.transition = transition` and the engine presents the wipe's
 * output instead of the raw composite while a transition runs. It is a
 * presenter, not a layer — a layer draws geometry, this reads a finished frame.
 *
 * Route contract (option A — in-page route states, no router, no history):
 *
 *   <section data-fx-route="work" data-fx-active> ... </section>
 *   <section data-fx-route="about" hidden> ... </section>
 *   <a href="#about" data-fx-to="about">About</a>
 *
 * Clicking a [data-fx-to] link calls go(id): the wipe starts, the DOM swaps at
 * ~50% (old section hidden, new shown + focus moved + scroll reset), and the
 * wipe reveals the live frame. Reduced motion snaps with no wipe. A real
 * router can keep this pass and feed it `begin()` — the shader does not care
 * where the route state came from.
 *
 *   const transition = createPageTransition(engine, { noiseScale: 0.63 });
 *   engine.transition = transition;
 *   transition.go('about');
 *
 * Degrade: without [data-fx-route] sections the pass still works (a self-wipe,
 * the studio preview); without WebGL nothing is created. `preview: true` plays
 * one self-wipe on mount so a chip can be judged on its own output.
 */

// Value-noise texture for the front. Generated, not shipped: a page should not
// need an extra asset to get a torn edge, and the pattern must be identical
// across resolutions or the seam changes shape when the window resizes.
function makeNoiseTexture(size = 256, seed = 11) {
  const data = new Uint8Array(size * size * 4);
  const hash = (x, y) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const vnoise = (x, y, period) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smooth(x - xi);
    const yf = smooth(y - yi);
    const x0 = ((xi % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y0 = ((yi % period) + period) % period;
    const y1 = (y0 + 1) % period;
    return lerp(lerp(hash(x0, y0), hash(x1, y0), xf), lerp(hash(x0, y1), hash(x1, y1), xf), yf);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0;
      let amp = 0.5;
      let per = 4;
      for (let o = 0; o < 5; o++) {
        v += amp * vnoise((x / size) * per, (y / size) * per, per);
        amp *= 0.5;
        per *= 2;
      }
      // Stretch the contrast: a field hovering around 0.5 would read as a blur,
      // not a tear.
      v = Math.min(1, Math.max(0, (v - 0.34) / 0.5));
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(v * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createPageTransition(
  engine,
  {
    duration = 0.9,
    noiseScale = 0.63,
    feather = 0.15,
    uiSmear = 0.4,
    angle = 0,
    swapAt = 0.5,
    scrollTop = true,
    focusSwap = true,
    ink = null,
    preview = false,
    previewDelay = 420,
  } = {}
) {
  const renderer = engine.renderer;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tokens = readTokens();
  const inkVec = ink && ink.length === 3 ? tokenVec3(ink) : tokenVec3(tokens.ink);

  let durationNow = clamp(Number(duration) || 0.9, 0.25, 3);
  let swapPoint = clamp(Number(swapAt) || 0.5, 0.2, 0.8);
  let playing = false;
  let progress = 0;
  let maxProgress = 0;
  let pendingTo = null;
  let swapped = false;
  let fadedOut = false;
  let plays = 0;
  let swaps = 0;
  let frames = 0;
  let enabled = true;

  const material = new THREE.ShaderMaterial({
    vertexShader: quadVert,
    fragmentShader: wipeFrag,
    uniforms: {
      tFrom: { value: null },
      tLive: { value: null },
      tNoise: { value: makeNoiseTexture() },
      uProgress: { value: 0 },
      uDir: { value: new THREE.Vector2(1, 0) },
      uNoiseScale: { value: clamp(Number(noiseScale) || 0.63, 0.05, 4) },
      uFeather: { value: clamp(Number(feather) || 0.15, 0.01, 0.6) },
      uSmear: { value: clamp(Number(uiSmear) ?? 0.4, 0, 2) },
      uInk: { value: inkVec },
      uInkAmount: { value: 0.55 },
    },
    depthTest: false,
    depthWrite: false,
  });

  const copyMat = new THREE.ShaderMaterial({
    vertexShader: quadVert,
    fragmentShader:
      'precision highp float; uniform sampler2D tSrc; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tSrc, vUv); }',
    uniforms: { tSrc: { value: null } },
    depthTest: false,
    depthWrite: false,
  });

  const quadScene = new THREE.Scene();
  const copyScene = new THREE.Scene();
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  quadScene.add(quad);
  const copyQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat);
  copyQuad.frustumCulled = false;
  copyScene.add(copyQuad);

  const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
  let rtFrom = null;
  let rtOut = null;

  function ensureTargets() {
    const w = Math.max(2, engine.rtComposite.width);
    const h = Math.max(2, engine.rtComposite.height);
    if (!rtFrom) {
      rtFrom = new THREE.WebGLRenderTarget(w, h, opts);
      rtOut = new THREE.WebGLRenderTarget(w, h, opts);
    } else if (rtFrom.width !== w || rtFrom.height !== h) {
      rtFrom.setSize(w, h);
      rtOut.setSize(w, h);
    }
  }

  const routeEls = () => [...document.querySelectorAll('[data-fx-route]')];
  const routeFor = (to) => routeEls().find((s) => s.getAttribute('data-fx-route') === to) || null;

  function scrollToTop() {
    const se = document.scrollingElement || document.documentElement;
    if (se && se.scrollTo) se.scrollTo(0, 0);
    else if (typeof scrollTo === 'function') scrollTo(0, 0);
  }

  /** Swap the DOM to a route state. Returns false when the route does not exist. */
  function applyRoute(to, { focus = focusSwap } = {}) {
    const next = routeFor(to);
    if (!next) return false;
    for (const s of routeEls()) {
      const on = s === next;
      if (on) {
        s.hidden = false;
        s.setAttribute('data-fx-active', '');
      } else {
        s.hidden = true;
        s.removeAttribute('data-fx-active');
      }
    }
    for (const a of document.querySelectorAll('[data-fx-to]')) {
      if (a.getAttribute('data-fx-to') === to) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    // Focus follows the route: a keyboard user should not be left on a link
    // whose target just disappeared.
    if (!next.hasAttribute('tabindex')) next.setAttribute('tabindex', '-1');
    if (focus) {
      try {
        next.focus({ preventScroll: true });
      } catch {
        next.focus();
      }
    }
    if (scrollTop) scrollToTop();
    document.dispatchEvent(new CustomEvent('fx:route', { detail: { to, id: next.id || null } }));
    return true;
  }

  function clearFade() {
    for (const s of routeEls()) {
      s.style.transition = '';
      s.style.opacity = '';
    }
  }

  function capture() {
    ensureTargets();
    // The composite still holds the frame the user is looking at: tick() renders
    // it every frame and never clears it afterwards.
    copyMat.uniforms.tSrc.value = engine.rtComposite.texture;
    renderer.setRenderTarget(rtFrom);
    renderer.clear();
    renderer.render(copyScene, ortho);
    renderer.setRenderTarget(null);
  }

  function begin(to = null) {
    if (!enabled) return false;
    if (reduce) {
      // Reduced motion: the route still changes, it just does not animate.
      // Focus follows the route either way — that is accessibility, not motion.
      if (to != null) applyRoute(to);
      return true;
    }
    if (playing) finishNow();
    capture();
    pendingTo = to;
    progress = 0;
    maxProgress = 0;
    swapped = false;
    fadedOut = false;
    playing = true;
    plays++;
    for (const s of routeEls()) s.style.transition = 'opacity 180ms ease';
    return true;
  }

  function finishNow() {
    if (!playing) return;
    if (pendingTo != null && !swapped) {
      if (applyRoute(pendingTo)) swaps++;
    }
    playing = false;
    progress = 1;
    pendingTo = null;
    clearFade();
  }

  function go(to) {
    if (!enabled) return false;
    if (!routeFor(to)) return false;
    if (reduce) return begin(to);
    // Clicking a second route mid-wipe must not leave the first swap pending.
    if (playing) finishNow();
    return begin(to);
  }

  function onClick(e) {
    if (!enabled) return;
    const t = e.target;
    const a = t && t.closest ? t.closest('[data-fx-to]') : null;
    if (!a) return;
    const to = a.getAttribute('data-fx-to');
    if (!routeFor(to)) return; // not ours — let a real href behave normally
    e.preventDefault();
    go(to);
  }

  document.addEventListener('click', onClick);

  // A route change is a movement of the page's copy as much as the shader's:
  // fade the old copy out just before the swap and the new copy in after it, so
  // the DOM change happens under the passing front instead of popping through it.
  function updateFade() {
    if (!playing || reduce) return;
    const secs = routeEls();
    if (!secs.length) return;
    if (!fadedOut && progress >= swapPoint - 0.12) {
      fadedOut = true;
      for (const s of secs) if (!s.hidden) s.style.opacity = '0';
    }
    if (swapped) {
      for (const s of secs) {
        if (!s.hidden && s.style.opacity === '0') {
          // Force one style flush so the fade-in starts from 0, not from the
          // value the hidden section never painted.
          void s.offsetWidth;
          s.style.opacity = '1';
        }
      }
    }
  }

  const layer = {
    name: 'page-transition',
    label: 'Page transition',
    get enabled() {
      return enabled;
    },
    get active() {
      return playing;
    },
    get progress() {
      return progress;
    },
    get maxProgress() {
      return maxProgress;
    },
    get plays() {
      return plays;
    },
    get swaps() {
      return swaps;
    },
    get frames() {
      return frames;
    },
    get duration() {
      return durationNow;
    },
    hasRoutes() {
      return routeEls().length > 0;
    },
    go,
    play: () => begin(null),
    applyRoute,
    update(dt) {
      if (!playing) return;
      frames++;
      progress = Math.min(1, progress + Math.max(1e-4, dt) / durationNow);
      maxProgress = Math.max(maxProgress, progress);
      updateFade();
      if (!swapped && progress >= swapPoint) {
        swapped = true;
        if (pendingTo != null && applyRoute(pendingTo)) swaps++;
      }
      if (progress >= 1) {
        playing = false;
        pendingTo = null;
        progress = 1;
        clearFade();
      }
    },
    setSize() {
      // Engine calls this with PIXEL dims on resize. Rebuilding the targets
      // mid-wipe loses the captured frame; the wipe then blends two live frames,
      // which is the least surprising failure available.
      if (rtFrom) ensureTargets();
    },
    compose(r, liveTarget) {
      ensureTargets();
      const eased = progress * progress * (3 - 2 * progress);
      const rad = (Number(angle) || 0) * (Math.PI / 180);
      const u = material.uniforms;
      u.tFrom.value = rtFrom.texture;
      u.tLive.value = liveTarget.texture;
      u.uProgress.value = eased;
      u.uDir.value.set(Math.cos(rad), Math.sin(rad));
      u.uNoiseScale.value = clamp(Number(noiseScale) || 0.63, 0.05, 4);
      u.uFeather.value = clamp(Number(feather) || 0.15, 0.01, 0.6);
      u.uSmear.value = clamp(Number(uiSmear) ?? 0.4, 0, 2);
      r.setRenderTarget(rtOut);
      r.clear();
      r.render(quadScene, ortho);
      return rtOut;
    },
    setEnabled(v) {
      enabled = !!v;
      if (!enabled) {
        playing = false;
        pendingTo = null;
        clearFade();
      }
    },
    setNoiseScale(v) {
      noiseScale = clamp(Number(v) || 0.63, 0.05, 4);
    },
    setFeather(v) {
      feather = clamp(Number(v) || 0.15, 0.01, 0.6);
    },
    setUiSmear(v) {
      uiSmear = clamp(Number(v) ?? 0.4, 0, 2);
    },
    setAngle(v) {
      angle = ((Number(v) || 0) % 360 + 360) % 360;
    },
    setDuration(v) {
      durationNow = clamp(Number(v) || 0.9, 0.25, 3);
    },
    probe() {
      return {
        active: playing,
        progress: Number(progress.toFixed(3)),
        maxProgress: Number(maxProgress.toFixed(3)),
        plays,
        swaps,
        frames,
        routes: routeEls().length,
      };
    },
    destroy() {
      document.removeEventListener('click', onClick);
      clearFade();
      playing = false;
      if (rtFrom) rtFrom.dispose();
      if (rtOut) rtOut.dispose();
      material.uniforms.tNoise.value.dispose();
      material.dispose();
      copyMat.dispose();
      quad.geometry.dispose();
      copyQuad.geometry.dispose();
      if (engine.transition === layer) engine.transition = null;
    },
  };

  if (preview) {
    // The studio has no route states: play one self-wipe so the chip's output is
    // the pass itself, not a static wall that happens to have a layer mounted.
    setTimeout(() => {
      if (enabled && !playing) begin(null);
    }, Math.max(120, previewDelay));
  }

  return layer;
}
