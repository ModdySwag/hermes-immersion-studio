# Full Studio upgrade — implementation plan (v1.3)

**Captured** 27 Dec 2026, Australia/Adelaide. **Build** Hermes Immersion Studio 1.3.0. **Companion atlas** [`plugin/registry/inspirations.json`](../plugin/registry/inspirations.json) — 55 source-linked patterns, the single live index the studio and MCP both read.

## 1. Objective and success shape

Make the studio a full-featured web-design workspace, not only a scene composer: research → try → compose → review → build → hand to an agent, without leaving the browser or losing state. The upgrade had to preserve every existing v1.2 contract (28 effects, 12 looks, 10 templates, 711-grade library, build/zip/asset flows and the 11 original MCP tools).

Success is five working surfaces behind one top bar:

| Surface | Job | State in 1.3 |
|---|---|---|
| **Compose** | The existing live canvas, inspector, grade, page shape, art pack, build controls | Kept; metadata fields added; command palette reaches every layer/look/template. |
| **Discover** | Inspiration Atlas distilled from all open WebGL tabs and linked works | **Shipped** — searchable, faceted, provenance-labelled, favourites, try-it actions. |
| **Shader Lab** | Write and run original GLSL in a live workbench | **Shipped** — 5 starters, compile/error retention, playback controls, save/export/capture. |
| **Fluid Lab** | Tactile ink playground with labelled tuning | **Shipped** — 6 live controls, 6 palettes, 5 presets, pointer/touch splats, pause, capture. |
| **Review** | Preflight the current scene and see the real agent tool registry | **Shipped** — 12 live checks with fixes, Agent Bridge, report/config/call copy. |

This is an ambitious implementation, not a claim that every idea on the internet is finished. Section 6 lists exactly what remains and why. None of it is silently marked done.

## 2. Research scope, evidence and gaps

### 2.1 Open tabs (the user’s live session)

Read-only UI Automation enumerated **10 live tabs** in the active Brave window. Titles were resolved to URLs from a copied History database. No cookie/login database was read, no session was replayed, Brave was not relaunched.

| # | Observed tab title | Resolved URL | Role in research |
|---:|---|---|---|
| 1 | What’s the coolest thing you’ve seen using WebGL? : r/webdev | reddit.com/r/webdev/comments/17gljde/… | Community leads; PullPush archive (26 comments) because Reddit blocks automation. |
| 2 | AlteredQualia | https://alteredqualia.com/ | Classic demo catalogue, variation keys, physics, morphs, provenance HUD. |
| 3 | Mr.doob | Clouds | https://mrdoob.com/#/131/clouds · /lab/javascript/webgl/clouds/ | Live WebGL clouds; session trail includes Voxels, Water Type, Zoom Blur, Branching, Spin Painter and Toys. |
| 4 | Dogstudio. Multidisciplinary Creative Studio. | https://dogstudio.co/ | Editorial studio site; live menu/sound/showreel controls and five case pages. |
| 5 | Shadertoy | https://www.shadertoy.com/ · /view/fXGGzG | Shader-workbench motivation. **Blocked** at capture; details unresolved. |
| 6 | WebGL Fluid Simulation | https://paveldogreat.github.io/WebGL-Fluid-Simulation/ | Live GUI observed + MIT source studied; Fluid Lab motivation. |
| 7 | WebGL Sites — CSS Design Awards | https://www.cssdesignawards.com/website-gallery?feature=webgl | Facet gallery; 180 listing rows in sample. |
| 8 | WebGL Website Examples | https://onepagelove.com/tag/webgl | Full tag 53 rows; editorial style/tech/genre facets. |
| 9 | WebGL Website Examples: 220+ Best Sites — landing.love | https://www.landing.love/collection/webgl/ | Complete collection 221 rows; deep facets; video previews signal. |
| 10 | Best WebGL Websites | Web Design Inspiration | https://www.awwwards.com/websites/webgl/ | Facets and named “Elements”; 155 rows from first five pages. |

### 2.2 Linked-work sweep

