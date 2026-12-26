#!/usr/bin/env node
/**
 * design-effects MCP server (stdio, NDJSON JSON-RPC).
 *
 * Tools:
 *   effects_list      catalogue, filtered
 *   effect_describe    full spec for one effect
 *   templates_list     page/hero templates derived from the the studied pages
 *   effect_scaffold    write a runnable project that mounts one effect
 *   compose_scene      write the scene module for a chosen stack of effects
 *   template_apply     scaffold a page template
 *   pack_art           run the six-level bake on an image
 *   scene_audit        static budget/a11y/licence checks on a folder
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHECKOUT_ROOT = path.resolve(HERE, '..');
// In a git checkout ROOT is the repo (HERE is <repo>/plugin). When installed from
// npm, HERE is inside node_modules and ROOT must instead be the user's project cwd,
// so out paths and built projects never land inside a package cache.
const INSTALLED_PACKAGE = !fs.existsSync(path.join(CHECKOUT_ROOT, 'kit', 'package.json'));
const ROOT = INSTALLED_PACKAGE ? process.cwd() : CHECKOUT_ROOT;
// Every write a tool performs must stay inside the project tree. The MCP server
// and the studio API both take caller-supplied paths; a `../../` or a quote in a
// path must never escape or reach a shell. resolve + relative is the guard.
function insideRoot(p, label = 'target') {
  const abs = path.resolve(ROOT, String(p == null ? '' : p));
  const rel = path.relative(ROOT, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`${label} must be a folder inside ${ROOT}`);
  }
  return abs;
}

// Bundle through esbuild's API, never through `node -e` with a spliced path.
function bundleScene(dir) {
  const abs = insideRoot(dir, 'project');
  const entry = path.join(abs, 'src', 'scene.js');
  const outfile = path.join(abs, 'dist', 'scene.js');
  esbuild.buildSync({ entryPoints: [entry], bundle: true, format: 'iife', target: 'es2020', outfile, minify: true });
  return outfile;
}
// The kit normally sits beside the plugin (`<root>/kit`). Set IMMERSIVE_KIT to
// point at an installed `immersive-kit` package when the two are packed and
// installed separately, or the scaffolder has no sources to copy.
function resolveKit() {
  if (process.env.IMMERSIVE_KIT) return path.resolve(process.env.IMMERSIVE_KIT);
  const sibling = path.join(CHECKOUT_ROOT, 'kit');
  if (fs.existsSync(path.join(sibling, 'package.json'))) return sibling;
  // npm installs the kit as a dependency rather than a sibling checkout.
  try { return path.dirname(path.dirname(require.resolve('immersive-kit'))); } catch {}
  return sibling;
}
const KIT = resolveKit();
const PACKER = process.env.IMMERSIVE_PACKER ? path.resolve(process.env.IMMERSIVE_PACKER) : path.join(ROOT, 'packer', 'pack.py');
const PY = process.env.PK_PYTHON || 'python3';

const effects = JSON.parse(fs.readFileSync(path.join(HERE, 'registry', 'effects.json'), 'utf8'));
const templates = JSON.parse(fs.readFileSync(path.join(HERE, 'registry', 'templates.json'), 'utf8'));
// Studio 1.3 catalogs. They are read once at process start, like the effect and
// look registries; restart a long-lived server after editing them.
const inspirations = JSON.parse(fs.readFileSync(path.join(HERE, 'registry', 'inspirations.json'), 'utf8'));
const shaders = JSON.parse(fs.readFileSync(path.join(HERE, 'registry', 'shaders.json'), 'utf8'));
const fluidCatalog = JSON.parse(fs.readFileSync(path.join(HERE, 'registry', 'fluid-presets.json'), 'utf8'));
const STUDIO_VERSION = '1.3.0';

// Folder effects are the SOURCE OF TRUTH: plugin/effects/<id>/meta.json holds
// the catalogue entry, its `order` and its `assets` slots. registry/effects.json
// is a generated artefact (plugin/registry-build.mjs) for readers that do not
// start the server. Falls back to the JSON only when no folders exist, so a
// fresh checkout without the folder set still runs.
const EFFECTS_DIR = path.join(HERE, 'effects');
function loadFolderEffects() {
  if (!fs.existsSync(EFFECTS_DIR)) return;
  const folders = [];
  for (const d of fs.readdirSync(EFFECTS_DIR, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const metaPath = path.join(EFFECTS_DIR, d.name, 'meta.json');
    if (!fs.existsSync(metaPath)) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      meta.id = meta.id || d.name;
      meta.folder = `effects/${d.name}`;
      folders.push(meta);
    } catch {}
  }
  if (!folders.length) return;
  folders.sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999) || a.id.localeCompare(b.id));
  effects.effects = folders;
  effects.version = 2;
  effects.source = 'plugin/effects/<id>/meta.json (folders are the source of truth)';
}
loadFolderEffects();

const text = (t) => ({ content: [{ type: 'text', text: t }] });
// A structured result travels beside the text block (2026-07-28 draft). Only a
// plain object is legal for structuredContent — an array has no schema root, so
// list-shaped tools stay text-only.
const json = (o) => {
  const out = text(JSON.stringify(o, null, 2));
  if (o && typeof o === 'object' && !Array.isArray(o)) out.structuredContent = o;
  return out;
};

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

const TOOLS = [
  {
    name: 'effects_list',
    description: 'List the effect catalogue. Filter by tag or status (built | recipe).',
    inputSchema: {
      type: 'object',
      properties: {
        tag: { type: 'string' },
        status: { type: 'string', enum: ['built', 'recipe'] },
      },
    },
  },
  {
    name: 'effect_describe',
    description: 'Full spec for one effect: parameters, defaults, cost, degrade path, verified flag.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'templates_list',
    description: 'Page and hero templates with the studio block vocabulary.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['hero', 'page'] } } },
  },
  {
    name: 'effect_scaffold',
    description: 'Write a runnable project that mounts one effect. Copies the kit, writes scene + page + build files.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        target: { type: 'string', description: 'absolute directory to create' },
        options: { type: 'object', description: 'effect parameter overrides' },
      },
      required: ['id', 'target'],
    },
  },
  {
    name: 'compose_scene',
    description: 'Write the scene module for a stack of effects (relief + cards + particles + post) in one renderer.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        effects: { type: 'array', items: { type: 'string' } },
        options: { type: 'object' },
      },
      required: ['target'],
    },
  },
  {
    name: 'template_apply',
    description: 'Scaffold a page template (hero or page) with its effects already wired.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, target: { type: 'string' } },
      required: ['id', 'target'],
    },
  },
  {
    name: 'pack_art',
    description: 'Run the six-level bake on an image: writes packed_01/02.webp, height.png, albedo.webp, depth.png, normal.png, meta.json.',
    inputSchema: {
      type: 'object',
      properties: {
        image: { type: 'string' },
        name: { type: 'string' },
        out: { type: 'string' },
        relief: { type: 'number' },
        contrast: { type: 'number' },
        inset: { type: 'number' },
      },
      required: ['image', 'name'],
    },
  },
  {
    name: 'scene_audit',
    description: 'Audit a scaffolded page: reduced-motion, DPR cap, asset weight, licence, plus MEASURED draw calls/triangles against a desktop or mobile budget.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        tier: { type: 'string', enum: ['desktop', 'mobile'], description: 'Performance budget to hold the scene to. Default desktop.' },
      },
      required: ['target'],
    },
  },
  {
    name: 'preview',
    description: 'Serve a built project on a free port and open it in the browser. stop:true shuts the server down.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        stop: { type: 'boolean', description: 'Kill the preview server for this project.' },
        open: { type: 'boolean', description: 'Open the browser. Default true; false for headless checks.' },
      },
      required: ['target'],
    },
  },
  {
    name: 'deploy_build',
    description: 'Build a deploy-ready page: hero DOM text over the stack, high-cost layers gated off mobile, bundled folder plus a hand-off README. The plugin ships a folder, nothing more.',
    inputSchema: {
      type: 'object',
      properties: {
        out: { type: 'string', description: 'Output folder, e.g. deploy/project-page.' },
        effects: { type: 'array', items: { type: 'string' }, description: 'Stack. Defaults to the look\'s stack, else relief-wall + fluid-ink + bloom-split.' },
        look: { type: 'string', description: 'Look id from plugin/registry/presets.json (carved-stone, wet-ink, ember, night-dust, paper-cut, gallery-scroll, tide-garden, settling-dust). Supplies stack, params and palette.' },
        loader: { type: 'string', enum: ['demo', 'assets'], description: "loader-bar drive: 'assets' (default) follows the boot's real asset loads, finishes at 100% and fades out once; 'demo' is the explicit looping showcase for docs/scaffolds." },
        title: { type: 'string' },
        headline: { type: 'string', description: 'Display headline drawn on the canvas by msdf-title (page copy stays in title/lede/routes/chapters). Defaults to the effect default line.' },
        nav: {
          type: 'array',
          description: 'Top-nav links: [{ label, href, current? }]. Use it to wire a set of deployed surfaces to each other; aria-current marks the page you are on.',
          items: {
            type: 'object',
            properties: { label: { type: 'string' }, href: { type: 'string' }, current: { type: 'boolean' } },
            required: ['label', 'href'],
          },
        },
        contact: { type: 'string', description: 'Href for the footer "Start a project" link, e.g. mailto:hello@example.com. Default #contact.' },
        routes: {
          type: 'array',
          description: 'In-page route states for a page-transition stack: [{ id, label?, eyebrow?, title, lede }]. Omit and a page-transition build gets a two-route demo.',
          items: {
            type: 'object',
            properties: { id: { type: 'string' }, label: { type: 'string' }, eyebrow: { type: 'string' }, title: { type: 'string' }, lede: { type: 'string' } },
            required: ['id', 'title'],
          },
        },
        chapters: {
          type: 'array',
          description: 'Stacked [data-chapter] sections for a chapter-numbers page: [{ id, label?, eyebrow?, title, lede }]. With routes too, the page becomes a showcase — route-swapped hero above chaptered sections.',
          items: {
            type: 'object',
            properties: { id: { type: 'string' }, label: { type: 'string' }, eyebrow: { type: 'string' }, title: { type: 'string' }, lede: { type: 'string' } },
            required: ['id', 'title'],
          },
        },
        tokens: {
          type: 'object',
          description: 'Palette overrides for :root (--fx-ink, --fx-accent, --fx-cool, --fx-surface). Applied after a look palette; page-level only, never in PARAMS.',
        },
        params: {
          type: 'object',
          description: 'Flat, namespaced scene parameters ("relief-wall.strength": 1.2). Use it to ship a studio composition with its tuning; values must be numbers.',
        },
        lede: { type: 'string', description: 'Hero lede for a page with no route states. A look supplies its blurb; this overrides it.' },
        description: { type: 'string', description: 'Meta description for search results and link previews (also og:description).' },
        canonical: { type: 'string', description: 'Absolute canonical URL for this page, e.g. https://moddys.net/surfaces/. Emitted as canonical + og:url.' },
        chrome: {
          type: 'string',
          enum: ['surfaces'],
          description: "Opt-in studio chassis for the five /surfaces/ demo pages: a slim finish-aware top strip (MODDYS mark, SURFACES / PAGE crumb, finish chip, studio link) and footer bar, offset from the page's own nav and footer. Omit for a user page; builds without it are byte-identical to before.",
        },
        hud: {
          type: 'boolean',
          description: 'Opt-in viewer bar in the built page: pause/resume motion and the stack names. No sliders and no sound (the ambience chip owns its Sound pill). Off by default; a build without it is byte-identical.',
        },
      },
      required: ['out'],
    },
  },
  {
    name: 'docs_build',
    description: 'Generate a static docs site from the registry: one page per effect with params, asset slots and a live demo where the module is built.',
    inputSchema: {
      type: 'object',
      properties: {
        out: { type: 'string', description: 'Output folder. Default <root>/site.' },
        demos: { type: 'boolean', description: 'Scaffold + build a runnable demo per built effect. Default true.' },
      },
    },
  },
  {
    name: 'studio_overview',
    description: 'Read Studio 1.3 capabilities: workspaces, research counts, shipped additions and the matching MCP tools.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'inspirations_list',
    description: 'Search the source-linked Inspiration Atlas from the open WebGL tabs. Filter by category, delivery status or full-text query; pass id for one full entry with evidence links.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Exact pattern id for full detail.' },
        q: { type: 'string', description: 'Words matched against title, summary, evidence labels and tags.' },
        category: { type: 'string', description: 'e.g. Shader & type, Fluid & particles, Motion, Workflow.' },
        status: { type: 'string', enum: ['studio', 'next', 'reference'], description: 'studio = in this build, next = roadmap, reference = reading shelf.' },
      },
    },
  },
  {
    name: 'shader_list',
    description: 'List the original GLSL ES 3.00 shaders in Shader Lab. Pass id to get the full shader source and uniform contract.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Starter shader id; omit for the list.' } } },
  },
  {
    name: 'fluid_presets',
    description: 'List Fluid Lab palettes, tuning presets and settings for the studio\'s interactive advection ink playground.',
    inputSchema: { type: 'object', properties: {} },
  },
];

// Tool annotations (MCP 2025-06-18 + 2026-07-28): a client should be able to
// tell a reader from a writer before it calls anything. Nothing here is
// destructive or reaches the network; the three list/describe tools are the
// only pure readers. `title` is the human name, not the id.
const READ_ONLY = new Set(['effects_list', 'effect_describe', 'templates_list', 'studio_overview', 'inspirations_list', 'shader_list', 'fluid_presets']);
for (const t of TOOLS) {
  t.title = t.name.replace(/_/g, ' ');
  t.annotations = {
    title: t.title,
    readOnlyHint: READ_ONLY.has(t.name),
    destructiveHint: false,
    idempotentHint: READ_ONLY.has(t.name),
    openWorldHint: false,
  };
}
// Structured-output schemas where the handler already returns a plain object.
for (const name of ['effect_describe', 'templates_list', 'studio_overview', 'inspirations_list', 'shader_list', 'fluid_presets']) {
  const t = TOOLS.find((x) => x.name === name);
  if (t) t.outputSchema = { type: 'object', description: 'Same object as the text block (structuredContent).' };
}

function findEffect(id) {
  return effects.effects.find((e) => e.id === id);
}

function sceneSource(list, opts) {
  const BASE = ['relief-wall', 'candle-relight', 'media-dissolve', 'fireflies'];
  const list2 = list.some((id) => BASE.includes(id)) ? list : ['relief-wall', ...list];
  if (list2.length !== list.length) list = list2;
  const want = new Set(list);
  const lines = [];
  lines.push(`// Generated by design-effects · effects: ${list.join(', ')}`);
  lines.push(`import * as THREE from 'three';`);
  lines.push(`import { Engine } from '../kit/core/engine.js';`);
  lines.push(`import { Flowmap, Wanderer } from '../kit/core/flowmap.js';`);
  lines.push(`import { Post } from '../kit/core/post.js';`);
  if (want.has('relief-wall')) lines.push(`import { createRelief } from '../kit/effects/relief.js';`);
  if (want.has('media-dissolve')) lines.push(`import { createCards } from '../kit/effects/cards.js';`);
  if (want.has('fireflies')) lines.push(`import { createFireflies } from '../kit/effects/fireflies.js';`);
  if (want.has('fluid-ink')) lines.push(`import { createFluid } from '../kit/effects/fluid-ink.js';`);
  if (want.has('fish-ink')) lines.push(`import { createFishInk } from '../kit/effects/fish-ink.js';`);
  if (want.has('matcap-rocks')) lines.push(`import { createRockLandscape } from '../kit/effects/rock-landscape.js';`);
  if (want.has('glb-card')) lines.push(`import { createGLBCard } from '../kit/effects/glb-card.js';`);
  if (want.has('footer-scene')) lines.push(`import { createFooterScene } from '../kit/effects/footer-scene.js';`);
  if (want.has('msdf-title')) lines.push(`import { createMSDFTitle } from '../kit/effects/msdf-title.js';`);
  if (want.has('video-bulge')) lines.push(`import { createVideoBulge } from '../kit/effects/video-bulge.js';`);
  if (want.has('water-ripples')) lines.push(`import { createWaterRipples } from '../kit/effects/water-surface.js';`);
  if (want.has('scroll-dolly')) lines.push(`import { createScrollDolly } from '../kit/effects/scroll-dolly.js';`);
  if (want.has('fast-scroll-extrude')) lines.push(`import { createFastScrollExtrude } from '../kit/effects/fast-scroll-extrude.js';`);
  if (want.has('dust-motes')) lines.push(`import { createDustMotes } from '../kit/effects/dust-motes.js';`);
  if (want.has('page-transition')) lines.push(`import { createPageTransition } from '../kit/effects/page-transition.js';`);
  if (want.has('foliage-wind')) lines.push(`import { createFoliage } from '../kit/effects/foliage.js';`);
  if (want.has('night-rain')) lines.push(`import { createNightRain } from '../kit/effects/night-rain.js';`);
  if (want.has('wet-ground')) lines.push(`import { createWetGround } from '../kit/effects/wet-ground.js';`);
  if (want.has('ambience')) lines.push(`import { createAmbience } from '../kit/effects/ambience.js';`);
  if (want.has('candle-glow')) lines.push(`import { createCandleGlow } from '../kit/effects/candle-glow.js';`);
  if (want.has('candle-relight')) lines.push(`import { createCandleRelight } from '../kit/effects/candle-relight.js';`);
  if (want.has('steam-plume')) lines.push(`import { createSteamPlume } from '../kit/effects/steam-plume.js';`);
  if (opts && opts.hud) lines.push(`import { createHud } from '../kit/ui/hud.js';`);
  if (opts && opts.grade) lines.push(`import { createGrade } from '../kit/grade/grade.js';`);
  // DOM components ship with the page, not the scene: no extra WebGL context.
  if (want.has('loader-bar')) lines.push(`import { createLoader } from '../kit/ui/loader.js';`);
  if (want.has('title-thickness')) lines.push(`import { createTitle } from '../kit/ui/title.js';`);
  if (want.has('chapter-numbers')) lines.push(`import { createChapters } from '../kit/ui/chapters.js';`);
  lines.push('');
  // `lede`, `nav`, `contact`, `tokens`, `scroll`, `routes`, `chrome` and
  // `titleSelector` are page-level copy/routing/palette/chassis, not scene
  // parameters — keep them out of PARAMS so the bundle carries no dead
  // navigation arrays, chassis flags or CSS values.
  const sceneOpts = Object.assign({}, opts || {});
  delete sceneOpts.lede;
  delete sceneOpts.nav;
  delete sceneOpts.contact;
  delete sceneOpts.tokens;
  delete sceneOpts.scroll;
  delete sceneOpts.routes;
  delete sceneOpts.chapters;
  delete sceneOpts.chrome;
  delete sceneOpts.hud;
  delete sceneOpts.pageTransition;
  delete sceneOpts.titleSelector;
  delete sceneOpts.loaderDrive;
  delete sceneOpts.hero;
  // Page-level SEO and build flags: the page carries them, the bundle must not.
  delete sceneOpts.description;
  delete sceneOpts.canonical;
  delete sceneOpts.mobileGuard;
  delete sceneOpts.grade;
  lines.push(`const PARAMS = ${JSON.stringify(sceneOpts, null, 2)};`);
  if (opts && opts.grade) lines.push(`const GRADE = ${JSON.stringify(opts.grade, null, 2)};`);
  lines.push('');
  // The build always lands packs under assets/packs/<name>, while the registry
  // and studio hand over a repo-relative path ('kit/assets/packs/demo'). Emit
  // the basename so a built project points at art that is actually in it.
  lines.push(`const PACK = 'assets/packs/' + (PARAMS.pack ? String(PARAMS.pack).split('/').filter(Boolean).pop() : 'demo');`);
  // Params are namespaced per effect ('fluid-ink.strength'). Two effects can
  // both expose `strength`, and a flat bag silently gave both the same value.
  lines.push(`const P = (id, k, d) => { const v = PARAMS[id + '.' + k]; return v == null ? (PARAMS[k] == null ? d : PARAMS[k]) : v; };`);
  lines.push('');
  if (opts && opts.mobileGuard) {
    lines.push(`// Mobile drops the high-cost layer instead of shipping it to a phone GPU.`);
    lines.push(`const MOBILE = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || innerWidth < 760;`);
    lines.push('');
  }
  lines.push(`async function boot() {`);
  lines.push(`  const engine = new Engine(document.getElementById('scene'));`);
  lines.push(`  const loader = new THREE.TextureLoader();`);
  if (want.has('loader-bar') && (!opts || opts.loaderDrive !== 'demo')) {
    // Created BEFORE the first request: a real loader has to be watching when
    // the assets start, not after the stack has already loaded them.
    lines.push(`  const loaderHost = document.createElement('div');`);
    lines.push(`  loaderHost.style.cssText = 'position:fixed;left:50%;bottom:48px;transform:translateX(-50%);z-index:5';`);
    lines.push(`  (document.querySelector('main') || document.body).appendChild(loaderHost);`);
    lines.push(`  const load = createLoader({ host: loaderHost, label: 'Loading', hue: P('loader-bar','hue',168), drift: P('loader-bar','drift',0.5) });`);
    lines.push(`  window.__loader = load;`);
    lines.push(`  let loadP = 0;`);
    lines.push(`  THREE.DefaultLoadingManager.onProgress = (url, done, total) => { loadP = Math.max(loadP, done / Math.max(1, total)); load.setProgress(Math.min(0.98, loadP)); };`);
  }
  lines.push(`  const [plaster, noise] = await Promise.all([`);
  lines.push(`    loader.loadAsync('assets/plaster.jpg'),`);
  lines.push(`    loader.loadAsync('assets/mask-noise.png'),`);
  lines.push(`  ]);`);
  lines.push(`  for (const t of [plaster, noise]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; }`);
  lines.push('');
  lines.push(`  const flowmap = new Flowmap(engine.renderer, { noiseTexture: noise, dissipation: PARAMS.dissipation ?? 0.953, falloff: PARAMS.falloff ?? 0.38 });`);
  lines.push(`  const wanderer = new Wanderer(flowmap, { enabled: PARAMS.idle !== false });`);
  lines.push(`  const pointer = new THREE.Vector2(0.5, 0.5);`);
  lines.push(`  addEventListener('pointermove', (e) => { pointer.set(e.clientX / innerWidth, 1 - e.clientY / innerHeight); flowmap.pointer(pointer.x, pointer.y); });`);
  lines.push(`  let reliefLayer = null;`);
  lines.push('');
  if (want.has('relief-wall')) {
    lines.push(`  const relief = await createRelief(engine, flowmap, { pack: PACK, plaster });`);
    lines.push(`  reliefLayer = relief;`);
    lines.push(`  if (P('relief-wall','strength',null) != null) relief.uniforms.uExtrudeStrength.value = P('relief-wall','strength',1);`);
    lines.push(`  if (P('relief-wall','depth',null) != null) relief.uniforms.uDepth.value = P('relief-wall','depth',1.3);`);
    lines.push(`  if (P('relief-wall','grain',null) != null && relief.setGrain) relief.setGrain(P('relief-wall','grain',1));`);
    lines.push(`  if (P('relief-wall','grainScale',null) != null && relief.setGrainScale) relief.setGrainScale(P('relief-wall','grainScale',2.4));`);
    lines.push(`  engine.add(relief);`);
  }
  if (want.has('media-dissolve')) {
    lines.push(`  const cards = await createCards(engine, flowmap, { images: PARAMS.images || ['assets/card-a.webp', 'assets/card-b.webp', 'assets/card-c.webp'], noise });`);
    lines.push(`  if (P('media-dissolve','desaturate',null) != null && cards.setDesaturate) cards.setDesaturate(P('media-dissolve','desaturate',0.92));`);
    lines.push(`  engine.add(cards);`);
    // Cards read their hover from their own pointer contract (the gallery does
    // this too). Without it the dissolve mask never opens on a generated page.
    lines.push(`  addEventListener('pointermove', () => cards.pointer(pointer));`);
  }
  if (want.has('fireflies')) {
    lines.push(`  const flies = createFireflies(engine, { count: PARAMS.count || 240 });`);
    lines.push(`  engine.add(flies);`);
  }
  if (want.has('fluid-ink')) {
    // No literal colour: the module reads the page tokens (--fx-ink), so a
    // re-palette is a one-line CSS change rather than a rebuild of the scene.
    // mobileGuard: this is the stack's only high-cost module, so it is mounted
    // on pointer-fine viewports only (scene_audit refuses it on the mobile tier
    // otherwise).
    if (opts && opts.mobileGuard) {
      lines.push(`  let ink = null;`);
      lines.push(`  if (!MOBILE) {`);
      lines.push(`    ink = createFluid(engine, flowmap, {`);
    } else {
      lines.push(`  const ink = createFluid(engine, flowmap, {`);
    }
    lines.push(`    color: PARAMS.inkColor || null,`);
    lines.push(`    radius: P('fluid-ink','radius',0.07),`);
    lines.push(`    strength: P('fluid-ink','strength',1),`);
    lines.push(`    opacity: P('fluid-ink','opacity',0.85),`);
    lines.push(`  });`);
    lines.push(`  engine.add(ink);`);
    lines.push(`  if (reliefLayer) reliefLayer.setInk(ink.fluid, P('fluid-ink','inkLift',0.6));`);
    lines.push(`  if (ink.fluid) window.__fluid = ink.fluid;`);
    if (opts && opts.mobileGuard) lines.push(`  }`);
  }
  if (want.has('fish-ink')) {
    // A painting, not an overlay: this layer covers the frame, so in a stack it
    // is the base surface. The painting texture is an asset slot; the default
    // is the demo pack's card-b so a scaffold renders without extra art.
    lines.push(`  const painting = await loader.loadAsync(PARAMS.painting || 'assets/card-c.webp');`);
    if (opts && opts.mobileGuard) {
      lines.push(`  let school = null;`);
      lines.push(`  if (!MOBILE) {`);
      lines.push(`    school = createFishInk(engine, flowmap, {`);
    } else {
      lines.push(`  const school = createFishInk(engine, flowmap, {`);
    }
    lines.push(`    painting,`);
    lines.push(`    noise,`);
    lines.push(`    fish: P('fish-ink','fish',4),`);
    lines.push(`    strength: P('fish-ink','strength',1),`);
    lines.push(`    radius: P('fish-ink','radius',0.05),`);
    lines.push(`    opacity: P('fish-ink','opacity',0.9),`);
    lines.push(`    speed: P('fish-ink','speed',1),`);
    lines.push(`  });`);
    lines.push(`  if (school) engine.add(school);`);
    if (opts && opts.mobileGuard) lines.push(`  }`);
  }
  if (want.has('matcap-rocks')) {
    // Procedural: displaced icosahedra + a canvas matcap, so the landscape ships
    // with no mesh or texture asset. Medium cost — safe on the mobile tier.
    lines.push(`  const rocks = createRockLandscape(engine, {`);
    lines.push(`    rocks: P('matcap-rocks','rocks',7),`);
    lines.push(`    spread: P('matcap-rocks','spread',1),`);
    lines.push(`    explode: P('matcap-rocks','explode',0),`);
    lines.push(`    night: P('matcap-rocks','night',0),`);
    lines.push(`    speed: P('matcap-rocks','speed',1),`);
    lines.push(`  });`);
    lines.push(`  engine.add(rocks);`);
    lines.push(`  window.__rocks = rocks;`);
  }
  if (want.has('glb-card')) {
    // The model is an asset slot (kit ships a generated torus knot). Render to
    // texture every frame; the card samples that target, not a photo.
    lines.push(`  const glbCard = await createGLBCard(engine, flowmap, {`);
    lines.push(`    model: PARAMS.model || 'assets/models/gem.glb',`);
    lines.push(`    noise,`);
    lines.push(`    size: P('glb-card','size',3.4),`);
    lines.push(`    spin: P('glb-card','spin',1),`);
    lines.push(`    tilt: P('glb-card','tilt',1),`);
    lines.push(`    opacity: P('glb-card','opacity',1),`);
    lines.push(`  });`);
    lines.push(`  engine.add(glbCard);`);
    lines.push(`  window.__glbCard = glbCard;`);
  }
  if (want.has('footer-scene')) {
    // Tagged meshes, one config. The model is generated (kit assets), and the
    // private render is skipped entirely while the footer is off screen.
    lines.push(`  const footerScene = await createFooterScene(engine, flowmap, {`);
    lines.push(`    model: PARAMS.model || 'assets/models/footer.glb',`);
    lines.push(`    reach: P('footer-scene','reach',0.22),`);
    lines.push(`    fade: P('footer-scene','fade',1),`);
    lines.push(`    tint: P('footer-scene','tint',1),`);
    lines.push(`  });`);
    lines.push(`  engine.add(footerScene);`);
    lines.push(`  window.__footerScene = footerScene;`);
  }
  if (want.has('msdf-title')) {
    // Glyph atlas + layout JSON; the module draws one quad per glyph, so the
    // headline is type, not a texture of type.
    lines.push(`  const msdfTitle = await createMSDFTitle(engine, flowmap, {`);
    lines.push(`    font: 'assets/fonts/dmserif-msdf.json',`);
    lines.push(`    atlas: 'assets/fonts/dmserif-msdf.png',`);
    lines.push(`    text: PARAMS.headline || 'Surfaces that answer.',`);
    lines.push(`    thickness: P('msdf-title','thickness',1),`);
    lines.push(`    noise: P('msdf-title','noise',10),`);
    lines.push(`    duration: P('msdf-title','duration',6),`);
    lines.push(`    progress: P('msdf-title','progress',null),`);
    lines.push(`  });`);
    lines.push(`  engine.add(msdfTitle);`);
    lines.push(`  window.__msdfTitle = msdfTitle;`);
  }
  if (want.has('video-bulge')) {
    // Generated clip + poster; the live path is a muted looping VideoTexture.
    lines.push(`  const videoBulge = await createVideoBulge(engine, flowmap, {`);
    lines.push(`    src: 'assets/video/loop.mp4',`);
    lines.push(`    poster: 'assets/video/loop-poster.jpg',`);
    lines.push(`    amount: P('video-bulge','amount',4),`);
    lines.push(`    progress: P('video-bulge','progress',null),`);
    lines.push(`    still: P('video-bulge','still',0) === 1,`);
    lines.push(`  });`);
    lines.push(`  engine.add(videoBulge);`);
    lines.push(`  window.__videoBulge = videoBulge;`);
  }
  if (want.has('water-ripples')) {
    lines.push(`  const water = createWaterRipples(engine, flowmap, {`);
    lines.push(`    level: P('water-ripples','level',-1.35),`);
    lines.push(`    wave: P('water-ripples','wave',1),`);
    lines.push(`    ripple: P('water-ripples','ripple',1),`);
    lines.push(`    opacity: P('water-ripples','opacity',0.9),`);
    lines.push(`  });`);
    lines.push(`  water.setNoise(noise);`);
    lines.push(`  engine.add(water);`);
  }
  if (want.has('scroll-dolly')) {
    lines.push(`  const dolly = createScrollDolly(engine, { range: P('scroll-dolly','range',3.2), ease: P('scroll-dolly','ease',0.09) });`);
    lines.push(`  engine.add(dolly);`);
    lines.push(`  window.__dolly = dolly;`);
  }
  if (want.has('fast-scroll-extrude')) {
    // Reads raw page scroll every frame and feeds the relief's uScroll. Mount
    // order does not matter: it looks the relief up by name each tick.
    lines.push(`  const scrollExtrude = createFastScrollExtrude(engine, { gain: P('fast-scroll-extrude','gain',1) });`);
    lines.push(`  engine.add(scrollExtrude);`);
    lines.push(`  window.__scrollExtrude = scrollExtrude;`);
  }
  if (want.has('dust-motes')) {
    lines.push(`  const dust = createDustMotes(engine, {`);
    lines.push(`    count: P('dust-motes','count',400),`);
    lines.push(`    size: P('dust-motes','size',1),`);
    lines.push(`    drift: P('dust-motes','drift',0.5),`);
    lines.push(`  });`);
    lines.push(`  engine.add(dust);`);
    lines.push(`  window.__dust = dust;`);
  }
  if (want.has('night-rain')) {
    lines.push(`  const rain = createNightRain(engine, {`);
    lines.push(`    intensity: P('night-rain','intensity',1),`);
    lines.push(`    wind: P('night-rain','wind',0.8),`);
    lines.push(`    mist: P('night-rain','mist',0.6),`);
    lines.push(`    mistOn: P('night-rain','mistOn',true),`);
    lines.push(`    lightning: P('night-rain','lightning',0.25),`);
    lines.push(`    lightningOn: P('night-rain','lightningOn',true),`);
    lines.push(`    drops: P('night-rain','drops',1500),`);
    lines.push(`    length: P('night-rain','length',1),`);
    lines.push(`    speed: P('night-rain','speed',1),`);
    lines.push(`    spread: P('night-rain','spread',1),`);
    lines.push(`    opacity: P('night-rain','opacity',1),`);
    lines.push(`    size: P('night-rain','size',1),`);
    lines.push(`  });`);
    lines.push(`  engine.add(rain);`);
    lines.push(`  window.__rain = rain;`);
  }
  if (want.has('wet-ground')) {
    lines.push(`  const wet = createWetGround(engine, {`);
    lines.push(`    noise,`);
    lines.push(`    coverage: P('wet-ground','coverage',0.45),`);
    lines.push(`    waves: P('wet-ground','waves',1),`);
    lines.push(`    reflection: P('wet-ground','reflection',0.8),`);
    lines.push(`    rain: P('wet-ground','rain',0.5),`);
    lines.push(`    autoSplash: P('wet-ground','autoSplash',true),`);
    lines.push(`    reflections: P('wet-ground','reflections',true),`);
    lines.push(`    darkness: P('wet-ground','darkness',1),`);
    lines.push(`    glint: P('wet-ground','glint',1),`);
    lines.push(`    softness: P('wet-ground','softness',1),`);
    lines.push(`    opacity: P('wet-ground','opacity',1),`);
    lines.push(`    splash: P('wet-ground','splash',1),`);
    lines.push(`  });`);
    lines.push(`  engine.add(wet);`);
    lines.push(`  window.__wet = wet;`);
  }
  if (want.has('candle-glow')) {
    lines.push(`  const candle = createCandleGlow(engine, {`);
    lines.push(`    intensity: P('candle-glow','intensity',1),`);
    lines.push(`    x: P('candle-glow','x',0.5),`);
    lines.push(`    y: P('candle-glow','y',0.35),`);
    lines.push(`    radius: P('candle-glow','radius',0.45),`);
    lines.push(`    flicker: P('candle-glow','flicker',0.6),`);
    lines.push(`    speed: P('candle-glow','speed',1),`);
    lines.push(`    warmth: P('candle-glow','warmth',0.5),`);
    lines.push(`  });`);
    lines.push(`  engine.add(candle);`);
    lines.push(`  window.__candle = candle;`);
  }
  if (want.has('candle-relight')) {
    // A surface, not an overlay: it draws the pack's albedo and lights it. The
    // generated project always lands its pack under assets/packs/<name>.
    lines.push(`  const relight = await createCandleRelight(engine, {`);
    lines.push(`    pack: PACK,`);
    lines.push(`    lightX: P('candle-relight','lightX',0.38),`);
    lines.push(`    lightY: P('candle-relight','lightY',0.32),`);
    lines.push(`    lightZ: P('candle-relight','lightZ',0.18),`);
    lines.push(`    intensity: P('candle-relight','intensity',1.8),`);
    lines.push(`    shadow: P('candle-relight','shadow',1.1),`);
    lines.push(`    relief: P('candle-relight','relief',1),`);
    lines.push(`    flicker: P('candle-relight','flicker',0.6),`);
    lines.push(`    speed: P('candle-relight','speed',1),`);
    lines.push(`    roughness: P('candle-relight','roughness',0.65),`);
    lines.push(`    ambient: P('candle-relight','ambient',0.12),`);
    lines.push(`  });`);
    lines.push(`  engine.add(relight);`);
    lines.push(`  window.__relight = relight;`);
  }
  if (want.has('steam-plume')) {
    // An overlay: the emitter box is authored in screen fractions and the
    // pointer wake is wired below with the weather consumers.
    lines.push(`  const steam = createSteamPlume(engine, {`);
    lines.push(`    x: P('steam-plume','x',0.5),`);
    lines.push(`    y: P('steam-plume','y',0.18),`);
    lines.push(`    width: P('steam-plume','width',0.3),`);
    lines.push(`    height: P('steam-plume','height',0.62),`);
    lines.push(`    amount: P('steam-plume','amount',1),`);
    lines.push(`    wind: P('steam-plume','wind',0.6),`);
    lines.push(`    opacity: P('steam-plume','opacity',0.55),`);
    lines.push(`    speed: P('steam-plume','speed',1),`);
    lines.push(`    heat: P('steam-plume','heat',0.6),`);
    lines.push(`    swirl: P('steam-plume','swirl',0.8),`);
    lines.push(`    warmth: P('steam-plume','warmth',0.5),`);
    lines.push(`  });`);
    lines.push(`  engine.add(steam);`);
    lines.push(`  window.__steam = steam;`);
  }
  if (want.has('ambience')) {
    lines.push(`  const ambience = createAmbience(engine, {`);
    lines.push(`    rain: P('ambience','rain',0.7),`);
    lines.push(`    hum: P('ambience','hum',0.35),`);
    lines.push(`    drips: P('ambience','drips',0.5),`);
    lines.push(`    volume: P('ambience','volume',0.6),`);
    lines.push(`    wind: P('ambience','wind',0.35),`);
    lines.push(`    thunder: P('ambience','thunder',0.6),`);
    lines.push(`    thunderOn: P('ambience','thunderOn',true),`);
    lines.push(`    space: P('ambience','space',0.3),`);
    lines.push(`    pan: P('ambience','pan',1),`);
    lines.push(`    brightness: P('ambience','brightness',0.4),`);
    lines.push(`  });`);
    lines.push(`  engine.add(ambience);`);
    lines.push(`  window.__ambience = ambience;`);
  }
  if (want.has('night-rain') || want.has('wet-ground') || want.has('steam-plume')) {
    // Pointer consumers outside the flowmap: rain gusts from horizontal
    // velocity, puddle taps from a press on the canvas, steam's wake.
    lines.push(`  const fxPointer = [${[want.has('night-rain') ? 'rain' : '', want.has('wet-ground') ? 'wet' : '', want.has('steam-plume') ? 'steam' : ''].filter(Boolean).join(', ')}];`);
    lines.push(`  addEventListener('pointermove', () => { for (const l of fxPointer) if (l.pointer) l.pointer(pointer); });`);
    if (want.has('wet-ground')) {
      lines.push(`  addEventListener('pointerdown', () => { for (const l of fxPointer) if (l.pointerDown) l.pointerDown({ x: pointer.x, y: pointer.y }); });`);
    }
  }
  if (want.has('foliage-wind')) {
    // The atlas is art, not a shader: load it and its cell map, then one
    // instanced draw carries every card.
    lines.push(`  const foliageAtlas = await loader.loadAsync('assets/foliage/atlas.png');`);
    lines.push(`  foliageAtlas.colorSpace = THREE.NoColorSpace;`);
    lines.push(`  let foliageMeta = null;`);
    lines.push(`  try { foliageMeta = await (await fetch('assets/foliage/atlas.json')).json(); } catch {}`);
    lines.push(`  const foliage = createFoliage(engine, {`);
    lines.push(`    atlas: foliageAtlas,`);
    lines.push(`    meta: foliageMeta,`);
    lines.push(`    flowmap,`);
    lines.push(`    count: P('foliage-wind','count',10),`);
    lines.push(`    wind: P('foliage-wind','wind',0.65),`);
    lines.push(`    stiffness: P('foliage-wind','stiffness',0.35),`);
    lines.push(`    speed: P('foliage-wind','speed',0.85),`);
    lines.push(`    smooth: P('foliage-wind','smooth',0.7),`);
    lines.push(`    reach: P('foliage-wind','reach',0.42),`);
    lines.push(`    offsetX: P('foliage-wind','offsetX',0),`);
    lines.push(`    offsetY: P('foliage-wind','offsetY',0),`);
    lines.push(`    scale: P('foliage-wind','scale',1),`);
    lines.push(`    opacity: P('foliage-wind','opacity',0.94),`);
    lines.push(`    tint: P('foliage-wind','tint','#3f5c50'),`);
    lines.push(`    grade: P('foliage-wind','grade',0.5),`);
    lines.push(`    shade: P('foliage-wind','shade',0.5),`);
    lines.push(`    layout: P('foliage-wind','layout',null),`);
    lines.push(`  });`);
    lines.push(`  if (foliage) engine.add(foliage);`);
    lines.push(`  window.__foliage = foliage;`);
  }
  if (want.has('page-transition')) {
    // A presenter, not a layer: the engine presents the wipe's output through
    // its post chain. The route states are page markup ([data-fx-route] /
    // [data-fx-to]); without any, the pass still runs as a self-wipe.
    lines.push(`  const transition = createPageTransition(engine, {`);
    lines.push(`    noiseScale: P('page-transition','noiseScale',0.63),`);
    lines.push(`    feather: P('page-transition','feather',0.15),`);
    lines.push(`    uiSmear: P('page-transition','uiSmear',0.4),`);
    lines.push(`    angle: P('page-transition','angle',0),`);
    lines.push(`  });`);
    lines.push(`  engine.transition = transition;`);
    lines.push(`  window.__transition = transition;`);
  }
  if (want.has('chapter-numbers')) {
    // DOM component: reads [data-chapter] sections, owns its numeral rail.
    // engine.add only so resize reaches it and the studio's layer bookkeeping
    // sees it; update() is an empty tick (the rail follows scroll, not rAF).
    lines.push(`  const chapters = createChapters({ root: document });`);
    lines.push(`  engine.add(chapters);`);
    lines.push(`  window.__chapters = chapters;`);
  }
  if (want.has('loader-bar') && opts && opts.loaderDrive === 'demo') {
    // Explicit demo mode only: value is a self-looping showcase for docs/scaffolds.
    // Real pages take the asset-driven one-shot branch above.
    lines.push(`  const loaderHost = document.createElement('div');`);
    lines.push(`  loaderHost.style.cssText = 'position:fixed;left:50%;bottom:48px;transform:translateX(-50%);z-index:5';`);
    lines.push(`  (document.querySelector('main') || document.body).appendChild(loaderHost);`);
    lines.push(`  const load = createLoader({ host: loaderHost, label: 'Loading', hue: P('loader-bar','hue',168), drift: P('loader-bar','drift',0.5), autoplay: true, loop: true });`);
    lines.push(`  window.__loader = load;`);
  }
  if (want.has('title-thickness')) {
    // Drives an existing headline ([data-fx-title] or the hero h1). Without one
    // the module is inert — it never invents type the page did not author.
    lines.push(`  const titleEl = document.querySelector(PARAMS.titleSelector || '[data-fx-title]') || document.querySelector('h1');`);
    lines.push(`  if (titleEl) {`);
    lines.push(`    const title = createTitle(titleEl, flowmap, { minWght: P('title-thickness','minWght',300), maxWght: P('title-thickness','maxWght',700), reach: P('title-thickness','reach',0.6) });`);
    lines.push(`    engine.add(title);`);
    lines.push(`    window.__title = title;`);
    lines.push(`  }`);
  }
  lines.push(`  engine.add({ name: 'flow', update(dt, t) { flowmap.aspect = engine.camera.aspect; wanderer.update(dt, t); flowmap.update(dt); } });`);
  lines.push('');
  if (want.has('bloom-split')) {
    lines.push(`  const post = new Post(engine.renderer, { threshold: P('bloom-split','threshold',0.8), bloom: P('bloom-split','bloom',0.25), split: P('bloom-split','split',0), flicker: P('bloom-split','flicker',0), flickerRate: P('bloom-split','flickerRate',1) });`);
    lines.push(`  engine.setPost(post);`);
  }
  if (opts && opts.grade) {
    lines.push(`  const grade = createGrade(engine, GRADE);`);
    lines.push(`  grade.setMapsFromPack(PACK);`);
    lines.push(`  engine.setGrade(grade);`);
    lines.push(`  window.__grade = grade;`);
  }
  lines.push(`  engine.resize();`);
  lines.push(`  engine.start();`);
  if (opts && opts.hud) {
    // Viewer bar, opt-in per build. It names the stack it shipped with; no
    // sliders, no look switching, no second sound control.
    const gradeNames = (opts.grade && opts.grade.layers ? opts.grade.layers : [])
      .map((l) => String(l.op).replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()));
    const hudNames = list.map((id) => (effects.effects.find((e) => e.id === id) || {}).name || id)
      .concat(gradeNames.length ? ['Grade: ' + gradeNames.join(' + ')] : []);
    lines.push(`  window.__hud = createHud({ engine, effects: ${JSON.stringify(hudNames)} });`);
  }
  if (want.has('loader-bar') && (!opts || opts.loaderDrive !== 'demo')) {
    // Assets are in: fill the bar, then fade the plate out of the page once.
    lines.push(`  load.done();`);
    lines.push(`  setTimeout(() => { load.el.style.transition = 'opacity .45s ease'; load.el.style.opacity = '0'; setTimeout(() => load.destroy(), 500); }, 600);`);
  }
  lines.push(`  window.__scene = engine;`);
  lines.push(`}`);
  lines.push('boot();');
  return lines.join('\n');
}

function pageSource(title, opts = {}) {
  const hero = opts.hero === true;
  // The studio chassis is a separate, opt-in wrapper. When it is off, every
  // string below interpolates to '' and the document is byte-identical.
  const chrome = opts.chrome === 'surfaces';
  const tk = Object.assign(
    { '--fx-ink': '#298c8c', '--fx-accent': '#ffdb9e', '--fx-cool': '#b8dbff', '--fx-surface': '#d9d7cf' },
    opts.tokens || {}
  );
  // Tokens land inside a <style> block: only the four known properties with a
  // hex colour may pass, or a caller can break out of the CSS rule.
  for (const k of Object.keys(tk)) {
    if (!/^--fx-(ink|accent|cool|surface)$/.test(k) || !/^#[0-9a-f]{3,8}$/i.test(String(tk[k]))) delete tk[k];
  }
  // A full-frame dark surface would swallow the default ink type. Flip the DOM
  // palette when --fx-surface is dark; pale pages keep the exact same CSS, so
  // every existing surface stays byte-identical.
  const surfaceLum = (() => {
    let h = String(tk['--fx-surface']).replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  })();
  const darkUi = surfaceLum < 0.35;
  const css = `
  /* Palette the effects read (kit/src/core/tokens.js). Change these, not the
     module defaults: --fx-ink drives the fluid, --fx-accent/--fx-cool the
     particles, --fx-surface decides stain vs glow. A deployed look can override
     all four here without touching a shader. */
  :root{--fx-ink:${tk['--fx-ink']};--fx-accent:${tk['--fx-accent']};--fx-cool:${tk['--fx-cool']};--fx-surface:${tk['--fx-surface']};--type:#112b2b;--muted:#4a5c5a}
  html,body{height:100%;margin:0;background:var(--fx-surface);overflow:hidden}
  #scene{position:fixed;inset:0;width:100%;height:100%;display:block}
  /* A scaffold is a bare canvas: give it a main landmark and a real (visually
     hidden) h1 so the demo document is not an unlabelled blank to a screen
     reader. The visible page shell supplies the product h1 on hero pages. */
  #stage{position:fixed;inset:0;z-index:0}
  .sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
  /* No WebGL: keep the page honest instead of showing an empty canvas. */
  #nogfx{display:none;position:fixed;left:16px;right:16px;bottom:16px;z-index:9;padding:12px 14px;background:rgba(255,255,255,.94);border:1px solid rgba(0,0,0,.18);font:13px/1.45 ui-monospace,monospace;color:#112b2b}
  body.no-webgl #nogfx{display:block}
  ${opts.hud ? `
  /* Reserve the foot's right edge for the scene HUD pill. The foot owns the
     last row; without this the pill would sit on a real link. */
  .foot{padding-right:88px}
  @media (max-width:640px){.foot{padding-right:72px}}` : ''}
  ${hero ? `
  /* DOM text lives ABOVE the canvas: selectable, linkable, and reachable by
     assistive tech. The wrapper ignores the pointer so the wall still feels
     the cursor everywhere except on actual links. */
  .page{position:fixed;inset:0;display:grid;grid-template-rows:auto 1fr auto;padding:clamp(20px,3.4vw,40px);pointer-events:none;color:var(--type)}
  .page a{pointer-events:auto}
  .top{display:flex;justify-content:space-between;align-items:baseline;gap:16px;font:13px/1.4 ui-monospace,monospace;letter-spacing:.14em;text-transform:uppercase}
  .top nav{display:flex;gap:22px}
  .top a{color:inherit;text-decoration:none;border-bottom:1px solid transparent;display:inline-flex;align-items:center;min-height:24px;padding:4px 0}
  .top a:hover,.top a:focus-visible{border-bottom-color:currentColor}
  .top a[aria-current]{border-bottom-color:currentColor}
  .hero{align-self:end;max-width:min(30ch,92vw);margin-bottom:clamp(16px,4vh,48px)}
  /* Route states share one grid cell; only the active one is displayed. The
     !important is the contract: a route section must never paint through the
     hidden attribute because a class gave it a display. */
  .routes{display:grid;align-items:end;min-height:0}
  .routes .hero{grid-area:1/1}
  [data-fx-route][hidden]{display:none!important}
  .eyebrow{margin:0 0 14px;font:12px/1.4 ui-monospace,monospace;letter-spacing:.18em;text-transform:uppercase;color:var(--muted)}
  h1,h2{margin:0;font:600 clamp(2.1rem,5.6vw,4.4rem)/1.02 ui-serif,Georgia,serif;letter-spacing:-.02em}
  h1 em,h2 em{font-style:italic;color:var(--teal,#1f7f7f)}
  .lede{margin:18px 0 0;max-width:44ch;font:400 clamp(15px,1.35vw,18px)/1.55 ui-serif,Georgia,serif;color:var(--muted);text-shadow:0 1px 0 rgba(255,255,255,.6), 0 0 16px rgba(255,255,255,.45)}
  .foot{display:flex;justify-content:space-between;align-items:center;gap:16px;font:12px/1.4 ui-monospace,monospace;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
  .foot a{color:var(--type);text-decoration:none;border-bottom:1px solid currentColor}
  @media (max-width:640px){
    /* A page may carry two navs (routes + pages); at phone width they wrap to a
       second row instead of running off the viewport — a clipped nav link is a
       dead link you can see. Single-nav pages are unchanged: they fit. */
    .top{flex-wrap:wrap;row-gap:6px}
    .top nav{gap:14px;font-size:11px;flex-wrap:wrap}
    .hero{max-width:100%}
    .lede{display:none}
  }` : ''}
${darkUi ? `
  /* A dark surface swallows the default ink type: the DOM copy flips with it.
     Pale pages never emit this block, so their CSS stays byte-identical. */
  :root{--type:#f2efe7;--muted:#c9d0cd;--teal:#8fd6d2}
  .lede{text-shadow:none}
  #nogfx{background:rgba(20,24,26,.94);border-color:rgba(255,255,255,.24);color:#eceae3}
` : ''}`;
  const navItems = Array.isArray(opts.nav) && opts.nav.length
    ? opts.nav
    : [{ label: 'Work', href: '#work' }, { label: 'Contact', href: '#contact' }];
  // ---- studio chassis (chrome: 'surfaces'), opt-in and isolated ------------
  // The crumb names the page the nav marks current; a page without nav falls
  // back to the part of the title before the dash.
  const chromeLabel = (() => {
    const current = navItems.find((i) => i && i.current);
    const raw = (current && current.label) || String(title || '').split(/[—–-]/)[0] || 'Surface';
    return String(raw).trim().slice(0, 28) || 'Surface';
  })();
  const chromeHead = chrome ? `
<meta name="theme-color" content="#0B0C0E">
<script src="/surfaces/assets/finish-boot.js"></script>
<link rel="stylesheet" href="/kit/src/ui/finish.css?v=dev">
<link rel="stylesheet" href="/kit/src/ui/surfaces.css?v=dev">` : '';
  const chromeClass = chrome ? ` class="chrome-surfaces${darkUi ? ' chrome-dark' : ''}${opts.scroll ? ' chrome-scroll' : ''}"` : '';
  // No plate on the hero shell: the page's own top-left nav occupies that zone,
  // and a fixed plate would sit on the hero at shorter viewports. The plate
  // styles ship in surfaces.css for the gallery/index or a future page shape.
  const chromeTop = chrome ? `
<header class="surf-strip" aria-label="MODDYS surfaces">
  <a class="surf-mark" href="/" aria-label="MODDYS home"><span class="surf-glyph" aria-hidden="true"></span><span>MODDYS</span></a>
  <p class="surf-crumb"><span class="surf-crumb-kicker">Surfaces</span><span class="surf-crumb-sep" aria-hidden="true">/</span><b>${esc(chromeLabel)}</b></p>
  <span class="surf-spacer" aria-hidden="true"></span>
  <details class="finish" id="finish">
    <summary aria-label="Finish"><span class="fsw" aria-hidden="true"></span><span data-finish-name>Finish</span><span class="fcar" aria-hidden="true"></span></summary>
    <div class="fpanel" role="group" aria-label="Finish">
      <button type="button" data-set="paper" aria-pressed="false"><span class="fsw" aria-hidden="true"></span><span class="ft"><b>Paper</b><em>Plaster · ink · amber</em></span><span class="fcheck" aria-hidden="true"></span></button>
      <button type="button" data-set="graphite" aria-pressed="true"><span class="fsw" aria-hidden="true"></span><span class="ft"><b>Graphite</b><em>Machined · phosphor</em></span><span class="fcheck" aria-hidden="true"></span></button>
    </div>
  </details>
  <a class="surf-open" href="/studio/">Open the studio<span class="surf-arrow" aria-hidden="true">→</span></a>
</header>
` : '';
  const chromeFoot = chrome ? `
<footer class="surf-foot"><span class="surf-foot-full">Built with the MODDYS Immersion Studio</span><span class="surf-foot-mini">MODDYS Immersion Studio</span><a href="/studio/">Open the studio</a></footer>` : '';
  const chromeScript = chrome ? `
<script type="module" src="/surfaces/assets/finish-init.js"></script>` : '';
  const navHtml = navItems
    .map((i) => `<a href="${i.href}"${i.current ? ' aria-current="page"' : ''}>${i.label}</a>`)
    .join('');
  // In-page route states (page-transition, option A): sections are swapped by
  // [data-fx-to] links, not by the browser. A page may carry both its route
  // links and the cross-surface nav; they are two different jobs, so they are
  // two different navs rather than one mixed list.
  const routes = Array.isArray(opts.routes) && opts.routes.length ? opts.routes : null;
  // Chaptered page (chapter-numbers): stacked [data-chapter] sections, real
  // anchor links, and a page tall enough to scroll. A scaffold without them
  // mounts the module inert — a wired id is not a working page.
  const chapters = Array.isArray(opts.chapters) && opts.chapters.length ? opts.chapters : null;
  const chapterNav = chapters
    ? chapters.map((c, i) => `<a href="#${esc(c.id)}"${i === 0 ? ' aria-current="page"' : ''}>${esc(c.label || c.title || c.id)}</a>`).join('')
    : '';
  const chapterSections = chapters
    ? chapters
        .map(
          (c, i) => `<section class="chapter" id="${esc(c.id)}" data-chapter data-chapter-title="${esc(c.title || c.id)}">
    <div class="hero">
      <p class="eyebrow">${esc(c.eyebrow || `Chapter ${String(i + 1).padStart(2, '0')}`)}</p>
      <h2${i === 0 ? ' data-fx-title' : ''}>${esc(c.title || c.id)}</h2>
      <p class="lede">${esc(c.lede || '')}</p>
    </div>
  </section>`
        )
        .join('\n  ')
    : '';
  const routeNav = routes
    ? routes
        .map((r, i) => `<a href="#${esc(r.id)}" data-fx-to="${esc(r.id)}"${i === 0 ? ' aria-current="page"' : ''}>${esc(r.label || r.title || r.id)}</a>`)
        .join('')
    : '';
  const secondNav = opts.nav && routes ? `<nav aria-label="Surfaces">${navHtml}</nav>` : '';
  const sections = routes
    ? routes
        .map(
          (r, i) => `<section class="hero" data-fx-route="${esc(r.id)}"${i === 0 ? ' data-fx-active' : ''}${i ? ' hidden' : ''}>
    <p class="eyebrow">${esc(r.eyebrow || 'Immersive web')}</p>
    <h1${i === 0 ? ' data-fx-title' : ''}>${esc(r.title || '')}</h1>
    <p class="lede">${esc(r.lede || '')}</p>
  </section>`
        )
        .join('\n  ')
    : `<section class="hero">
    <p class="eyebrow">Immersive web</p>
    <h1 data-fx-title>Surfaces that <em>answer</em> the pointer.</h1>
    <p class="lede">${esc(opts.lede || 'A bas-relief wall carved from a single image, ink that stains it, and light that blooms only where the surface turns.')}</p>
  </section>`;
  // A showcase page carries BOTH shapes: a route-swapped hero (page-transition
  // between [data-fx-route] states) above chaptered sections the numeral rail
  // can track. They are different jobs — a wipe needs in-place states, a rail
  // needs scroll distance — so the page gives each its own block.
  const showcase = !!(routes && chapters);
  const body = showcase
    ? `<div class="routes">${sections}</div>
  <div class="chapters">${chapterSections}</div>`
    : chapters
      ? `<div class="chapters">${chapterSections}</div>`
      : routes
        ? `<div class="routes">${sections}</div>`
        : sections;
  const navBlock = showcase ? routeNav : chapters ? chapterNav : routes ? routeNav : navHtml;
  const navLabel = showcase || routes
    ? ' aria-label="Routes"'
    : chapters
      ? ' aria-label="Chapters"'
      : opts.nav
        ? ' aria-label="Surfaces"'
        : '';
  const heroBody = hero
    ? `<main class="page${showcase ? ' showcase-page' : chapters ? ' chapters-page' : ''}">
  <header class="top"><span>Moddys</span><nav${navLabel}>${navBlock}</nav>${secondNav}</header>
  ${body}
  <footer class="foot"><span>Built with Hermes Web Design Immersion Studio</span><span><a href="/studio/">Open the studio</a> &middot; <a href="${esc(opts.contact || '#contact')}">Start a project</a></span></footer>
</main>`
    : '';
  const scrollCss = hero && opts.scroll ? `
  /* Scrollable page: the canvas is fixed, the copy sticks, so scroll progress is
     a real input for scroll-dolly. Only the ROOT may scroll — a scrolling body
     leaves window.scrollY pinned at 0 and the dolly never advances. */
  html{overflow-y:auto;overflow-x:hidden}
  body{height:auto;min-height:240vh;overflow:visible}
  .page{position:relative;inset:auto;height:240vh;display:block;padding:clamp(20px,3.4vw,40px)}
  .top{position:sticky;top:0;padding-top:8px}
  .hero{position:sticky;top:16vh;max-width:min(30ch,92vw);margin:0}
  .foot{position:sticky;top:86vh;margin-top:60vh}` : '';
  // A chaptered page scrolls: the rail marks sections that must exist below the
  // fold. The canvas stays fixed; the copy moves past it.
  const showcaseCss = hero && showcase ? `
  /* Showcase shape: route states at the top (the canvas wipes between them),
     chaptered sections below (the numeral rail tracks the scroll). */
  html{overflow-y:auto;overflow-x:hidden}
  body{height:auto;min-height:100%}
  .page.showcase-page{position:relative;inset:auto;display:block;min-height:100%;padding:clamp(20px,3.4vw,40px)}
  /* The header sits over the same canvas the art does, and this page's foliage
     enters from the top edge. A pale glass plate keeps the nav legible where a
     frond passes behind it — axe cannot sample a canvas, so this one is judged
     by eye on the busiest frame. */
  .showcase-page .top{position:sticky;top:8px;z-index:2;padding:10px 14px;border-radius:14px;background:rgba(255,255,255,.62);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 8px 24px rgba(8,11,10,.06)}
  .showcase-page .routes{min-height:76vh;display:grid;align-content:end;padding-bottom:5vh}
  .showcase-page .chapter{min-height:100vh;display:grid;align-content:center;padding:10vh 0;border-bottom:1px solid rgba(0,0,0,.12)}
  .showcase-page .chapter:last-child{border-bottom:0}` : '';
  const chapterCss = hero && chapters && !showcase ? `
  html{overflow-y:auto;overflow-x:hidden}
  body{height:auto;min-height:100%}
  .page.chapters-page{position:relative;inset:auto;display:block;min-height:100%;padding:clamp(20px,3.4vw,40px)}
  .chapters-page .top{position:sticky;top:0;z-index:2;padding:10px 0}
  .chapter{min-height:100vh;display:grid;align-content:center;padding:10vh 0;border-bottom:1px solid rgba(0,0,0,.12)}
  .chapter .hero{margin:0}
  .chapter:last-child{border-bottom:0}` : '';
const stageBody = hero
  ? `<canvas id="scene" aria-hidden="true" focusable="false"></canvas>
<div id="nogfx" role="status">This page draws its scene with WebGL, which your browser could not start. The text above works; the moving surface does not.</div>`
  : `<main id="stage" aria-label="Live effect preview">
<h1 class="sr-only">${esc(title)}</h1>
<canvas id="scene" aria-hidden="true" focusable="false"></canvas>
<div id="nogfx" role="status">This page draws its scene with WebGL, which your browser could not start. The text above works; the moving surface does not.</div>
</main>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">${chromeHead}
<title>${esc(title)}</title>
${opts.description ? `<meta name="description" content="${esc(opts.description)}">` : ''}
${opts.canonical ? `<link rel="canonical" href="${esc(opts.canonical)}">` : ''}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
${opts.description ? `<meta property="og:description" content="${esc(opts.description)}">` : ''}
${opts.canonical ? `<meta property="og:url" content="${esc(opts.canonical)}">` : ''}
<meta name="twitter:card" content="summary">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%231f6f6f'/%3E%3Ccircle cx='16' cy='16' r='5' fill='%23dfe3df'/%3E%3C/svg%3E">
<style>${css}${scrollCss}${chapterCss}${showcaseCss}</style>
</head><body${chromeClass}>${chromeTop}${stageBody}
<script>try{var g=document.createElement('canvas');if(!(g.getContext('webgl2')||g.getContext('webgl')))throw 0;}catch(e){document.body.classList.add('no-webgl');}</script>
<script>
/* A lost context is not a crash: tabs sleep and GPUs reset. Say so instead of
   leaving a frozen frame, and clear it if the browser restores the context. */
(function(){
  var c=document.getElementById('scene');
  if(!c) return;
  var notice=document.getElementById('nogfx');
  var fallback='This page draws its scene with WebGL, which your browser could not start. The text above works; the moving surface does not.';
  c.addEventListener('webglcontextlost',function(e){
    e.preventDefault();
    document.body.classList.add('no-webgl');
    if(notice) notice.textContent='The graphics device was lost — this can happen after the tab sleeps or the GPU resets. The text still works; reload to restart the scene.';
  });
  c.addEventListener('webglcontextrestored',function(){
    document.body.classList.remove('no-webgl');
    if(notice) notice.textContent=fallback;
  });
})();
</script>${heroBody}${chromeFoot}
<script src="dist/scene.js"></script>${chromeScript}</body></html>`;
}

function writeProject(target, effectsList, opts, title) {
  target = insideRoot(target);
  fs.mkdirSync(path.join(target, 'src'), { recursive: true });
  copyDir(path.join(KIT, 'src'), path.join(target, 'kit'));
  // assets the demo needs
  const assets = path.join(target, 'assets');
  fs.mkdirSync(path.join(assets, 'packs'), { recursive: true });
  for (const f of ['plaster.jpg', 'mask-noise.png', 'card-a.webp', 'card-b.webp', 'card-c.webp']) {
    const src = path.join(KIT, 'assets', f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(assets, f));
  }
  const demoPack = path.join(KIT, 'assets', 'packs', 'demo');
  // A GLB card needs its model, and only its stack should ship it.
  if (effectsList.includes('glb-card')) {
    const models = path.join(KIT, 'assets', 'models');
    fs.mkdirSync(path.join(assets, 'models'), { recursive: true });
    if (fs.existsSync(models)) copyDir(models, path.join(assets, 'models'));
    // A model the studio dropped in lives in the project, never in the kit — the
    // page names it, so it has to travel with the build.
    const own = path.join(ROOT, 'assets', 'models');
    if (fs.existsSync(own)) {
      for (const f of fs.readdirSync(own)) {
        if (!/\.glb$/i.test(f)) continue;
        fs.copyFileSync(path.join(own, f), path.join(assets, 'models', f));
      }
    }
  }
  if (effectsList.includes('footer-scene')) {
    const models = path.join(KIT, 'assets', 'models');
    fs.mkdirSync(path.join(assets, 'models'), { recursive: true });
    const model = path.join(models, 'footer.glb');
    if (fs.existsSync(model)) fs.copyFileSync(model, path.join(assets, 'models', 'footer.glb'));
  }
  if (effectsList.includes('msdf-title')) {
    const src = path.join(KIT, 'assets', 'fonts');
    fs.mkdirSync(path.join(assets, 'fonts'), { recursive: true });
    if (fs.existsSync(src)) copyDir(src, path.join(assets, 'fonts'));
  }
  if (effectsList.includes('video-bulge')) {
    const src = path.join(KIT, 'assets', 'video');
    fs.mkdirSync(path.join(assets, 'video'), { recursive: true });
    if (fs.existsSync(src)) copyDir(src, path.join(assets, 'video'));
  }
  if (fs.existsSync(demoPack) && !fs.existsSync(path.join(assets, 'packs', 'demo'))) copyDir(demoPack, path.join(assets, 'packs', 'demo'));
  // Foliage ships its atlas and cell map — not the contact sheet, which is a
  // proof artefact, not a runtime asset.
  if (effectsList.includes('foliage-wind')) {
    const fol = path.join(KIT, 'assets', 'foliage');
    fs.mkdirSync(path.join(assets, 'foliage'), { recursive: true });
    const png = path.join(fol, 'atlas.png');
    if (fs.existsSync(png)) fs.copyFileSync(png, path.join(assets, 'foliage', 'atlas.png'));
    // The cell map ships; the generation prompts are internal process detail.
    const map = path.join(fol, 'atlas.json');
    if (fs.existsSync(map)) {
      const atlas = JSON.parse(fs.readFileSync(map, 'utf8'));
      for (const s of atlas.sprites || []) delete s.prompt;
      fs.writeFileSync(path.join(assets, 'foliage', 'atlas.json'), JSON.stringify(atlas, null, 2) + '\n');
    }
  }

  // Ship the pack the project actually references, not just the demo one.
  const wanted = opts && opts.pack ? String(opts.pack).replace(/^\/+/, '') : null;
  if (wanted) {
    const src = path.resolve(ROOT, wanted);
    const dest = path.join(assets, 'packs', path.basename(wanted));
    console.log('pack:', wanted, 'src?', fs.existsSync(path.join(src, 'meta.json')), 'dest?', fs.existsSync(dest));
    if (src.startsWith(ROOT) && fs.existsSync(path.join(src, 'meta.json')) && !fs.existsSync(dest)) copyDir(src, dest);
  }

  fs.writeFileSync(path.join(target, 'src', 'scene.js'), sceneSource(effectsList, opts));
  // folder effects may ship their own module
  for (const id of effectsList) {
    const e = effects.effects.find((x) => x.id === id);
    if (!e || !e.folder) continue;
    const mod = path.join(EFFECTS_DIR, path.basename(e.folder), 'module.js');
    if (fs.existsSync(mod)) fs.copyFileSync(mod, path.join(target, 'src', `${id}.js`));
  }
  // A stack with scroll-dolly needs a page that can scroll, or the layer has no
  // input outside the studio preview. fast-scroll-extrude reads the same scroll.
  const scrollDefault =
    effectsList.includes('scroll-dolly') ||
    effectsList.includes('fast-scroll-extrude') ||
    effectsList.includes('footer-scene');
  const pageOpts = Object.assign({}, opts || {}, {
    // An explicit scroll:false is honoured: a proof scaffold for the footer
    // scene is a bare canvas on purpose, while a real page scrolls so the
    // reveal has something to read.
    scroll: opts && opts.scroll != null ? !!opts.scroll : scrollDefault,
  });
  // The hero shell is the only page shape with content to scroll: a non-hero page
  // is a bare canvas with overflow hidden, so a scroll stack would mount with no
  // input at all. Keep an explicit hero:false, otherwise make the demo real.
  if (pageOpts.scroll && pageOpts.hero == null) pageOpts.hero = true;
  // A transition stack needs route states to swap. Without authored ones, emit a
  // two-route demo so a scaffold is a real page, not a canvas with a shader that
  // has nothing to transition to. A deploy can pass its own `routes`.
  if (effectsList.includes('page-transition') && !Array.isArray(pageOpts.routes)) {
    pageOpts.routes = [
      {
        id: 'surface',
        label: 'Surface',
        eyebrow: 'Route one',
        title: 'Surfaces that answer.',
        lede: 'A bas-relief wall, a torn ink front, and copy that fades under it as the route changes.',
      },
      {
        id: 'material',
        label: 'Material',
        eyebrow: 'Route two',
        title: 'Material that moves.',
        lede: 'The canvas persists across routes. Only the copy is swapped, at the wipe’s midpoint.',
      },
    ];
  }
  if (pageOpts.routes && pageOpts.hero == null) pageOpts.hero = true;
  // An effect that reads markup needs that markup in the page: chapter-numbers
  // without [data-chapter] sections is a wired id that does nothing. The demo
  // copy describes what ships, not what the module was derived from.
  if (effectsList.includes('chapter-numbers') && !Array.isArray(pageOpts.chapters)) {
    pageOpts.chapters = [
      {
        id: 'surface',
        label: 'Surface',
        eyebrow: 'Chapter 01',
        title: 'A page with a map.',
        lede: 'A canvas owns the viewport, so the numeral rail is the only sign that more page exists below.',
      },
      {
        id: 'material',
        label: 'Material',
        eyebrow: 'Chapter 02',
        title: 'Material under the pointer.',
        lede: 'The rail marks which chapter the viewport is in, from section geometry rather than a scroll offset.',
      },
      {
        id: 'motion',
        label: 'Motion',
        eyebrow: 'Chapter 03',
        title: 'Numbers that keep their place.',
        lede: 'Click a numeral and the page jumps to that chapter; the active numeral is announced with aria-current.',
      },
    ];
  }
  if (pageOpts.chapters && pageOpts.hero == null) pageOpts.hero = true;
  fs.writeFileSync(path.join(target, 'index.html'), pageSource(title || 'Effect', pageOpts));
  fs.writeFileSync(
    path.join(target, 'build.mjs'),
    `import * as esbuild from 'esbuild';
await esbuild.build({ entryPoints: ['src/scene.js'], bundle: true, format: 'iife', target: 'es2020', outfile: 'dist/scene.js', minify: true });
`
  );
  fs.writeFileSync(
    path.join(target, 'package.json'),
    JSON.stringify({ name: 'design-effect-scene', private: true, type: 'module', scripts: { build: 'node build.mjs' }, dependencies: { three: '^0.180.0' }, devDependencies: { esbuild: '^0.25.5' } }, null, 2)
  );
  fs.writeFileSync(
    path.join(target, 'README.md'),
    `# ${title || 'Effect demo'}\n\n\`\`\`\nnpm install\nnode build.mjs\n# serve this folder, then open index.html\n\`\`\`\n\nEffects: ${effectsList.join(', ')}\n`
  );
  return ['src/scene.js', 'index.html', 'build.mjs', 'package.json', 'README.md', 'kit/', 'assets/'];
}

