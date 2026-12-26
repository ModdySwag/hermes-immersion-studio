# The studio

> **Studio 1.3 — Full Studio.** The top bar now has five workspaces: **Compose** (everything described below), **Discover** (Inspiration Atlas), **Shader Lab**, **Fluid Lab** and **Review & ship**. **Ctrl/⌘+K** opens the command palette; **Esc** leaves a workspace. Review preflights the live scene and shows Agent Bridge with the running MCP registry. Compose now also accepts a Meta description and Canonical URL. Both labs are standalone experiments and do not enter scene builds; they honour `prefers-reduced-motion` by opening still until Play/Resume. Full details: [FULL-STUDIO-1.3.md](FULL-STUDIO-1.3.md).

`/studio/` is the visual half of the toolkit: one canvas, a palette on the left, an inspector on the right, and a top bar that writes the result to disk.

Open it at <http://127.0.0.1:8899/studio/> with the static server running from the project root. Start `node plugin/server.mjs --http 8898` as well if you want to build, pack art, save a look or download a `.zip`.

## Layout

| area | holds |
|---|---|
| top bar | product name, frame interval (average of the last 15 frames), build folder name, page title, **Preview**, **Help**, **Build project**, **Open**, **Download .zip** |
| left panel | scene actions, templates, the effect palette with a filter box, recipes, the art drop, and the page-shape fields |
| canvas | the live stack, full window |
| right panel | parameters for the selected effect |

## Looks

A look is a named stack, its parameters and a palette over four CSS tokens (`--fx-ink`, `--fx-accent`, `--fx-cool`, `--fx-surface`). One click mounts the stack and applies the palette. Applying a look resets all four tokens first, so ink from the previous look cannot leak into the next one.

| look | stack |
|---|---|
| `carved-stone` Carved stone | relief-wall, bloom-split |
| `wet-ink` Wet ink | relief-wall, fluid-ink, bloom-split |
| `ember` Ember | relief-wall, fluid-ink, bloom-split |
| `night-dust` Night dust | relief-wall, fireflies, bloom-split |
| `paper-cut` Paper cut | relief-wall, media-dissolve |
| `gallery-scroll` Gallery scroll | scroll-dolly, relief-wall, media-dissolve, bloom-split |
| `tide-garden` Tide garden | relief-wall, matcap-rocks, glb-card, water-ripples |
| `settling-dust` Settling dust | relief-wall, dust-motes, bloom-split |
| `garden-wall` Garden wall | relief-wall, foliage-wind, bloom-split |
| `rain-alley` Rain alley | relief-wall, night-rain, wet-ground, ambience, bloom-split |
| `typhoon-alley` Typhoon alley | the same stack at its worst: dense rain, deep puddles, louder neon |
| `3am-mist` 3AM mist | relief-wall, night-rain, bloom-split — almost no rain, heavy mist, restless neon |

Ember and Wet ink share a stack and differ in palette and parameters; Tide garden and Gallery scroll show that a look can bring a camera and a 3D layer. The three atmosphere looks are the Shinya Ramen fold-in: rain, puddles, ambience and neon flicker, driven by the same params the inspector exposes.

## Chips

The palette lists 26 chips: 23 scene modules, `bloom-split`, and three DOM components (`loader-bar`, `chapter-numbers`, `title-thickness`). Two of the 28 catalogue entries are deliberately not chips: `flowmap` is the pointer field every scene always runs, and `packer` is an offline tool.

- Click a chip to add it, click again to remove it. Removing a layer releases its DOM nodes and listeners.
- **Loader preview plays once.** The Shader loader shows one 0→100% pass (2.6 s), holds briefly, fades and releases its DOM. It does not loop. A built page with the loader active is driven by real asset progress and fades out when loading completes; the looping showcase is only an explicit `loader: "demo"` option for docs/scaffolds.
- The filter box matches an effect's name and its tags.
- The Recipes section sits under Effects. There are no recipes at present; the section stays visible so the catalogue never looks more complete than it is. A recipe, if one is added, is never a chip: clicking it explains the technique and what it would need.

## Inspector

The right panel is generated from the selected effect's parameter schema: one slider per numeric parameter, with its range and live value.