| Evidence set | Result | How to read it |
|---|---|---|
| Four WebGL gallery listings | **609 rows** total: Awwwards 155 (pp.1–5), CSSDA 180 (pp.1–10 of 153), One Page Love 53 (whole tag), landing.love 221 (whole collection) | Listing metadata observed live 2026-12-27. Not every page of the two paginated galleries was enumerated; counts describe the captured sample. |
| Gallery detail pages | **54** (Awwwards 16, CSSDA 12, OPL 14, landing 12) | Gallery-reported descriptions and named element lists, not live interaction proof. |
| Linked work sites visited headlessly | 30 attempts; 21 produced usable rendered metadata before a timeout/block | `docs/research/site-observations-2026-12-27.json`; remaining were labelled gallery-reported or blocked. |
| Studio/classic deep-dive | 38 rendered screenshots in the research work area plus DOM probes | Mr.doob Toys/Water Type/Clouds, AlteredQualia demos, Dogstudio controls and cases. |
| Fluid source | 17 GPU programs, ~52 KB JS, MIT licence verified | Used as analysis only; Fluid Lab does **not** copy the pressure solver. |
| Reddit | PullPush archive, 26 comments | Dated snapshot; unverified leads explicitly marked. |
| Shadertoy | Cloudflare 403 / no Wayback capture of chosen view; API without key 403 | No title/author/code/pass model was taken from memory. The workbench and original starters stand on their own; multi-pass stays roadmap. |

### 2.3 From sources to 55 patterns

The Atlas stores **55 patterns**: **23 “In studio”** (16 new capabilities + 7 retained v1.2 capabilities connected to their sources), **31 Roadmap**, **1 Reference shelf**. Counts in the UI are computed from this data. Categories are deliberately useful rather than decorative: Workflow, Motion, Light & material, Fluid & particles, Shader & type, Interaction, Story & structure, Audio & immersion, Quality & trust, Discovery.

**Clean-room rule:** only behaviours, names and evidence URLs were carried across. No third-party code, shader, texture, font, editorial copy, video, model or portrait is bundled. Original GLSL starters and Fluid palettes/settings are authored for this studio. MIT does not make a gallery “Open Source” tag a licence: PortalGL, ultra-text and Toys repo licences still need a check before code-level reuse.

Full evidence files ship in [`docs/research/`](research/): `notes-galleries.md` + `catalog.json`, `notes-shader-fluid.md`, `notes-studios.md`, `site-observations-2026-12-27.json`.

## 3. What shipped in 1.3.0

### 3.1 Workspace shell and command palette

- Top-bar workspaces: **Compose · Discover · Shader Lab · Fluid Lab · Review**. Active item has an ink underline; `aria-current="page"` is set. `Esc` leaves any workspace; **Ctrl/⌘+K** opens the palette from any surface (including labs).
- Opening another workspace pauses Compose’s WebGL engine, so two render loops don’t fight for the GPU. Closing returns to the live canvas.
- **Command palette**: searchable combobox over workspaces, all looks, all templates, every effect (add/select), shader starters, fluid presets and actions (Preview, Build project, Copy MCP deploy_build, Save scene, Help). Arrow keys move, Enter runs, Escape closes and restores focus; underlying chrome goes inert while open.
- Mobile: mast compacts to the five workspace tabs plus Build project; labels all fit at 390 px. Compose drawers are suppressed while another workspace owns the screen.

### 3.2 Discover — Inspiration Atlas

- 55 source-linked pattern cards with category, delivery badge, rationale, build note, evidence kind and external links.
- Full-text search across titles, summaries, tags and evidence; delivery facet (All / In studio / Roadmap / Reference), 10 category facets with counts, and local **Favourites** stored under `immersion.atlas.favorites.v1`. Empty state clears filters.
- Each card is readable on the right: why it belongs, what remains, where it came from, **Try it** and **Copy brief**. Try actions can open Shader Lab or Fluid Lab with a chosen starter, apply a look or template, or add layers to Compose.
- Provenance labels: `live-observed`, `gallery-reported`, `gallery-observed`, `fluid-source`, `tab-open`. Blocked pages are stated as blocked; unverified prior knowledge is excluded.
- No runtime network is needed: the data is local `plugin/registry/inspirations.json`, served statically and loaded by MCP as well.

### 3.3 Shader Lab

- Real WebGL2 fragment-shader workbench, split view: line-numbered source editor left; live canvas right; status/fps/resolution overlay.
- **Five original GLSL ES 3.00 starters**: Ink Currents (domain-warped ink), Cloud Deck (volumetric cloud raymarch), Silk Worm (glowing SDF ribbon), Chromatic Lens (RGB lens/refraction), Voxel Rain (isometric blocks). Each verified nonblank in headless Chromium/SwiftShader.
- Auto-compiles 420 ms after editing, or Ctrl/⌘+Enter / Compile. A compile error reports the compiler log, marks ERROR, and leaves the last working program on screen. Tab inserts two spaces.
- Play/Pause, Step one 1/60 s frame, Reset time, quality 0.5×/0.75×/1×, live fps and pixel readout. Pointer drives `uMouse`; `uTime`, `uRes` are the other uniforms.
- Persistence: draft in `immersion.shader.draft.v1`, custom starters (up to 30) in `immersion.shader.custom.v1`. Name/Save, delete custom, copy, export `.frag`, save PNG. Starters are not overwritten; edits save as custom.
- **Reduced motion:** first open is a still frame labelled “STILL · reduced motion”; pressing Play is the explicit opt-in. Pointer-driven interactive changes remain available.