// --- perf probe -------------------------------------------------------------
// Measured, not estimated: load the built page in headless Edge, run a few
// frames, and read renderer.info. spawnSync(Edge) blocks this process, so the
// static server has to be a CHILD process — an in-process server could never
// answer the request Edge is waiting for.
const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p));

const PERF_PAGE = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;background:#111;overflow:hidden}canvas{position:fixed;inset:0;width:100%;height:100%;display:block}#perf{position:fixed;left:0;top:0;font:11px monospace;color:#0f0;background:#0008}</style>
</head><body><canvas id="scene"></canvas><pre id="perf"></pre>
<script src="dist/scene.js"></script>
<script>
setTimeout(function () {
  var o = { error: 'no __scene' };
  try {
    var s = window.__scene;
    if (s) {
      var i = s.renderer.info;
      var st = s.stats || {};
      o = {
        calls: st.calls,
        triangles: st.triangles,
        points: st.points,
        lines: st.lines,
        frames: st.frames,
        programs: i.programs ? i.programs.length : null,
        textures: i.memory.textures,
        geometries: i.memory.geometries,
        time: +s.time.toFixed(2)
      };
      if (st.calls == null) o.error = 'no frame rendered before the probe read';
    }
  } catch (e) { o = { error: String(e) }; }
  document.getElementById('perf').textContent = 'PERF ' + JSON.stringify(o);
}, 2500);
</script></body></html>`;

function measurePerf(dir) {
  const rel = path.relative(ROOT, dir).replace(/\\/g, '/');
  if (rel.startsWith('..') || path.isAbsolute(rel)) return { error: 'project is outside the repo root; cannot serve it' };
  if (!fs.existsSync(path.join(dir, 'dist', 'scene.js'))) return { error: 'no dist/scene.js — run `node build.mjs` first' };
  if (!EDGE) return { error: 'Edge not found' };

  const probe = path.join(dir, '_perf.html');
  fs.writeFileSync(probe, PERF_PAGE);
  const port = 8902;
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  // Wait for the child without blocking it: a child process sleep.
  spawnSync(process.execPath, ['-e', 'setTimeout(function(){}, 1400)']);
  let out;
  try {
    out = spawnSync(EDGE, [
      '--headless=new',
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      `--user-data-dir=${path.join(ROOT, '_probe', 'edge-perf')}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1440,900',
      '--virtual-time-budget=9000',
      '--dump-dom',
      `http://127.0.0.1:${port}/${rel}/_perf.html`,
    ], { encoding: 'utf8', timeout: 90000 });
  } finally {
    srv.kill();
    fs.rmSync(probe, { force: true });
  }
  const m = /PERF (\{[^<]*\})/.exec((out && out.stdout) || '');
  if (!m) return { error: 'probe produced no reading' };
  try { return JSON.parse(m[1]); } catch (e) { return { error: 'unreadable probe output' }; }
}

