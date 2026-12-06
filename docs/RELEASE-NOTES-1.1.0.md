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
  heuristic sky, background and depth. Brush strokes serialise with the layer
  and restore on load and in built pages.
- **Build + HUD**: `deploy_build` and `/compose` take `grade`; a page built with
  `hud: true` names its grade.

## Honest limits

- Sky, background and depth are **heuristics**. There is no segmentation pass and
  no depth buffer in this chain; the inspector says so.
- Scene links drop stroke sheets above a URL budget and send brushed layers as
  their radial shape (the toast says so). Files and builds always keep them.

## Gates

`node plugin/test-grade.mjs` — 96 legs: every op neutral at defaults where it
should be, a real delta at max, masks isolate, blends change, split compare keeps
the left half byte-exact, an empty chain is byte-exact, and each heuristic mask is
asserted on a synthetic frame. Plus effects 24/24, HUD 12/12, registry in sync.
