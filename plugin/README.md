# Hermes Web Design Immersion Studio — `design-effects`

An MCP server, a small WebGL library and a visual studio: material effects and page shapes as composable modules you can preview, audit and ship. One stdio
server, one folder-based registry, one generated docs site.

The catalogue is a vocabulary, not a fixed look: every module is
written here, and every asset that ships is either generated locally (FLUX,
`packer/pack.py`, `GLTFExporter`) or supplied by the user. See **Licence and art
boundary** at the bottom.

## What is in it

| unit | count | note |
|---|---|---|
| effect primitives | **22** | **22 built** and verified; no recipes remain |
| page + hero templates | **10** | every one wired to built modules |
| block vocabulary | **8** | the shapes media blocks collapse into |
| looks | **9** | named stack + parameters + `--fx-*` palette |
| MCP tools | **11** | catalogue → scaffold → audit → preview → deploy |
| docs site | 22 pages | 19 live demos (scene scaffolds + DOM fixtures), `looks.html` |

Counts are a promise: every primitive is built — no recipes left. `video-bulge` ships
a generated loop, so there is no stock licence to carry.
`effect_scaffold` on a recipe returns the technique and its parameters instead of
a hollow stub.

## Tools

| tool | does |
|---|---|
| `effects_list` | catalogue, filter by tag / status |
| `effect_describe` | params, defaults, cost, degrade path, asset slots |
| `templates_list` | 10 templates + 8 blocks |
| `effect_scaffold` | runnable project mounting one built effect |
| `compose_scene` | scene module for a stack in one renderer |
| `template_apply` | scaffold a page/hero template |
| `pack_art` | six-level art bake (`packer/pack.py`) |
| `scene_audit` | static checks **plus measured** draw calls / triangles (`tier: desktop\|mobile`), asset slots, mobile refusal |
| `preview` | serve a built project on a free port (8910+), open it, `stop:true` from any process |
| `docs_build` | regenerate `site/` from the folders: one page per effect + a live demo per built module |
| `deploy_build` | deploy-ready page: DOM headline over the stack, high-cost layers gated off mobile, bundle + hand-off README; takes `look`, `nav`, `contact` |

## Resources and prompts

Resource-reading clients get the catalogue without a tool call:

| URI | content |
|---|---|
| `design-effects://guide` | counts, the tool loop, page shapes and the verification gate |
| `design-effects://catalogue` | every effect, the templates and the block vocabulary |
| `design-effects://looks` | the 9 looks with params and palettes |
| `design-effects://effect/<id>` | one folder's `meta.json` |

Two prompts wrap the jobs an agent is actually asked to do:

- `page-from-brief { brief, look? }` — build one page, audit desktop + mobile,
  render it and report; publishing stays the owner's gate.
- `pick-stack { intent }` — choose 2–4 effects for an intent, with costs,
  degrade paths and the one risk to verify first.

## Install

```yaml
# ~/.hermes/profiles/<profile>/config.yaml
mcp_servers:
  design-effects:
    command: node            # or an absolute path to node.exe
    args: ["<repo>/plugin/server.mjs"]
    enabled: true
```

Restart Hermes, then `hermes mcp test design-effects` → **Connected, 11 tools**.

The server resolves the library from `../kit`. Packed separately, point it at the
installed kit: `IMMERSIVE_KIT=<path to node_modules/immersive-kit>` (and
`IMMERSIVE_PACKER` for `pack_art` if `packer/pack.py` is not beside the server).

## Packaging (prepared, not published)

```bash
cd kit    && npm pack --dry-run    # immersive-kit-0.1.0.tgz        55 files, 5.8 MB
cd plugin && npm pack --dry-run    # design-effects-mcp-0.1.0.tgz   45 files, 92 kB
```

Both tarballs are allow-listed by `files`, so the studio, internal working files
and the vendor relief wall used during early exploration cannot enter a package. `kit/dist/kit.esm.js` is the importable library
(`three` left external); `kit/dist/kit.js` is only the gallery page bundle.
Both packages are **MIT**-licensed (`LICENSE` in each) and stay `private: true`
as a publish guard until the owner publishes them.

## Studio

```bash
node plugin/server.mjs --http 8898        # API: /registry, /pack, /compose, /look, /zip
python -m http.server 8899                # static root
# open http://127.0.0.1:8899/studio/
```

