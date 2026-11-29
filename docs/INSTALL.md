# Install

## What you need

| | requirement | why |
|---|---|---|
| Node | 20 or newer (`node --version`) | both packages declare `engines.node >= 20`; esbuild and the server need it |
| npm | the one that ships with Node | installs three.js and esbuild |
| Python | 3, with `numpy` and `Pillow` | only for the art packer (`pack_art`, and the studio's image drop) |
| browser | a WebGL 2 browser: current Chrome, Edge or Firefox, Safari 15+ | the kit renders with WebGL 2 through three.js |
| Hermes | optional | only if you want the MCP server wired into an agent |

Python packages, when you need the packer:

```bash
python3 -m pip install numpy pillow
```

## Get the files

Use **Code → Download ZIP** on the GitHub page, or your usual Git client, then open a terminal in the project root. Every command below runs from that folder.

## Install

```bash
node --version                    # v20.x or newer
npm install
npm install --prefix kit
npm install --prefix plugin
```

What each one does:

- `npm install` at the root installs `three` 0.180.0 and `esbuild`. The studio's import map resolves `three` from `node_modules/` at the root, so this one is not optional.
- `npm install --prefix kit` installs the same two packages for the library build (`node build.mjs` in `kit/`).
- `npm install --prefix plugin` gives the MCP server its bundler. The server resolves `esbuild` at runtime.

Neither `kit/` nor `plugin/` has runtime dependencies beyond that; there is no database, no service to configure and no build step needed before first use.

## Run the studio

Two terminals, both in the project root.

```bash
# terminal 1 — the local API (build, pack, zip, save look)
node plugin/server.mjs --http 8898
```

```bash
# terminal 2 — the static server
python3 -m http.server 8899   # Windows: python -m http.server 8899
```

Open <http://127.0.0.1:8899/studio/>.

Serve the **project root**, not `studio/`. The page loads `/kit/assets/…`, `../plugin/registry/*.json` and `../node_modules/three/…` by relative path, so a server rooted anywhere else gives a blank canvas and a console full of 404s.

Check the API is up:

```bash
curl http://127.0.0.1:8898/health
# {"ok":true,"root":"C:\\Users\\you\\…"}
```

If the API is not running the studio still works: the catalogue loads from `plugin/registry/effects.json`, every effect previews, and the Build button says `Build (needs local API)` and is disabled.

To bind the static server to localhost only:

```bash
python3 -m http.server 8899   # Windows: python -m http.server 8899 --bind 127.0.0.1
```

## Run the MCP server

With no arguments the server speaks MCP over stdio (newline-delimited JSON-RPC). Running it directly in a terminal looks like nothing happens, because it is waiting for a client on stdin. That is the normal state; `Ctrl+C` stops it.

```bash
node plugin/server.mjs
```

For Hermes, add it to the profile config and restart:

```yaml
# ~/.hermes/profiles/<profile>/config.yaml
# Windows: C:\Users\<you>\AppData\Local\hermes\profiles\<profile>\config.yaml
mcp_servers:
  design-effects:
    command: node
    args: ["C:/path/to/studio/plugin/server.mjs"]
    enabled: true
```

Then verify:

```bash
hermes mcp test design-effects
# Connected, 11 tools
```

`11 tools` is the check that matters. See [MCP.md](MCP.md) if it reports fewer.

## The HTTP mode

`node plugin/server.mjs --http 8898` starts a small REST server for the studio. It is not MCP over HTTP; it is the API the browser page calls.

| route | method | returns |
|---|---|---|
| `/health` | GET | `{ ok, root }` |
| `/registry` | GET | effects, templates and blocks as one JSON object |
| `/packs` | GET | the art packs it can find |
| `/pack` | POST | runs the six-level bake on a data URL |
| `/asset` | POST | stores a dropped `.glb` under the project's assets |
| `/compose` | POST | writes a project and bundles it |
| `/look` | POST | adds or updates a named look in `presets.json` |
| `/zip` | GET | downloads a built folder as a `.zip` |

CORS is limited to `http://127.0.0.1:8899` and `http://127.0.0.1:8898`. Serving the studio on another port or another hostname makes every write fail with a CORS error even though the API is healthy.

## Environment variables

| variable | default | use |
|---|---|---|
| `IMMERSIVE_KIT` | `<root>/kit` | point the server at an installed `immersive-kit` when the two are packaged separately |
| `IMMERSIVE_PACKER` | `<root>/packer/pack.py` | the packer's location, if it is not beside the server |
| `PK_PYTHON` | `python3` | the interpreter that runs the packer. On Windows set `PK_PYTHON=python` if `python3` is not on `PATH` |

Example for a Windows shell that only has `python`:

```bash
PK_PYTHON=python node plugin/server.mjs --http 8898
```

## Check the install

```bash
node plugin/registry-build.mjs --check
# registry in sync (22 effects, 22 built) · templates all wired
```

The command exits 1 if the generated registry is stale or a template names an unknown effect, so it works as a CI gate. Then open the studio, add an effect from the palette, and confirm the canvas changes.

## First-run problems

| symptom | first thing to check |
|---|---|
| canvas is blank, panels are drawn | was the static server started at the project root? did `npm install` run there? |
| Build button is disabled | the local API is not running on 8898 |
| `python3: command not found` when dropping art | set `PK_PYTHON=python` |
| `hermes mcp test` reports fewer than 11 tools | the in-session catalogue quirk; see [MCP.md](MCP.md) |
| port 8898 or 8899 already in use | see [TROUBLESHOOTING.md](TROUBLESHOOTING.md) |

More: [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