- A label ending `· rebuild` means the parameter is read when the layer is constructed. The slider is disabled and a small **rebuild** button re-adds the layer with the new value.
- A label ending `· hover` means the parameter only reads while the pointer is over the media cards. Move the pointer over the canvas to judge it.
- A colour parameter is a swatch, not a slider; its value is written into the scene and the built page.
- Foliage cards can be dragged in the frame. The per-card offsets are saved in the scene as the layer's `layout` parameter, so a build or a reload keeps them. The layer also anchors to the open panels while editing and returns to the true frame edges in **Preview**; a built page always uses the true edges.
- Selecting another chip swaps the panel. Nothing is global: `strength` exists on both the wall and the ink, and each keeps its own value.

## Save, load, share

The scene is the stack, every numeric parameter, the palette, the page title and the page-shape fields.

| action | result |
|---|---|
| autosave | every change is written to `localStorage` under `immersive-studio-scene-v1`; a reload restores it |
| **Save** | downloads the scene as JSON |
| **Load** | reads a saved JSON file |
| **Copy link** | puts a URL with `#scene=…` on the clipboard; opening it restores the composition on any machine |
| **Copy MCP** | puts a complete `deploy_build` call on the clipboard: output folder, title, effects, namespaced `params`, `tokens`, and any nav, contact, routes or chapters you filled in |
| **Save look** | writes the current stack, parameters and palette into `plugin/registry/presets.json` as a named look (needs the API) |

A link in the URL wins over the autosave, because it is the explicit intent. If the clipboard is blocked, **Copy MCP** prints the JSON to the console instead.

## Build

**Build project** takes the folder name and page title from the bar and writes to `studio-builds/<name>/`:

```text
studio-builds/my-scene/
  index.html
  src/scene.js        source, for the next edit
  dist/scene.js       the bundle the page loads
  build.mjs
  package.json
  assets/…
  kit/…               source copies used by the build
```

It runs the same `writeProject()` the MCP server uses, then bundles with esbuild, so a scene built by hand and one built by an agent are the same on disk. The folder also carries a project `README.md` and a small `_diag.html` diagnostic page. **Open** navigates to the built page; **Download .zip** fetches the same folder as an archive. Both need a build first.

Art dropped on the Art slot is packed and copied into the built page's assets; a dropped `.glb` becomes the `glb-card` model.

## Page shape

Four fields and one opt-in switch turn a canvas into a page. They are passed to the builder and ignored, with a toast, when the stack cannot use them.

| field | one line per entry | needs |
|---|---|---|
| Contact | `mailto:you@example.com` | nothing; it is the footer link |
| Nav | `Label \| /href` or `Label \| /href \| current` | nothing; `current` becomes `aria-current` |
| Routes | `id \| Title \| Lede` or `id \| Title \| Lede \| Eyebrow` | `page-transition` |
| Chapters | same shape as Routes | `chapter-numbers` |
| Scene HUD | checkbox: pause + stack names | nothing; off by default |

Routes and chapters together produce the showcase shape: a route-swapped hero above chaptered sections. Blank fields fall back to the generator's demo copy.

**Scene HUD** adds a small `FX` pill to the built page: it pauses and resumes the motion and names the stack that shipped. It is deliberately not the inspector — no sliders and no second sound control (the `ambience` chip keeps its own Sound pill). A build without the switch is byte-identical to before; the studio's own chrome is unaffected.

## Preview mode

**Preview** (or `P`) hides both panels and slides the bar away, so the canvas is judged at the deployed aspect with no re-layout. A small **Exit preview · Esc** button sits bottom right. `Esc` leaves preview.

## Keys

| key | action |
|---|---|
| `P` | toggle preview |
| `Esc` | leave preview, or close the help panel |
| `?` (or `Shift`+`/`) | open or close help |

Keys are ignored while the caret is in an input or textarea, so typing a page title does not toggle preview.

## Narrow screens

The studio is a desktop tool. Below 720px the two panels are replaced by full-width drawers reached from **Looks** and **Parameters** buttons at the bottom of the screen, so the canvas stays visible. Preview mode works at any width.

## What needs the local API

| feature | without `--http 8898` |
|---|---|
| looks, chips, sliders, preview, save/load a scene file, copy link, copy MCP | work |
| Build project, Open, Download .zip | disabled; the button reads `Build (needs local API)` |
| art drop (six-level bake) | fails; needs the API and a Python with numpy and Pillow |
| model drop (`.glb`) | fails; needs the API |
| Save look | disabled |

On a deployed copy of the studio the page detects that it is not on localhost, skips the API entirely and runs static, with the same disabled buttons.

## Related

- [INSTALL.md](INSTALL.md) for the two servers and their ports.
- [MCP.md](MCP.md) for the same operations as agent tools.
- [DEPLOY.md](DEPLOY.md) for what to do with a built folder.