// --- preview server ---------------------------------------------------------
// A scaffold that does not open is a folder, not a product. The server has to be
// detached (this process may be a stdio MCP child), and the readiness probe runs
// in a CHILD process because spawnSync here would block us from ever answering.
const previews = new Map();
const PREVIEW_META = '.preview.json';

function sleepSync(ms) {
  // The MCP handler is synchronous; Atomics.wait is the one honest blocking sleep.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function bundleHash(abs) {
  const f = path.join(abs, 'dist', 'scene.js');
  if (!fs.existsSync(f)) return null;
  return createHash('sha256').update(fs.readFileSync(f)).digest('hex');
}

// Readiness that cannot lie: the port must serve THIS project's bundle, byte for
// byte. "Something answers on 8910" is how a stale preview, or another app's
// server, gets adopted — and later killed — by mistake.
function probeProject(port, abs) {
  const want = bundleHash(abs);
  if (!want) return false;
  const code = `const{createHash}=require('crypto');let n=0;const t=()=>{fetch('http://127.0.0.1:${port}/dist/scene.js').then(async r=>{if(!r.ok)throw 0;const b=Buffer.from(await r.arrayBuffer());process.exit(createHash('sha256').update(b).digest('hex')===${JSON.stringify(want)}?0:1)}).catch(()=>{if(++n>24)process.exit(1);setTimeout(t,150)})};t()`;
  return spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: 9000 }).status === 0;
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readMeta(abs) {
  const f = path.join(abs, PREVIEW_META);
  if (!fs.existsSync(f)) return null;
  try {
    const m = JSON.parse(fs.readFileSync(f, 'utf8'));
    return m && m.port ? m : null;
  } catch {
    return null;
  }
}

