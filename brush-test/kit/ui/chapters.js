/**
 * createChapters — where you are in a long page, as a rail of numerals.
 *
 * A scroll-driven WebGL page has no chrome: once the canvas owns the viewport,
 * the only sign that more page exists below is a number that changes. This
 * module scans [data-chapter] sections in document order and pins a fixed rail
 * of zero-padded numerals to the right edge, marking the one the viewport is in.
 *
 *   const chapters = createChapters();          // whole document
 *   engine.add(chapters);                       // update() is a deliberate no-op
 *   chapters.go(2);                             // glide to the third chapter
 *   document.addEventListener('fx:chapter', (e) => console.log(e.detail));
 *
 * Section ids are the anchors: an authored id is used as-is, a missing one is
 * generated ('fx-chapter-1', …) and written back to the section. The accessible
 * name comes from data-chapter-title, else the section's first heading, else
 * 'Chapter N' — the visible '01' is never the only name a screen reader gets.
 *
 * Why the active state comes from geometry, not scrollTop: a host build can pin,
 * transform or size its sections in vh, so the only honest answer to "which
 * chapter am I in" is the last section whose top edge has crossed 45% of the
 * viewport (the optical centre of a screen is above its middle). sync() is the
 * one place that reads layout, and it runs from a rAF-throttled scroll/resize
 * listener — never from update(), because sampling four rects every frame is a
 * forced reflow per frame for an answer that only changes on scroll. update() is
 * therefore empty, which is the contract the engine already understands.
 *
 * Why direct style writes and no transitions: a rail numeral changes state in
 * one step and has no meaningful in-between, so there is nothing to animate — and
 * a CSS transition would keep animating under prefers-reduced-motion unless a
 * stylesheet also carried the media query. Reduced motion changes exactly one
 * thing here: go() jumps with behavior:'auto' instead of gliding.
 *
 * Why the rail carries its own plate: over a canvas, light numerals on nothing
 * measured ~1.1:1, and axe cannot see the canvas behind them, so the component
 * is responsible for its own contrast. The plate is dark enough that even the
 * dimmed (inactive) numerals clear 4.5:1 — axe measured 0.35 opacity on the
 * first plate at 3 nodes of serious color-contrast, and no opacity that dim can
 * pass on a pale page. rgba(8,11,10,.78) at fade 0.6 does, and still reads as
 * "dimmed" next to the solid active numeral.
 *
 * Why inline styles: the kit ships no stylesheet and has to land on pages that
 * already have one. Nothing here writes a <style> tag or a global class rule.
 *
 * Module top level touches no DOM, so it imports cleanly in Node (the kit's
 * build and rig tooling both do that).
 */

const clamp = (v, lo, hi, fallback) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
};

/** The rail's accessible name for a section: authored, heading, or fallback. */
function titleFor(section, i) {
  const authored = section.dataset ? String(section.dataset.chapterTitle || '').trim() : '';
  if (authored) return authored;
  const heading = section.querySelector('h1,h2,h3,h4,h5,h6');
  const text = heading ? String(heading.textContent || '').replace(/\s+/g, ' ').trim() : '';
  return text || `Chapter ${i + 1}`;
}

/**
 * A page with no [data-chapter] sections gets this instead: the same surface,
 * zero DOM, and every method a safe no-op. A component that throws because its
 * markup is absent turns a missing feature into a broken build.
 */
function inert(size, fade, weight) {
  return {
    name: 'chapter-numbers',
    label: 'Chapter numbers',
    enabled: true,
    count: 0,
    get active() {
      return -1;
    },
    update() {},
    setSize() {},
    setEnabled() {},
    setNumeralSize() {},
    setFade() {},
    setWeight() {},
    sync() {
      return -1;
    },
    go() {},
    probe() {
      return { count: 0, active: -1, id: null, weight, fade, size, visible: false };
    },
    destroy() {},
  };
}