### 3.4 Fluid Lab

- Live ink field on its own WebGL canvas using the studio’s existing Fluid core (`kit/src/core/fluid.js`). The core gained optional `velDecay` / `dyeDecay` constructor values with original defaults, so existing effects are unchanged.
- Six live controls: **force, splat radius, flow speed, velocity retention, dye fade, exposure**. Six palettes: Lagoon, Ember, Blue Hour, Orchard, Neon Reef, Pearl. Five presets: Lagoon Drift, Ember Bloom, Blue Hour, Neon Reef, Pearl Veil. Full preset JSON is exposed to MCP.
- Pointer drag/touch injects velocity + colour; colour-cycling toggle; optional ambient auto-splats; **Random splats** button or Space fires a burst; P pauses/resumes; Clear reseeds; Save frame `.png`. Last settings + preset are remembered.
- Settings in `immersion.fluid.settings.v1`; preset/registry data in `plugin/registry/fluid-presets.json`.
- Scope is stated in the UI and docs: **semi-Lagrangian advection with live persistence, not the full pressure-projected Navier–Stokes solver**. The full curl/vorticity/pressure/Jacobi/bloom/sunrays upgrade is roadmap `fluid-solver-upgrade`.
- **Reduced motion:** opens still at its seeded frame with “STILL · reduced motion”; interactive splats still work; Resume is explicit opt-in.

### 3.5 Review & ship

- **Live preflight (12 checks)** over the actual scene state: content, page title, meta-description length, canonical URL, contact link, route/presenter dependency, chapter/rail dependency, reduced-motion declarations, phone budget/high-cost layers, grade stack cap, build folder, asset pack, last build, MCP hand-off note.
- Every issue is pass/warn/fail/info with an optional fix button: jump to the field, add the missing effect, normalise the folder. Copy report produces Markdown.
- **Agent Bridge** reads `GET /mcp-info` from the running local API. It displays 15 tools, version, read-only count, expandable per-tool descriptions and write/read badge, generated Hermes YAML for this checkout, and Copy deploy_build call (same core Copy MCP action). In static demo it honestly shows preview-only/offline state. No tool count is hard-coded in the UI.
- The shared `mcpInfo()` is derived from the same `TOOLS` array stdio serves, so the bridge cannot silently drift from the server.

### 3.6 Metadata and build fidelity

- **Meta description** and **Canonical URL** added to Compose’s Page shape. They are serialised in autosave, scene files and links; restored on load; passed to `/compose` and Copy MCP as `description` / `canonical`; stripped from scene `PARAMS`.
- Verified built `index.html` carries `<meta name="description">`, `<link rel="canonical">` and `og:url`; built page loaded live with `window.__scene` and zero page errors. Existing build/zip/Open path untouched.

### 3.7 Retained existing capabilities (explicitly not regressed)

28 built effects, 12 named looks, 10 templates, 711 graded looks + 28 grade ops, masks/handles/A-B compare, scene save/load/share/link, autosave, art pack/SAM flow, phone guard, 3 DOM components, and the 11 original MCP tools remain. The Atlas labels these as in-studio capabilities where relevant rather than pretending they were newly built.

## 4. How the workflow fits together

```
DISCOVER a sourced pattern
   ├─ Try in Shader Lab ── edit → compile → save/export/capture
   ├─ Try in Fluid Lab ─── tune → palette/preset → capture
   └─ Try a look/template/layers
                              ↓
COMPOSE on the live canvas → tune effect parameters → grade → Page shape (title/description/canonical/nav/routes/chapters/HUD)
                              ↓
REVIEW preflight → fix fields/dependencies → Agent Bridge (copy YAML or deploy_build call)
                              ↓
BUILD project → review the real page (Open build / Download .zip) → audit → publishing stays the owner’s call
```

Shortcuts: **Ctrl/⌘+K** palette anywhere · **Esc** leave workspace/palette/preview/dialog · **P** preview in Compose, play/pause time in a lab · **Ctrl/⌘+Enter** compile shader · **Space** random fluid splats when Fluid Lab is active. Keys are ignored inside inputs where appropriate.

## 5. Architecture and files

