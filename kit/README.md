# Immersive Kit

The library half of the toolkit: one three-pass WebGL renderer with composable
effect layers, a pointer flow field, an advection ink sim, and the art packer
that feeds the relief wall.

Every primitive's parameters, cost and reduced-motion path live in
`../plugin/effects/<id>/meta.json`; the plugin, studio and docs site are in
`../plugin/` and `../studio/`.

## Use it

```bash
node build.mjs                 # two passes: dist/kit.js (gallery IIFE) + dist/kit.esm.js (library)
```

```js
import { Engine, Flowmap, Wanderer, createRelief, createCards } from './dist/kit.esm.js';
// dist/kit.js is the gallery page bundle and exports nothing — do not import it.
// Or over HTTP without a build step:
//   import ... from '/kit/src/main.js'  (needs an import map for "three")
```

```js
const engine = new Engine(canvas);
const flowmap = new Flowmap(engine.renderer, { noiseTexture });
engine.add({ name: 'flow', update: (dt) => flowmap.update(dt) });
engine.add(await createRelief(engine, flowmap, { pack: 'assets/packs/demo', plaster }));
engine.add(await createCards(engine, flowmap, { images: [...], noise }));
engine.resize();      // REQUIRED after mounting: layers never get setSize otherwise
engine.start();
```

## The layer contract

```js
{
  name, label, enabled,
  update(dt, time, camera),      // animate; throw-proofed by the engine
  setSize(w, h, camera),         // reflow for the viewport
  setEnabled(v),                 // the studio toggles chips through this
}
```

Return an `object` when the layer owns a mesh, and implement all three methods.
A layer without `setEnabled` throws in the studio; a layer added after boot
without a `setSize` call renders at its constructor layout — cards sit off-frame
and a look reads as "only the wall".

## Effect modules (`src/effects/`)

| module | id | what it does |
|---|---|---|
| `relief.js` | relief-wall | plate that extrudes where the pointer field is; six-level bake; optional `setInk(fluid)` |
| `cards.js` | media-dissolve | images that dissolve into the frame behind them |
| `fireflies.js` | fireflies | instanced sprite swarm, procedural |
| `fluid-ink.js` | fluid-ink | advection ink, stain (multiply) or glow (additive) |
| `fish-ink.js` | fish-ink | fish painting a fluid dye field; canvas sprite, wander/flee/separation, click shockwave |
| `rock-landscape.js` | matcap-rocks | procedural low-poly rocks, canvas matcap, explode / night / bob |
| `glb-card.js` | glb-card | a GLB rendered to a 512² target and shown as a card |
| `water-surface.js` | water-ripples | water plane that refracts/reflects the frame, rings on click |
| `scroll-dolly.js` | scroll-dolly | scroll drives the camera along z and publishes `progress` |
| `fast-scroll-extrude.js` | fast-scroll-extrude | scroll velocity feeds the relief's `uScroll`: a fast flick digs the carve deeper, then it eases back |
| `dust-motes.js` | dust-motes | slower, softer fireflies: no twinkle, a slow fall, hard fade at the frame's floor/ceiling |

## DOM components (`src/ui/`)

No engine, no second WebGL context — they are the page's own UI.

| module | id | what it does |
|---|---|---|
| `loader.js` | loader-bar | 2D-canvas progress bar, fbm-snake fill with a bright leading edge; `setProgress` / `done`, autoplay for demos |
| `title.js` | title-thickness | drives `font-weight` from pointer proximity + scroll; measures the family first and is a no-op when it cannot vary |

Core: `engine.js` (three passes, `autoReset = false`, `engine.stats`),
`flowmap.js` (256² field + idle wander), `fluid.js` (128² velocity + 256² dye,
split advect/splat materials, signed decay), `post.js` (bright pass → blur →
composite with chromatic split), `tokens.js` (`--fx-*` palette bridge).

## Numbers that matter

| what | value |
|---|---|
| flow buffer / decay / falloff | 256² / 0.953 / 0.38 |
| pointer ease / idle stamp | 0.4 / magnitude-only ×3 |
| plate grey (flat) | 0.54504 |
| camera | fov 30, z 15, near 1, far 40 |
| bloom | threshold 0.8 · strength 0.25 · split 0 (build defaults) |
| ink | stain mode via `MultiplyBlending` + `premultipliedAlpha: true` |

Encoding rules that break the sim if broken: velocity is stored biased
(`0.5 = 0`) and must be decayed in signed space; ink must **multiply** on a pale
wall; bloom's bright pass must **subtract** the threshold.

## Add art

```bash
python3 ../packer/pack.py my.jpg --name myart --relief 2.6 --contrast 1.6 --preview
```

writes `assets/packs/myart/` (`packed_01.webp`, `packed_02.webp`, `height.png`,
`meta.json`), then `createRelief(engine, flowmap, { pack: 'assets/packs/myart', plaster })`.

## Assets and licence boundary

Ours, generated locally: `assets/card-a/b/c.png` (FLUX), `plaster.jpg`,
`mask-noise.png`, `packs/demo` (packer output), `models/gem.glb`
(`GLTFExporter`, torus knot).

**Not ours, never redistributed:** `../assets/reliefs.glb` (a vendor relief wall used during early exploration; its
18-plate wall + baked textures) stays in the study folder, is excluded from npm
packaging and from every deploy artifact, and must not be published.

The code is **MIT**-licensed — see `LICENSE` in this package. `private: true`
stays as a publish guard: the package is not on npm until the owner publishes it.