function startPreview(dir, open) {
  const abs = path.resolve(dir);
  if (!fs.existsSync(path.join(abs, 'dist', 'scene.js'))) {
    return { error: 'no dist/scene.js — run `node build.mjs` in the project first' };
  }
  // Reuse across processes: the pidfile is the source of truth, the map is just
  // a fast path. A stdio MCP call cannot see another call's memory. Reuse only
  // when the answering server provably serves THIS project.
  let cur = previews.get(abs) || readMeta(abs);
  if (cur && !probeProject(cur.port, abs)) cur = null;
  if (!cur) {
    for (let port = 8910; port < 8922; port++) {
      // Someone already serves this exact project (the author's own server):
      // adopt the port but never claim a pid we do not own.
      if (probeProject(port, abs)) {
        cur = { port, pid: null, adopted: true };
        break;
      }
      // detached: the server must outlive this process (stdio MCP children are
      // killed with their caller, and a preview that dies with the CLI is a lie).
      const proc = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
        cwd: abs,
        stdio: 'ignore',
        windowsHide: true,
        detached: true,
      });
      // The port must answer with our bytes AND the child must still be alive:
      // a dead child plus an answering port means the port was someone else's.
      if (probeProject(port, abs) && proc.exitCode === null) {
        cur = { port, pid: proc.pid };
        proc.unref();
        break;
      }
      try { proc.kill(); } catch {}
      sleepSync(120);
    }
    if (!cur) return { error: 'could not bind a port (8910-8921 all busy)' };
    previews.set(abs, cur);
    try {
      fs.writeFileSync(path.join(abs, PREVIEW_META), JSON.stringify({ ...cur, dir: abs, startedAt: new Date().toISOString() }));
    } catch {}
  }
  const url = `http://127.0.0.1:${cur.port}/`;
  if (open !== false) {
    // rundll32 opens the default browser with no console window (never a cmd
    // wrapper: a visible console on the owner's desktop is a hard rule).
    try {
      spawn('rundll32', ['url.dll,FileProtocolHandler', url], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
    } catch {}
  }
  return { url, port: cur.port, pid: cur.pid, dir: abs, adopted: !!cur.adopted };
}

