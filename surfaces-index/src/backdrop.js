// /surfaces/ backdrop — the bird-and-flower relief, alive.
//
// One relief layer from the baked birds pack, on a fixed canvas behind the
// gallery. It is loaded only when the page's Motion control is on (so a
// reduced-motion visitor downloads none of it), reads the page's --fx-* tokens
// for its finish, and rebuilds when the finish switcher flips data-finish.
import * as THREE from 'three';
import { Engine } from '../../kit/src/core/engine.js';
import { Flowmap, Wanderer } from '../../kit/src/core/flowmap.js';
import { createRelief } from '../../kit/src/effects/relief.js';

const canvas = document.getElementById('backdrop');
const root = document.documentElement;

if (canvas) boot(canvas);

async function boot(canvas) {
  const engine = new Engine(canvas);
  const loader = new THREE.TextureLoader();
  const [plaster, noise] = await Promise.all([
    loader.loadAsync('assets/plaster.jpg'),
    loader.loadAsync('assets/mask-noise.png'),
  ]);
  for (const t of [plaster, noise]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
  }

  const flowmap = new Flowmap(engine.renderer, { noiseTexture: noise });
  const wanderer = new Wanderer(flowmap, { enabled: true });
  let relief = null;
  let mounting = false;

  async function mount() {
    if (mounting) return;
    mounting = true;
    if (relief) {
      try { relief.destroy(); } catch (e) { /* already gone */ }
      engine.layers = engine.layers.filter((l) => l !== relief);
      relief = null;
    }
    relief = await createRelief(engine, flowmap, {
      pack: 'assets/packs/birds',
      plaster,
      fit: 'cover',
    });
    engine.add(relief);
    engine.resize();
    mounting = false;
  }

  engine.add({
    name: 'flow',
    update(dt, t) {
      flowmap.aspect = engine.camera.aspect;
      wanderer.update(dt, t);
      flowmap.update(dt);
    },
  });

  await mount();
  engine.start();
  window.__backdrop = engine;

  addEventListener('pointermove', (e) => {
    if (!root.classList.contains('motion-on')) return;
    flowmap.pointer(e.clientX / innerWidth, 1 - e.clientY / innerHeight);
  }, { passive: true });

  document.addEventListener('motionchange', (e) => {
    const on = !!(e.detail && e.detail.on);
    if (on) {
      if (!engine.running) {
        engine.clock.getDelta();
        engine.running = true;
        engine.raf = requestAnimationFrame(engine.tick);
      }
    } else {
      engine.running = false;
      cancelAnimationFrame(engine.raf);
    }
  });

  // the finish switcher changes the tokens the relief read at mount; rebuild
  let pending = 0;
  new MutationObserver(() => {
    clearTimeout(pending);
    pending = setTimeout(() => {
      if (root.classList.contains('motion-on')) mount();
    }, 140);
  }).observe(root, { attributes: true, attributeFilter: ['data-finish'] });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    root.classList.add('backdrop-lost');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    root.classList.remove('backdrop-lost');
    mount();
  });
}
