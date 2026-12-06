# Grade — the page-wide look chain

Grade is the studio's photographic layer: an ordered stack of post effects with
masks, blend modes, styles and a 700+ look library, applied to the finished
frame. It runs after `post`, before the screen, on every build.

Origin: ON1 Effects 2026. The op vocabulary, parameter names, ranges, the Styles
row, the Apply To mask list and the look categories are all taken from that
product (1,114 presets parsed out of `C:\ProgramData\ON1\ON1 Effects 2026\Presets`,
252 filter classes recovered from `ONQtCore.dll`). The shaders are ours.

## Files

| Path | Role |
| --- | --- |
| `kit/src/grade/grade.js` | chain, ping-pong targets, mask cache, compare, `toJSON` |
| `kit/src/grade/blend.js` | 10 blend modes, mask shader |
| `kit/src/grade/ops/<id>.js` | one op = `spec` (params/styles) + `frag` |
| `kit/src/grade/ops/index.js` | catalogue order; `OPS` and `FRAGS` tables |
| `studio/grade-ui.js` | library, stack, inspector, masks, compare |
| `plugin/registry/grade-looks.json` | 711 translated looks (generated) |
| `plugin/test-grade.mjs` | the gate: 96 legs |

## Invariants

- An op file exports **both** `spec` and `frag`; `index.js` re-exports them into
  `OPS` (specs) and `FRAGS` (shaders). `Grade.add` builds the material from
  `FRAGS[op]` and **generates the `uniform` declarations** from `spec.params` —
  never hand-write them, never put the shader inside `spec`.
- The chain needs three rotating targets. An op may not read and write the same
  texture, and the composite needs a third again; two targets alias.
- `contrastCurve` must be the identity at `amount == 0` (`k = amount`, not
  `1 + amount`, or every neutral default doubles contrast).
- Masks are cached per layer and rebuilt only when `dirty`; `setSize`,
  `setMask` and every paint stroke set it.
- An empty chain still presents the source (`render()` blits through) — the
  engine only bypasses on `grade.active`, which needs a layer.
- Every op needs the four rig legs: neutral at defaults (only for neutral ops),
  changes at max, mask isolates, blend changes. A chip that does nothing is a bug.

## Ops

tone · dyncon · colour · bw · splittone · colortable · crossproc · bleach ·
vintage · antique · filmgrain · sharpen · texture · border · glow · sunshine ·
sunflare · hdr · lensblur · motionblur · radialblur · blur · splitfield ·
weather · photo · selective · invert (28)

## Masks

`none` (Everything) · `radial` · `linear` · `luminance` · `range` (colour) ·
`brush` (paint on the stage, shift to erase) · `sky` · `background` · `depth`.

Radial, linear and background masks draw **handles on the stage**: a ring or
line, a centre dot, axis, feather and rotation targets. Drag one, or Tab to it
and use the arrow keys (Shift is coarse); the inspector sliders stay in step.
A masked layer is no longer set blind.

`sky`, `background` and `depth` use **segmentation maps when the pack carries
them** (`sky.png`, `subject.png`, `depth.png` written by `packer/pack.py`), and
fall back to frame heuristics when it does not: sky is upper-frame and
blue/bright weighted, background is everything outside a soft centre ellipse,
depth is lower-frame plus local detail. The inspector says which is in force.
The rig gates all three on a synthetic frame (with maps) so a regression cannot
pass silently.

The chain carries its own **phone guard**: a coarse pointer renders the first
four enabled layers at 0.75 resolution and the stack lists how many are held.
The rest stay in the file; reorder to choose which four run.

Every grade edit persists with the scene (autosave and files carry the stack and
the selected layer), so a reload reopens what you had.

Brush strokes are serialised with the layer (`paint`: a PNG data URL on the
512² stroke sheet) and restored on load, so a masked layer survives a save,
a scene load and a build. Clearing the mask re-stamps an empty sheet.

## Your own looks

**Save look** stores the current stack (params, masks, blends, and brush sheets)
under a `My looks` category in `localStorage`. `Export` writes them as JSON,
`Import` reads a file back through `sanitiseStack()`, which drops unknown ops and
keys and clamps values — an imported look is untrusted input. Saved looks cap at
8 layers and 60 names.

Library cards carry a rendered preview: one shared 96×60 offscreen rig walks
the visible rows (sweep, six per pass) and caches per look id. The row above the
grid is `Recommends` — next filters from the last layer's group, never one
already in the stack.

## Build

`deploy_build` and `/compose` take `grade: { enabled, layers: [...] }`; the
generator emits `const GRADE`, imports `createGrade`, mounts it and exposes
`window.__grade`. Layer cap 24.

## Gate

```
python -m http.server 8899 &
node plugin/test-grade.mjs      # 90/90
```
