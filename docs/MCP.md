# MCP server

> **Studio 1.3 update.** The server now serves **15 tools**: the original 11 below plus `studio_overview`, `inspirations_list`, `shader_list` and `fluid_presets` (all read-only). Three new resources expose the Atlas, shader starters and Fluid Lab presets. `GET /mcp-info` on the optional HTTP API returns the live tool registry used by Review’s Agent Bridge. See [FULL-STUDIO-1.3.md](FULL-STUDIO-1.3.md) for inputs, examples and architecture. After upgrading, restart long-lived MCP clients so they re-read the tool list.

`plugin/server.mjs` is the `design-effects` MCP server: one stdio process that reads newline-delimited JSON-RPC on stdin and writes it on stdout. It runs on `node` alone, with esbuild as its only dependency.

It speaks protocol versions `2026-07-28`, `2025-06-18`, `2025-03-26` and `2024-11-05`, and negotiates one per session.

## Wire it into Hermes

```yaml
# ~/.hermes/profiles/<profile>/config.yaml
# Windows: C:\Users\<you>\AppData\Local\hermes\profiles\<profile>\config.yaml
mcp_servers:
  design-effects:
    command: node
    args: ["C:/path/to/studio/plugin/server.mjs"]
    enabled: true
```

Use an absolute path to `node` if the Hermes process does not inherit your shell's `PATH`. Restart Hermes, then:

```bash
hermes mcp test design-effects
# Connected, 15 tools
```

The server resolves the library from `../kit` and the packer from `../packer/pack.py`. If the two packages are installed separately, set `IMMERSIVE_KIT` and `IMMERSIVE_PACKER` in the server's environment; on Windows set `PK_PYTHON=python` if `python3` is not on `PATH`.

## Tools

| tool | what it does | required args |
|---|---|---|
| `effects_list` | the catalogue, filtered by tag or status | none (`tag`, `status`) |
| `effect_describe` | parameters, defaults, cost, degrade path, asset slots for one effect | `id` |
| `templates_list` | the 10 templates and the 8-block vocabulary | none (`kind`: `hero` or `page`) |
| `effect_scaffold` | writes a runnable project around one built effect | `id`, `target` |
| `compose_scene` | writes one scene module for a stack of effects | `target` (`effects`, `options`) |
| `template_apply` | scaffolds a template with its effects wired | `id`, `target` |
| `pack_art` | six-level bake on an image: two packed textures, a height map, relight maps (albedo/depth/normal), `meta.json` | `image`, `name` (`out`, `relief`, `contrast`, `inset`) |
| `scene_audit` | static checks plus measured draw calls and triangles, on a desktop or mobile budget | `target` (`tier`) |
| `preview` | serves a built project on a free port (8910 to 8921, via `python3`) and opens it | `target` (`stop`, `open`) |
| `deploy_build` | a deploy-ready page: DOM copy over the stack, mobile gate, bundle, hand-off README | `out` (plus `look` or `effects`) |
| `docs_build` | regenerates the catalogue site from the effect folders | none (`out`, `demos`) |
| `studio_overview` | Studio 1.3 capabilities, workspaces, counts and scope | none |
| `inspirations_list` | search the source-linked Inspiration Atlas; pass `id` for full evidence | none (`q`, `category`, `status`, `id`) |
| `shader_list` | Shader Lab starter metadata, or full GLSL for one `id` | none (`id`) |
| `fluid_presets` | Fluid Lab palettes, presets and tuning settings | none |

The first three plus the four new Studio 1.3 catalogs are read-only and carry `readOnlyHint: true`; none of the fifteen is destructive or reaches the network. Paths given to a writing tool must resolve inside the project root, or the call fails with `target must be a folder inside <root>`.

`deploy_build` also takes `title`, `headline`, `lede`, `description`, `canonical`, `loader` (`demo` or `assets`), `tokens`, `params` (flat, namespaced as `"relief-wall.strength": 1.2`), `nav`, `routes`, `chapters`, `hud` (boolean: an opt-in viewer pill that pauses motion and names the stack; no sliders, no sound) and `grade` (`{ enabled, layers }` — the page-wide look chain from [GRADE.md](GRADE.md), capped at 24 layers). Those shapes are in [DEPLOY.md](DEPLOY.md).

Loader builds are one-shot by default: when `loader-bar` is in the stack, `loader: "assets"` follows real asset progress, reaches 100% once and fades out. Pass `loader: "demo"` only for the explicit looping showcase used by docs/scaffolds. Studio Build and Copy MCP use the one-shot assets mode automatically.

## Resources

A client that reads resources gets the catalogue without spending a tool call.

