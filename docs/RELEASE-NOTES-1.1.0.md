# 1.1.0 — Grade

The studio's photographic layer: a page-wide post stack with masks, blend modes
and a 711-look library, plus the ON1-derived library UX.

## Added

- **Grade chain** (`kit/src/grade/`): ordered layers after post, three rotating
  targets, per-layer mask cache, brush painting, 10 blend modes, hold/split
  compare, JSON round-trip.
- **28 ops** — tone, dynamic contrast, colour enhancer, B&W, split tone, colour
  table, cross-process, bleach bypass, vintage, antique, glow, vignette, film
  grain, sharpening, textures, borders, sunshine, sun flare, HDR, lens / motion /
  radial blur, split field, weather, photo filter, selective colour, invert,
  blur — each with its own styles row.
- **Library** of 711 looks across 43 categories, translated from ON1 Effects
  2026's preset corpus (1,114 presets parsed, 252 filter classes recovered from
  `ONQtCore.dll`). Search, favourites, rendered previews from the pack's own art,
  Recommends, and save / export / import of your own looks.
- **Masks**: everything, radial, linear, luminance, colour range, brush, plus
  sky, background and depth. Radial, linear and background masks draw **handles
  on the stage** (drag, or Tab and nudge with the arrows); brush strokes serialise
  with the layer and restore on load and in built pages.
- **Segmentation at build time**: `packer/pack.py` writes `sky.png`,
  `subject.png` and `depthseg.png` with a local ONNX pass (skyseg, isnet, Depth
  Anything V2 small — MIT / Apache-2.0, ~5–10 s per photo, no cloud). The masks
  use those maps when a pack carries them and fall back to heuristics when not;
  the inspector says which is in force. `packer/seg-setup.py` fetches the pass.
- **Build + HUD**: `deploy_build` and `/compose` take `grade`; a build ships the
  pack it names and mounts its maps. A page built with `hud: true` names its grade.
- **Phone guard**: a coarse pointer renders the first four enabled layers at 0.75
  resolution and the stack lists how many are held.
- **Keyboard**: stack rows reorder with ↑/↓, bypass with B, remove with Delete.
  Mask handles take arrow nudges. Everything a pointer can do has a key path.
- **Persistence**: every grade edit autosaves with the scene; a reload reopens
  the stack and the selected layer.

## Honest limits

- The segmentation subject is a general saliency read: on a relief it takes the
  carved block, not a bird inside it. A bird-only cutout needs a promptable model.
- Depth from the small model is relative, not metric, and softens fine relief.
- Scene links drop stroke sheets above a URL budget and send brushed layers as
  their radial shape (the toast says so). Files and builds always keep them.

## Gates

`node plugin/test-grade.mjs` — 105 legs: every op neutral at defaults where it
should be, a real delta at max, masks isolate, blends change, split compare keeps
the left half byte-exact, an empty chain is byte-exact, the heuristics are asserted
on a synthetic frame, and the map path is asserted on a fixture whose maps
deliberately contradict the heuristics. Plus sweep 52/52 (handles, keyboard,
autosave round trip), effects 24/24, HUD 12/12, registry in sync.