export function createChapters({
  root = typeof document === 'undefined' ? null : document,
  size = 1,
  fade = 0.6,
  weight = 600,
  inset = 28,
} = {}) {
  const size0 = clamp(size, 0.5, 3, 1);
  const fade0 = clamp(fade, 0, 1, 0.6);
  const weight0 = clamp(weight, 100, 900, 600);
  const inset0 = Math.max(0, Number(inset) || 0);

  let sections = [];
  if (root && typeof root.querySelectorAll === 'function') {
    try {
      sections = Array.from(root.querySelectorAll('[data-chapter]'));
    } catch {
      sections = [];
    }
  }
  const count = sections.length;
  if (!count) return inert(size0, fade0, weight0);

  const doc =
    root.nodeType === 9 ? root : root.ownerDocument || (typeof document === 'undefined' ? null : document);
  const win = (doc && doc.defaultView) || (typeof window === 'undefined' ? null : window);
  // Read live, not once: a visitor can flip the OS setting while the page is
  // open, and go() is the only place the answer matters. It costs one
  // MediaQueryList per click, against a glide that would otherwise ignore them.
  const prefersReduce = () => {
    try {
      return !!(win && typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch {
      return false;
    }
  };

  // --- anchors -------------------------------------------------------------
  // The rail is a table of contents, so its hrefs must be real ids on the page.
  const ids = [];
  const titles = [];
  const used = new Set();
  for (let i = 0; i < count; i++) {
    const sec = sections[i];
    let id = sec.id;
    if (!id) {
      id = `fx-chapter-${i + 1}`;
      let suffix = 1;
      // A generated id must not land on someone else's node: the anchor would
      // scroll to the wrong chapter, and the page would get a duplicate id.
      while (used.has(id) || (doc && typeof doc.getElementById === 'function' && doc.getElementById(id))) {
        suffix += 1;
        id = `fx-chapter-${i + 1}-${suffix}`;
      }
      sec.id = id;
    }
    used.add(id);
    ids.push(id);
    titles.push(titleFor(sec, i));
  }

  // --- rail ----------------------------------------------------------------
  let sizeNow = size0;
  let fadeNow = fade0;
  let weightNow = weight0;
  let active = -1;
  let enabled = true;
  let raf = 0;

  const nav = doc.createElement('nav');
  nav.className = 'fx-chapters';
  nav.setAttribute('aria-label', 'Chapters');
  nav.dataset.chapters = String(count);
  nav.style.cssText =
    'position:fixed;box-sizing:border-box;' +
    `right:${inset0}px;top:50%;transform:translateY(-50%);z-index:6;` +
    'background:rgba(8,11,10,.78);border:1px solid rgba(255,255,255,.16);' +
    'border-radius:12px;padding:10px 8px;' +
    'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);' +
    'color:#f2f7f5;' +
    'font-family:ui-monospace,SFMono-Regular,Menlo,monospace;' +
    `font-size:calc(11px * ${sizeNow});letter-spacing:.08em;` +
    'line-height:1.15;text-shadow:0 1px 2px rgba(0,0,0,.45);' +
    // Pointer events only on the links: a fixed rail that swallowed clicks
    // would be a full-height invisible overlay down the right edge.
    'pointer-events:none;user-select:none;';

  const list = doc.createElement('ol');
  list.style.cssText =
    'list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;align-items:flex-end';

  const links = [];
  for (let i = 0; i < count; i++) {
    const li = doc.createElement('li');
    li.style.cssText = 'margin:0;padding:0;line-height:1';
    const a = doc.createElement('a');
    a.className = 'fx-chapter-link';
    a.href = `#${ids[i]}`;
    a.dataset.index = String(i);
    // textContent, never innerHTML: the numeral is generated, the title is
    // authored by the host page, and neither may be parsed as markup.
    a.textContent = String(i + 1).padStart(2, '0');
    a.setAttribute('aria-label', titles[i]);
    // Longhands, not `font:inherit`: the shorthand serializes into twenty
    // inherited font properties and makes the rig's DOM dump unreadable.
    a.style.cssText =
      'display:block;padding:3px 4px;border:0;background:none;color:#f2f7f5;' +
      'font-family:inherit;font-size:inherit;text-decoration:none;' +
      'font-variant-numeric:tabular-nums;pointer-events:auto;';
    li.appendChild(a);
    list.appendChild(li);
    links.push(a);
  }
  nav.appendChild(list);

  const host = (doc && doc.body) || (root.nodeType === 1 ? root : null);
  if (host && typeof host.appendChild === 'function') host.appendChild(nav);

  // --- state ---------------------------------------------------------------
  /** Write the current state to the DOM. No transitions: these are jumps. */
  function paint() {
    nav.dataset.activeIndex = String(active);
    for (let i = 0; i < count; i++) {
      const a = links[i];
      const on = i === active;
      a.style.opacity = on ? '1' : String(fadeNow);
      a.style.fontWeight = on ? String(weightNow) : '400';
      if (on) {
        a.setAttribute('aria-current', 'location');
        a.dataset.active = '1';
      } else {
        a.removeAttribute('aria-current');
        a.removeAttribute('data-active');
      }
    }
  }

  /** The only layout read in the module: last section whose top crossed 45%. */
  function compute() {
    const vh = (win && win.innerHeight) || 0;
    const line = vh * 0.45;
    let idx = 0;
    for (let i = 0; i < count; i++) {
      if (sections[i].getBoundingClientRect().top <= line) idx = i;
      else break; // document order: once a section is below the line, so is the rest
    }
    return idx;
  }

  function announce() {
    if (!doc || typeof CustomEvent !== 'function') return;
    doc.dispatchEvent(new CustomEvent('fx:chapter', { detail: { index: active, id: ids[active] } }));
  }

  /** Re-measure now (not on a frame) and update the rail if the chapter moved. */
  function sync() {
    if (!enabled) return active;
    const next = compute();
    if (next === active) return active;
    const first = active < 0;
    active = next;
    paint();
    // The first paint is the page's starting state, not a navigation: firing
    // fx:chapter at construction would make every listener think a jump
    // happened before the user touched anything.
    if (!first) announce();
    return active;
  }

  function onScroll() {
    if (!enabled || raf) return;
    const request = win && typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame : null;
    if (!request) {
      sync();
      return;
    }
    raf = request.call(win, () => {
      raf = 0;
      sync();
    });
  }

  function attach() {
    if (!win || typeof win.addEventListener !== 'function') return;
    win.addEventListener('scroll', onScroll, { passive: true });
    win.addEventListener('resize', onScroll);
  }

  function detach() {
    if (!win || typeof win.removeEventListener !== 'function') return;
    win.removeEventListener('scroll', onScroll);
    win.removeEventListener('resize', onScroll);
  }

  function cancel() {
    if (raf && win && typeof win.cancelAnimationFrame === 'function') win.cancelAnimationFrame(raf);
    raf = 0;
  }

  /** Scroll a chapter's top to the top of the viewport, then re-measure. */
  function go(i) {
    const idx = Math.max(0, Math.min(count - 1, Math.floor(Number(i)) || 0));
    const sec = sections[idx];
    if (sec && typeof sec.scrollIntoView === 'function') {
      // Instant under reduced motion; a glide otherwise. A smooth scroll lands
      // over several frames, so the scroll listener settles the rail — sync()
      // here still returns the pre-glide chapter and is not a promise about it.
      sec.scrollIntoView({ behavior: prefersReduce() ? 'auto' : 'smooth', block: 'start' });
    }
    return sync();
  }

  const layer = {
    name: 'chapter-numbers',
    label: 'Chapter numbers',
    enabled: true,
    count,
    get active() {
      return active;
    },
    /** The rail is scroll-driven: sampling layout per frame would be a reflow. */
    update() {},
    /** Viewport-relative by design — a renderer resize needs no work here. */
    setSize() {},
    setNumeralSize(v) {
      sizeNow = clamp(v, 0.5, 3, sizeNow);
      nav.style.fontSize = `calc(11px * ${sizeNow})`;
    },
    setFade(v) {
      fadeNow = clamp(v, 0, 1, fadeNow);
      paint();
    },
    setWeight(v) {
      weightNow = clamp(v, 100, 900, weightNow);
      paint();
    },
    setEnabled(v) {
      const on = !!v;
      if (on === enabled) return;
      enabled = on;
      layer.enabled = on;
      nav.style.display = on ? '' : 'none';
      if (on) {
        attach();
        sync();
      } else {
        detach();
        cancel();
      }
    },
    sync,
    go,
    /** For rigs: what the rail claims, straight off its own state. */
    probe() {
      return {
        count,
        active,
        id: active >= 0 ? ids[active] : null,
        weight: weightNow,
        fade: fadeNow,
        size: sizeNow,
        // Shown and still in the document: destroy() leaves a layer that must
        // report itself invisible rather than claim a rail that is gone.
        visible: enabled && nav.isConnected !== false,
      };
    },
    destroy() {
      detach();
      cancel();
      nav.remove();
    },
  };

  attach();
  active = compute();
  paint();

  return layer;
}
