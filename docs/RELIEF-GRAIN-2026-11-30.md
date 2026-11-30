# Relief grain — the gallery-wall mottling, diagnosed and put on a slider (2026-11-30)

Owner report: "the mottled effect" on the Gallery scroll look at `/studio/` and the gallery wall —
soft grey blotches on the plaster. Question asked: is there scope for a variability slider inside
this effect?

Yes. The mottle is one uniform in the relief material, and the effect now exposes it as two live
parameters. This doc records the reproduction, the A/B, the numbers, and what changed.

## What the mottling actually is

The wall is `relief-wall`. Its plate shader mixes the plate colour with `assets/plaster.jpg`
(`tPlaster`) by `uTextureStrength`, sampled in **object space**:

    vec2 uvPlaster = vPos.xy / 10.0;          // before
    float plaster  = texture2D(tPlaster, uvPlaster).g;
    color = mix(color, color * plaster, uTextureStrength);

`vPos` spans ±0.5 on the plate mesh, so `/10` makes the sampled UV span **0.1** — a tenth of a
1024 px texture, stretched across the whole plate. On the studio stage (819×806) that is
**~8 screen pixels per texel**. `plaster.jpg` is a fine fibre texture (mean 234.9, std 4.05,
half-correlation lag 2 px), so magnifying it 8× turns its fine tooth into soft blobs.

Measured on the live stage (isolated layer, contrast-amplified 8×, correlation of the plaster
contribution only):

| grainScale (divisor) | blob half-correlation | amplitude std | max |
|---|---|---|---|
| 10 (old default) | 67 px | 2.01 | 17 |
| 6 | 42 px | 1.90 | 18 |
| 4 | 31 px | 1.80 | 17 |
| 2.4 (new default) | 24 px | 1.75 | 20 |
| 1.6 | 19 px | 1.74 | 20 |

So: the blob *size* was the problem, not the amount. At 10 the texture reads as large soft
patches (the owner's crop); at ~2.4 it reads as fine plaster tooth with the same material present.

Not the guilty layer: `kit/src/ui/finish.css` grain (`paper-grain.png` 420 px multiply). That
paints only `.mast/.rail/.insp/.plate/.stagebar/.status/...` — the chrome around the stage, never
the canvas. A/B with the finish grain untouched changed nothing in the stage; the plaster mix
changed 336k page pixels (max 21).

## What shipped in the code

- `kit/src/relief-shaders.js` — `uPlasterScale` uniform in both the plate and the background wash;
  `uvPlaster = vPos.xy / uPlasterScale`, and the wash samples `vUv * (10.0 / uPlasterScale)` so the
  two grains agree. At the old value (10) every earlier frame is unchanged.
- `kit/src/effects/relief.js` — `createRelief(..., { grain = 1, grainScale = 2.4 })`;
  `layer.setGrain(v)` and `layer.setGrainScale(v)` drive the plate and the wash together; both
  clamped at construction and in the setter (`grainScale` divides, so 0 would blank the wall).
- `plugin/effects/relief-wall/meta.json` (the source of truth) + regenerated
  `plugin/registry/effects.json` — two new parameters:
  `grain` 0–1 (default 1), `grainScale` 1–12 (default 2.4, big = coarse blobs).
- `studio/studio.js` — both keys in `LIVE_PARAMS` (real sliders, no "Rebuild" tag), `applyParam`
  routes them to the setters, and both are grouped under **Material**.
- `plugin/server.mjs` — the generated `scene.js` now pushes the two params into built pages, the
  same way it already pushed strength/depth.
- `plugin/registry/presets.json` — every look that uses `relief-wall` pins `grain: 1,
  grainScale: 2.4`, so a look's material is explicit rather than inherited by accident.
- Gallery: `surfaces-index/assets/backdrop.js` rebuilt; `previews.js` now requests it as
  `assets/backdrop.js?v=9a542eae` and `index.html` requests `previews.js?v=bceaaaac`, so the
  host's 7-day JS cache cannot serve the old carving.

## Verified locally (8899)

- Studio `/studio/`: inspector rows `strength 0.90 · depth 1.20 · grain 1.00 · grainScale 2.40 ·
  fit (Rebuild)`; `uPlasterScale` = 2.4 on mount; sliders drag live (preview-on-drag path).
- Built page `deploy/default-page/`: `setGrainScale` present on the layer, `uPlasterScale` 2.4,
  566,558 B bundle; 1:1 A/B at 1440×900: old = soft coarse blotches, new = fine tooth, same
  material (eyeball + isolated-layer montage).
- Gallery `deploy/surfaces-index/`: `backdrop.js?v=9a542eae` loads, engine up, scale 2.4, 0 page
  errors, both finishes.
- `node plugin/registry-build.mjs --check` — registry in sync (22 effects).
- `node plugin/test-effects.mjs` — 19/19 pass.

## DEPLOYED LIVE 2026-11-30 (owner: "go")

Uploaded in dependency order and sha-verified over HTTPS with a cache-buster (all == local):

- kit: `kit/src/relief-shaders.js` 11,679 B `351ea684f97be1fe`; `kit/src/effects/relief.js`
  8,074 B `32626d10a7abf2e2` (the live studio imports these directly).
- studio: `studio.js` 81,742 B `f73ec260de69ab94`, index 32,750 B `0fb4e98bb3f76ac2`
  (`studio.js?v=f73ec260`), registry + 10 look thumbs, index last.
- pages (index last per page): default `scene.js` 566,558 B `3c70c90b0e57204c` / index 8,846 B
  `ac4703f7fa0f605b`; ember 566,772 B `4acb0ea5329ebb05` / 8,734 B `85ec0e6a6010a63a`; paper-cut
  560,499 B `e1cf3abe2af4a08b` / 8,740 B `b9ca50b7407bbf4d`; tide 659,495 B `9449d68626ec0a13` /
  8,757 B `5b1e75487986a77b`; film 658,914 B `a205b6e7a24bd3c3` / 9,845 B `7358f830edcbaa38`.
- gallery (last): `assets/backdrop.js` 757,582 B `9a542eae9a5e943e`, `assets/previews.js` 2,933 B
  `bceaaaac8375c73c`, index 10,662 B `d9e3507d93661051`.

Live behaviour proof at 1440x900: `/studio/` loads `studio.js?v=f73ec260`; Bas-relief wall shows
`strength 1.00 · depth 1.30 · grain 1.00 · grainScale 2.40 · fit` with four enabled sliders; a
slider input event moves `uPlasterScale` (5 → 5, reset 2.4). `/surfaces/default/` layer reads
`uPlasterScale 2.4 / uTextureStrength 1`. `/surfaces/` loads `backdrop.js?v=9a542eae`, engine up,
scale 2.4. 1:1 wall crops read as fine tooth, no seams or banding.

Deploy tooling: `_probe/deploy-files.py` (new, targeted two-file push for live kit modules),
`_probe/deploy-studio.py --apply`, `_probe/deploy-surface.py` per page, gallery last.

