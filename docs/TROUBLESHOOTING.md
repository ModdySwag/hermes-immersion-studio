# Troubleshooting

Start with the browser console and the Network panel. Almost every failure below announces itself there before it shows on the canvas.

## The canvas is blank and the console says WebGL could not start

**Symptom.** Panels and bar are drawn, the canvas stays the page background, and the console shows an error from `new THREE.WebGLRenderer`.

**Cause.** The browser could not create a WebGL 2 context. Hardware acceleration is off, the GPU is blocklisted, or the browser is running in a restricted remote session.

**Fix.** Enable hardware acceleration and check `chrome://gpu` (or `edge://gpu`) for "WebGL2: Hardware accelerated". Update the graphics driver, or try another browser. Note the difference in behaviour: a page built by `deploy_build` detects this and shows a visible notice (`This page draws its scene with WebGL, which your browser could not start…`), while the studio has no such notice and simply stops at boot with the panels still visible.

## The screen freezes and says graphics are paused

**Symptom.** Studio: a toast reads `Graphics paused — reload to restart the 3D preview` and the canvas dims. A built page: the notice changes to `The graphics device was lost…`.

**Cause.** The GPU context was lost. Common after a laptop sleeps, a driver reset, or too many live WebGL contexts across tabs.

**Fix.** Reload the page. The studio and the built pages both listen for `webglcontextrestored` and clear the message if the browser hands the context back, but a reload is the reliable restart. Close other tabs that hold WebGL contexts.

## 404s for kit assets, three.js or the registry

**Symptom.** The console lists `/kit/assets/plaster.jpg`, `/node_modules/three/build/three.module.js` or `../plugin/registry/effects.json` as 404, and nothing renders.

**Cause.** The static server is rooted at `studio/` (or anywhere other than the project root). The page resolves those paths relative to the root.

**Fix.** Serve the project root on 8899 and open `/studio/`:

```bash
python -m http.server 8899
curl -I http://127.0.0.1:8899/kit/assets/plaster.jpg
curl -I http://127.0.0.1:8899/node_modules/three/build/three.module.js
```

Both must answer `200`. If the second one 404s, the root `npm install` never ran.

## Port 8898 or 8899 is already in use

**Symptom.** `Address already in use`: `[Errno 98]` on macOS and Linux, `[WinError 10048]` on Windows, or `EADDRINUSE`.

**Fix on Windows (git-bash).**

```bash
netstat -ano | findstr :8898
taskkill //PID <pid> //F
```

**Fix on macOS or Linux.**

```bash
lsof -nP -iTCP:8898 -sTCP:LISTEN
kill <pid>
```

Keep the studio on 8899 and the API on 8898. The API only allows CORS from `http://127.0.0.1:8899` and `http://127.0.0.1:8898`, and the studio's API address is fixed in `studio/studio.js`, so moving either port turns every write into a CORS error even though the API answers `curl`.

## The Build button is disabled

**Symptom.** The button reads `Build (needs local API)` and cannot be clicked. **Open**, **Download .zip** and **Save look** are disabled too.

**Cause.** The studio put itself in static mode: the page is not on `localhost` or `127.0.0.1`, or the API did not answer within 1.5 seconds.

**Fix.** Start the API and reload:

```bash
node plugin/server.mjs --http 8898
curl http://127.0.0.1:8898/health
```

A refused or hung connection is treated as "no API" on purpose, so the studio never leaves a blank page while it waits. If `curl` works but the button stays disabled, check that the page URL is `127.0.0.1:8899` or `localhost:8899` and not a LAN address.

## A built folder opens to a blank canvas

**Symptom.** `studio-builds/<name>/index.html` loads, the page shell is there, the canvas is empty.

**Causes and fixes.**

