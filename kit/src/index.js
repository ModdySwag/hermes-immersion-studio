// Library entry point — the importable half of the kit.
//
// `src/main.js` is the gallery page (an IIFE that hangs everything off
// `window.__kit`); this file is what `immersive-kit` exports to a consumer.
// `three` stays external so an app keeps one copy of the renderer.
export { Engine } from './core/engine.js';
export { Flowmap, Wanderer } from './core/flowmap.js';
export { Fluid } from './core/fluid.js';
export { Post } from './core/post.js';
export { DEFAULTS, readTokens, luminance, clampToTokens, prefersStain, tokenVec3 } from './core/tokens.js';

export { createRelief } from './effects/relief.js';
export { createCards } from './effects/cards.js';
export { createFireflies } from './effects/fireflies.js';
export { createFluid } from './effects/fluid-ink.js';
export { createFishInk } from './effects/fish-ink.js';
export { createRockLandscape } from './effects/rock-landscape.js';
export { createGLBCard } from './effects/glb-card.js';
export { createFooterScene } from './effects/footer-scene.js';
export { createMSDFTitle } from './effects/msdf-title.js';
export { createVideoBulge } from './effects/video-bulge.js';
export { createWaterRipples } from './effects/water-surface.js';
export { createScrollDolly } from './effects/scroll-dolly.js';
export { createFastScrollExtrude } from './effects/fast-scroll-extrude.js';
export { createDustMotes } from './effects/dust-motes.js';
export { createPageTransition } from './effects/page-transition.js';
export { createFoliage } from './effects/foliage.js';
export { createNightRain } from './effects/night-rain.js';
export { createWetGround } from './effects/wet-ground.js';
export { createAmbience } from './effects/ambience.js';
export { createCandleGlow } from './effects/candle-glow.js';
export { createCandleRelight } from './effects/candle-relight.js';
export { createSteamPlume } from './effects/steam-plume.js';

// DOM components: no engine, no extra WebGL context.
export { createLoader } from './ui/loader.js';
export { createTitle } from './ui/title.js';
export { createChapters } from './ui/chapters.js';
export { createHud } from './ui/hud.js';

export {
  quadVert, cardVert, cardFrag, brightFrag, blurFrag, postFrag, fireflyVert, fireflyFrag,
  dustVert, dustFrag, wipeFrag,
} from './shaders.js';
