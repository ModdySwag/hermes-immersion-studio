import * as THREE from 'three';

/**
 * scroll-dolly — scroll as an input, not just the pointer.
 *
 * The kit had exactly one input (pointer flow). Three templates asked for a
 * scroll-driven camera and none could fire. This layer moves the camera along z
 * with the page, and publishes `progress` so any other layer can read it.
 *
 * Page behaviour: when the document actually scrolls, progress = scrollY over
 * the scrollable height. When it does not (the studio preview, a fixed hero),
 * pointer Y stands in, so the effect is still auditable before it ships.
 */
export function createScrollDolly(engine, { range = 3.2, ease = 0.09, z0 = 15, invert = false } = {}) {
  let target = 0;
  let current = 0;
  let rangeNow = range;
  let easeNow = ease;

  const readScroll = () => {
    // The scroller may be documentElement OR body depending on the page's CSS
    // (a body with overflow:auto leaves window.scrollY pinned at 0). Ask the
    // browser which element actually scrolls instead of assuming.
    const se = document.scrollingElement || document.documentElement;
    const max = Math.max(0, (se.scrollHeight || 0) - innerHeight);
    if (max > 8) {
      const top = se.scrollTop || window.scrollY || window.pageYOffset || 0;
      const p = Math.min(1, Math.max(0, top / max));
      target = invert ? 1 - p : p;
      return true;
    }
    return false;
  };

  const onScroll = () => { readScroll(); };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);

  const onPointer = (e) => {
    // Only a stand-in: if the page can scroll, the wheel/scrollbar owns progress.
    if (!readScroll()) target = Math.min(1, Math.max(0, 1 - e.clientY / innerHeight));
  };
  addEventListener('pointermove', onPointer, { passive: true });
  readScroll();

  let prevZ = z0;

  const layer = {
    name: 'scroll-dolly',
    label: 'Scroll dolly',
    enabled: true,
    progress: 0,
    update(dt) {
      // Read every frame rather than trusting a scroll event: headless runs (and
      // scroll restoration) can move the page without dispatching one.
      readScroll();
      const k = Math.min(1, Math.max(0, dt * 6)) * (easeNow / 0.09);
      current += (target - current) * k;
      this.progress = current;
      prevZ = z0 - current * rangeNow;
      engine.camera.position.z = prevZ;
      engine.camera.updateProjectionMatrix();
    },
    setEnabled(v) {
      this.enabled = v;
      if (!v) {
        engine.camera.position.z = z0;
        engine.camera.updateProjectionMatrix();
      }
    },
    setSize() {},
    setRange(v) { rangeNow = v; },
    setEase(v) { easeNow = Math.max(0.001, v); },
    // Exposed so a page can jump without animating through the whole range.
    setProgress(p) {
      current = target = Math.min(1, Math.max(0, p));
    },
    dispose() {
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onScroll);
      removeEventListener('pointermove', onPointer);
    },
    destroy() {
      this.dispose();
    },
  };

  return layer;
}