- `dist/scene.js` is missing. The page loads a bundle, not the source. Run the build again, or in the folder: `node build.mjs`.
- The folder was opened as a `file://` URL. Serve it: `cd studio-builds/<name> && python -m http.server 8910`.
- An asset the scene needs returned 404. Look at the Network panel; a missing model or video can stop a scene during init, before the first frame.

## Motion is missing, or a demo looks static

**Symptom.** Fireflies are absent, ink does not move, water is still, the page transition snaps.

**Cause.** The operating system's "reduce motion" setting is on. The engine reads `prefers-reduced-motion` once, when it is constructed, and every effect has a declared degraded path.

**What to expect.** Fireflies hidden; dust motes frozen and dimmed; fluid ink a static gradient tint; water still with rings off; page transition snaps between states; video bulge a still poster; GLB card a last-render card; loader a full static bar; chapter numbers jump instead of gliding; headline weight pinned at the midpoint; fast-scroll velocity pinned at zero.

**Fix.** Turn the OS setting off and reload. There is no in-app override, by design: a page that ignores the setting is a page that fails an accessibility check.

## Nothing runs from `file://`

**Symptom.** Opening `studio/index.html` or a built `index.html` by double-clicking gives CORS errors, an empty page, or a module that never executes.

**Cause.** Browsers block `fetch`/XHR for local files, and module scripts and import maps are subject to the same restriction. The studio loads three.js through an import map and JSON through `fetch`; built pages load models, video and JSON the same way.

**Fix.** Use a server, even for a single page:

```bash
cd studio-builds/<name>
python -m http.server 8910
```

## The studio shows old code after an edit

**Symptom.** You changed `studio/studio.js` and the browser still runs the previous version.

**Cause.** The page loads the module with a version query, and the browser caches it.

**Fix.** Bump the number in `studio/index.html`:

```html
<script type="module" src="./studio.js?v=24"></script>
```

Change `24` to `25` (or any new value), then hard-reload with `Ctrl+Shift+R`. The same applies to a deployed copy of the studio: bump, redeploy, hard-reload.

## The art drop fails with a Python error

**Symptom.** Dropping an image on the Art slot returns `packer failed` or `python3: command not found`.

**Cause.** The packer is a Python script and the server calls `python3` by default. On many Windows installs only `python` exists, and `numpy`/`Pillow` may be missing.

**Fix.**

```bash
python3 packer/pack.py --help        # does the interpreter exist?
python3 -m pip install numpy pillow
```

If the interpreter is `python`, tell the server:

```bash
PK_PYTHON=python node plugin/server.mjs --http 8898
```

The MCP `pack_art` tool uses the same variable. The `preview` tool is separate: it spawns `python3 -m http.server` and does not read `PK_PYTHON`, so a Windows machine without `python3` needs a `python3` shim for preview.

## `npm install` fails

**Symptom.** `EBADENGINE`, a network error, or esbuild's postinstall step fails.

**Fixes, in order.**

- Check the Node version: `node --version` must be 20 or newer. Both packages declare `engines.node >= 20`.
- Retry with a clean tree:

```bash
rm -rf node_modules package-lock.json
npm install
```

- Behind a proxy or a registry mirror, set `npm config set proxy …` and `npm config set https-proxy …` first.
- On Windows, antivirus software sometimes quarantines `esbuild.exe` during postinstall. Restore it or add an exclusion, then reinstall.
- Install the three trees separately if one fails: root, `kit/`, `plugin/`.

## `hermes mcp test` reports fewer than 11 tools

The server serves 11. A long-lived session can hold a stale snapshot of 8, in which `preview`, `deploy_build` and `docs_build` answer `not a known tool name`. Restart Hermes or start a new session; until then use `node _probe/design-call.mjs <tool> '<json>'`. Details in [MCP.md](MCP.md).

## `scene_audit` says `Perf: NOT MEASURED`

The static checks still ran. The measured numbers need three things: a built `dist/scene.js` in the target, a local Edge install, and `python3` for a temporary static server. Build the folder first (`node build.mjs`), then audit again.
