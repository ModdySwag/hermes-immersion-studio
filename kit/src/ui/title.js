/**
 * createTitle — headline weight as an input, without an MSDF atlas.
 *
 * The look the reference gets from a signed-distance type atlas is "the type
 * thickens as you move". Type weight gives the same read in the browser, at any
 * size, with real selectable text and no font pipeline to maintain: this module
 * drives font-weight from pointer proximity and scroll progress.
 *
 *   const title = createTitle(document.querySelector('h1'), flowmap, { reach: 0.6 });
 *   engine.add(title);   // it updates once per frame
 *
 * Why font-weight and not font-variation-settings: measured in Chromium on this
 * host, font-variation-settings moved "Segoe UI Variable Display" by 0 px while
 * font-weight moved the same string by 81.7 px — the family is exposed as named
 * weight faces, not a CSS-exposed axis. font-weight is also the property a real
 * web variable font (declared `font-weight: 100 900`) animates through, so one
 * path works for both.
 *
 * It never guesses: at construction it measures the element's text width at the
 * lightest and heaviest weights through a hidden probe span. If the width does
 * not move, the family has no weight variation, the module reports
 * supported: false, and the element is left exactly as authored — a missing
 * variable font is a no-op, never a broken headline.
 *
 * Degrade: under prefers-reduced-motion the weight is pinned at the midpoint.
 */
function probeWeightRange(el, lo, hi) {
  const cs = getComputedStyle(el);
  const probe = document.createElement('span');
  probe.textContent = el.textContent || 'Hamburgefonstiv';
  probe.style.cssText =
    'position:absolute;left:-9999px;top:0;white-space:nowrap;visibility:hidden;' +
    `font-family:${cs.fontFamily};font-size:${cs.fontSize};font-style:${cs.fontStyle};` +
    `letter-spacing:${cs.letterSpacing};`;
  document.body.appendChild(probe);
  probe.style.fontWeight = String(lo);
  const a = probe.getBoundingClientRect().width;
  probe.style.fontWeight = String(hi);
  const b = probe.getBoundingClientRect().width;
  probe.remove();
  return Math.abs(b - a) > 0.5;
}

export function createTitle(el, flowmap, { minWght = 300, maxWght = 700, reach = 0.6 } = {}) {
  let lo = Math.max(1, Number(minWght) || 300);
  let hi = Math.max(lo + 1, Number(maxWght) || 700);
  let reachNow = Math.max(0.05, Number(reach) || 0.6);
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const supported = probeWeightRange(el, lo, hi);

  let w = (lo + hi) / 2;
  const lastMouse = { x: 0.5, y: 0.5 };
  let seen = false;
  let applied = null;

  function apply() {
    const rounded = Math.round(w);
    if (rounded === applied) return;
    applied = rounded;
    el.style.fontWeight = String(rounded);
    el.dataset.wght = String(rounded);
    el.dataset.supported = '1';
  }

  if (supported) el.dataset.supported = '1';
  else {
    el.dataset.supported = '0';
    el.dataset.wght = '';
  }

  const layer = {
    name: 'title-thickness',
    label: 'Headline weight',
    enabled: true,
    supported,
    get weight() {
      return w;
    },
    update(dt) {
      if (!supported) return;
      if (reduce) {
        // Pinned midpoint: the type is still styled, it just stops moving.
        // apply() is idempotent, so calling it every frame is free.
        w = (lo + hi) / 2;
        apply();
        return;
      }
      const m = flowmap && flowmap.mouse ? flowmap.mouse : { x: 0.5, y: 0.5 };
      // A page can drive the field with a synthetic pointer; treat any mouse
      // movement from its resting centre as real input.
      if (Math.abs(m.x - lastMouse.x) + Math.abs(m.y - lastMouse.y) > 1e-4) {
        seen = true;
        lastMouse.x = m.x;
        lastMouse.y = m.y;
      }
      const rect = el.getBoundingClientRect();
      const cx = (rect.left + rect.width / 2) / Math.max(1, innerWidth);
      const cy = 1 - (rect.top + rect.height / 2) / Math.max(1, innerHeight);
      // Aspect-corrected so proximity is a circle, not a screen-wide band.
      const dx = m.x - cx;
      const dy = (m.y - cy) * (innerHeight / Math.max(1, innerWidth));
      const dist = Math.hypot(dx, dy);
      const prox = seen ? Math.max(0, 1 - dist / reachNow) : 0;

      const se = document.scrollingElement || document.documentElement;
      const max = Math.max(0, (se.scrollHeight || 0) - innerHeight);
      const sp = max > 8 ? Math.min(1, Math.max(0, (se.scrollTop || 0) / max)) : 0;

      const target = lo + (hi - lo) * Math.min(1, prox * 0.78 + sp * 0.5);
      w += (target - w) * Math.min(1, Math.max(0.001, dt) * 5);
      apply();
    },
    setSize() {},
    setEnabled(v) {
      this.enabled = v;
      if (!v) el.style.fontWeight = '';
    },
    setMinWeight(v) {
      lo = Math.max(1, Number(v) || lo);
    },
    setMaxWeight(v) {
      hi = Math.max(lo + 1, Number(v) || hi);
    },
    setReach(v) {
      reachNow = Math.max(0.05, Number(v) || reachNow);
    },
  };

  if (supported) apply();
  return layer;
}