| File | Change |
|---|---|
| `studio/workspace.js` | Workspace router, top-bar tabs, command palette, Compose pause/resume, reduced-motion key routing. |
| `studio/discover.js` | Atlas UI: facets, search, favourites, detail, try-actions. |
| `studio/shader-lab.js` | WebGL2 compiler/renderer, presets/library, export, controls. |
| `studio/review.js` | Live preflight and Agent Bridge. |
| `kit/src/lab/fluid-lab.js` | Fluid Lab renderer, presets, pointer input, capture. |
| `kit/src/core/fluid.js` | Backward-compatible per-instance decay options. |
| `studio/workspace.css` | Scoped workspace/lab/atlas/review/palette styling; responsive and reduced-motion layout. |
| `plugin/registry/inspirations.json` | 55 patterns, evidence, counts, provenance rules. |
| `plugin/registry/shaders.json` | 5 original GLSL ES 3.00 programs + uniforms note. |
| `plugin/registry/fluid-presets.json` | Palettes, presets, scope note. |
| `studio/index.html` | New CSS link, metadata fields, comprehensive help. |
| `studio/studio.js` | Metadata serialisation/build/MCP; workspace init; preview returns to Compose. |
| `plugin/server.mjs` | 4 read-only tools (total 15), 3 resources, `/mcp-info`, shared tool registry, version 1.3.0. |
| `package.json` | Version 1.3.0. |

No new dependencies. Labs are client-side ES modules; no bundler step is required for the studio shell.

### 5.1 MCP additions

| Tool | Kind | Input | Returns |
|---|---|---|---|
| `studio_overview` | read-only | none | Version, workspaces, live counts, scope and studio-only limits. |
| `inspirations_list` | read-only | `q? category? status? id?` | Filtered summaries, or one full pattern with evidence links and try mapping. |
| `shader_list` | read-only | `id?` | Starter metadata list, or full GLSL source and uniforms for one id. |
| `fluid_presets` | read-only | none | Full palette/preset catalog + scope note. |

New resources: `design-effects://inspirations`, `design-effects://shaders`, `design-effects://fluid-presets`. Original 11 tools and their contracts, including `deploy_build`, are unchanged. Total resources 34 (3 base + 28 effects + 3 catalogs), prompts 2.

Example: `inspirations_list { "status": "studio" }` returned 23 summaries; `inspirations_list { "q": "cursor recap" }` returned only `light-cursor-recap`; `shader_list { "id": "silk-worm" }` returned 1,545 chars starting `#version 300 es`.

## 6. Implementation roadmap — what remains

Every roadmap pattern stays honest in the Atlas; this section turns the 31 roadmap ideas into implementable waves. “S/M/L/XL” is effort shape, not a promise of calendar time.

