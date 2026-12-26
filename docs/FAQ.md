# FAQ

## What is it, in one paragraph?

A WebGL effects kit, a browser studio and a local MCP server. The kit is 22 effect primitives on one three-pass renderer. The studio mounts, tunes and builds a stack into a runnable page. The MCP server gives an agent the same catalogue, scaffolds, audits, preview and build steps, so a brief can become a folder you upload.

## What is it not?

- Not a site builder with a CMS, a database or user accounts.
- Not a component library for React, Vue or any framework. The kit is plain ES modules around three.js; a built page is one HTML file, one bundle and its assets.
- Not a hosted service. Everything runs on your machine; publishing is a separate step you do.
- Not a page editor for existing HTML. It composes its own scenes and generates pages from them.

## Do I need Hermes to use it?

No. The kit and the studio work on their own with `npm install` and a static server. The MCP server is for agents: it exposes the same operations as tools. You can also call it from a terminal without any MCP client, through `_probe/design-call.mjs`.

## Is the art mine to use?

The code in `kit/` and `plugin/` is MIT. The art that ships with the kit was generated for it: card images and foliage from FLUX generations, the packed art demo from the packer, both GLB models from `GLTFExporter`, and the video loop generated in-house. That art carries the same MIT terms.

One exception has its own licence: the MSDF font atlas is generated from DM Serif Display, which is under the SIL Open Font License 1.1. The licence text ships at `kit/assets/fonts/OFL.txt`; keep it with the atlas.

Art you add is yours. The studio's image drop and the `pack_art` tool only transform what you give them.

## Can I publish a page built with it?

Yes. A page produced by `deploy_build` or by the studio's **Build project** is yours to publish, including commercially.

The MIT licence asks one thing: when you redistribute the code, keep its copyright and permission notice. Both packages carry a `LICENSE` file; ship it alongside the source if you pass the code on. A built page is a compiled artifact, so the practical rule is: publish the page freely, and keep the licence with any source you redistribute.

Check the copy before you publish. The hero lede is generated to describe the stack that shipped, but the studio's page-title and nav fields are yours to fill, and a placeholder contact address is still a placeholder.

## Why do some effects say "recipe"? There are none now.

Every catalogue entry has a `status` of `built` or `recipe`. A recipe is a documented technique without a module: the catalogue can name the idea, its parameters and its degraded path before the code exists, and nothing will scaffold a hollow stub in the meantime.

All 28 entries are `built`, so the recipe count is zero. The studio still draws a Recipes heading, empty, so the catalogue never looks more complete than it is. If a recipe is added later, clicking it in the palette explains the technique; `effect_scaffold` returns the technique rather than a project, and `deploy_build` skips it with a `skipped recipes` line.

## How much of this is three.js?

three.js r187 (MIT) is the renderer: WebGL context, cameras, render targets, texture and GLTF loading, raycasting. The 28 built modules, their shaders, the flow field, the fluid solver, the six-level bake, the page generator, the studio and the MCP server are written for this studio. No third-party shader, mesh, texture or video ships in either package or in a built page.

## Which browsers?

Any browser with WebGL 2: current Chrome, Edge and Firefox, and Safari 15 or newer. Built pages check for a context and show a written notice instead of an empty canvas when one cannot be created; the studio has no such notice and stops at boot, with the panels still on screen.

Touch devices run the pages, but a touch screen has no hover, so pointer-driven effects fall back to their idle behaviour. High-cost layers are gated off phones by the builder.

## What happens on a phone?

`deploy_build` wraps high-cost layers (`fluid-ink`, `fish-ink`) in a mobile check, so a phone gets the rest of the stack without them. The water layer renders its reflection at half resolution and falls back to a flipped frame on coarse pointers. Text stays as real DOM on top of the canvas, so it stays selectable and reachable by a screen reader.

The studio is a desktop tool: below 720px its panels become drawers, and preview mode is the honest way to judge a frame at that width.

## Does it work offline?

Yes, after `npm install`. There are no CDN links, no remote fonts and no analytics. The kit's assets, the font atlas and the video loop are local files. Every request goes to your own machine: the static server, and the API on `127.0.0.1:8898` when it is running.

## Can I add my own effect?

Yes. The folders are the source of truth: an entry is `plugin/effects/<id>/meta.json`, optionally with a `module.js` that the scaffolder copies into a project. Then:

```bash
node plugin/registry-build.mjs          # regenerate effects.json and templates.json
node plugin/registry-build.mjs --check  # exit 1 if anything is stale or unwired
```

A scene module implements `update`, `setSize` and `setEnabled`; the studio toggles chips through the last one. Expect to touch the places that hold effect ids by hand as well: the studio's add-effect branch, the audit's detector and the docs demo list. `--check` is the gate that catches a template naming an effect that does not exist.

## Why is the page text outside the canvas?

Because text drawn into WebGL cannot be selected, linked or read by assistive technology. Generated pages put the headline, nav, lede and footer in real DOM above the canvas, and set the wrapper to ignore the pointer so the wall still feels the cursor everywhere except on links. The canvas keeps the image; the document keeps the words.

## What does a build produce?

A folder, not a deployment. `index.html`, `dist/scene.js` (bundled, with a content hash in its query), the `assets/` the stack needs, plus the source and build files you can use to rebuild it. Uploading is a separate step; see [DEPLOY.md](DEPLOY.md).
