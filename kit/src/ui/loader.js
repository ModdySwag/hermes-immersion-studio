/**
 * createLoader — the shader loader, without a second WebGL context.
 *
 * The reference draws an fbm snake lit by a scan line. This draws the same read
 * on a plain 2D canvas: one column per device pixel, three drifting sine
 * harmonics standing in for fbm, and a bright leading edge at the fill front.
 * A loader should never be the slow part of the page, so there is no shader
 * compile and no dependency — just a canvas and one rAF while it runs.
 *
 *   const load = createLoader({ host: document.body, label: 'Loading' });
 *   load.setProgress(0.4);   // drive it from real asset counts
 *   load.done();             // snaps to 100%, never overshoots
 *
 * Generated scaffolds and the docs demo pass `autoplay: true, loop: true` so
 * the bar demonstrates itself; a real page drives it with setProgress.
 *
 * Degrade: under prefers-reduced-motion nothing animates — an autoplayed bar is
 * drawn once at 100%, and setProgress draws a static bar at the value given.
 */
export function createLoader({
  host = document.body,
  label = 'Loading',
  hue = 168,
  drift = 0.5,
  autoplay = false,
  duration = 2.6,
  loop = false,
  width = 'min(420px, 72vw)',
  onComplete = null,
} = {}) {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  let hueNow = hue;
  let driftNow = Math.max(0, Math.min(1, drift));
  let progress = 0;
  let elapsed = 0;
  let t0 = 0;
  let raf = 0;
  let running = false;
  let completed = false;

  // Optional one-shot completion hook. Loop mode deliberately never fires it
  // (a looping demo has not completed); done() and a non-loop finish do.
  function completeOnce() {
    if (completed) return;
    completed = true;
    if (typeof onComplete === 'function') {
      try { onComplete(); } catch (err) { console.error('[loader] onComplete failed', err); }
    }
  }

  const el = document.createElement('div');
  el.className = 'fx-loader';
  el.setAttribute('role', 'progressbar');
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', '100');
  el.setAttribute('aria-valuenow', '0');
  el.setAttribute('aria-label', label);
  // The ink is light (a loader usually sits over imagery), so it needs its own
  // plate: light text on pale plaster measured ~1.1:1 and washed out, and axe
  // cannot catch it because the background is a canvas. The scrim makes the
  // component legible on any host; contrast over the plate is ~5:1.
  el.style.cssText =
    'display:flex;flex-direction:column;gap:7px;box-sizing:border-box;' +
    `width:${width};padding:10px 14px;border-radius:10px;` +
    'background:rgba(10,14,13,.55);border:1px solid rgba(255,255,255,.16);' +
    'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);' +
    'color:#f2f7f5;font:11px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;' +
    'letter-spacing:.14em;text-transform:uppercase;text-shadow:0 1px 2px rgba(0,0,0,.5)';

  const row = document.createElement('div');
  row.style.cssText = 'display:flex;justify-content:space-between;gap:12px';
  const lab = document.createElement('span');
  lab.textContent = label;
  const pct = document.createElement('span');
  pct.textContent = '0%';
  pct.style.opacity = '0.7';
  row.append(lab, pct);

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:14px';
  canvas.setAttribute('aria-hidden', 'true');
  el.append(row, canvas);
  host.appendChild(el);

  const ctx = canvas.getContext('2d');

  function draw() {
    const w = canvas.width;
    const h = canvas.height;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    // Track: a faint rail, so an empty bar still reads as a bar.
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    ctx.fillRect(0, Math.round(h * 0.52), w, Math.max(1, Math.round(h * 0.1)));

    const p = Math.min(1, Math.max(0, progress));
    const fillW = Math.round(w * p);
    const phase = elapsed * (0.6 + driftNow * 1.8);
    for (let x = 0; x < fillW; x++) {
      const u = x / Math.max(1, w);
      const n =
        0.5 +
        0.28 * Math.sin(u * 9.0 + phase * 2.1) +
        0.14 * Math.sin(u * 23.0 - phase * 3.3) +
        0.08 * Math.sin(u * 47.0 + phase * 1.2);
      const light = Math.max(8, Math.min(78, 34 + n * 38 + (x > fillW - 3 ? 14 : 0)));
      ctx.fillStyle = `hsl(${hueNow}, 62%, ${light.toFixed(1)}%)`;
      ctx.fillRect(x, Math.round(h * 0.3), 1, Math.round(h * 0.4));
    }

    el.dataset.progress = p.toFixed(3);
    el.dataset.lit = (fillW / w).toFixed(3);
    pct.textContent = Math.round(p * 100) + '%';
    el.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  }

  function resize() {
    const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2);
    const cssW = Math.max(1, Math.round(el.clientWidth || canvas.clientWidth || 320));
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(14 * dpr);
    draw();
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function tick(now) {
    if (!running) return;
    if (!t0) t0 = now;
    elapsed = (now - t0) / 1000;
    if (loop) {
      const cycle = duration + 0.9; // hold a full bar before restarting
      progress = Math.min(1, (elapsed % cycle) / duration);
    } else {
      progress = Math.min(1, elapsed / duration);
      if (progress >= 1) {
        progress = 1;
        draw();
        stop();
        completeOnce();
        return;
      }
    }
    draw();
    raf = requestAnimationFrame(tick);
  }

  function start() {
    completed = false;
    if (reduce) {
      progress = 1;
      draw();
      // Defer: createLoader may be called inside a const initialiser whose
      // onComplete closure refers to the returned handle.
      if (!loop) queueMicrotask(completeOnce);
      return;
    }
    stop();
    t0 = 0;
    elapsed = 0;
    running = true;
    raf = requestAnimationFrame(tick);
  }

  function setProgress(p) {
    progress = Math.min(1, Math.max(0, Number(p) || 0));
    // When autoplay owns the clock the next frame overwrites this; a manual
    // caller (and reduced motion) gets an immediate, static bar.
    if (!running) draw();
  }

  addEventListener('resize', resize);
  // The element must be in the document before clientWidth is real.
  requestAnimationFrame(resize);

  if (autoplay) start();
  else draw();

  return {
    el,
    canvas,
    get progress() {
      return progress;
    },
    setProgress,
    done() {
      stop();
      progress = 1;
      draw();
      completeOnce();
    },
    setLabel(s) {
      lab.textContent = s;
      el.setAttribute('aria-label', s);
    },
    setHue(v) {
      hueNow = Number(v) || 0;
      draw();
    },
    setDrift(v) {
      driftNow = Math.max(0, Math.min(1, Number(v) || 0));
    },
    setEnabled(v) {
      el.style.display = v ? '' : 'none';
      if (!v) stop();
      else if (autoplay && !running) start();
      else draw();
    },
    /** For rigs: what the bar claims, straight off the DOM. */
    probe() {
      return { progress, lit: Number(el.dataset.lit || 0) };
    },
    destroy() {
      stop();
      removeEventListener('resize', resize);
      el.remove();
    },
  };
}