| Wave | Effort | Atlas id | Capability | Dependencies | Done when |
|---|---|---|---|---|---|
| 1 | L | `scroll-story` | Scroll-state product story | director-timeline or shared checkpoint evaluator; deploy scroll runtime | A product demo with named states can be scrubbed by scroll; state labels update by aria-live; reduced motion lands on final readable state. |
| 1 | M | `liquid-type` | Liquid Type — typed words that ripple like water | 2D canvas height-field or WebGL text mask; pointer/touch; RM still | Typed word survives Enter, pointer/touch waves animate, still fallback works, no copied code/assets; measured frame budget. |
| 1 | M | `variations-toolbar` | Variations toolbar: seeded randomize, palette shuffle, quality and snapshot | PRNG/seed per effect/preset; snapshot storage; quality presets | Same seed reproduces a look/shader/fluid variation; shuffle colours does not change geometry; snapshot round-trips; keyboard accessible. |
| 1 | M | `credits-provenance` | Exhibition-style credits and provenance per asset | Asset metadata schema; built-page Credits overlay; validation | Every imported pack/model has optional credit fields; built page can open an accessible Credits dialog; absent metadata never fabricates a licence. |
| 1 | M | `catalogue-rail` | Catalogue rail, deep-linked experiments and graceful capability fallback | Stable URL router for atlas and labs; WebGL2/WebGPU capability gate | Deep link reopens exact pattern/starter/preset; unsupported renderer shows a readable fallback; 404/unknown id handled. |
| 1 | XL | `director-timeline` | Director timeline with keyframes and speed control | Engine step/seek API; scene schema v2; timeline UI; export runtime | Seek to t=1.25 s on a video or shader is deterministic; pause/step/scrub/loop hold; a keyframed numeric pass works in a built page under reduced motion rules. |
| 2 | L | `style-time-packs` | Style packs and time-of-day lighting | Layer-level style API and light rig; scene serialisation | At least relief/relight/water/weather respond to coherent pack + time-of-day; scene stores IDs and overrides; no style leaks into built palette tokens. |
| 2 | L | `css-style-3d-type` | CSS-styled 3D type and iridescent lettering | 3D text pipeline or validated licence; environment/material; fallback | Own original 3D type effect with per-letter motion, chrome/iridescent materials and font fallback; no unverified third-party font or shader copied. |
| 2 | L | `fluid-solver-upgrade` | Pressure-projected fluid upgrade for the kit | Optional pressure-projected solver; MIT notice if reused; performance gates | Full solver passes visual + perf benchmarks on host laptop and mobile budgets; light advection stays low tier; no regression in fluid-ink. |
| 2 | M | `film-physics` | Film-physics finish: halation, grain, weave, flicker | Existing Grade ops + possible halation op; test fixtures | A named Film Physics preset visibly adds highlight halation and subtle gate weave/flicker; neutral defaults are identity; bypass returns exact frame. |
| 2 | XL | `webgpu-tier` | WebGPU tier with WebGL fallback | Renderer abstraction, capability probe, dual paths | One demo runs on WebGPU with functional WebGL2 fallback or explicit unsupported message; capability measured, not user-agent guessed. |
| 2 | XL | `multipass-graph` | Multi-pass shader buffers (the classic Shadertoy model) | Buffer contract, ping-pong targets, resize/reset semantics, passes UI, cost estimator | Two-pass feedback (e.g. trail) proves previous-frame sampling; reset/resize leave no stale pixels; GPU budget blocks runaway loops; labelled experimental. |
| 3 | L | `dom-portals` | DOM-anchored WebGL portals | Licence check first; scene registry, observers, shared loop | Three scene objects track DOM anchors during scroll and resize; DOM remains selectable; detach destroys observers; no copied code. |
| 3 | L | `object-archive` | Object archive with alternate layouts and continuous transitions | Item schema, layout/camera states, 3D assets with licences | Wave/Shelf toggle, inspect 360°, open-lid or equivalent transition, shared-element transition; reduced motion jumps states. |
| 3 | L | `infinite-field` | Endless facet-sorted photo field | Atlas schema; instancing/CSS layout; accessible list alternative | Pan and facet sort animate between targets, view keeps a DOM list fallback, memory stays bounded at 55 items then 500 synthetic. |
| 3 | M | `light-cursor-recap` | Cursor as a light source, with an end-of-visit recap | Luminance mask mode or shader layer; local-only session telemetry | Pointer light reveals layer, idle pauses only autonomous motion, end recap uses local session only; clear/reset control and RM path. |
| 3 | M | `magnifier-hoverswap` | Magnifier lens, hover-swap editorial rows and self-running story | Preview plane/mask; focus and tap equivalents; preload | Lens follows pointer or keyboard; row swap works on hover and focus; no layout shift; images lazy/preloaded with alt text. |
| 3 | M | `morph-carousel` | Auto-morphing carousel with pause and related looks | Owned/art pair upload; morph shader; pause semantics | Two owned images morph with pause/play, keyboard control and credits; no research-portrait inputs shipped. |
| 3 | S | `hold-to-reveal-cursors` | Hold-to-reveal, cursor packs and expressive preloaders | DOM/CSS modules, pointer + keyboard equivalents | Hold progress fills, release cancels, Enter/Space equivalent exists, touch fallback works; cursor replacement never blocks native controls. |
| 3 | S | `editorial-case-blocks` | Editorial case-study blocks: idle state, Under the hood, outcomes | Blocks schema; templates registry update; content checks | Context, idle-state, under-the-hood, outcome, gallery blocks available in studio + MCP; DOM headings remain ordered. |
| 4 | L | `stochastic-morphs` | Morph, evolve and physics playground | Owned art pairs, morph shader, maybe physics dependency | Morph/evolve demo uses own/generated art only; pause, credits and mobile budget proven. |
| 4 | L | `painting-typo-toys` | Interactive painting, branching type and toy physics | Shader Lab starter framework or new scene primitives | At least two original micro-toys (painting + branching/zoom type) prototyped, verified and licensed. |
| 4 | L | `audio-mood` | Place-reactive soundscapes and richer ambience | Original or licensed audio assets, sound manager, captions/transcript | Audio never autoplays; fade between chapters works; mute persists; captions/transcript available; original/licensed tracks recorded. |
| 4 | L | `design-library-copy` | Built-in remix library with copyable source | Versioned recipe pack schema, validation, import/export UI | My recipes can be exported/imported as validated packs, with provenance and explicit licence; unknown fields dropped safely. |
| 4 | L | `build-play-share` | Build / Play / Share shell with reusable parts | Simplified object model, parts palette, play mode, share link | Builder offers parts palette + New toy + Build/Play/Share; play hides authoring chrome; scene link round-trips; accessibility pass. |
| 4 | XL | `raking-gallery` | Raking-light exhibition rooms with audio guide | Art rights workflow, pointer/tilt light, room chapters, audio guide | Artwork rights recorded per piece; pointer and tilt fallback; rooms keyboard navigable; audio guide plus transcript; RM stills. |
| 4 | XL | `avatar-studio` | On-device face-tracked avatar studio | Privacy review, on-device model, opt-in camera flow, accessory slots | No camera opens before explicit consent; inference stays local; frames not recorded unless saved; clear stop and unsupported fallback. |
| 4 | XL | `data-bridge` | Live-data bridge with a scene-mode morph | Backend/data contract, validated polling, fallback snapshot | One read-only JSON source drives numeric params with range validation and cached fallback; failure state honest; no secrets in client. |
| 4 | XL | `stage-planner` | 3D stage planner / configurator template | Object schema, 2D/3D stage, quote summary | Planner lays out fixtures with stage preview, updates quote summary and exports a brief; mobile gets usable 2D path. |
| 4 | XL | `gallery-video-elements` | Atlas enrichments: video previews and element-level browsing | Media hosting, consent/licence, transcoding, caching, element taxonomy | Optional muted short previews on Atlas cards with poster fallback; element-level facets; no hotlinked third-party footage. |
| 4 | XL | `physics-lab-hud` | Physics lab with worker simulation and live HUD | Licence-checked engine, worker protocol, mobile fallback | Cubes simulate in a worker, gravity/Reset/physics-FPS work, main thread stays responsive; unsupported/low-power gets static fallback. |