| URI | content |
|---|---|
| `design-effects://guide` | counts, the tool loop, the page shapes and the checks that gate a build |
| `design-effects://catalogue` | every effect, the templates and the block vocabulary |
| `design-effects://looks` | the 9 looks with their stacks, parameters and palettes |
| `design-effects://inspirations` | 55 source-linked patterns with evidence, delivery status and try actions |
| `design-effects://shaders` | five original Shader Lab GLSL ES 3.00 programs and uniform contract |
| `design-effects://fluid-presets` | six Fluid Lab palettes + five presets and scope note |
| `design-effects://effect/<id>` | one effect entry, as JSON |

The effect resources are listed one per catalogue entry, so they grow with the registry.

## Prompts

| prompt | argument | produces |
|---|---|---|
| `page-from-brief` | `brief` (required), `look` (optional) | the instruction to pick a look, build one page, audit it desktop and mobile, render it headless and report numbers without publishing |
| `pick-stack` | `intent` (required) | the instruction to choose 2 to 4 modules for an intent, with costs, degrade paths, what was left out, and the one risk to verify first |

## The session catalogue quirk

The server serves 15 tools, and a clean `hermes mcp test design-effects` reports 15. Some long-lived Hermes sessions can nevertheless hold a stale tool snapshot from an older release (for example 8 or 11 tools): `preview`, `deploy_build` and `docs_build` answer `not a known tool name` even though the server is healthy. It is a client-side cache, not a server cap or a schema error; a restart or a new session re-snapshots it.

Until the session refreshes, call the server directly. The helper spawns a fresh server per call and prints the tool's text:

```bash
node _probe/design-call.mjs effects_list '{}'
node _probe/design-call.mjs deploy_build '{"out":"deploy/example-page","look":"ember","title":"Example page"}'
```

Arguments can come from a file, which avoids shell quoting on Windows:

```bash
node _probe/design-call.mjs deploy_build @_probe/surface-ember.json
```

## Failure behaviour

| case | what the client sees |
|---|---|
| a required argument is missing, or a value fails its enum | a normal result with `isError: true` and text `Invalid arguments for <tool>: <problem>` |
| a tool throws (bad path, missing pack, esbuild failure) | a normal result with `isError: true` and text `Error: <message>` |
| an unknown tool name | JSON-RPC error `-32602`, `Unknown tool: <name>` |
| an unknown method | JSON-RPC error `-32601`, `Method not found: <method>` |

One case is deliberately not an error: `deploy_build` with an unknown `look` or an unknown effect id returns a normal result whose text begins `No look 'x'. Known looks: …` or `Unknown effect(s): …`. Check the text, not only `isError`, when you script against it.

Three behaviours worth knowing before you script against it:

**Recipes are refused, not stubbed.** `effect_scaffold` on an entry whose status is not `built` returns the technique and its parameters with a sentence explaining that scaffolding would ship a stub. Every one of the 28 entries is `built` today, so the path is dormant; it exists so that a future recipe cannot silently produce an empty module. `deploy_build` skips a recipe in a requested stack and says so as `skipped recipes: <ids>`.

**Measurement can fail without failing the tool.** `scene_audit` always runs its static checks. The draw-call and triangle numbers need a built `dist/scene.js`, a local Edge install and `python3`; when one is missing the report says `Perf: NOT MEASURED — <reason>` and the tool still returns its static score. Build the project first, then audit.

**Preview state is on disk.** `preview` records the port and pid in `.preview.json` inside the project and reuses a server only when that server provably serves the same bundle hash. `preview { target, stop: true }` shuts it down from any process.

## After editing the catalogue

`registry/effects.json` and `registry/templates.json` are generated from `plugin/effects/<id>/meta.json`; the folders are the source of truth. Restart the server after changing a `meta.json`, `server.mjs` or `presets.json`, because all three are read at process start. Regenerate and gate with:

```bash
node plugin/registry-build.mjs
node plugin/registry-build.mjs --check
```

## Studio 1.3 call examples

```json
{ "tool": "inspirations_list", "arguments": { "status": "studio" } }
{ "tool": "inspirations_list", "arguments": { "q": "cursor recap" } }
{ "tool": "inspirations_list", "arguments": { "id": "shader-lab-live" } }
{ "tool": "shader_list", "arguments": { "id": "silk-worm" } }
{ "tool": "fluid_presets", "arguments": {} }
{ "tool": "studio_overview", "arguments": {} }
```

Expected counts after upgrade: **15 tools**, **34 resources** (3 base + 28 effects + 3 catalogs), 2 prompts. Agent Bridge reads `GET http://127.0.0.1:8898/mcp-info`; the UI never hard-codes a tool count.
