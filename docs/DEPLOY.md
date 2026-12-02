# Deploy

A build is a folder. `deploy_build` writes it inside the repo, and uploading it is a separate, deliberate step. Nothing in this toolkit uploads anything.

## Build

```json
{
  "tool": "deploy_build",
  "arguments": {
    "out": "deploy/ember-page",
    "look": "ember",
    "title": "Ember — surfaces",
    "description": "A carved plaster wall, oxidised ink and a wide chromatic split.",
    "canonical": "https://moddys.net/surfaces/ember/",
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

From a terminal, without an MCP client:

```bash
node _probe/design-call.mjs deploy_build @_probe/surface-ember.json
```

Or from the studio: compose the scene, fill the page-shape fields, press **Copy MCP** and paste the call to Hermes. The studio's own **Build project** writes to `studio-builds/<name>/` with the same generator; both are valid inputs for the steps below.

`out` must be a folder inside the project root. The tool refuses a path that escapes it.

## What the build contains

```text
deploy/ember-page/
  index.html            the page: DOM copy, palette tokens, canvas, one script tag
  dist/scene.js          the bundle the page loads
  assets/                only the art this stack needs
    packs/<pack>/        packed_01.webp, packed_02.webp, height.png, albedo.webp, depth.png, normal.png, meta.json
  src/scene.js           source, for the next edit
  build.mjs              rebuild entry
  package.json
  kit/…                  source copies the build imports
  README.md              project notes
  README-DEPLOY.md       hand-off notes for the person deploying
```

The stack decides the assets. A tide page carries the model and the pack; a paper-cut page carries the cards and the noise mask.

## What to upload

| upload | why |
|---|---|
| `index.html` | the page |
| `dist/` (at least `scene.js`) | the bundle the page loads |
| `assets/` | every texture, model, video and art pack the page references |

| do not upload | why |
|---|---|
| `src/` | source; the page never requests it |
| `build.mjs`, `package.json`, `kit/` | build-time only; the bundle already contains three.js and the modules |
| `README.md`, `README-DEPLOY.md` | notes for you, not for the host |

Nothing else is needed. In particular the studio, `site/`, `docs/`, `_probe/` and `plugin/` are not part of a deploy and should not be copied to the web root.

## Cache-busting

`deploy_build` rewrites the script tag before it finishes:

```html
<script src="dist/scene.js?v=34ee7788"></script>
```

The suffix is the first 8 hex characters of the bundle's SHA-256, so every rebuild produces a new URL even though the filename never changes. Leave it alone. If you edit `dist/scene.js` by hand after a build, the hash no longer matches the bytes; rebuild rather than patching the file.

The studio page uses the same idea with a hand-bumped number (`studio.js?v=24` in `studio/index.html`); see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## The five-surface nav

The published set is five pages under one path, plus the studio:

| surface | path |
|---|---|
| Default | `/surfaces/` |
| Ember | `/surfaces/ember/` |
| Paper cut | `/surfaces/paper-cut/` |
| Tide | `/surfaces/tide/` |
| Film | `/surfaces/film/` |
| Studio | `/studio/` (not in the surface nav) |

Every page carries the same five links in the same order, and marks itself:

```json
"nav": [
  { "label": "Default", "href": "/surfaces/" },
  { "label": "Ember", "href": "/surfaces/ember/", "current": true },
  { "label": "Paper cut", "href": "/surfaces/paper-cut/" },
  { "label": "Tide", "href": "/surfaces/tide/" },
  { "label": "Film", "href": "/surfaces/film/" }
]
```

`current: true` becomes `aria-current="page"`. Hrefs are absolute paths, so a page works at any directory depth and the nav never needs rewriting. The nav is set in one place per build: change it in the `deploy_build` arguments, never in the generated HTML.

The five pages are rebuilt together from recorded arguments:

```bash
node _probe/build-surfaces.mjs            # all five, build only
node _probe/build-surfaces.mjs tide film  # a subset
node _probe/build-surfaces.mjs --dry      # print the nav, write nothing
```

The arguments live in `_probe/surface-*.json`, so a rebuild is reproducible and the nav set is extended in one place.

## Upload layout

Each surface is its own folder, because the nav points at folders:

```text
/surfaces/
  index.html
  dist/scene.js
  assets/…
/surfaces/ember/
  index.html
  dist/scene.js
  assets/…
/surfaces/paper-cut/
  …
```

There are no rewrite rules to configure: the route states in a `page-transition` page are swapped in the document, not by the server. The host only has to serve files, with normal MIME types for `.webp`, `.glb` and `.mp4`.

## Verify before and after the upload

**Hashes.** The build script prints a 16-character SHA-256 prefix for `index.html` and for the bundle; the hand-off README records the bundle's byte size. Compare like with like:

```bash
node -e "const{createHash}=require('crypto'),fs=require('fs');for(const f of ['index.html','dist/scene.js'])console.log(createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0,16),f)"
```

Run it in the local folder and again on the uploaded copy; equal prefixes mean the bytes match.

**Every asset the bundle names.** Before uploading, list them and check they exist locally:

```bash
grep -o 'assets/[A-Za-z0-9_./-]*' deploy/ember-page/dist/scene.js | sort -u | grep -v '/$' | while read f; do
  test -f "deploy/ember-page/$f" || echo "MISSING $f"
done
```

After the upload, request the same paths from the live host and expect `200`, not an HTML error page. A page can load its bundle and still fail on one missing model.

**A headless render.** Serve the folder and take a screenshot with a real browser:

```bash
cd deploy/ember-page && python -m http.server 8910
```

```bash
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  --headless=new --enable-unsafe-swiftshader \
  --window-size=1440,900 --virtual-time-budget=9000 \
  --screenshot=render.png http://127.0.0.1:8910/
```

Open `render.png`. A blank canvas and a rendered frame are obvious to the eye; a uniform image is a failure. On macOS or Linux use the equivalent Chrome or Edge binary.

**Measured budget.** For numbers rather than a picture, ask the server:

```bash
node _probe/design-call.mjs scene_audit '{"target":"deploy/ember-page","tier":"desktop"}'
node _probe/design-call.mjs scene_audit '{"target":"deploy/ember-page","tier":"mobile"}'
```

The mobile tier is the one that matters for a phone: it fails a high-cost layer that was not gated.

## After the upload

- Open each surface at its real path, not only the root one. Absolute nav hrefs are the usual place a folder layout goes wrong.
- Check the page with the OS "reduce motion" setting on. Every effect has a degraded path and the page should still read.
- Check one phone-width viewport. High-cost layers are gated, and the DOM text should reflow without touching the canvas.
- Keep the local build folder until the live copy has been compared; it is the only copy with the hashes you recorded.