### 6.1 Suggested sequence and gates

**Wave 1 — Make time and state first-class (foundation for the most valuable ideas).** Start with `director-timeline` and shared seeded variations. Then `scroll-story` reuses the same checkpoint evaluator. `catalogue-rail` adds stable deep links; `credits-provenance` establishes permission metadata. `liquid-type` is a contained, high-delight prototype that should not block the others.

**Wave 2 — Deepen rendering, with performance gates.** `multipass-graph` turns Shader Lab from one program into a genuine pass graph. `film-physics` is a focused Grade deliverable; `style-time-packs` is a broader API. `css-style-3d-type` and `fluid-solver-upgrade` each need licence/performance checks; `webgpu-tier` begins with a probe, not a rewrite.

**Wave 3 — Signature interaction and editorial templates.** `light-cursor-recap`, `hold-to-reveal-cursors`, `magnifier-hoverswap` and `dom-portals` are interaction systems with keyboard/touch/reduced-motion obligations. `infinite-field`, `object-archive`, `morph-carousel`, `editorial-case-blocks` convert ideas into reusable studio templates.

**Wave 4 — New product domains.** Physics worker, richer audio, gallery, planner, data bridge, avatar, toy-box shell and remix packs are bigger products in their own right. Each deserves its own spec and verification gate. Avatar and data bridge require privacy/security review before a prototype touches real users. Audio and artwork need original or licensed assets.

### 6.2 Definition of done for every roadmap item

1. Entry in `inspirations.json` moves from `next` to `studio` only with a working try path or documented studio destination.
2. A functional leg proves user-visible behaviour (pixels or state), not only that a module mounts. Real pointer/keyboard/touch and reduced-motion paths are tested.
3. MCP/studio contracts documented together; any new build argument is filtered out of scene `PARAMS`; scene JSON schema is versioned if changed.
4. Licences/credits recorded for every third-party dependency or asset; clean-room alternatives documented; no reference code copied without notice.
5. Performance gates on this host and phone budget; no regression in effect, grade, HUD, studio and MCP gates.

### 6.3 Priorities and what not to build first

- **Highest ROI:** director timeline, seeded variations, catalogue deep links, film-physics finish, curator credits. They deepen the existing tool without new art-rights or backend burdens.
- **Defer:** multiplayer/real-time dashboards, on-device avatars, WebGPU rewrite and full museum audio until privacy, hosting and performance are designed.
- **Do not copy:** AlteredQualia/DeepWarp portraits, Mr.doob code/assets/thumbnails, Dogstudio copy/reel, gallery editorial or video content. A credit is provenance, not clearance.

## 7. Screens in this build

| Compose | Discover | Shader Lab |
|---|---|---|
| ![Compose with workspace tabs](img/studio-v13-compose.png) | ![Inspiration Atlas](img/studio-v13-discover.png) | ![Shader Lab live render](img/studio-v13-shader.png) |

| Fluid Lab | Review & Agent Bridge | Built proof page |
|---|---|---|
| ![Fluid Lab](img/studio-v13-fluid.png) | ![Review preflight and MCP bridge](img/studio-v13-review.png) | ![Built page from upgraded studio](img/studio-v13-built-page.png) |

Mobile Discover is also captured at [390 px](img/studio-v13-mobile-discover.png). Screenshots were taken from the running local build in isolated headless Chromium; reduce-motion behavior is covered by the separate automated suite.

