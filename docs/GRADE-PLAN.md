# PLAN — ON1 Effects 2026 → Immersion Studio "Grade"

Source: `C:\Program Files\ON1\ON1 Effects 2026` (ONQtCore.dll, 252 filter classes) and
`C:\ProgramData\ON1\ON1 Effects 2026\Presets` (1,114 presets, 66 filter classes in use,
real parameter vocabularies and ranges). UI model captured from the running app
(left toolbar, Masking panel with Subject/Background/Sky/Lumin/Depth, mask layers,
overlay colour+mode+show, Effects panel with per-filter enable + Styles row + Apply To,
filter library with Essentials/Creative/Landscape + search + favourites, A/B compare).

## What transfers

1. **Look library** — 1,114 named recipes with categories and usage, translated to our ops.
2. **Filter stack** — ordered layers, per-layer enable, opacity, blend mode, mask, styles.
3. **Apply To masks** — Everything / Nothing / Radial / Linear / Luminosity / Colour range / Brush.
4. **Styles** — per-filter preset variants (Subtle/Strong/…) as one-click param sets.
5. **Compare** — A/B hold and split wipe.
6. **Browse UX** — category columns, search, favourites, "Recommends".

## Architecture

- `kit/src/grade/` — post-grade chain (ping-pong targets, mask RTs, ~24 ops).
- Engine: grade runs after `post`, before screen; `setGrade()`.
- Studio: `state.grade.layers[]`, Grade panel (library + stack), inspector (params, styles,
  masks, blending), compare bar.
- Build: `GRADE` array serialised into `scene.js`; `createGrade()` mounted; `deploy_build`
  and `/compose` take `grade`.

## Ops (id — ON1 origin)

tone (ToneEnhancer) · dyncon (DynamicContrast) · colour (ColorEnhancer) · bw (B&W) ·
splittone (SplitTone) · colortable (ColorTable/LUT) · crossproc (CrossProcess) ·
bleach (BleachBypass) · vintage (Vintage) · antique (Antique) · glow (Glow) ·
sunshine (Sunshine) · sunflare (SunFlare) · filmgrain (FilmGrain) · texture (Texturizer) ·
border (Borders) · vignette (Vignette) · lensblur (LensBlur) · motionblur (MotionBlur) ·
radialblur (RadialBlur) · sharpen (UnsharpMask/SharpenProgressive) · hdr (HDRLook) ·
weather (Weather) · photo (Photo/colour wash) · splitfield (SplitField) · selective
(EditColor/ReplaceColor) · invert (Invert) · blur (Gaussian/Box/Surface)

## Gates

- Grade rig: per-op identity at defaults, delta at max, mask isolation, blend modes, compare.
- Studio rig: add from library, reorder, mask paint, styles, save/load round-trip.
- Build gate: grade array survives deploy_build and mounts.
