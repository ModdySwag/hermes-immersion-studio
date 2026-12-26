# Hermes Web Design Immersion Studio

[![check](https://github.com/ModdySwag/hermes-immersion-studio/actions/workflows/check.yml/badge.svg)](https://github.com/ModdySwag/hermes-immersion-studio/actions/workflows/check.yml)

A WebGL effects kit, a full-featured browser studio, and a local MCP server that builds pages. **Studio 1.3** adds four workspaces beyond Compose — Discover, Shader Lab, Fluid Lab and Review & ship — plus a command palette, metadata fields and four new read-only MCP tools.

The kit is 28 built modules — scene effects, the pointer-field core, DOM components and offline tools — over one three-pass renderer: a bas-relief wall that lifts under the pointer, media that dissolves into it, ink, water, stone, type and post. The studio mounts any stack on a canvas, tunes it with sliders built from each effect's parameter schema, and writes a runnable page. The MCP server hands the same catalogue, scaffolds, audits, preview and build steps to Hermes, so an agent can take a brief and produce a deploy-ready folder.

| The studio | Film surface | Tide garden |
|---|---|---|
| ![Studio: palette, canvas and parameter panel](docs/img/studio.png) | ![Film surface: full-bleed ink with display type](docs/img/film.png) | ![Tide garden: rocks, water and a floating object](docs/img/tide.png) |

![The film surface: the ink film opens from a card, the type swells in, then the footer scene assembles](docs/media/demo.gif)

## Quick start

Node 20 or newer; no native modules. The quick start serves the studio with Python 3's
built-in static server — any static server works, or `npx serve` if you prefer Node.

Download the repository (**Code → Download ZIP** on GitHub, or your Git client) and open a terminal in the project root:

```bash
npm install                  # three + esbuild; the studio's import map points here
npm install --prefix kit     # the library build
npm install --prefix plugin  # the MCP server's bundler
python3 -m http.server 8899   # Linux/macOS; on Windows use: python -m http.server 8899
```

Open <http://127.0.0.1:8899/studio/>.

Both packages are on npm at **0.2.0**: `npm install immersive-kit@0.2.0 design-effects-mcp@0.2.0`. The [1.3.0 release](https://github.com/ModdySwag/hermes-immersion-studio/releases/tag/1.3.0) also carries both packed tarballs if you prefer files.

The studio previews and tunes without a backend. Building, opening a build, downloading a `.zip`, dropping art and saving a look need the local API, in a second terminal:

```bash
node plugin/server.mjs --http 8898
```

## Connect your agent

The server is a one-line install for any MCP client:

```bash
npx -y -p design-effects-mcp@0.2.0 design-effects
```

Point your client at that command (Hermes: under `mcp.servers` as `design-effects`, then run
`hermes mcp test design-effects` and expect 15 tools). `AGENTS.md` is the short brief an agent
can read on its own; the server also ships two prompts (`page-from-brief`, `pick-stack`), new resources
including `design-effects://inspirations`, `://shaders` and `://fluid-presets`, and the original tools unchanged.

## What it does

| unit | count | what it is |
|---|---|---|
| effects | 28, all `built` | one module each, with parameters, a cost and a reduced-motion path |
| grade ops | 28 | the page-wide look chain: colour, tone, light, texture, lens, weather |
| looks | 711 | translated ON1 Effects presets, as real stacks, with categories and favourites, plus save/export/import of your own |
| looks | 12 | a named stack, its parameters and a palette, applied in one click |
| templates | 10 | 3 hero shapes and 7 page shapes |
| blocks | 8 | the media and text shapes a page is assembled from |
| MCP tools | 15 | the original 11 plus `studio_overview`, `inspirations_list`, `shader_list`, `fluid_presets` |
| workspaces | 5 | Compose + Discover, Shader Lab, Fluid Lab, Review & ship |
| inspiration patterns | 55 | 23 in studio (including retained v1.2 capabilities), 31 roadmap, 1 reference — all source-linked |
| shader starters | 5 | original GLSL ES 3.00 programs for Shader Lab |
| fluid presets | 5 | 6 palettes + tuning presets for Fluid Lab |
| docs site | one page per effect, a live demo per demoable effect | generated from the effect folders |

**Effects.** The set covers a pointer flow field, a bas-relief wall, dissolving media cards, fireflies and dust, bloom with chromatic split and a neon brownout, a six-level art bake, a noise-wipe page transition, MSDF type that thickens, scroll dolly and fast-scroll extrusion, two ink simulations, a video bulge, a GLB card, water with a mirrored reflection, a shallow-water puddle floor, masked night rain with lightning, procedural weather ambience, matcap rocks, a shader loader, chapter numerals, variable font weight, foliage wind and a tagged 3D footer scene.

**Looks.** Carved stone, Wet ink, Ember, Night dust, Paper cut, Gallery scroll, Tide garden, Settling dust, Garden wall, Rain alley, Typhoon alley and 3AM mist. Each is a stack plus parameters plus four `--fx-*` tokens, so a page can be re-paletted in CSS without touching a shader.

**Templates and page shapes.** Three heroes (carved stone, dissolving grid, thickening headline) and seven page layouts, from a full-bleed film page to a product grid and a showcase. Pages are built from eight blocks: full-bleed film, portrait pair, vertical reel, inset 4:3, chapter text, centred statement, pull quote, closing CTA.

## The studio

`/studio/` is one canvas with a palette on the left and an inspector on the right. Pick a look to mount its stack, or add effects one at a time; select an effect to get its sliders. Save a scene as JSON, load it back, copy a link that reopens it, or copy a ready `deploy_build` call for the same composition. **Build project** writes the page, bundles it with esbuild and opens it from `studio-builds/<name>/`. A **Grade** panel carries a look library, a masked effect stack with blend modes, styles and an A/B split. An opt-in **Scene HUD** ships a small `FX` pill in the built page — pause/resume and the stack names; off by default, and the sliders stay in the studio.

Keys: `P` preview, `Esc` leave preview or close help, `?` help. The studio is a desktop tool; below 720px the panels become drawers.

**Finish.** The paper/graphite finish is chrome only: a viewer preference kept in `localStorage` (`moddys-theme`), shared with the rest of moddys.net, and never written into a scene file or a built page. A built project is your art — it keeps its own look palette.

**Take it local in one paste.** The live demo's **Live demo** chip carries a copyable install prompt for any coding agent — repo, Node check, the three installs, both servers and the verification steps. The first-run card has the same copy in one click. Nothing installs until you paste it.

### Studio 1.3 — the full workspaces

| workspace | what it does |
|---|---|
| **Compose** | The existing canvas, effects, grade, art pack, page shape and build controls. Page shape now also carries **Meta description** and **Canonical URL** through autosave, scene files, builds and Copy MCP. |
| **Discover** | **Inspiration Atlas** — 55 patterns distilled from the 10 open Brave WebGL tabs and the works they linked to. Search, delivery/category facets, favourites, evidence labels, source links, Copy brief and one-click Try actions. |
| **Shader Lab** | A real WebGL2 fragment-shader workbench: edit GLSL ES 3.00 beside a live canvas. Five original starters, compile errors that keep the last working frame, pause/step/reset/quality/FPS, save custom shaders, copy/export `.frag`, save PNG. |
| **Fluid Lab** | An interactive advection-ink playground with six live controls, six palettes and five presets. Drag/touch splats, ambient and random bursts, pause, capture. The UI states its scope: lighter advection, not a pressure-projected solver. |
| **Review & ship** | Live preflight over the actual scene with fixes and a copyable Markdown report, plus Agent Bridge reading the running MCP server’s real 15-tool registry and generating Hermes YAML. |

**Ctrl/⌘+K** opens the command palette anywhere: workspaces, all looks/templates/effects, shader starters, fluid presets and actions. `Esc` leaves a workspace. Both labs respect `prefers-reduced-motion`: they open on a still frame and animate only after an explicit Play/Resume. The Compose engine pauses while another workspace is open.

The new labs are local experiments: they do not silently enter scene files or `deploy_build`. Existing build contracts are preserved. Full plan, architecture, evidence and honest limits: [docs/FULL-STUDIO-1.3.md](docs/FULL-STUDIO-1.3.md). Curated research notes: [docs/research/](docs/research/).

Details: [docs/STUDIO.md](docs/STUDIO.md).

## MCP server and Hermes

The server is stdio JSON-RPC with no dependencies beyond esbuild. Add it to a Hermes profile config:

```yaml
# ~/.hermes/profiles/<profile>/config.yaml
# Windows: C:\Users\<you>\AppData\Local\hermes\profiles\<profile>\config.yaml
mcp_servers:
  design-effects:
    command: node
    args: ["C:/path/to/studio/plugin/server.mjs"]
    enabled: true
```

Restart Hermes, then:

```bash
hermes mcp test design-effects
# Connected, 15 tools
```

Resources (`design-effects://guide`, `://catalogue`, `://looks`, `://effect/<id>`) and the prompts `page-from-brief` and `pick-stack` work in clients that read them.

Details, including the session catalogue quirk and its workaround: [docs/MCP.md](docs/MCP.md).

## Building a page

One call builds, bundles and documents a page:

```json
{
  "tool": "deploy_build",
  "arguments": {
    "out": "deploy/ember-page",
    "look": "ember",
    "title": "Ember — surfaces",
    "nav": [
      { "label": "Default", "href": "/surfaces/" },
      { "label": "Ember", "href": "/surfaces/ember/", "current": true },
      { "label": "Paper cut", "href": "/surfaces/paper-cut/" },
      { "label": "Tide", "href": "/surfaces/tide/" },
      { "label": "Film", "href": "/surfaces/film/" }
    ],
    "contact": "mailto:hello@example.com"
  }
}
```

The same call from a terminal, without an MCP client:

```bash
node _probe/design-call.mjs deploy_build '{"out":"deploy/ember-page","look":"ember","title":"Ember — surfaces"}'
```

Output is a folder with `index.html`, a bundled `dist/scene.js` carrying a content hash, and the `assets/` the stack needs. See [docs/DEPLOY.md](docs/DEPLOY.md) for what to upload.

## Docs

| page | covers |
|---|---|
| [docs/INSTALL.md](docs/INSTALL.md) | prerequisites, install, both servers, first-run checks |
| [docs/STUDIO.md](docs/STUDIO.md) | looks, chips, inspector, save/load, preview, keys |
| [docs/MCP.md](docs/MCP.md) | all 15 tools, resources, prompts, failure behaviour |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | WebGL, ports, 404s, stale bundles, the packer |
| [docs/FAQ.md](docs/FAQ.md) | scope, licence boundary, browser support, mobile |
| [docs/DEPLOY.md](docs/DEPLOY.md) | upload set, cache-busting, the five-surface nav, verification |

The catalogue is generated from the effect folders: `docs_build` writes `site/index.html`, one page per effect under `site/effect/`, a live demo per demoable effect under `site/demos/`, and `site/looks.html`. Open it through the same static server: <http://127.0.0.1:8899/site/>. The catalogue stays local-only; the published studio's Help links to this README and `docs/`.

## Licence

MIT for the code in `kit/` and `plugin/`. The art that ships with the kit is generated for it: the card images, the foliage atlas, the packed art demo, both GLB models and the video loop. The MSDF font atlas is generated from DM Serif Display, which is under the SIL Open Font License 1.1; the licence ships beside the atlas in `kit/assets/fonts/OFL.txt`.

No third-party art is included in either npm package or in a `deploy_build` output. Art you add stays yours.

## Credits

Built by Moddy ([moddys.net](https://moddys.net)). The renderer uses [three.js](https://threejs.org) r180 (MIT). The MSDF title uses DM Serif Display (SIL OFL 1.1), with its atlas generated by msdf-atlas-gen. Bundling is esbuild (MIT).

---

**More from Moddy:** [the whole portfolio — every project and page in one place →](https://moddys.net/portfolio/)