## 8. Verification record (this build)


All browser tests used an isolated headless Chromium with SwiftShader at 1440×1000 unless noted. Console errors and failed resource responses were asserted empty in each suite. Real-browser versions are Playwright-driven Chromium, not only static analysis.

| Gate | Evidence |
|---|---|
| Registry | `node plugin/registry-build.mjs --check` → 28 effects, 28 built, templates wired. |
| Existing Grade gate | `node plugin/test-grade.mjs` → **105/105** legs on the final full run. |
| Existing effects gate | `node plugin/test-effects.mjs` → **24/24** pass (scene + DOM effects). |
| Existing HUD gate | `node plugin/test-hud.mjs` → **12/12** pass. |
| Loader lifecycle (added after bug report) | **8/8**: studio preview progress rises monotonically and disappears; built page shows asset-progress loader, never wraps, reaches 100%, leaves. 30-second trace with zero errors. |
| Loader MCP build modes | **4/4**: deploy_build default emits asset-driven one-shot path; explicit `loader:'demo'` keeps looping showcase. |
| Shader Lab | **18/18**: 5 starter compiles/nonblank frames; compile error state + old frame retained; pause freezes time, step 1/60, reset; custom save/persist/delete; `.frag` + PNG download. |
| Fluid Lab | **14/14**: nonblank live render, animation, pause freeze, random splats, pointer drag, Space, exposure, palette colour shift, preset, P resume/pause, PNG download, remembered preset after reload. |
| Discover + palette | **20/20**: 55 cards, search, empty state/clear, status/category facets, favourites count/localStorage/filter, look + shader try-actions, Ctrl+K from workspace, search/Enter, look apply, Esc. |
| Review + hand-off | **14/14**: live 15-tool registry, new catalog tools listed, 12 checks, fix-jump, green metadata checks, report/config/deploy call clipboard, built page meta tags, live built page boot, autosave restore. |
| Responsive | **20/20** final run at 390, 768, 1024, 1280 widths: all workspaces fit and controls stay in-viewport; 390 mobile screenshots reread after removing the Compose drawer overlap. Top bar also measured at 768/820/860/861/900 for the tablet breakpoint fix. |
| Reduced motion | **8/8**: Compose detects RM; Shader still + explicit Play; Fluid still + interactive splat + explicit Resume; Review RM row passes. |
| MCP stdio | Fresh process negotiated initialize; tools/list = **15**; studio_overview, inspirations filter/detail/search, shader source, fluid presets; resources/list = **34** including 3 new URIs. |
| Existing legacy studio sweep | **53/53 pass** on this tree after the loader fix: 26 chips, 12 looks, 10 templates, cards hover, preview/Escape, grade mask drag/reorder/autosave/reload, point segmentation. |

**Final full battery (after loader hotfix):** 14 suites exited 0, **300/300 explicit PASS/ok legs**, zero unexpected console errors or HTTP >=400 responses. The MCP stdio check separately confirmed 15 tools, 34 resources, correct search/filter/detail responses.

Reproducible copies of these suites ship in [`plugin/tests-v13/`](../plugin/tests-v13/README.md). Run browser suites sequentially — two software-GL suites must not run at once. They need Python Playwright + Pillow with both local servers up. The legacy sweep needs `PW_MODULE=file:///<playwright>/index.mjs node plugin/studio-sweep.mjs` if Playwright is installed outside this repo.

## 9. Known limits and honesty boundaries

- The Atlas distils **55 patterns**, not every feature of 609 gallery rows or every linked work. 31 roadmap items are plans, not shipped features. The Reference shelf is reading material.
- Shadertoy content was not observable; no multi-pass buffers/buffer-input system is claimed. Shader Lab is a single fragment program with `uTime`, `uRes`, `uMouse`.
- Fluid Lab is deliberately the lighter advection field. The MIT reference’s pressure projection, vorticity, bloom/sunrays and higher resolutions are not ported.
- Labs are local studio utilities. Custom shaders and Fluid settings do not enter `deploy_build` scene output in 1.3; the built-page path remains the existing effect/look/grade generator. This avoids silently changing the build contract.
- No publishing/deploy occurred. A local `studio-builds/studio-v13-test` proof page may exist from tests; publish only by owner action.
- Browser visual tests use software GL; fps numbers there are not hardware performance targets. Real-GPU smoke should be repeated after future engine changes.
- Finish (`paper`/`graphite`) styling was kept. Workspace grain URLs resolve locally from `studio/workspace.css`; no asset 404 remains.

### 9.1 Loader hotfix — reported after the first 1.3 handoff