Left: the palette, generated from the effect folders, with **Looks** on top
(one click applies a stack, its parameters and its palette). Centre: the live
kit stack. Right: sliders built from the selected effect's parameter schema.
Drop an image on the art slot → `POST /pack` → `pack.py` → the wall reloads.
**Build project** → the same `writeProject()` the MCP tool calls, so a scene
built by hand and one built by an agent are identical on disk.

Two rules the studio learned the hard way:

- A look must **reset the four `--fx-*` tokens before applying its own**, or the
  previous look's ink leaks into every look that does not name it.
- A layer added after boot must get **one `engine.resize()`** (or its own
  `setSize`), or cards and camera-fit layers render at their constructor layout.
  The generated pages already do this; the studio now does too.

## Registry: folders are the source of truth

```
plugin/effects/<id>/meta.json     entry: name, status, cost, params, order, assets
plugin/effects/<id>/module.js     optional, copied into a scaffold as src/<id>.js
```

- `node plugin/registry-build.mjs` regenerates `registry/effects.json` **and**
  `registry/templates.json` from the folders.
- `--check` exits 1 when the generated catalogue is stale, or when a template
  names an unknown or unbuilt effect — wire it as a CI gate.
- `--migrate` explodes a legacy JSON into folders; `node plugin/server.mjs --add
  <path-or-git-url>` installs someone else's folder.
- **Restart the server after editing any meta or `server.mjs`** — both are read
  at process start.

Adding an effect means four hand-kept maps learn its name in the same pass: the
rig's lists (`EFFECTS`, plus `DOM_EFFECTS` for a DOM component), `scene_audit`'s
`create…(` regex, `DEMO_IDS` (docs demos) and the studio's `addEffect` branch. A
scene module implements `update`, `setSize` and `setEnabled` — the studio toggles
chips through the last one. A DOM component (loader, headline) ships a fixture in
`plugin/dom-legs/<id>/` that is both its docs demo and its rig leg, because a
scaffolded WebGL page cannot prove a 2D canvas or a font-weight change.

## Verify (all four legs, every time)

```bash
node plugin/test-effects.mjs            # 19/19: 16 scene legs + 3 DOM legs
PW_MODULE=file:///<playwright>/index.js node plugin/golden.mjs  # 16/16 deterministic frames
                                        # baselines: _probe/goldens/ (author-side)
node plugin/registry-build.mjs --check  # "registry in sync (22 effects, 22 built) · templates all wired"
hermes mcp test design-effects          # Connected, 11 tools
PW_MODULE=file:///<playwright/index.js> node plugin/studio-sweep.mjs
                                        # boot, every chip, every template,
                                        # inspector labels, cards hover, preview
```

The rig is not decoration: a σ-only check passed a pure-white bloom frame for a
whole session, which is why the mean and clipped-fraction legs exist.

## Licence and art boundary

- **The code** (`plugin/`, `../kit/`) is the author's work, **MIT-licensed**
  (`LICENSE` in each package). `private: true` keeps npm publish off until the
  owner publishes; nothing has been pushed anywhere.
- **The technique is original.** Every module is written for this project; no third-party shader source, mesh or texture ships.
- **Third-party art is excluded by rule.** The vendor relief wall used during early exploration (`../assets/reliefs.glb`) is local material and is excluded from every package and
  every deploy artifact.
- **Assets that do ship are generated or the user's:** `card-a/b/c.png` (FLUX),
  `plaster.jpg`, `mask-noise.png`, `packs/demo` (packer output),
  `models/gem.glb` (generated with `GLTFExporter`, a torus knot) and
  `models/footer.glb` (generated the same way: a tagged plinth, arch and stones).
- `deploy_build` output carries only the page, its bundle and the pack it
  references — no studio, no source, no third-party files.

Counts to quote honestly: 22 primitives, 22 built, no recipes, 10 templates,
8 block types, 9 looks, 11 MCP tools, and the studio's page shapes. Of the 22 built,
20 are studio modules (17 scene + 3 DOM) and 19 have a standalone demo —
scroll-dolly is a camera input, proven inside the chaptered template and by its
uniform probe, not by a still. The remaining two are the flowmap core and the
packer tool. There is **no** "52 presets" figure — that came from an observation pass, not from data you can load.