function stopPreview(dir) {
  const abs = path.resolve(dir);
  const cur = previews.get(abs) || readMeta(abs);
  if (!cur) return { error: 'no preview registered for that project' };
  previews.delete(abs);
  // An adopted server is not ours to kill.
  if (!cur.pid) {
    try { fs.rmSync(path.join(abs, PREVIEW_META), { force: true }); } catch {}
    return { stopped: cur.port, note: 'external server left running' };
  }
  if (pidAlive(cur.pid)) {
    try { process.kill(cur.pid); } catch {}
    // Wait for the port to stop answering our bundle; a kill that returns does
    // not mean the socket is closed yet.
    for (let i = 0; i < 20 && probeProject(cur.port, abs); i++) sleepSync(150);
    const still = probeProject(cur.port, abs);
    if (still) {
      return { error: `pid ${cur.pid} was killed but ${cur.port} still serves this project — another process holds the port` };
    }
    try { fs.rmSync(path.join(abs, PREVIEW_META), { force: true }); } catch {}
    return { stopped: cur.port };
  }
  if (probeProject(cur.port, abs)) {
    return { error: `preview answers on ${cur.port} but pid ${cur.pid} is not running; leaving that process alone` };
  }
  try { fs.rmSync(path.join(abs, PREVIEW_META), { force: true }); } catch {}
  return { stopped: cur.port, note: 'already down' };
}

// --- docs site --------------------------------------------------------------
// Generated, never hand-written: folders in, pages out. Every built module gets
// a runnable demo beside its page, so the docs are also the marketing.
const DEMO_IDS = new Set([
  'relief-wall', 'media-dissolve', 'fireflies', 'bloom-split', 'fluid-ink', 'fish-ink',
  'matcap-rocks', 'glb-card', 'water-ripples', 'fast-scroll-extrude', 'dust-motes',
  'page-transition', 'foliage-wind', 'footer-scene', 'msdf-title', 'video-bulge', 'loader-bar', 'title-thickness', 'chapter-numbers',
]);
// DOM components have no scene layer: their demo is a hand-authored page in
// plugin/dom-legs/<id>/ (also the rig's fixture), not a scaffolded WebGL build.
const DOM_DEMO_IDS = new Set(['loader-bar', 'title-thickness', 'chapter-numbers']);

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const DOC_CSS = `
:root{--ink:#0f2b2b;--teal:#166464;--paper:#f4f1ea;--card:#fffdf8;--line:#ded8ca;--muted:#6b6a63}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 ui-serif,Georgia,serif}
header{padding:56px 32px 28px;max-width:1100px;margin:0 auto}
h1{font-size:40px;margin:0 0 6px;letter-spacing:-.01em}
.lede{color:var(--muted);max-width:62ch;margin:0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;max-width:1100px;margin:0 auto;padding:16px 32px 64px}
.card{display:block;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px 18px 16px;text-decoration:none;color:inherit;transition:transform .15s ease,border-color .15s}
.card:hover{transform:translateY(-2px);border-color:var(--teal)}
.card h2{font-size:19px;margin:0 0 6px}
.card p{margin:0;color:var(--muted);font-size:14px}
.badge{display:inline-block;font:12px/1 ui-monospace,monospace;letter-spacing:.04em;text-transform:uppercase;padding:4px 7px;border-radius:999px;border:1px solid var(--line);color:var(--muted);margin-right:6px}
.badge.built{color:#0c5c4a;border-color:#bcd8c9;background:#eefaf3}
.meta{max-width:1100px;margin:0 auto;padding:0 32px 8px;color:var(--muted);font-size:14px}
.wrap{max-width:1100px;margin:0 auto;padding:8px 32px 64px}
.back{color:var(--teal);text-decoration:none;font-size:14px}
table{border-collapse:collapse;width:100%;margin:12px 0 24px;font:14px/1.4 ui-monospace,monospace}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line)}
th{color:var(--muted);font-weight:500}
pre{background:#0f2b2b0a;border:1px solid var(--line);border-radius:10px;padding:12px;overflow:auto;font-size:13px}
.demo{width:100%;aspect-ratio:16/9;border:1px solid var(--line);border-radius:14px;background:#d9d7cf;overflow:hidden}
.demo iframe{width:100%;height:100%;border:0;display:block}
.sw{display:inline-block;width:22px;height:22px;border-radius:6px;border:1px solid var(--line);margin-right:6px;vertical-align:middle}
footer{max-width:1100px;margin:0 auto;padding:0 32px 64px;color:var(--muted);font-size:13px}
`;

function buildDocs(outDir, withDemos) {
  const out = insideRoot(outDir, 'out');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'effect'), { recursive: true });
  const list = effects.effects;
  const built = list.filter((e) => e.status === 'built');
  const demos = [];

  if (withDemos) {
    for (const e of built) {
      if (!DEMO_IDS.has(e.id)) continue;
      const dir = path.join(out, 'demos', e.id);
      if (DOM_DEMO_IDS.has(e.id)) {
        // Hand-authored fixture: a DOM component has no scene to scaffold. The
        // same folder is the rig's fixture, so the demo and the proof cannot
        // drift apart.
        const srcDir = path.join(HERE, 'dom-legs', e.id);
        if (fs.existsSync(srcDir)) {
          copyDir(srcDir, dir);
          demos.push(e.id);
        }
        continue;
      }
      const stack = e.id === 'relief-wall' ? ['relief-wall'] : ['relief-wall', e.id];
      // A dark wall is the only way dust motes can be read: on plaster they are
      // correctly almost invisible, which makes a pale demo a bad demo.
      const demoOpts = e.id === 'dust-motes'
        ? { tokens: { '--fx-surface': '#101418', '--fx-ink': '#9fe8dc' } }
        : e.id === 'foliage-wind'
          ? { lede: 'Painted foliage cards frame the page; each stem leans with the flow field, the pointer and the wind.' }
          : e.id === 'footer-scene'
            ? { scroll: false, hero: true, lede: 'A tagged model assembles at the end of the page: a plinth, an arch and three stones, addressed by name from one config.' }
            : {};
      writeProject(dir, stack, demoOpts, e.name);
      try {
        bundleScene(dir);
        demos.push(e.id);
      } catch {
        /* the demo page is still readable without its bundle */
      }
    }
  }

  const count = (s) => list.filter((e) => e.status === s).length;
  const cards = list
    .map((e) => {
      const tags = (e.tags || []).map((t) => `<span class="badge">${esc(t)}</span>`).join('');
      return `<a class="card" href="effect/${esc(e.id)}.html">
  <h2>${esc(e.name)}</h2>
  <p>${esc(e.oneLiner || '')}</p>
  <p style="margin-top:10px"><span class="badge ${esc(e.status)}">${esc(e.status)}</span>${e.cost ? `<span class="badge">${esc(e.cost)} cost</span>` : ''}${tags}</p>
</a>`;
    })
    .join('\n');

  fs.writeFileSync(
    path.join(out, 'index.html'),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hermes Web Design Immersion Studio — catalogue</title><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%231f6f6f'/%3E%3Ccircle cx='16' cy='16' r='5' fill='%23dfe3df'/%3E%3C/svg%3E"><link rel="stylesheet" href="style.css"></head><body><main id="content">
<header><h1>Hermes Web Design Immersion Studio</h1>
<p class="lede">${list.length} primitives studied: ${count('built')} built — 26 studio modules (23 scene + 3 DOM), plus the flowmap core and the packer tool — and ${count('recipe')} documented as recipes. Every module a still can show has a live demo; scroll-dolly is a camera input, proven in the chaptered template and by its uniform probe. Palette comes from the page tokens, not from the module.</p></header>
<p class="meta">${count('built')} built · ${count('recipe')} recipes · order is authored in <code>plugin/effects/&lt;id&gt;/meta.json</code> · <a href="looks.html">all looks →</a></p>
<div class="grid">
${cards}
</div>
<h2 id="tools" style="font-size:22px;margin:36px 0 8px">Use it from Hermes</h2>
<p class="meta">The registry is also an MCP server (<code>design-effects</code>, 11 tools). An agent can pick a look, scaffold it, audit it and hand off a deploy page without reading this site.</p>
<table style="margin:12px 0 18px"><tbody>
<tr><th><code>effects_list</code></th><td>the catalogue, filterable by tag or status</td></tr>
<tr><th><code>effect_describe</code></th><td>params, defaults, cost, degrade path and asset slots for one effect</td></tr>
<tr><th><code>templates_list</code></th><td>${templates.templates.length} page/hero templates and the 8-shape block vocabulary</td></tr>
<tr><th><code>effect_scaffold</code></th><td>a runnable project mounting one built effect</td></tr>
<tr><th><code>compose_scene</code></th><td>one scene module for a stack of effects</td></tr>
<tr><th><code>template_apply</code></th><td>scaffold a page template with its effects</td></tr>
<tr><th><code>pack_art</code></th><td>the six-level bake on an image</td></tr>
<tr><th><code>scene_audit</code></th><td>static checks plus measured draw calls/triangles, desktop or mobile tier</td></tr>
<tr><th><code>preview</code></th><td>serve a built project and open it; <code>stop</code> shuts it down</td></tr>
<tr><th><code>deploy_build</code></th><td>a deploy-ready page: hero copy, mobile gate, bundle, hand-off README</td></tr>
<tr><th><code>docs_build</code></th><td>regenerate this site from the folders</td></tr>
</tbody></table>
<p class="meta">Page shapes are arguments, not hand-authoring. A look is one call (<code>deploy_build { look: "ember" }</code>); <code>nav</code> and <code>contact</code> wire a set of surfaces together with <code>aria-current</code>; <code>routes</code> gives page-transition its in-page states; <code>chapters</code> gives chapter-numbers its <code>[data-chapter]</code> sections. Both together make the showcase shape. High-cost layers are gated off phones, and the page ships with a bundle so it runs when opened.</p>
<p class="meta">Resource-reading clients can read <code>design-effects://guide</code>, <code>://catalogue</code>, <code>://looks</code> and <code>://effect/&lt;id&gt;</code>; two prompts (<code>page-from-brief</code>, <code>pick-stack</code>) wrap the tool loop for an agent.</p>
<footer>Generated by <code>docs_build</code> from the folder registry. Technique is ours; the third-party relief art used in the study build is not shipped here.</footer>
</main></body></html>`
  );
  fs.writeFileSync(path.join(out, 'style.css'), DOC_CSS);

  for (const e of list) {
    // DOM components live in kit/src/ui; the old hardcoded effects/ path told a
    // reader to open a file that does not exist.
    const modulePath = {
      'loader-bar': 'kit/src/ui/loader.js',
      'title-thickness': 'kit/src/ui/title.js',
      'chapter-numbers': 'kit/src/ui/chapters.js',
    }[e.id] || `kit/src/effects/${e.id}.js`;
    const params = Object.entries(e.params || {});
    const paramRows = params.length
      ? params.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v.default)}</td><td>${esc(v.min)} … ${esc(v.max)}</td></tr>`).join('')
      : '<tr><td colspan="3">no parameters — behaviour is fixed</td></tr>';
    const assetRows = (e.assets || []).length
      ? e.assets.map((a) => `<tr><td><code>${esc(a.path)}</code></td><td>${esc(a.why || '')}</td></tr>`).join('')
      : '<tr><td colspan="2">no art slots — generated in the shader</td></tr>';
    const demo = demos.includes(e.id)
      ? `<h2 style="font-size:20px;margin:24px 0 8px">Live</h2>
<div class="demo"><iframe src="../demos/${esc(e.id)}/index.html" loading="lazy" title="${esc(e.name)} demo"></iframe></div>
<p class="meta" style="padding:8px 0 0"><a class="back" href="../demos/${esc(e.id)}/index.html">open full-screen →</a></p>`
      : '';
    fs.writeFileSync(
      path.join(out, 'effect', `${e.id}.html`),
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(e.name)} — design effects</title><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%231f6f6f'/%3E%3Ccircle cx='16' cy='16' r='5' fill='%23dfe3df'/%3E%3C/svg%3E"><link rel="stylesheet" href="../style.css"></head><body><main id="content">
<header><p><a class="back" href="../index.html">← all effects</a></p>
<h1>${esc(e.name)}</h1>
<p class="lede">${esc(e.oneLiner || '')}</p>
<p style="margin-top:12px"><span class="badge ${esc(e.status)}">${esc(e.status)}</span>${e.cost ? `<span class="badge">${esc(e.cost)} cost</span>` : ''}${(e.tags || []).map((t) => `<span class="badge">${esc(t)}</span>`).join('')}</p></header>
<div class="wrap">
<table><tbody>
<tr><th>status</th><td>${esc(e.status)}</td></tr>
<tr><th>cost</th><td>${esc(e.cost || '—')}</td></tr>
<tr><th>module</th><td><code>${esc(modulePath)}</code></td></tr>
<tr><th>degrade</th><td>${esc(e.degrade || '—')}</td></tr>
<tr><th>order</th><td>${esc(e.order)}</td></tr>
</tbody></table>
${demo}
<h2 style="font-size:20px;margin:24px 0 8px">Parameters</h2>
<table><thead><tr><th>name</th><th>default</th><th>range</th></tr></thead><tbody>${paramRows}</tbody></table>
<h2 style="font-size:20px;margin:24px 0 8px">Asset slots</h2>
<table><thead><tr><th>path</th><th>why</th></tr></thead><tbody>${assetRows}</tbody></table>
</div>
<footer>Generated from <code>plugin/effects/${esc(e.id)}/meta.json</code>.</footer>
</main></body></html>`
    );
  }

  // --- looks page ----------------------------------------------------------
  // A look is the product unit: stack + parameters + palette. Shown with real
  // swatches so the palette difference is visible without a WebGL demo per look.
  let looks = [];
  try {
    looks = JSON.parse(fs.readFileSync(path.join(HERE, 'registry', 'presets.json'), 'utf8')).looks || [];
  } catch {}
  if (looks.length) {
    const swatches = (p) =>
      ['--fx-ink', '--fx-accent', '--fx-cool', '--fx-surface']
        .map((k) => `<span class="sw" style="background:${esc((p.tokens || {})[k] || '#c9c4b8')}" title="${k}"></span>`)
        .join('');
    const cards = looks
      .map((p) => {
        const stack = (p.effects || []).map((id) => `<span class="badge">${esc(id)}</span>`).join('');
        const rows = Object.entries(p.params || {})
          .map(([id, kv]) => `<tr><td>${esc(id)}</td><td>${esc(Object.entries(kv).map(([k, v]) => `${k} ${v}`).join(', '))}</td></tr>`)
          .join('');
        return `<div class="card"><h2>${esc(p.name)}</h2><p>${esc(p.blurb)}</p>
  <p style="margin:12px 0 8px">${swatches(p)}</p>
  <p>${stack}</p>
  <table style="margin-top:12px"><tbody>${rows || '<tr><td colspan="2">defaults only</td></tr>'}</tbody></table>
  <p style="margin:12px 0 0"><code>deploy_build { look: "${esc(p.id)}" }</code></p></div>`;
      })
      .join('\n');
    fs.writeFileSync(
      path.join(out, 'looks.html'),
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Looks — Hermes Web Design Immersion Studio</title><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%231f6f6f'/%3E%3Ccircle cx='16' cy='16' r='5' fill='%23dfe3df'/%3E%3C/svg%3E"><link rel="stylesheet" href="style.css"></head><body><main id="content">
<header><p><a class="back" href="index.html">← catalogue</a></p><h1>Looks</h1>
<p class="lede">A look is a stack, a set of parameters and a palette — applied in one click in the studio, or one call at build time. Swatches are the actual <code>--fx-*</code> tokens the page ships with; the fourth is the surface that decides ink stain versus glow.</p></header>
<div class="grid">
${cards}
</div>
<footer>Generated from <code>plugin/registry/presets.json</code>.</footer>
</main></body></html>`
    );
  }

  return { pages: list.length, demos, looks: looks.length, out };
}

