/**
 * fast-scroll-extrude — scroll velocity as an extrusion input.
 *
 * The reference shell's wall "boils" while the page moves. The relief already
 * carves where the pointer trail lives; this layer reads raw page scroll,
 * differentiates it into a signed velocity and feeds the relief's uScroll, which
 * scales the extrusion. Fast scroll digs the carve deeper for a beat; stopping
 * eases it back over roughly half a second.
 *
 * It is its own layer with no mesh: it exists to translate one input. It looks
 * the relief up every frame (never at construction) because a stack can mount in
 * any order, and the studio rebuilds layers in place.
 *
 * Degrade: reduced motion pins the velocity at 0, and a page that cannot scroll
 * has nothing to read — the wall is then exactly its normal self.
 */
export function createFastScrollExtrude(engine, { gain = 1 } = {}) {
  let gainNow = Math.max(0, Math.min(1, gain));
  let prevY = null;
  let vel = 0;

  const scroller = () => document.scrollingElement || document.documentElement;

  const layer = {
    name: 'fast-scroll-extrude',
    label: 'Fast-scroll extrusion',
    enabled: true,
    velocity: 0,
    update(dt) {
      const se = scroller();
      const y = se.scrollTop || window.scrollY || window.pageYOffset || 0;
      if (prevY == null) prevY = y;
      const step = Math.max(0.001, dt);
      // px per second. 1200 px/s is a hard flick on a mouse wheel; clamp there.
      const raw = ((y - prevY) / step) * gainNow;
      prevY = y;
      const target = Math.max(-1, Math.min(1, raw / 1200));
      // Ease toward the target so a stopped scroll releases the wall smoothly
      // instead of snapping the instant the last wheel event lands.
      vel += (target - vel) * Math.min(1, step * 6);
      if (engine.reduceMotion) vel = 0;
      this.velocity = vel;
      const relief = engine.layers.find((l) => l.name === 'relief');
      if (relief && relief.setScrollVelocity) relief.setScrollVelocity(vel);
    },
    setSize() {},
    setEnabled(v) {
      this.enabled = v;
      if (!v) {
        vel = 0;
        const relief = engine.layers.find((l) => l.name === 'relief');
        if (relief && relief.setScrollVelocity) relief.setScrollVelocity(0);
      }
    },
    setGain(v) {
      gainNow = Math.max(0, Math.min(1, Number(v) || 0));
    },
  };

  return layer;
}
