# SURFACES PORT — plan of record (2026-11-30)

Status: **spec only, nothing applied.** The studio shell is live; the surfaces are still the old
pages. This document is the pass that makes the whole Immersion area one design, and the reasons the
obvious shortcut is wrong.

---

## 1. What the surfaces actually are today

- `/surfaces/` **is the Default demo**, not a gallery. `surface-default.json` deploys to the host
  root `surfaces/`; the other four deploy to `surfaces/{ember,paper-cut,tide,film}/`.
- Each page is a `deploy_build` output: `_probe/build-surfaces.mjs` reads `_probe/surface-*.json`
  and calls `_probe/design-call.mjs deploy_build <args>`, producing
  `deploy/<page>/index.html` + `dist/scene.js` + `assets/`.
- `_probe/deploy-surface.py <local> <remote>` uploads `index.html`, `dist/scene.js`, `assets/**`.
- The five navs already link `/studio/` and each other; the footer links "Open the studio" (session K).
- Consequence: **there is no index page to restyle.** A gallery at `/surfaces/` means moving the
  Default demo to `/surfaces/default/` and updating every nav — a routing change, not a CSS pass.

## 2. Decisions for users

1. `/surfaces/` becomes the **gallery**: a numbered contact sheet of the five demos on the chassis,
   with stack captions and one primary action ("Open the studio").
2. The Default demo moves to `/surfaces/default/`. The other four keep their routes.
3. The five demo pages get the **chassis** (mast, plate, stack caption, status/footer, finish chip)
   while their **scene content keeps its own look palette**. The chrome flips; the art does not.
4. Built user projects stay bare. The chassis is an **opt-in** in `deploy_build`, never the default —
   a user's page is their design, not ours.
5. One finish key (`moddys-theme`, black→graphite alias, graphite default) on the gallery and the
   five pages, so a visitor's paper/graphite choice follows them.
6. Nav order for users: Gallery · Default · Ember · Paper cut · Tide · Film · Studio.

## 3. Implementation

### 3.1 `deploy_build` gains `chrome: 'surfaces'` (plugin/server.mjs)

- New optional arg, ignored unless set. When set, the page template wraps the scene in the chassis:
  - head: pre-paint finish script, `<link rel="stylesheet" href="/kit/src/ui/finish.css">`,
    `<link rel="stylesheet" href="/kit/src/ui/surfaces.css">` (new, chassis-only).
  - mast: MODDYS mark · `SURFACES / <PAGE>` crumb · finish chip · "Open the studio" · "Build your own".
  - plate: `PLATE 0N` · title · stack line (effects · look · cost), same plate as the studio.
  - footer/status: `BUILT WITH THE IMMERSION STUDIO` · look name · finish · link to `/studio/`.
- The chassis must not inherit page tokens: its CSS is scoped to `body.chrome-surfaces`, and the
  scene keeps `--fx-*`.
- No behavior change for builds without `chrome`.

### 3.2 Gallery index (hand-authored, not `deploy_build`)

- New source `surfaces-index/index.html` (tracked) → `deploy/surfaces-index/` → host `surfaces/`.
- Chassis mast + five numbered plates (16:9 look thumbs already shipped in
  `/plugin/registry/thumbs/look-*.webp`), each with name, route, stack caption (`N FX`), and a
  one-line description from the surface JSONs.
- One primary action: "Open the studio" → `/studio/`. Secondary: the five plates.
- Finish chip in the mast; graphite default; no canvas, so the page is pure chrome.
- Accessible: plates are links with visible names, `aria-current` on none, keyboard order by number.

### 3.3 Move Default

- Build Default to `deploy/default-page` (change `surface-default.json` `out`), deploy to
  `/surfaces/default/`.
- Update every `surface-*.json` nav: Default href `/surfaces/default/`, add `Gallery` at
  `/surfaces/` first.
- Studio rail: the surface strip becomes Gallery → `/surfaces/`, Default → `/surfaces/default/`;
  the "Surfaces ↗" pkg link still opens the gallery.
- Sitemap: add `/surfaces/default/`, keep `/surfaces/`; no redirect needed (the root keeps a 200).

### 3.4 Build + deploy order

1. `node _probe/build-surfaces.mjs` (all five, with the new nav + chrome).
2. Build `deploy/surfaces-index/` (static copy).
3. Gate locally: axe on six pages, nav hrefs, finish switch, 390/1440, no page errors.
4. Upload order: `/surfaces/default/` first, then the four demos, then the gallery index last.
   A visitor mid-deploy never sees a nav link to a missing route.
5. Verify each live index over pinned HTTP/1.1: sha vs local, `/studio/` link present, finish boot.

### 3.5 Gates

- axe clean on: gallery, default, ember, paper-cut, tide, film.
- Every nav has exactly 7 links (Gallery, five demos, Studio); `aria-current` on the current page.
- `data-finish=graphite` at load; paper switch updates meta and all chrome; scene canvas colours
  unchanged between finishes (pixel hash on a still frame).
- 390: mast fits, plates stack, no horizontal overflow.
- Live sha per page; one protocol (HTTP/1.1) pinned; retry on mismatch (the studio once returned a
  stale body over h2).
- `/surfaces/` returns the gallery, `/surfaces/default/` the demo, all old links 200.

## 4. Risks and mitigations

- **Route change**: anything linking `/surfaces/` expecting the demo now gets the gallery. Search the
  studio, README, AGENTS, docs, sitemap, and the five navs before deploy; the studio's Default link is
  the one known consumer and is updated in the same pass.
- **Page-builder change**: `chrome` touches the template every build uses. Keep it opt-in, default
  off, and re-run the studio's own build + topbar audit after the change (a user build must be
  byte-identical to today for the same args).
- **Finish CSS on a static host**: `/kit/src/ui/finish.css` + `/kit/assets/finish/*` are live; add
  `/kit/src/ui/surfaces.css` to the kit deploy and version it by hash in the page build.
- **Scene bundles**: changing the wrapper must not touch `dist/scene.js`. Hash the bundles before and
  after; they must match session K (34ee7788, 4a6ffc35, 8e846563, d590ca37, d9096c88).

## 5. Files

- `plugin/server.mjs` (chrome option + surfaces wrapper)
- `kit/src/ui/surfaces.css` (new), `kit/src/ui/finish.css` (shared tokens)
- `surfaces-index/index.html` (new gallery source)
- `_probe/surface-*.json` (out + nav), `_probe/build-surfaces.mjs`, `_probe/deploy-surface.py`
- `studio/index.html` (surface strip links), `sitemap.xml`

## 6. Order for the next batch

1. `chrome` option + `surfaces.css`; rebuild one page (Default) as the proof; axe + pixel check.
2. Gallery index + move Default; rebuild all five; gate six pages locally.
3. Deploy default → demos → gallery; verify sha + links live; update the studio strip + sitemap.
4. Then the front door: Surfaces unit/card + Black → Graphite rename, same page, one push.
   **DONE 2026-11-30 — live and gated 55/55 local + live; record `docs/FRONT-DOOR-2026-11-30.md`.**
