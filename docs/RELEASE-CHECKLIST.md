# Release checklist

Everything below is a command you can re-run. The numbers are from the current
tree; re-run the command before quoting them.

## 1. Catalogue and registry

| check | command | pass looks like |
|---|---|---|
| grade chain | `node plugin/test-grade.mjs` | `94/94 legs pass` |
| registry matches the folders | `node plugin/registry-build.mjs --check` | `registry in sync (28 effects, 28 built)` |
| every built module draws | `node plugin/test-effects.mjs` | `24/24 pass` |
| every visual frame matches its baseline | `PW_MODULE=<playwright> node plugin/golden.mjs` | `19/19 golden — all match` |
| the opt-in viewer bar builds, mounts and pauses | `node plugin/test-hud.mjs` | `12/12 HUD legs pass` |
| templates point at built effects only | included in `--check` | no template warnings |

Baselines live in `_probe/goldens/` (gitignored, machine-local). They were re-cut on 2026-12-03 because the Nov-29 set predated the weather pack and the naturalness passes; run `--update --only=<ids>` after a deliberate effect change, never without saying which modules moved.

## 2. Studio and pages

| check | command | pass looks like |
|---|---|---|
| studio boots, chips mount, looks apply | `node plugin/studio-sweep.mjs` | `40/40 pass` |
| cross-engine boot (Firefox + WebKit) | `node _probe/studio-engines.mjs` | `STUDIO ENGINES: PASS` |
| axe, desktop and phone | `node _probe/axe-studio-only.mjs`, `node _probe/axe-surfaces.mjs`, `node _probe/axe-film.mjs` | `[]` at both widths |
| surfaces render and keep their palette | `node _probe/surfaces5-local.mjs` | zero errors, expected layer lists |
| film page (video, type, footer reveal, reduced motion, phone) | `node _probe/film-page.mjs` | `FILM PAGE: PASS` |

## 3. MCP server (Hermes integration)

| check | command | pass looks like |
|---|---|---|
| the server a clean client sees | `hermes mcp test design-effects` | 15 tools, protocol 2026-07-28 |
| raw stdio conformance | `node _probe/mcp-conformance.mjs` | `"pass": true` |
| tools, resources, prompts | `docs/MCP.md` | every advertised name answers |
| bad input is an error, not a fake success | `docs/MCP.md` failure table | JSON-RPC `-32602` / `isError: true` |
| paths stay inside the project | `deploy_build {"out":"../x"}` | refused, nothing written outside |

One known client-side quirk: a long-lived Hermes session may advertise only 8 of
the expected tools while the server serves all 15. Judge the server with
`hermes mcp test`; if a tool is missing in-session, call it through a fresh
server with `node _probe/design-call.mjs <tool> '<json>'`.

## 4. Deploy

| check | command | pass looks like |
|---|---|---|
| staged studio copy is self-contained | `python _probe/stage-studio-site.py && node _probe/staged-studio.mjs` | `STAGED STUDIO: PASS` |
| live files equal the build | `python _probe/verify-live-studio.py`, `python _probe/verify-deploy-j.py` | all files byte-identical |
| live pages render | `node _probe/live-studio.mjs`, `node _probe/live-deploy-j.mjs` | zero errors, nav `aria-current` correct, every nav target 200 |
| one command for the whole matrix | `node _probe/verify-all.mjs` | `15 pass · 0 fail · 0 skip` |

## 5. Package hygiene

| check | command | pass looks like |
|---|---|---|
| kit tarball contents | `cd kit && npm pack --dry-run --json` | 55 files, no vendor art, no studio |
| plugin tarball contents | `cd plugin && npm pack --dry-run --json` | 45 files, no kit assets |
| no secrets or private paths in the repo | `git grep -nIiE "sk-|ghp_|BEGIN .*PRIVATE KEY"` | no hits |
| no third-party study art | `git ls-files | grep -E "reliefs|^assets/"` | no hits |
| markdown links resolve | link check in `docs/` | no broken relative links |

## 6. Performance and degradation

- Real GPU (RTX 4050, headed Edge): project page 8 calls / 96,814 tris and the
  tide page 13 calls / 98,070 tris both sit at the 100 Hz vsync cap (10.00 ms
  median). Source: `_probe/gpu-timing-2026-11-29.json`.
- Hidden tab: the rAF loop pauses and discards the gap on return
  (`engine.running`, `engine.time`).
- No WebGL: `#nogfx` notice; context loss: `webglcontextlost` handled and the
  notice stays until reload.
- Reduced motion: every module has a defined still state; video shows its poster
  full-frame with no bend, the footer scene renders once and lets scroll fade it.
- Phones: high-cost layers are gated off; the pages are tested at 390×844 with
  no horizontal overflow and ≥24 px nav targets.

## 7. Documentation

- `README.md` — what it is, quick start, screenshots, architecture, MCP setup.
- `docs/INSTALL.md`, `docs/STUDIO.md`, `docs/MCP.md`, `docs/DEPLOY.md`,
  `docs/TROUBLESHOOTING.md`, `docs/FAQ.md` — setup, use, integration, shipping,
  failure modes.
- `docs/img/` — screenshots used by the README and docs.
