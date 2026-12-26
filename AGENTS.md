# Agent guide — design-effects MCP server

> **Studio 1.3:** the studio top bar has Compose, Discover (source-linked Inspiration Atlas), Shader Lab, Fluid Lab and Review & ship. Ctrl/⌘+K is the command palette. The MCP server has **15 tools** (original 11 + read-only `studio_overview`, `inspirations_list`, `shader_list`, `fluid_presets`) and new resources `://inspirations`, `://shaders`, `://fluid-presets`. Review’s Agent Bridge reads `GET /mcp-info` on the HTTP API. Read [docs/FULL-STUDIO-1.3.md](docs/FULL-STUDIO-1.3.md) before extending it. Labs are standalone and do not enter deploy_build.

## Install the studio (Linux, macOS, Windows)

Node 20 or newer, no native modules. From a clone of this repo:

```bash
node --version                     # must be v20 or newer
npm install                        # three + esbuild (the studio's import map)
npm install --prefix kit           # the library build
npm install --prefix plugin        # the MCP server's bundler
python3 -m http.server 8899 &      # static server (Windows: python -m http.server 8899)
node plugin/server.mjs --http 8898 # optional API: Build / Open / zip / art need it
curl -fsS http://127.0.0.1:8898/health   # expect: ok
```

Open <http://127.0.0.1:8899/studio/> — the canvas renders a bas-relief scene, the left panel
lists 12 looks and 28 effects. The grade chain is separate: `kit/src/grade/` (op = `spec` + `frag`, declared in `ops/index.js`, one rig leg per op in `plugin/test-grade.mjs`), `studio/grade-ui.js`, `plugin/registry/grade-looks.json`; read `docs/GRADE.md` before touching it. Serve the **project root**, not `studio/`: the page loads
`/kit/assets/…`, `../plugin/registry/*.json` and `../node_modules/three/…` by relative path.

The kit and the MCP server are also on npm (`immersive-kit`, `design-effects-mcp`) and need no
checkout. Linux notes: no native addons; imports are case-exact (verified); headless browsers
need a GL stack (Chromium with `--use-angle=swiftshader`).


This repository ships an MCP server (`plugin/server.mjs`, package `design-effects-mcp`) that
gives an agent the effect catalogue, scaffolds, measured audits and deploy builds.

## Run it

Local checkout:

```json
{
  "mcpServers": {
    "design-effects": {
      "command": "node",
      "args": ["/absolute/path/to/plugin/server.mjs"]
    }
  }
}
```

From npm, with no checkout:

```json
{
  "mcpServers": {
    "design-effects": {
      "command": "npx",
      "args": ["-y", "-p", "design-effects-mcp", "design-effects"]
    }
  }
}
```

Hermes: add the same command under `mcp.servers` in the profile config, then run
`hermes mcp test design-effects` — it should report 15 tools.

## Tools

| tool | use |
|---|---|
| `effects_list` | catalogue, filter by tag or status |
| `effect_describe` | params, defaults, cost, degrade path, asset slots |
| `templates_list` | page and hero templates |
| `effect_scaffold` | a runnable project mounting one effect |
| `compose_scene` | one scene module for a stack |
| `template_apply` | scaffold a page template |
| `pack_art` | six-level bake on an image |
| `scene_audit` | static checks plus measured draw calls |
| `preview` | serve a built project |
| `docs_build` | regenerate the docs site |
| `deploy_build` | a deploy-ready page + README |

Resources: `design-effects://guide`, `://catalogue`, `://looks`, `://effect/<id>`.
Prompts: `page-from-brief`, `pick-stack`.

## Workflow

1. `effects_list` (or read `design-effects://catalogue`) to choose primitives.
2. `effect_describe` before promising parameters.
3. Art: `pack_art` on the user's image; otherwise use the generated kit assets.
4. `effect_scaffold` or `compose_scene`; build with `npm i && node build.mjs`; serve and look.
5. `scene_audit` at `tier: mobile` and `desktop`; judge frames by pixels, not by a green score.
6. `deploy_build` for the ship shape; report the artifact and stop — publishing is the owner's call.

## Rules

- Do not fake an effect: a non-`built` entry returns its technique, never a stub.
- `deploy_build` writes only inside the project root; paths outside are refused.
- Tool failures return `isError: true` with a text reason; unknown tool names are JSON-RPC
  `-32602`.
- A long-lived client may cache an older tool list (8 of 11). Judge the server with
  `hermes mcp test`, or call it through a fresh process.
- The finish (paper/graphite) is viewer chrome, not content: it lives in `localStorage`
  `moddys-theme` and must never be written into a scene, a template or a built page. Built
  pages keep their own look palette.

## Copy-paste brief for a user

> Use the design-effects MCP server. Pick the smallest stack that matches the brief, describe
> it with `effect_describe`, build a page with `deploy_build`, audit it on desktop and mobile,
> and show me the local URL. Do not deploy anywhere; give me the build folder and the list of
> files to upload.
