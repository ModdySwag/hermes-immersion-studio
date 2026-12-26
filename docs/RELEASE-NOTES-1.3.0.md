# Hermes Immersion Studio 1.3.0 — Full Studio

**Tag:** `1.3.0` · **MCP:** 15 tools / 34 resources · **Local studio:** Compose + four new workspaces

## Highlights

- **Discover — Inspiration Atlas:** 55 source-linked patterns distilled from all 10 open brave WebGL tabs and their linked gallery works. Search, category/status facets, favourites, evidence labels and Try actions.
- **Shader Lab:** WebGL2 GLSL ES 3.00 workbench with five original starters, live compile errors that keep the last working frame, pause/step/reset, quality, custom library and .frag/PNG export.
- **Fluid Lab:** live advection-ink playground with six controls, six palettes and five presets. Pointer/touch splats, ambient/random bursts, pause and PNG capture. Lighter advection only — pressure solver remains roadmap.
- **Review & ship:** 12 live preflight checks with fixes and copyable report, plus Agent Bridge reading the running MCP server registry and generating Hermes YAML.
- **Workflow:** Ctrl/⌘+K command palette, responsive workspace tabs at 390–1280+, page metadata fields (description + canonical URL) wired through scene, build and Copy MCP.
- **MCP:** original 11 tools unchanged; add `studio_overview`, `inspirations_list`, `shader_list`, `fluid_presets`; new resources `://inspirations`, `://shaders`, `://fluid-presets`.

## Loader fix

- Shader loader preview now runs once, holds at 100%, fades out and removes its DOM. Built pages drive it from asset progress and it leaves; only explicit `loader: "demo"` loops.
- Loader gained an optional one-shot `onComplete` hook; studio preview timers are cleaned up; Studio Build and Copy MCP use `assets`.

## Verification

- Final sequential battery: 14 suites, exit 0, **300/300 explicit PASS/ok legs**; zero unexpected console errors and zero failed resource responses in the browser suites.
- Registry sync; MCP stdio 15 tools/34 resources; loader default/demo 4/4; grade 105/105; HUD 12/12; effects 24/24; legacy studio sweep 53/53; loader regression 8/8; Shader Lab 18/18; Fluid Lab 14/14; Discover/palette 20/20; Review/build 14/14; responsive 20/20; reduced motion 8/8.
- Optional golden-image comparison was not run because `_probe/goldens` baselines are not present on this checkout.

## Docs

- Full plan, architecture, shipped screens and roadmap: `docs/FULL-STUDIO-1.3.md`.
- Curated research sources and evidence catalogs: `docs/research/`.
- Reproducible browser/MCP suites: `plugin/tests-v13/`.

ART IS YOURS. Publishing remains the owner’s call. Built by Moddy — Cheers Moddy !