**Symptom:** the Shader loader overlay filled to 100% and started again, forever. Reproduced red in both the Compose preview (one wrap at ~3.5 s, still visible after 5.2 s) and a built page with loader-bar active.

**Root cause:** two independent loop defaults. `studio/studio.js` preview passed `loop: true`; the server generator emitted `autoplay: true, loop: true` unless the private `loaderDrive: "assets"` flag was present, and neither Studio Build nor `deploy_build` set it by default. The loader core also had no completion callback for a preview to release its DOM.

**Fix:**

- `kit/src/ui/loader.js` gained an optional `onComplete` hook (fires once for non-loop autoplay and `done()`; never during loop mode). Reduced-motion completion is deferred so a callback closure can safely reference the returned handle.

- The Studio preview now runs one 2.6 s pass, holds at full briefly, fades, destroys the loader and hides the host. Removing or rebuilding the layer clears the pending timers.

- Real builds are asset-driven one-shot by default: Studio Build sets `loaderDrive: "assets"`, Copy MCP adds `loader: "assets"`, and `deploy_build` defaults to assets. `loader: "demo"` remains the explicit opt-in looping showcase. Scaffold generators also take the real asset-driven path unless demo is explicitly requested.

- Cache-busting parameters bumped (`studio.js?v=26`, loader import `?v=13-2`, `workspace.css?v=2`). A hard refresh (Ctrl+F5) loads the fix in an already-open tab.

**Regression gates:** `plugin/tests-v13/test_loader_regression.py` samples the actual DOM every 100 ms in the studio and a built page: progress rises monotonically, never wraps, reaches 100%, and the node is gone afterwards — **8/8** final. Studio trace: 35 visible samples, `maxP=1`, `resets=0`, then absent. Built trace: 14 visible samples, reached 1.0, `resets=0`, then absent with zero errors. `plugin/tests-v13/test_loader_deploy_v13.mjs` proves `deploy_build` defaults to asset-driven and keeps the explicit demo mode — **4/4**. Both were included in the final sequential battery with exit code 0.


## 10. Credits & licence stance

MIT code in `kit/` and `plugin/`; original lab code and shader/preset data authored here. No third-party art or shader source added. Reference names and URLs belong to their owners; see the curated research notes in `docs/research/` for provenance. Built by Moddy. Cheers Moddy !

## 11. Live deployment record — 27 Dec 2026

> Follow-up package and surface audit: [SURFACE-AUDIT-1.3.0.md](SURFACE-AUDIT-1.3.0.md). It records the npm 0.2.0 installers, GitHub release assets, refreshed moddys front-door/portfolio/llms/sitemap/downloads surfaces and their verification.

**GitHub:** `ModdySwag/hermes-immersion-studio`, commit `c2f06b3` on `main`, annotated tag `1.3.0`, release <https://github.com/ModdySwag/hermes-immersion-studio/releases/tag/1.3.0>. Remote main had advanced three commits (Dependabot esbuild ^0.28.2 and a README portfolio link); the local commit was rebased onto `a1a0083` and both upstream edits were preserved.

**Public site:** <https://moddys.net/studio/> on the existing IONOS webspace. The static site was staged as 134 files with CRLF text, content-hashed relative ESM imports, and current Three.js r187 vendored under a fresh `studio/vendor13/` path. The deploy plan backed up 64 replaced remote files, then uploaded 78 changed/new files, dependencies first and `studio/index.html` last.

**Live proof:**

- Public HTTPS read-back: **134/134 files exact SHA-256**, zero normalized-only or missing. Bare `/studio/` index is the new 47,790-byte file (`f28a81793ef3…`), matching the staged bytes.
- Live response headers: index `Cache-Control: public, max-age=3600, must-revalidate`; an already-open tab from the previous release needs a hard refresh (Ctrl+F5).
- Public Playwright run, fresh headless Chromium: **8/8** — Studio 1.3 workspace tabs, 55-card Atlas and search, Shader Lab compile + live pixels, Fluid Lab rendered canvas 1100 px wide, Review preview-only bridge, no console errors or HTTP ≥400.
- **The public loader was traced live:** 53 samples, 36 visible, maximum progress 1.0, **0 resets**, finally absent. The old public build looped; the live build now plays once and leaves.
- The deployed page is the static live demo by design: it previews labs/atlas but cannot call the localhost build API. Local `studio-builds/` and the 15-tool MCP server remain the authoring/agent side.
- Optional golden-image suite still not run: `_probe/goldens` baselines are absent from this checkout.

Rollback backup of the replaced public files is kept outside the repo under `.work/immersion-deploy/backup-studio-20261227-024405/` in the session workspace. Old `/studio/vendor/` files remain on the host but are no longer referenced.