function handle(name, args) {
  switch (name) {
    case 'effects_list': {
      let list = effects.effects;
      if (args?.tag) list = list.filter((e) => (e.tags || []).includes(args.tag));
      if (args?.status) list = list.filter((e) => e.status === args.status);
      return json(list.map((e) => ({ id: e.id, name: e.name, status: e.status, cost: e.cost, tags: e.tags, oneLiner: e.oneLiner })));
    }
    case 'effect_describe': {
      const e = findEffect(args.id);
      return e ? json(e) : text(`No effect '${args.id}'. Known ids: ${effects.effects.map((x) => x.id).join(', ')}`);
    }
    case 'templates_list': {
      const list = args?.kind ? templates.templates.filter((t) => t.kind === args.kind) : templates.templates;
      return json({ blockVocabulary: templates.blockVocabulary, templates: list, counts: templates.counts });
    }
    case 'effect_scaffold': {
      const e = findEffect(args.id);
      if (!e) return text(`No effect '${args.id}'.`);
      if (e.status !== 'built') {
        return text(`${e.name} is a recipe, not a built module.\n\nTechnique: ${e.oneLiner}\nParams: ${JSON.stringify(e.params)}\nDegrade: ${e.degrade}\n\nScaffolding would ship a stub — pick a built effect (${effects.effects.filter((x) => x.status === 'built').map((x) => x.id).join(', ')}) or ask for the module to be built first.`);
      }
      const files = writeProject(args.target, [args.id], args.options || {}, e.name);
      return text(`Scaffolded ${e.name} into ${args.target}\nFiles: ${files.join(', ')}\n\nNext:\n  cd "${args.target}" && npm install && node build.mjs\n  then serve the folder and open index.html`);
    }
    case 'compose_scene': {
      const list = args?.effects?.length ? args.effects : ['relief-wall', 'flowmap', 'bloom-split'];
      const files = writeProject(args.target, list, args.options || {}, 'Composed scene');
      return text(`Composed ${list.join(' + ')} into ${args.target}\nFiles: ${files.join(', ')}\n\nNext:\n  cd "${args.target}" && npm install && node build.mjs`);
    }
    case 'template_apply': {
      const t = templates.templates.find((x) => x.id === args.id);
      if (!t) return text(`No template '${args.id}'. Known: ${templates.templates.map((x) => x.id).join(', ')}`);
      const built = t.effects.filter((id) => (findEffect(id) || {}).status === 'built');
      const missing = t.effects.filter((id) => (findEffect(id) || {}).status !== 'built');
      const files = writeProject(args.target, built.length ? built : ['relief-wall'], {}, t.name);
      return text(`Applied ${t.name} into ${args.target}\nWired: ${built.join(', ') || 'none'}\nRecipe-only (documented, not wired): ${missing.join(', ') || 'none'}\nFiles: ${files.join(', ')}\n\nBlocks: ${t.blocks.join(' · ')}`);
    }
    case 'pack_art': {
      const out = args.out || path.join(path.dirname(args.image), `${args.name}-pack`);
      const argv = [PACKER, args.image, '--name', args.name, '--out', out];
      if (args.relief) argv.push('--relief', String(args.relief));
      if (args.contrast) argv.push('--contrast', String(args.contrast));
      if (args.inset) argv.push('--inset', String(args.inset));
      const r = spawnSync(PY, argv, { encoding: 'utf8' });
      if (r.error) return text(`Could not run ${PY}: ${r.error.message}\nSet PK_PYTHON to a python with numpy+Pillow.`);
      return text(`${r.stdout || ''}${r.stderr || ''}\nPack: ${out}`);
    }
    case 'scene_audit': {
      const t = args.target;
      const report = [];
      let score = 0;
      const has = (f) => fs.existsSync(path.join(t, f));
      const read = (f) => (has(f) ? fs.readFileSync(path.join(t, f), 'utf8') : '');
      const html = read('index.html');
      const src = read('src/scene.js') || read('src/main.js');
      const files = [];
      const walk = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, e.name);
          if (e.isDirectory()) walk(p);
          else files.push(p);
        }
      };
      if (fs.existsSync(t)) walk(t);
      const bytes = files.reduce((n, f) => n + fs.statSync(f).size, 0);

      const checks = [
        ['canvas present', /<canvas/i.test(html), 'add a canvas element'],
        ['reduced-motion path', /prefers-reduced-motion/.test(src) || /prefers-reduced-motion/.test(read('kit/core/engine.js')), 'honour prefers-reduced-motion'],
        ['DPR capped', /setPixelRatio\(Math\.min/.test(read('kit/core/engine.js')) || /setPixelRatio\(Math\.min/.test(src), 'cap devicePixelRatio at ~1.75'],
        ['no third-party art', !files.some((f) => /reliefs\.glb$/.test(f)), 'ship only owned/generated assets'],
        ['bundle not absurd', bytes < 12 * 1024 * 1024, 'total weight under 12 MB'],
        ['build script', has('build.mjs'), 'add build.mjs'],
        [
          'palette from page tokens',
          !/createFluid\(|createFireflies\(|createDustMotes\(/.test(src) || /--fx-ink/.test(html),
          'declare --fx-ink / --fx-accent on :root (kit/src/core/tokens.js) instead of letting the module ship its own colours',
        ],
        [
          'chapter-numbers markup',
          !/createChapters\(/.test(src) || /data-chapter/.test(html),
          'chapter-numbers needs [data-chapter] sections in index.html, or the rail mounts inert',
        ],
      ];
      for (const [label, ok, fix] of checks) {
        if (ok) score++;
        report.push(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  → ${fix}`}`);
      }

      // --- measured perf (queue item 4) -------------------------------------
      const tier = args.tier === 'mobile' ? 'mobile' : 'desktop';
      const stack = [];
      if (/createRelief\(/.test(src)) stack.push('relief-wall');
      if (/createCards\(/.test(src)) stack.push('media-dissolve');
      if (/createFireflies\(/.test(src)) stack.push('fireflies');
      if (/createFluid\(/.test(src)) stack.push('fluid-ink');
      if (/createFishInk\(/.test(src)) stack.push('fish-ink');
      if (/createRockLandscape\(/.test(src)) stack.push('matcap-rocks');
      if (/createGLBCard\(/.test(src)) stack.push('glb-card');
      if (/createFooterScene\(/.test(src)) stack.push('footer-scene');
      if (/createMSDFTitle\(/.test(src)) stack.push('msdf-title');
      if (/createVideoBulge\(/.test(src)) stack.push('video-bulge');
      if (/createWaterRipples\(/.test(src)) stack.push('water-ripples');
      if (/createFastScrollExtrude\(/.test(src)) stack.push('fast-scroll-extrude');
      if (/createDustMotes\(/.test(src)) stack.push('dust-motes');
      if (/createNightRain\(/.test(src)) stack.push('night-rain');
      if (/createWetGround\(/.test(src)) stack.push('wet-ground');
      if (/createAmbience\(/.test(src)) stack.push('ambience');
      if (/createCandleGlow\(/.test(src)) stack.push('candle-glow');
      if (/createCandleRelight\(/.test(src)) stack.push('candle-relight');
      if (/createSteamPlume\(/.test(src)) stack.push('steam-plume');
      if (/createFoliage\(/.test(src)) stack.push('foliage-wind');
      if (/createPageTransition\(/.test(src)) stack.push('page-transition');
      // DOM components have no scene layer, but they are still part of what the
      // page ships; list them so the audit's stack matches the page's own copy.
      if (/createChapters\(/.test(src)) stack.push('chapter-numbers');
      // DOM components are layers too, but they add no draw calls; the audit
      // still lists them in the stack so a build that carries them says so.
      if (/createLoader\(/.test(src)) stack.push('loader-bar');
      if (/createTitle\(/.test(src)) stack.push('title-thickness');
      if (/new Post\(/.test(src)) stack.push('bloom-split');
      // A layer wrapped in `if (!MOBILE)` is not shipped to phones, so it does
      // not count against the mobile tier.
      const gated = /if\s*\(!MOBILE\)/.test(src);
      const costOf = (id) => (findEffect(id) || {}).cost || 'medium';
      const heavy = stack.filter((id) => costOf(id) === 'high');
      const heavyOnMobile = gated ? [] : heavy;

      // --- declared asset slots --------------------------------------------
      // Each effect's folder declares the files a project must ship for it to
      // run. A green audit with a missing slot is how "it renders nothing"
      // ships, so these are checks, not notes.
      const packMatch = /"pack"\s*:\s*"([^"]+)"/.exec(src);
      const packName = packMatch ? packMatch[1].split('/').filter(Boolean).pop() : 'demo';
      const slotRows = [];
      for (const id of stack) {
        const e = findEffect(id) || {};
        for (const slot of e.assets || []) {
          const rel = String(slot.path).replace('<pack>', packName);
          slotRows.push([`${id} ships ${rel}`, fs.existsSync(path.join(t, rel)), slot.why || 'declared asset slot']);
        }
      }
      for (const [label, ok, fix] of slotRows) {
        if (ok) score++;
        report.push(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  → missing (${fix})`}`);
      }

      const perf = measurePerf(t);
      const measured = !perf.error;
      const budget = tier === 'mobile' ? { calls: 40, triangles: 200000 } : { calls: 120, triangles: 1200000 };
      const perfChecks = [];
      if (measured) {
        perfChecks.push([`draw calls ≤ ${budget.calls} [${tier}] (measured ${perf.calls})`, perf.calls <= budget.calls, 'split the stack or cut a layer']);
        perfChecks.push([`triangles ≤ ${budget.triangles} [${tier}] (measured ${perf.triangles})`, perf.triangles <= budget.triangles, 'reduce geometry segments or instances']);
      }
      if (tier === 'mobile') {
        const note = heavyOnMobile.length
          ? ` (${heavyOnMobile.join(', ')})`
          : gated && heavy.length
            ? ` (${heavy.join(', ')} gated off)`
            : '';
        perfChecks.push([`no cinematic effect on mobile${note}`, heavyOnMobile.length === 0, 'refuse high-cost effects on the mobile tier, or gate them behind a MOBILE check']);
      }
      for (const [label, ok, fix] of perfChecks) {
        if (ok) score++;
        report.push(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  → ${fix}`}`);
      }
      const checkCount = checks.length + slotRows.length + perfChecks.length;

      const effectCount = (src.match(/engine\.add\(/g) || []).length;
      const perfLine = measured
        ? `Perf [${tier}]: ${perf.calls} calls · ${perf.triangles} triangles · ${perf.points} points · ${perf.textures} textures · ${perf.programs ?? '?'} programs (over ${perf.frames} frames)`
        : `Perf [${tier}]: NOT MEASURED — ${perf.error}`;
      return text(
        `Audit: ${t}\nScore ${score}/${checkCount} · ${files.length} files · ${(bytes / 1e6).toFixed(2)} MB\n\n` +
          report.join('\n') +
          `\n\nLayers mounted: ${effectCount}${stack.length ? ` (${stack.join(', ')})` : ''}\n${perfLine}\n` +
          (measured ? '' : 'Build the project first (node build.mjs); the perf probe loads dist/scene.js.\n') +
          `Note: draw calls are measured headless in SwiftShader; frame time is not asserted here — check FPS in a real browser before shipping.`
      );
    }
    case 'preview': {
      if (args.stop) {
        const r = stopPreview(args.target);
        return text(r.error ? r.error : `Preview stopped (port ${r.stopped}).`);
      }
      const r = startPreview(args.target, args.open !== false);
      if (r.error) return text(r.error);
      return text(`Preview: ${r.url}\nServing ${r.dir} on port ${r.port}. Stop with { "target": "${args.target}", "stop": true }.`);
    }
    case 'deploy_build': {
      const out = path.resolve(args.out);
      // A look supplies the stack, every parameter and the palette, so
      // "choose a look -> build -> hand off" is one call.
      let look = null;
      let lookIds = '';
      try {
        const lp = JSON.parse(fs.readFileSync(path.join(HERE, 'registry', 'presets.json'), 'utf8'));
        lookIds = (lp.looks || []).map((l) => l.id).join(', ');
        if (args.look) look = (lp.looks || []).find((l) => l.id === args.look) || null;
      } catch {}
      if (args.look && !look) return text(`No look '${args.look}'. Known looks: ${lookIds || '(presets.json missing)'}`);

      const wanted = args.effects && args.effects.length ? args.effects : (look ? look.effects : ['relief-wall', 'fluid-ink', 'bloom-split']);
      const unknown = wanted.filter((id) => !findEffect(id));
      if (unknown.length) return text(`Unknown effect(s): ${unknown.join(', ')}`);
      const recipes = wanted.filter((id) => findEffect(id).status !== 'built');
      const use = wanted.filter((id) => findEffect(id).status === 'built');
      if (!use.length) return text('No built effects in that stack.');

      const opts = { hero: true, mobileGuard: true };
      // Real page builds default to the one-shot asset-driven loader; only an
      // explicit loader:'demo' opts into the looping showcase.
      if (args.loader === 'demo') opts.loaderDrive = 'demo'; else opts.loaderDrive = 'assets';
      // The studio chassis is opt-in: only the surfaces gallery/demo pages ask
      // for it, and every branch that emits it is gated on this one value.
      if (args.chrome === 'surfaces') opts.chrome = 'surfaces';
      if (args.hud === true) opts.hud = true;
      if (args.grade && Array.isArray(args.grade.layers) && args.grade.layers.length) {
        opts.grade = {
          enabled: args.grade.enabled !== false,
          compare: 'off',
          layers: args.grade.layers.slice(0, 24),
        };
      }
      if (Array.isArray(args.nav) && args.nav.length) opts.nav = args.nav;
      if (args.contact) opts.contact = args.contact;
      if (Array.isArray(args.routes) && args.routes.length) opts.routes = args.routes;
      if (look) {
        opts.tokens = Object.assign({}, look.tokens || {});
        // The hero copy must describe the stack that actually shipped: the
        // default lede names ink and bloom, which a paper-cut page has neither of.
        opts.lede = look.blurb;
        for (const [id, kv] of Object.entries(look.params || {})) {
          for (const [k, v] of Object.entries(kv)) opts[id + '.' + k] = v;
        }
      }
      // Page-level overrides, applied after a look so an authored palette wins
      // over the look's defaults. They are stripped from PARAMS by sceneSource.
      if (args.tokens && typeof args.tokens === 'object') opts.tokens = Object.assign({}, opts.tokens || {}, args.tokens);
      if (args.params && typeof args.params === 'object') {
        for (const [k, v] of Object.entries(args.params)) {
          if (/^[a-z0-9-]+\.[a-zA-Z]+$/.test(k) && Number.isFinite(Number(v))) opts[k] = Number(v);
        }
      }
      if (typeof args.lede === 'string' && args.lede.trim()) opts.lede = args.lede;
      // The MSDF display line is scene data, not page copy: it travels in PARAMS
      // so the generator can hand it to msdf-title instead of the module default.
      if (typeof args.headline === 'string' && args.headline.trim()) opts.headline = args.headline.trim().slice(0, 80);
      if (typeof args.description === 'string' && args.description.trim()) opts.description = args.description;
      if (typeof args.canonical === 'string' && args.canonical.trim()) opts.canonical = args.canonical;
      // The pack is scene data: it must reach PARAMS (for PACK) and the asset
      // copier, or a page built from dropped art ships the demo pack instead.
      if (typeof args.pack === 'string' && args.pack.trim()) opts.pack = args.pack.trim();
      if (Array.isArray(args.chapters) && args.chapters.length) opts.chapters = args.chapters;
      writeProject(out, use, opts, args.title || (look ? look.name : 'Immersive page'));
      let scenePath;
      try {
        scenePath = bundleScene(out);
      } catch (e) {
        return text(`Scaffolded into ${out}, but esbuild failed:\n${String(e.message || e).slice(-400)}`);
      }
      // JS is cached for 7 days on the host and the URL never changes; the
      // bundle hash makes every deploy a new URL instead of a stale hit.
      const v = createHash('sha256').update(fs.readFileSync(scenePath)).digest('hex').slice(0, 8);
      const idxPath = path.join(insideRoot(out), 'index.html');
      fs.writeFileSync(
        idxPath,
        fs.readFileSync(idxPath, 'utf8').replace('src="dist/scene.js"', `src="dist/scene.js?v=${v}"`)
      );
      const bytes = fs.statSync(scenePath).size;

      const heavy = use.filter((id) => (findEffect(id) || {}).cost === 'high');
      fs.writeFileSync(
        path.join(out, 'README-DEPLOY.md'),
        `# ${args.title || 'Immersive page'} — deploy hand-off

Built by \`deploy_build\` from the design-effects folder registry.

- Stack: ${use.join(', ')}${recipes.length ? `\n- Not wired (recipes only): ${recipes.join(', ')}` : ''}
- Bundle: dist/scene.js ${bytes} B
- Art: assets/packs/<pack>/ (six-level bake) + plaster + noise
- Text: real DOM above the canvas (selectable, linkable, screen-reader reachable); the wrapper is pointer-events:none so the wall still feels the cursor
- Mobile: ${heavy.length ? `${heavy.join(', ')} is gated off under \`if (!MOBILE)\` — phones get the wall + bloom only` : 'no high-cost layer to gate'}
- Reduced motion: the engine reads prefers-reduced-motion; the fluid freezes to its seed tint and the pointer wanderer stops
- Palette: \`--fx-ink\`, \`--fx-accent\`, \`--fx-cool\`, \`--fx-surface\` on :root — re-palette in CSS, not in the shader

## Serve it

\`\`\`
cd ${path.basename(out)} && python3 -m http.server 8910
\`\`\`

Then hand this folder to \`cloud-deploy-dns\` / \`static-site-build-gate\`.
Nothing here is third-party art: only packer output and generated textures ship.
`
      );

      return text(
        `Deploy build: ${out}\n` +
          `Stack: ${use.join(', ')}${recipes.length ? ` (skipped recipes: ${recipes.join(', ')})` : ''}\n` +
          `Bundle: ${bytes} B · hero DOM text · ${heavy.length ? `${heavy.join(', ')} gated off mobile` : 'no mobile gate needed'}\n` +
          `Hand-off: ${path.join(out, 'README-DEPLOY.md')}\n` +
          `Next: scene_audit { target, tier: 'mobile' }, then preview { target }.`
      );
    }
    case 'studio_overview': {
      const newWorkspaces = [
        { id: 'compose', name: 'Compose', what: 'The existing live scene canvas, inspector, grade, page shape and build controls.' },
        { id: 'discover', name: 'Discover', what: 'Inspiration Atlas: source-linked patterns from the open WebGL tabs and linked works.' },
        { id: 'shader', name: 'Shader Lab', what: 'WebGL2 fragment-shader workbench with five original starters, compile errors, playback and export.' },
        { id: 'fluid', name: 'Fluid Lab', what: 'Interactive advection-ink playground with palettes, presets, splats and PNG capture.' },
        { id: 'review', name: 'Review & ship', what: 'Live preflight checks and Agent Bridge reading this server registry.' },
      ];
      return json({
        name: 'Hermes Immersion Studio',
        version: STUDIO_VERSION,
        mcpServer: 'design-effects',
        workspaces: newWorkspaces,
        studioOnly: ['Shader Lab experiments stay in the lab and do not enter scene files.', 'Fluid Lab is separate from the fluid-ink scene layer; it does not enter deploy_build.'],
        counts: {
          tools: TOOLS.length,
          effects: effects.effects.length,
          looks: readLooks().length,
          templates: templates.templates.length,
          inspirationPatterns: inspirations.patterns.length,
          inspirationInStudio: inspirations.patterns.filter((x) => x.status === 'studio').length,
          shaderStarters: shaders.shaders.length,
          fluidPresets: fluidCatalog.presets.length,
        },
        research: { captured: inspirations.captured, scope: inspirations.scope, note: inspirations.licenseNote },
        thisServer: '/mcp-info on the optional local API returns the live tool list used by Agent Bridge.',
      });
    }
    case 'inspirations_list': {
      const all = inspirations.patterns;
      if (args.id) {
        const one = all.find((x) => x.id === args.id);
        return one ? json(one) : text("No inspiration '" + args.id + "'. Use inspirations_list with no args to browse ids.");
      }
      const words = String(args.q || '').toLowerCase().split(/\s+/).filter(Boolean);
      const list = all.filter((x) => {
        if (args.status && x.status !== args.status) return false;
        if (args.category && x.category.toLowerCase() !== args.category.toLowerCase()) return false;
        if (!words.length) return true;
        const hay = [x.id, x.title, x.category, x.summary, x.why || '', x.next || '', ...(x.tags || []), ...(x.evidence || []).flatMap((e) => [e.label || '', e.detail || '', e.url || ''])].join(' ').toLowerCase();
        return words.every((word) => hay.includes(word));
      });
      return json({ total: all.length, shown: list.length, note: 'Summaries only. Call inspirations_list { id } for why, next step and every evidence link.', patterns: list.map((x) => ({ id: x.id, title: x.title, category: x.category, status: x.status, summary: x.summary, try: x.try || null, evidenceCount: (x.evidence || []).length })) });
    }
    case 'shader_list': {
      if (args.id) {
        const sh = (shaders.shaders || []).find((x) => x.id === args.id);
        return sh ? json(sh) : text("No shader '" + args.id + "'. Known: " + (shaders.shaders || []).map((x) => x.id).join(', '));
      }
      return json({ note: shaders.note, uniforms: shaders.uniforms, shaders: (shaders.shaders || []).map((x) => ({ id: x.id, name: x.name, tags: x.tags, blurb: x.blurb, lines: x.code.split('\n').length })) });
    }
    case 'fluid_presets': {
      return json(fluidCatalog);
    }
    case 'docs_build': {
      const outDir = args.out || path.join(ROOT, 'site');
      try {
        const res = buildDocs(outDir, args.demos !== false);
        return text(
          `Docs built: ${res.out}\n${res.pages} effect pages · ${res.demos.length} live demo(s)` +
            (res.demos.length ? `: ${res.demos.join(', ')}` : '') +
            `\nOpen ${path.join(res.out, 'index.html')}`
        );
      } catch (e) {
        return text(`docs_build failed: ${e && e.message ? e.message : e}`);
      }
    }
    default:
      throw new Error(`unknown tool ${name}`);
  }
}

// ---- --add <path|git-url> --------------------------------------------------
if (process.argv.includes('--add')) {
  const src = process.argv[process.argv.indexOf('--add') + 1];
  if (!src) {
    process.stderr.write('usage: node plugin/server.mjs --add <path|git-url>\n');
    process.exit(1);
  }
  const tmp = fs.mkdtempSync(path.join(ROOT, '_add-'));
  let dir = src;
  if (/^(https?:|git@)/.test(src)) {
    const r = spawnSync('git', ['clone', '--depth', '1', src, tmp], { encoding: 'utf8' });
    if (r.status !== 0) {
      process.stderr.write((r.stderr || 'git clone failed') + '\n');
      process.exit(1);
    }
    dir = tmp;
  }
  const metaPath = path.join(dir, 'meta.json');
  if (!fs.existsSync(metaPath)) {
    process.stderr.write('no meta.json in ' + dir + '\n');
    process.exit(1);
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  if (!meta.name || !meta.status) {
    process.stderr.write('meta.json needs name + status\n');
    process.exit(1);
  }
  const id = meta.id || path.basename(src).replace(/\.git$/, '').replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
  const dest = path.join(EFFECTS_DIR, id);
  fs.mkdirSync(dest, { recursive: true });
  for (const f of fs.readdirSync(dir)) {
    const from = path.join(dir, f);
    const to = path.join(dest, f);
    if (fs.statSync(from).isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
  if (dir === tmp) fs.rmSync(tmp, { recursive: true, force: true });
  process.stdout.write(`installed effect '${id}' → ${path.relative(ROOT, dest)}\nNext: restart the MCP child (or the studio HTTP server) so the catalogue reloads.\n`);
  process.exit(0);
}

// ---- optional HTTP mode (studio) -------------------------------------------
// ---- deploy zip ------------------------------------------------------------
// A build is a folder, and a folder only travels well on the machine that made
// it. The archive is written here instead of shelled out to a host archiver:
// Windows has none on PATH, and the API must not spawn binaries from a request.
// Entries are deflated (scene.js is half a megabyte of text) except formats
// that are already compressed, where deflate only costs time.
const ZIP_CRC = (() => {
  const t = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = ZIP_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
const ZIP_STORED = new Set(['.webp', '.png', '.jpg', '.jpeg', '.gif', '.avif', '.glb', '.gltf', '.zip', '.woff2', '.mp3', '.mp4', '.webm']);
function dosStamp(d) {
  // DOS time has a 2-second resolution and an epoch of 1980; anything older
  // clamps or Explorer reports the entry as 1979-invalid.
  const y = Math.max(d.getFullYear(), 1980);
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}
function zipDirectory(dir, opts = {}) {
  const maxFiles = opts.maxFiles || 4096;
  const maxBytes = opts.maxBytes || (256 << 20);
  const entries = [];
  let total = 0;
  const walk = (abs, rel) => {
    const kids = fs
      .readdirSync(abs, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of kids) {
      if (e.name === '.DS_Store' || e.name === 'Thumbs.db') continue;
      const a = path.join(abs, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        walk(a, r);
        continue;
      }
      if (!e.isFile()) continue; // symlinks/junctions are never followed out of the tree
      const st = fs.statSync(a);
      if (st.size > (64 << 20)) throw new Error(`${r} is over 64 MB; archive it by hand`);
      total += st.size;
      if (total > maxBytes) throw new Error(`build is over ${Math.round(maxBytes / 1048576)} MB`);
      entries.push({ rel: r, mtime: st.mtime, raw: fs.readFileSync(a) });
      if (entries.length > maxFiles) throw new Error(`over ${maxFiles} files; archive it by hand`);
    }
  };
  walk(dir, '');
  if (!entries.length) throw new Error('nothing to zip');

  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of entries) {
    const nameBuf = Buffer.from(f.rel, 'utf8');
    const stored = ZIP_STORED.has(path.extname(f.rel).toLowerCase());
    const packed = stored ? f.raw : zlib.deflateRawSync(f.raw, { level: 9 });
    const useDeflate = !stored && packed.length < f.raw.length;
    const data = useDeflate ? packed : f.raw;
    const crc = crc32(f.raw);
    const stamp = dosStamp(f.mtime);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed to extract
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(useDeflate ? 8 : 0, 8);
    local.writeUInt16LE(stamp.time, 10);
    local.writeUInt16LE(stamp.date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(f.raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // no extra field
    parts.push(local, nameBuf, data);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4); // version made by
    cd.writeUInt16LE(20, 6); // version needed
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(useDeflate ? 8 : 0, 10);
    cd.writeUInt16LE(stamp.time, 12);
    cd.writeUInt16LE(stamp.date, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(f.raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(0, 38); // external attrs: 0 = plain file
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  const buffer = Buffer.concat([...parts, cdBuf, end]);
  return { buffer, count: entries.length, raw: total };
}

// node plugin/server.mjs --http 8898
if (process.argv.includes('--http')) {
  const http = await import('node:http');
  const portIdx = process.argv.indexOf('--http');
  const port = Number(process.argv[portIdx + 1]) || 8898;

  const send = (res, code, obj) => {
    res.writeHead(code, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    });
    res.end(JSON.stringify(obj));
  };

  const server = http.createServer((req, res) => {
    // The studio is the only legitimate caller. A wildcard ACAO on a write API
    // is a drive-by file write; allow the local studio origins only.
    const origin = req.headers.origin;
    if (origin && /^http:\/\/(127\.0\.0\.1|localhost):(8899|8898)$/.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') return send(res, 204, {});
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, root: ROOT });
    if (req.method === 'GET' && url.pathname === '/registry') {
      return send(res, 200, { version: effects.version, source: effects.source, effects: effects.effects, templates: templates.templates, blocks: templates.blockVocabulary });
    }
    // Agent Bridge reads this live object. It is derived from the exact TOOLS
    // list served over stdio, so the displayed count cannot drift from reality.
    if (req.method === 'GET' && url.pathname === '/mcp-info') return send(res, 200, mcpInfo());
    if (req.method === 'GET' && url.pathname === '/packs') {
      const out = [];
      for (const base of [path.join(ROOT, 'assets', 'packs'), path.join(KIT, 'assets', 'packs')]) {
        if (!fs.existsSync(base)) continue;
        for (const d of fs.readdirSync(base)) {
          if (fs.existsSync(path.join(base, d, 'meta.json'))) out.push({ name: d, path: path.relative(ROOT, path.join(base, d)).replace(/\\/g, '/') });
        }
      }
      const seen = new Set();
      const unique = out.filter((p) => (seen.has(p.name) ? false : (seen.add(p.name), true)));
      return send(res, 200, { packs: unique });
    }
    if (req.method === 'POST' && url.pathname === '/pack') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const { name, dataUrl, relief, contrast, inset } = JSON.parse(body);
          if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(String(name || ''))) {
            return send(res, 400, { error: 'name must be a simple folder name' });
          }
          const m = /^data:image\/(\w+);base64,(.*)$/.exec(dataUrl || '');
          if (!m) return send(res, 400, { error: 'expected a data:image/...;base64 URL' });
          const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
          const tmp = path.join(ROOT, '_studio-uploads');
          fs.mkdirSync(tmp, { recursive: true });
          const src = path.join(tmp, `${name}.${ext}`);
          fs.writeFileSync(src, Buffer.from(m[2], 'base64'));
          const out = path.join(ROOT, 'assets', 'packs', name);
          const argv = [PACKER, src, '--name', name, '--out', out];
          if (relief) argv.push('--relief', String(relief));
          if (contrast) argv.push('--contrast', String(contrast));
          if (inset) argv.push('--inset', String(inset));
          const r = spawnSync(PY, argv, { encoding: 'utf8' });
          if (r.status !== 0) return send(res, 500, { error: (r.stderr || r.stdout || 'packer failed').slice(-400) });
          return send(res, 200, { pack: `assets/packs/${name}`, log: (r.stdout || '').slice(-300) });
        } catch (e) {
          return send(res, 500, { error: String(e.message || e) });
        }
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/segment') {
      // Point-prompted subject mask: the studio posts where the user clicked on
      // the dropped photo and the SAM pass writes subject.png into that pack.
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const { pack, x, y } = JSON.parse(body);
          if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(String(pack || ''))) {
            return send(res, 400, { error: 'pack must be a simple folder name' });
          }
          const dir = path.join(ROOT, 'assets', 'packs', pack);
          const src = path.join(dir, 'albedo.webp');
          if (!fs.existsSync(src)) return send(res, 404, { error: 'no albedo in that pack' });
          const segPy = path.join(ROOT, 'packer', 'point_segment.py');
          const venvPy = path.join(ROOT, 'packer', '.venv', 'Scripts', 'python.exe');
          if (!fs.existsSync(segPy) || !fs.existsSync(venvPy)) {
            return send(res, 503, { error: 'point segmentation is not set up (packer/point_segment.py + .venv)' });
          }
          const nx = Math.min(1, Math.max(0, Number(x)));
          const ny = Math.min(1, Math.max(0, Number(y)));
          const r = spawnSync(venvPy, [segPy, src, String(nx), String(ny), '--out', path.join(dir, 'subject.png')], { encoding: 'utf8' });
          if (r.status !== 0) return send(res, 500, { error: (r.stderr || r.stdout || 'segment failed').slice(-400) });
          const metaPath = path.join(dir, 'meta.json');
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
          meta.subject = 'subject.png';
          fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
          return send(res, 200, { subject: 'subject.png', log: (r.stdout || '').slice(-200) });
        } catch (e) {
          return send(res, 500, { error: String(e.message || e) });
        }
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/asset') {
      // Studio art drop for glb-card. Binary GLB only: a .gltf JSON points at a
      // .bin and a texture folder, and half of that arriving alone is a card
      // that renders nothing. Written under the PROJECT's assets/models, never
      // into the kit — the kit is the distributable, the model is the user's.
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const { name, dataUrl } = JSON.parse(body);
          if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(String(name || ''))) {
            return send(res, 400, { error: 'name must be a simple file name' });
          }
          const m = /^data:[^;,]*;base64,(.*)$/.exec(dataUrl || '');
          if (!m) return send(res, 400, { error: 'expected a data:...;base64 URL' });
          const buf = Buffer.from(m[1], 'base64');
          if (buf.length < 12) return send(res, 400, { error: 'file is too small to be a GLB' });
          if (buf.length > (32 << 20)) return send(res, 400, { error: 'model is over 32 MB' });
          if (buf.toString('ascii', 0, 4) !== 'glTF') {
            return send(res, 400, { error: 'not a binary GLB — export glTF-Binary; a .gltf needs its .bin and textures alongside' });
          }
          const dir = path.join(ROOT, 'assets', 'models');
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, name + '.glb'), buf);
          return send(res, 200, { path: `assets/models/${name}.glb`, bytes: buf.length });
        } catch (e) {
          return send(res, 500, { error: String(e.message || e) });
        }
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/compose') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const { effects: list, options, target, title } = JSON.parse(body);
          if (!target) return send(res, 400, { error: 'target required' });
          const t = String(target).replace(/\\/g, '/');
          try {
            insideRoot(t);
          } catch (e) {
            return send(res, 400, { error: String(e.message || e) });
          }
          const files = writeProject(t, list && list.length ? list : ['relief-wall'], options || {}, title || 'Studio scene');
          // "Build project" must produce a page that RUNS. writeProject emits the
          // source and build.mjs; without this bundle the built folder's
          // index.html requests dist/scene.js, gets a 404, and shows an empty
          // canvas — the studio's own Open button proved it.
          let scenePath;
          try {
            scenePath = bundleScene(t);
          } catch (e) {
            return send(res, 500, { error: 'bundled source written, but esbuild failed: ' + String(e.message || e).slice(-300), target: t, files });
          }
          const bytes = fs.statSync(scenePath).size;
          return send(res, 200, { target: t, files, bundle: { bytes } });
        } catch (e) {
          return send(res, 500, { error: String(e.message || e) });
        }
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/look') {
      // The studio composes in state; a look is the reusable product unit. Saving
      // one appends to the same presets.json the palette and deploy_build read.
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const { name, blurb, effects: fx, params, tokens } = JSON.parse(body);
          if (!name || !String(name).trim()) return send(res, 400, { error: 'name required' });
          if (!Array.isArray(fx) || !fx.length) return send(res, 400, { error: 'effects required' });
          const bad = fx.filter((id) => !findEffect(id) || findEffect(id).status !== 'built');
          if (bad.length) return send(res, 400, { error: 'not built: ' + bad.join(', ') });
          const cleanParams = {};
          for (const [id, kv] of Object.entries(params || {})) {
            if (!fx.includes(id) || typeof kv !== 'object' || !kv) continue;
            const nums = {};
            for (const [k, v] of Object.entries(kv)) if (Number.isFinite(Number(v))) nums[k] = Number(v);
            if (Object.keys(nums).length) cleanParams[id] = nums;
          }
          const cleanTokens = {};
          for (const [k, v] of Object.entries(tokens || {})) {
            if (/^--fx-(ink|accent|cool|surface)$/.test(k) && typeof v === 'string' && v.trim()) cleanTokens[k] = v.trim();
          }
          const presetsPath = path.join(HERE, 'registry', 'presets.json');
          const presets = JSON.parse(fs.readFileSync(presetsPath, 'utf8'));
          presets.looks = presets.looks || [];
          const id = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          const entry = { id, name: String(name).trim(), blurb: String(blurb || '').trim(), effects: fx, params: cleanParams, tokens: cleanTokens };
          const at = presets.looks.findIndex((l) => l.id === id);
          if (at >= 0) presets.looks[at] = entry;
          else presets.looks.push(entry);
          fs.writeFileSync(presetsPath, JSON.stringify(presets, null, 2) + '\n');
          return send(res, 200, { look: entry, updated: at >= 0, count: presets.looks.length });
        } catch (e) {
          return send(res, 500, { error: String(e.message || e) });
        }
      });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/zip') {
      // Studio → "Download .zip". The folder Open serves, as one file: a build
      // folder is the product, and the person who receives it is usually not on
      // this machine. Writes nothing; a read of the tree the studio just built.
      try {
        const abs = insideRoot(url.searchParams.get('target') || '', 'target');
        if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return send(res, 404, { error: 'no such build folder' });
        const z = zipDirectory(abs);
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${path.basename(abs)}.zip"`,
          'Content-Length': z.buffer.length,
          'Cache-Control': 'no-store',
          'X-Zip-Entries': String(z.count),
        });
        return res.end(z.buffer);
      } catch (e) {
        return send(res, 400, { error: String(e.message || e) });
      }
    }
    send(res, 404, { error: 'not found' });
  });
  server.listen(port, '127.0.0.1', () => process.stderr.write(`design-effects http on http://127.0.0.1:${port}\n`));
  // A client that fetches, then blocks its own event loop for seconds (the rig
  // and the probes screenshot between requests) leaves a keep-alive socket
  // idle across Node's default 5 s cut-off. The next fetch reuses a half-closed
  // connection and reads ECONNRESET — a gate flake that looks like a server
  // crash. Idle sockets cost nothing; hold them longer than any probe gap.
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
}

// ---- stdio JSON-RPC -------------------------------------------------------
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      continue;
    }
    handleMessage(msg);
  }
});

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

// ---- MCP resources + prompts ----------------------------------------------
// Tools are for acting; resources are for reading the catalogue without a tool
// call, and prompts are the two jobs an agent is actually asked to do. A client
// that only lists tools still works: these are additive capabilities.
function readLooks() {
  try {
    return JSON.parse(fs.readFileSync(path.join(HERE, 'registry', 'presets.json'), 'utf8')).looks || [];
  } catch {
    return [];
  }
}

/** One source of truth for Review's Agent Bridge and GET /mcp-info. */
function mcpInfo() {
  return {
    name: SERVER_INFO.name,
    version: STUDIO_VERSION,
    transports: ['stdio (NDJSON JSON-RPC)', 'optional studio HTTP API on 127.0.0.1:8898'],
    root: ROOT,
    tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, readOnly: t.annotations.readOnlyHint === true, destructive: t.annotations.destructiveHint === true })),
    resources: resourceList().length,
    prompts: PROMPTS.length,
  };
}

function guideText() {
  const all = effects.effects;
  const built = all.filter((e) => e.status === 'built').length;
  const recipes = all.filter((e) => e.status === 'recipe').map((e) => e.id);
  return `# design-effects

Studio ${STUDIO_VERSION}: Compose + Discover (Inspiration Atlas), Shader Lab, Fluid Lab and Review & ship.
New read-only tools: studio_overview, inspirations_list, shader_list, fluid_presets.
Resources: design-effects://inspirations, ://shaders, ://fluid-presets.
The labs are separate experiments; scene_audit and deploy_build contracts are unchanged.

${all.length} primitives: ${built} built, ${recipes.length} recipes (${recipes.join(', ')}).
25 studio modules (22 scene + 3 DOM) + the flowmap core + the packer tool = ${built} built;
19 have a standalone demo (scroll-dolly is a camera input).

## Tool loop
1. effects_list (filter tag/status) or effect_describe (params, cost, degrade, asset slots).
2. Pick a look (design-effects://looks) or a stack.
3. deploy_build { out, look?, effects?, title, tokens?, nav?, contact?, routes?, chapters?, hud? }.
4. scene_audit { target, tier: "desktop" } then tier: "mobile"; render the page headless; axe.
5. Publish is the owner gate. \`deploy_build\` writes a folder; it never uploads.

## Page shapes
- \`routes: [{ id, label?, eyebrow?, title, lede }]\` gives page-transition its in-page
  states ([data-fx-route] + [data-fx-to] links, swapped at the wipe's midpoint).
- \`chapters: [{ id, label?, eyebrow?, title, lede }]\` gives chapter-numbers its
  [data-chapter] sections and the numeral rail.
- Both together are the showcase shape: a route-swapped hero above chaptered sections.
- \`nav: [{ label, href, current? }]\` wires a set of deployed surfaces with aria-current.
- High-cost layers (fluid-ink, fish-ink) are wrapped behind \`if (!MOBILE)\` by the builder.

## Rules that are checks, not advice
- Hero copy must describe the stack that shipped; do not keep a lede that names ink
  and bloom on a foliage-only page.
- A recipe is returned as a technique, never scaffolded into a hollow module.
- Every scaffold ships its declared asset slots; scene_audit fails a missing pack.
`;
}

function resourceList() {
  const list = [
    {
      uri: 'design-effects://guide',
      name: 'How to build a page with design-effects',
      description: 'Counts, the tool loop, page shapes and the verification gate.',
      mimeType: 'text/markdown',
    },
    {
      uri: 'design-effects://catalogue',
      name: 'Effect catalogue',
      description: 'Every primitive with status, cost, tags and one-liner, plus templates and blocks.',
      mimeType: 'application/json',
    },
    {
      uri: 'design-effects://looks',
      name: 'Looks',
      description: 'Named stacks, parameters and palettes.',
      mimeType: 'application/json',
    },
    {
      uri: 'design-effects://inspirations',
      name: 'Inspiration Atlas',
      description: 'Source-linked patterns from the open WebGL tabs, with in-studio and roadmap status.',
      mimeType: 'application/json',
    },
    {
      uri: 'design-effects://shaders',
      name: 'Shader Lab starters',
      description: 'Original GLSL ES 3.00 starter shaders and their uniform contract.',
      mimeType: 'application/json',
    },
    {
      uri: 'design-effects://fluid-presets',
      name: 'Fluid Lab presets',
      description: 'Fluid Lab palettes, tuning presets and advection-only scope note.',
      mimeType: 'application/json',
    },
  ];
  for (const e of effects.effects) {
    list.push({
      uri: `design-effects://effect/${e.id}`,
      name: e.name,
      description: `${e.status} · ${e.cost || '—'} cost · ${e.oneLiner || ''}`.slice(0, 200),
      mimeType: 'application/json',
    });
  }
  return list;
}

function readResource(uri) {
  if (uri === 'design-effects://guide') return { mimeType: 'text/markdown', text: guideText() };
  if (uri === 'design-effects://catalogue')
    return {
      mimeType: 'application/json',
      text: JSON.stringify({ effects: effects.effects, templates: templates.templates, blocks: templates.blockVocabulary }, null, 2),
    };
  if (uri === 'design-effects://looks') return { mimeType: 'application/json', text: JSON.stringify(readLooks(), null, 2) };
  if (uri === 'design-effects://inspirations') return { mimeType: 'application/json', text: JSON.stringify(inspirations, null, 2) };
  if (uri === 'design-effects://shaders') return { mimeType: 'application/json', text: JSON.stringify(shaders, null, 2) };
  if (uri === 'design-effects://fluid-presets') return { mimeType: 'application/json', text: JSON.stringify(fluidCatalog, null, 2) };
  const m = /^design-effects:\/\/effect\/(.+)$/.exec(uri);
  if (m) {
    const e = findEffect(m[1]);
    return e ? { mimeType: 'application/json', text: JSON.stringify(e, null, 2) } : null;
  }
  return null;
}

const PROMPTS = [
  {
    name: 'page-from-brief',
    description: 'Build, audit and report one immersive page from a brief, without publishing it.',
    arguments: [
      { name: 'brief', description: 'What the page is for, its copy and any must-haves.', required: true },
      { name: 'look', description: 'Optional look id (design-effects://looks).', required: false },
    ],
    build: (a) => `Build one immersive page from this brief:

${a.brief || '(no brief supplied)'}

${a.look ? `Preferred look: ${a.look}.` : 'Pick a look from design-effects://looks (9 named stacks).'}

Use the design-effects tools: effects_list, effect_describe for anything you consider,
then deploy_build { out, look? or effects?, title, nav?, contact?, routes?, chapters?, hud? }.
Keep the hero copy truthful to the stack that ships. High-cost layers are gated off
phones by the builder. Then run scene_audit { target, tier: "desktop" } and tier: "mobile",
render the page headless, and run axe. Report draw calls, triangles, bundle bytes and any
violation. Do not publish — the owner gates the upload.`,
  },
  {
    name: 'pick-stack',
    description: 'Choose a stack of effects for an intent, with costs and a verification plan.',
    arguments: [{ name: 'intent', description: 'The feeling or job the page should do.', required: true }],
    build: (a) => `Choose a stack for this intent:

${a.intent || '(no intent supplied)'}

Read design-effects://catalogue (or call effects_list) and design-effects://looks, then name
the 2–4 modules that fit, their cost and degrade path, and what you left out and why.
Return a deploy_build call (effects + tokens + namespaced params) and the one risk you would
verify first (scene_audit tier, a frame diff, or reduced motion).`,
  },
];

// --- protocol (dual-era) ---------------------------------------------------
// 2024-11-05 clients still speak initialize-only; the 2026-07-28 draft adds
// server/discover, per-request _meta negotiation and resultType. Supporting
// both from one handler means an old client cannot be broken by a new field.
const PROTOCOL_VERSIONS = ['2026-07-28', '2025-06-18', '2025-03-26', '2024-11-05'];
const LATEST_PROTOCOL = PROTOCOL_VERSIONS[0];
const SERVER_INFO = { name: 'design-effects', version: STUDIO_VERSION };
const CAPABILITIES = {
  tools: { listChanged: false },
  resources: { listChanged: false, templates: true },
  prompts: { listChanged: false },
};

let sessionVersion = null; // settled by initialize; one client per stdio process

function requestedVersion(params) {
  const meta = params && params._meta;
  const v =
    (meta && (meta.protocolVersion || meta['io.modelcontextprotocol/protocolVersion'])) ||
    (params && params.protocolVersion) ||
    sessionVersion;
  return PROTOCOL_VERSIONS.includes(v) ? v : LATEST_PROTOCOL;
}

// Validate against the tool's own inputSchema before dispatch. Only DECLARED
// arguments are type-checked; extra keys are ignored (a client may pass through
// metadata, and rejecting them would be a compatibility trap).
function validateArgs(tool, args) {
  const a = args == null ? {} : args;
  if (typeof a !== 'object' || Array.isArray(a)) return ['arguments must be an object'];
  const schema = tool.inputSchema || {};
  const props = schema.properties || {};
  const problems = [];
  for (const key of schema.required || []) if (!(key in a)) problems.push(`missing required '${key}'`);
  for (const [key, value] of Object.entries(a)) {
    const spec = props[key];
    if (!spec || value == null) continue;
    const t = spec.type;
    if (t === 'string' && typeof value !== 'string') problems.push(`'${key}' must be a string`);
    if (t === 'number' && typeof value !== 'number') problems.push(`'${key}' must be a number`);
    if (t === 'boolean' && typeof value !== 'boolean') problems.push(`'${key}' must be a boolean`);
    if (t === 'array' && !Array.isArray(value)) problems.push(`'${key}' must be an array`);
    if (t === 'object' && (typeof value !== 'object' || Array.isArray(value))) problems.push(`'${key}' must be an object`);
    if (spec.enum && !spec.enum.includes(value)) problems.push(`'${key}' must be one of ${spec.enum.join(', ')}`);
    if (t === 'array' && Array.isArray(value) && spec.items && spec.items.type === 'string' && value.some((x) => typeof x !== 'string'))
      problems.push(`'${key}' must be an array of strings`);
  }
  return problems;
}

// Every result carries the negotiated version in _meta, so a client that speaks
// the draft can confirm per-request what the initialize handshake settled on.
function result(id, payload, params) {
  const version = requestedVersion(params);
  return send({
    jsonrpc: '2.0',
    id,
    result: { ...payload, _meta: { ...(payload && payload._meta ? payload._meta : {}), protocolVersion: version } },
  });
}

// In 2026-07-28 a list/read result is a CacheableResult: cacheScope + resultType
// + ttlMs are required fields, not hints. Nothing here is user-specific, so the
// scope is public; the TTL is a ceiling, not a promise (the catalogue only
// changes when the server restarts).
function cacheable(payload, ttlMs = 60000) {
  return { ...payload, cacheScope: 'public', resultType: 'complete', ttlMs };
}

function handleMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  }
  const { id, method, params } = msg;
  try {
    if (method === 'initialize') {
      sessionVersion = requestedVersion(params);
      return result(id, { protocolVersion: sessionVersion, capabilities: CAPABILITIES, serverInfo: SERVER_INFO }, params);
    }
    if (method === 'notifications/initialized') return;
    // Draft 2026-07-28 discovery: one call says what this server can do, so a
    // client does not have to infer it from the initialize capabilities alone.
    if (method === 'server/discover') {
      return result(
        id,
        cacheable(
          {
            protocolVersion: requestedVersion(params),
            supportedVersions: PROTOCOL_VERSIONS,
            serverInfo: SERVER_INFO,
            capabilities: CAPABILITIES,
            tools: TOOLS.map((t) => t.name),
            resources: resourceList().map((r) => r.uri),
            prompts: PROMPTS.map((p) => p.name),
          },
          60000
        ),
        params
      );
    }
    if (method === 'tools/list') return result(id, cacheable({ tools: TOOLS }, 60000), params);
    if (method === 'resources/list') return result(id, cacheable({ resources: resourceList() }, 60000), params);
    // Per-effect resources are one URI per id; the template names the shape
    // before a client reads the list (2025-06-18 and later).
    if (method === 'resources/templates/list')
      return result(
        id,
        cacheable(
          {
            resourceTemplates: [
              {
                uriTemplate: 'design-effects://effect/{id}',
                name: 'Effect spec',
                description: 'One catalogue entry: params, defaults, cost, degrade path, asset slots. Ids are listed by design-effects://catalogue.',
                mimeType: 'application/json',
              },
            ],
          },
          60000
        ),
        params
      );
    if (method === 'resources/read') {
      const uri = params?.uri;
      const r = readResource(uri);
      if (!r) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown resource: ${uri}` } });
      return result(id, cacheable({ contents: [{ uri, mimeType: r.mimeType, text: r.text }] }, 60000), params);
    }
    if (method === 'prompts/list')
      return result(
        id,
        cacheable(
          { prompts: PROMPTS.map(({ name, description, arguments: args }) => ({ name, description, arguments: args })) },
          60000
        ),
        params
      );
    if (method === 'prompts/get') {
      const p = PROMPTS.find((x) => x.name === params?.name);
      if (!p) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown prompt: ${params?.name}` } });
      return result(
        id,
        {
          resultType: 'complete',
          description: p.description,
          messages: [{ role: 'user', content: { type: 'text', text: p.build(params?.arguments || {}) } }],
        },
        params
      );
    }
    if (method === 'tools/call') {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${params?.name}` } });
      const problems = validateArgs(tool, params?.arguments);
      if (problems.length) {
        return result(
          id,
          {
            resultType: 'complete',
            isError: true,
            content: [{ type: 'text', text: `Invalid arguments for ${tool.name}: ${problems.join('; ')}` }],
          },
          params
        );
      }
      try {
        const out = handle(tool.name, params?.arguments || {});
        return result(id, { ...out, resultType: 'complete' }, params);
      } catch (e) {
        return result(
          id,
          { resultType: 'complete', isError: true, content: [{ type: 'text', text: 'Error: ' + String(e && e.message ? e.message : e) }] },
          params
        );
      }
    }
    if (method === 'ping') return result(id, {}, params);
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (e) {
    send({ jsonrpc: '2.0', id, error: { code: -32000, message: String(e && e.message ? e.message : e) } });
  }
}
