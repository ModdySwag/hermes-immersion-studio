# Shadertoy · Fluid Simulation · Reddit WebGL thread — research notes

Researcher: research-shader-fluid (subagent). Retrieved 2026-12-27 (Adelaide). Read-only external research; app code untouched; fresh headless Chromium context only (no Brave profile, no cookies, no Brave relaunch). Evidence scratch: `_research/_work-shader-fluid/` (e.g. `shadertoy-home.png`, `shadertoy-home.txt`).

## Ranked implementation candidates (strongest first)

| # | Candidate | Evidence status | Source |
|---|---|---|---|
| 1 | **GPU stable-fluids pipeline** with curl, vorticity confinement, divergence, Jacobi pressure solve, gradient subtract, velocity + dye advection; MIT-licensed, ~52 KB JS and 17 GPU programs — forkable. | **Observed** in public source. Exact defaults below. | [script.js](https://raw.githubusercontent.com/PavelDoGreat/WebGL-Fluid-Simulation/master/script.js) · [repo](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation) |
| 2 | **Labelled tuning panel** (dat.GUI, width 300) exposing quality/sim resolution/diffusion/pressure/vorticity/splat radius/shading/colour/pause + Random splats + Bloom/Sunrays/Capture folders. Good model for “basic first, advanced opt-in”. | **Observed** in source `startGUI()`; not clicked in a live browser this session. | [script.js](https://raw.githubusercontent.com/PavelDoGreat/WebGL-Fluid-Simulation/master/script.js) |
| 3 | **Post stack**: BLOOM on by default (8 mip iterations, threshold 0.6, soft knee 0.7), SUNRAYS on by default (weight 1.0), SHADING on by default; display merges dye + bloom + sunrays + dithering. | **Observed** in source config/render. | [script.js](https://raw.githubusercontent.com/PavelDoGreat/WebGL-Fluid-Simulation/master/script.js) |
| 4 | **Low-friction splat interaction**: drag splats using delta × SPLAT_FORCE, genuinely multi-touch (pointer per touch), random bursts on `Space` / Random splats button (5–24 splats), `P` toggles pause, hue cycles every 1/COLOR_UPDATE_SPEED. | **Observed** in source event handlers. | [script.js](https://raw.githubusercontent.com/PavelDoGreat/WebGL-Fluid-Simulation/master/script.js) |
| 5 | **PNG capture + optional transparent canvas**: screenshot renders at CAPTURE_RESOLUTION 512, flips Y, 8-bit normalises, downloads `fluid.png`; TRANSPARENT shows a checkerboard on-screen and skips opaque background in render. | **Observed** in source `captureScreenshot`, `render`, `drawCheckerboard`. | [script.js](https://raw.githubusercontent.com/PavelDoGreat/WebGL-Fluid-Simulation/master/script.js) |
| 6 | **Reddit lead — no-click fork with restyled menu**: rac22.github.io/fluidSim described as Pavel’s code changed “so you didn't have to click” and “bootstrapified the menu”. Promising onboarding tweak; not opened/verified by me. | **Reported by commenter** (user-reported, unverified). | [comment](https://www.reddit.com/r/webdev/comments/17gljde/whats_the_coolest_thing_youve_seen_using_webgl/k6hvoz2/) · [demo](https://rac22.github.io/fluidSim/) |
| 7 | **Reddit lead — scroll-forward fluid journey**: commenter’s aspiration to scroll through a site with the fluid “all around like … old geocies [geocities] mouse trails”; explicitly a “was thinking”, not built. Useful interaction concept only. | **Speculation by commenter**, not an observed feature. | [comment](https://www.reddit.com/r/webdev/comments/17gljde/whats_the_coolest_thing_youve_seen_using_webgl/k6hvoz2/) |
| 8 | **Reddit lead — baked people/shadows**: motleycrowd.live praised “particularly on baking the people and shadows”; touch worked on mobile, one iPhone 12 Pro user reported it “toasty af” after 60 s. Static-scene bake is the transferable idea; claims unverified. | **Reported by commenters**; site not inspected. | [site](https://www.motleycrowd.live/) · [comment](https://www.reddit.com/r/webdev/comments/17gljde/whats_the_coolest_thing_youve_seen_using_webgl/k6iaen6/) |
| 9 | **Reddit inspiration leads**: Three.js featured sites (mobile touch works; camera control narrowed), Lusion, alteredqualia.com, mrdoob.com, centrumpar.pl/terapiapar (“spectacular illustrations” — not confirmed WebGL). | **Named by commenters only**; destinations not opened. | [thread](https://www.reddit.com/r/webdev/comments/17gljde/whats_the_coolest_thing_youve_seen_using_webgl/) |

---

## A. WebGL Fluid Simulation (PavelDoGreat) — OBSERVED from public source

Retrieval: live page HTML `https://paveldogreat.github.io/WebGL-Fluid-Simulation/` (HTTP 200) references `dat.gui.min.js`, Google Analytics and `./script.js`. Immutable-at-retrieval `master` source fetched via raw.githubusercontent.com (HTTP 200, 51,849 chars). GitHub API: MIT, default branch `master`, 17,087 stars / 1,952 forks, pushed_at 2024-11-12T13:29:23Z. I did **not** interact with the rendered GUI; GUI labels/ranges come from `startGUI()` source, not a screenshot.

### Architecture / passes (as coded)
- Context: tries `webgl2` first (`alpha:true, depth:false, stencil:false, antialias:false, preserveDrawingBuffer:false`), then falls back to `webgl`/`experimental-webgl`. WebGL2 path requests `EXT_color_buffer_float`; linear filtering support is probed and drives fallbacks.
- Shader sources declared: 19 constants across vertex/fragment helpers; 17 `new Program(...)` instances (blur, copy, clear, color, checkerboard, bloomPrefilter, bloomBlur, bloomFinal, sunraysMask, sunrays, splat, advection, divergence, curl, vorticity, pressure, gradientSubtract). Advection program is reused for both velocity and dye.
- `step(dt)` order: curl → vorticity confinement (`config.CURL`) → divergence → clear pressure to `config.PRESSURE` → `PRESSURE_ITERATIONS` Jacobi pressure iterations → gradient subtract → velocity self-advection (`VELOCITY_DISSIPATION`, dt) → dye advection (`DENSITY_DISSIPATION`). This is the GPU Gems 38-style stable-fluids formulation.
- `render(target)`: optional bloom, optional sunrays (mask + rays + blur), background colour or checkerboard for transparent, then display material with keywords SHADING / BLOOM / SUNRAYS and optional dithering texture. Render is also used for screenshot target.
- Double-buffered FBOs (read/write swap after each pass); `resizeDoubleFBO` preserves read buffer via resize FBO.
- Mobile UA regex `/Mobi|Android/i`: DYE_RESOLUTION drops to 512; GUI starts closed. If linear filtering unsupported: DYE 512 and SHADING/BLOOM/SUNRAYS all off.
- Startup: `multipleSplats(random 5–24)` seeds the canvas.

### Config defaults (exact, `let config` block)
| Key | Default | GUI label (if exposed) and range |
|---|---|---|
| SIM_RESOLUTION | 128 | “sim resolution” choice 32/64/128/256 → `initFramebuffers` |
| DYE_RESOLUTION | 1024 (512 mobile/no-linear) | “quality”: high 1024, medium 512, low 256, very low 128 |
| CAPTURE_RESOLUTION | 512 | not exposed; used by screenshot |
| DENSITY_DISSIPATION | 1 | “density diffusion” slider 0–4.0 |
| VELOCITY_DISSIPATION | 0.2 | “velocity diffusion” slider 0–4.0 |
| PRESSURE | 0.8 | “pressure” slider 0–1.0 |
| PRESSURE_ITERATIONS | 20 | not exposed |
| CURL | 30 | “vorticity” slider 0–50, step 1 |
| SPLAT_RADIUS | 0.25 | “splat radius” slider 0.01–1.0 |
| SPLAT_FORCE | 6000 | not exposed |
| SHADING | true | checkbox (recompiles keywords) |
| COLORFUL | true | checkbox |
| COLOR_UPDATE_SPEED | 10 | not exposed |
| PAUSED | false | checkbox, `.listen()` |
| BACK_COLOR | {r:0,g:0,b:0} | “background color” colour picker (Capture folder) |
| TRANSPARENT | false | checkbox (Capture folder) |
| BLOOM | true | Bloom folder “enabled” |
| BLOOM_ITERATIONS | 8 | not exposed |
| BLOOM_RESOLUTION | 256 | not exposed |
| BLOOM_INTENSITY | 0.8 | Bloom “intensity” 0.1–2.0 |
| BLOOM_THRESHOLD | 0.6 | Bloom “threshold” 0.0–1.0 |
| BLOOM_SOFT_KNEE | 0.7 | not exposed |
| SUNRAYS | true | Sunrays folder “enabled” |
| SUNRAYS_RESOLUTION | 196 | not exposed |
| SUNRAYS_WEIGHT | 1.0 | Sunrays “weight” 0.3–1.0 |

Other GUI rows (exact names): “Random splats” (pushes random 5–24 onto splatStack); Capture folder “take screenshot” (`captureScreenshot`); big link buttons “Github”, “Twitter”, “Discord”, “Check out mobile app” (opens OneLink), plus an app-download promo modal after 20 s on mobile. dat.GUI instantiated `{width:300}`; page CSS sets `.dg { opacity: 0.9 }`.

### Interaction details (source)
- Mouse: `mousedown` on canvas allocates/finds pointer id −1; `mousemove` only splats while down; pointer coordinates normalised to canvas width/height with Y flipped (`1.0 - posY/canvas.height`); `mouseup` ends. Uses `scaleByPixelRatio` (devicePixelRatio).
- Touch: `touchstart`/`touchmove` call `preventDefault`, add a pointer per active touch (`pointers[i+1]`), identify by `touch.identifier`, allocate more on demand → true multi-touch splats. `touchend` on window releases by identifier.
- Splat: velocity impulse = pointer delta × `SPLAT_FORCE` (6000), then dye colour added at point with `SPLAT_RADIUS`. Each pointer-down gets fresh `generateColor()`: random hue, S=1, V=1, then ×0.15.
- Colour cycling: each frame `colorUpdateTimer += dt * COLOR_UPDATE_SPEED`; when ≥1 it resets and every pointer gets a new random colour (only if COLORFUL).
- Random splats: `multipleSplats(n)`: random pos, colour ×10, velocity delta = 1000 × (rand−0.5) each axis.
- Keyboard (window keydown): `KeyP` toggles `config.PAUSED`; `e.key === ' '` (space) pushes random 5–24 splats. Paused only skips `step(dt)`; rendering keeps running.
- Animation loop: `requestAnimationFrame(update)` computes dt, resizes canvas if needed, updates colours, applies splatStack + moved pointers, steps unless paused, renders to canvas.

### Capture / export details
- `captureScreenshot()`: creates RGBA half-float FBO at portrait/landscape-aware `getResolution(config.CAPTURE_RESOLUTION)` (512 base, longer side × aspect), renders scene into it, `gl.readPixels` float, flips rows vertically, clamps to 0–1 and scales to bytes, puts into a 2D canvas, `toDataURL()` then download as **`fluid.png`**. No user-facing resolution control.
- `getResolution(resolution)`: base `min` dimension = resolution, `max = resolution × aspect`, orientation chosen by drawing buffer dims. Good detail for HiDPI sizing.
- Capture when TRANSPARENT true: `render(target)` skips drawColor background (and checkerboard is only drawn for target == null), so PNG can be transparent. Bloom/sunrays still applied to dye before display.

### Licence / reuse boundary [LICENSE](https://raw.githubusercontent.com/PavelDoGreat/WebGL-Fluid-Simulation/master/LICENSE)
- **MIT**, “Copyright (c) 2017 Pavel Dobryakov”. Reuse/fork permitted with copyright + permission notice included in copies/substantial portions; software “as is”. Repo API confirms `spdx_id: MIT`. Add full notice to `THIRD-PARTY-NOTICES.md` if code is ported; rename UI/links that say Pavel’s Github/Twitter/Discord/mobile app, and don’t imply endorsement (trademark/attribution hygiene — my recommendation, not a licence term).
- README cites prior art/references: NVIDIA GPU Gems ch. 38 (`https://developer.nvidia.com/gpugems/gpugems/part-vi-beyond-triangles/chapter-38-fast-fluid-dynamics-simulation-gpu`), `https://github.com/mharrys/fluids-2d`, `https://github.com/haxiomic/GPU-Fluid-Experiments`. The MIT grant covers this repo’s code; those references are not automatically licensed for copying — derive from the MIT repo or check separately.
- Clean-room note: with MIT source available, a tracked fork/port with notice is the low-risk path; no need to re-derive the obvious config labels. Do not copy Pavel’s logo/branding or the mobile-app promo as if it were ours.

---

## B. Shadertoy — BLOCKED; nothing about the shader or site UI is verified

Attempted routes (all read-only, no account, no API key, no browser cookies):
1. `web_fetch` `https://www.shadertoy.com/` and `https://www.shadertoy.com/view/fXGGzG`: HTTP **403**, body 11 chars `Bad request`.
2. Fresh Playwright Chromium 151 headless, 1440×900, new context, no user profile, standard UA: homepage HTTP **403**, title **“Just a moment...”**, body “Performing security verification / This website uses a security service to protect against malicious bots… Ray ID a70104545b99ec7d”. Screenshot: `_research/_work-shader-fluid/shadertoy-home.png`; text `.txt`, HTML `.html`, responses `.responses.json`. Retry on `/view/fXGGzG` with 45 s wait did not complete inside the tool budget; no pass observed.
3. `https://www.shadertoy.com/api/v1/shaders/fXGGzG` (no key): HTTP 403 Cloudflare “Just a moment...” HTML, not JSON. Shadertoy’s howto appeared in web search only as a snippet: API keys are free but require a Shadertoy account with Silver or Gold status (`https://www.shadertoy.com/howto`, not directly readable here).
4. Wayback availability for `https://www.shadertoy.com/view/fXGGzG`: `{"archived_snapshots":{}}`; CDX exact and prefix: `[]`. **No archive copy exists** (as API-reported 2026-12-27).
5. Homepage does have captures: CDX shows 200-status capture 20240101004812 (length 62525) etc.; availability nearest 20261225102819. Fetching the `id_` snapshot returned archive.org **429** “suspected abusive bot traffic” rate-limit → could not read it. Not retried.
6. `r.jina.ai/https://www.shadertoy.com/view/fXGGzG` returned HTTP 200 but content is the Cloudflare 403 “Performing security verification / Incompatible browser extension or network configuration” page. `www-shadertoy-com.translate.goog/...` returned HTTP 400 error shell. Web search for `"fXGGzG"`, `"lil worm" shadertoy`, `site:shadertoy.com "lil worm"` found no relevant page (noise only). `archive.today` not tried before time check.

**Consequences for the build:**
- **Lil worm (`/view/fXGGzG`) is unresolved.** No title/author/date, code, passes, uniforms, channels, controls, tags/licence, or thumbnail was obtained. Do not report any of its specifics as observed. The only name available is “lil worm” from the tab title supplied by the lead.
- **Shadertoy homepage/gallery/editor feature list is also unobserved in this session.** I have not verified editor tabs, pass model, uniform/input names, gallery sorting, comments/forking or export options. Any such list in the build plan must be marked unverified prior knowledge and independently checked before being used as a parity claim.
- Unverified prior knowledge worth checking first once a route opens (NOT evidence, no URL claims beyond the site above): Shadertoy view pages traditionally expose Image/Common/Buffer A–D/Cubemap/Sound passes; shader inputs like `iResolution`, `iTime`, `iTimeDelta`, `iFrame`, `iMouse`, `iDate`, `iChannel0..N`, resolution/time arrays; editor has run/pause, rewind, FPS, render-resolution/scale and inputs/misc panels; social layer has likes, comments, tags, forks/remixes and embed links. Treat every item as a hypothesis to verify, not a finding.
- Next cheapest routes when unblocked: retry Wayback snapshot fetch later / via a different resolved archive host; check archive.today domains; try a fresh headed Edge/WebKit context once (not Brave, never user profile); or obtain a legitimate Shadertoy Silver/Gold API key from Moddy. Do not guess at the shader.

---

## C. Reddit thread via PullPush archive — OBSERVED archived data (dated snapshot)

Source APIs (no auth):
- Submission: `https://api.pullpush.io/reddit/search/submission/?ids=17gljde` → 1 row.
- Comments: `https://api.pullpush.io/reddit/search/comment/?link_id=17gljde&size=100&sort=asc` → **26 rows**; last `created_utc` 1767460525 (2026-01-03T17:15:25Z); `&after=1767460526` → 0 rows, so pagination complete. Two bodies are `[removed]`, one is `[deleted]`.
- Provenance: PullPush archive snapshot, **not live Reddit**; retrieved 2026-12-27. All returned comment `score` values are 1 and submission `num_comments` is 0, so archive scores/count are not usable as popularity evidence. Ordering not by score. Treat comments as dated user opinion, not fact.

Submission: **“What's the coolest thing you've seen using WebGL? I'll start”** by u/Repulsive-Focus1488, created 2023-10-26T01:58:16Z; selftext is just `https://paveldogreat.github.io/WebGL-Fluid-Simulation/`. Thread: https://www.reddit.com/r/webdev/comments/17gljde/whats_the_coolest_thing_youve_seen_using_webgl/

| Commenter · date | What they actually said (paraphrase/quote) | Named URL / technique |
|---|---|---|
| u/TrentaHost · 2023-10-26 | “just wasted 10 minutes playing around with that... pretty cool.” | OP fluid demo |
| u/nedal8 · 2023-10-26 (reply) | Started playing with “that code” a while back; “basically just made it so you didn't have to click and bootstrapified the menu.” Then: “Was thinking about making some site that you kinda scroll forward through while that was essentially all around like one of those old geocies mouse trails.” → **fork exists; scroll-forward idea was only contemplated.** | https://rac22.github.io/fluidSim/ (fork of fluid code); scroll-driven fluid trail concept |
| u/AmSoMad · 2023-10-26 | “Pretty much every single featured website on Three.js' front page.” Later says mobile works via touch screen; camera control narrowed on mobile; click/manipulate “the screen”; desktop easier. | https://threejs.org/ front-page featured demos; responsive touch + reduced mobile camera freedom |
| u/DiddlyDanq · 2023-10-26 | Likes motleycrowd.live “not just because it's visually good but also the optimizations they've used, particularly on baking the people and shadows.” | https://www.motleycrowd.live/ — baked people + shadows |
| u/water_bottle_goggles · 2023-10-26 (reply to AmSoMad) | “It worked perfectly on mobile, I just used my touch screen. WOW” | touch input on Three.js featured sites |
| u/indicava · 2023-10-26 (reply) | Works great on mobile but after 60 s on the site “made my iPhone 12 Pro toasty af lol…” | mobile GPU/thermal caveat (anecdote) |
| u/blindwombat + OP · 2023-10-26 | “That page uses 33MB of memory. Why is reddit using ten times that?” OP: “The page isn't using the memory is, your browser is. Google chrome on PC?” | Anecdotal memory comparison; neither measured by me; not a performance fact. |
| u/Chuck_Loads · 2023-10-26 (reply to AmSoMad) | “Everything Lusion puts out is just insane. Check their website.” | Lusion studio (no URL given in comment; commonly lusion.co — not verified) |
| u/acklavidian · 2023-10-26 | “Checkout some of these collections by threejs contributors. (Mr.doob is the creator of threejs)” | https://alteredqualia.com/ , https://mrdoob.com/ — collections of WebGL experiments; mr.doob = three.js creator |
| u/prjctbn · 2024-04-18 | After “It’s really nice with multi-fingers display” (replying to OP): links something “way less subtle but quite spectacular (illustrations on the website).” Malformed HTML in original. | https://centrumpar.pl/terapiapar — illustrations; **not confirmed WebGL** by me |
| u/ImportantDoubt6434 · 2023-10-26 | “I got anime girls into the web” | No named demo; not actionable |
| u/ReplacementLow6704 · 2023-10-26 | Uses fluid backgrounds for IG stories; OP says thanks. | Use-case evidence: fluid as background footage |
| u/rtynamm, u/KaliNode, u/Tech_wannab3, etc. | Questions (“how can I do this?”, “JavaScript and canvas… math behind it”) / banter / tipping | No additional demos |

Other dated rows: u/ReplacementLow6704 thanks OP; u/KaliNode “at least tip the dude”; removed rows u/k6irsen, u/nutd9x3, u/nuthio0; u/Alarmed_Two2801 (2026-01-03) “me too”. They add no features.

Licence/clean-room boundaries for Reddit leads: comments are opinions/links, not code or permission. Every linked demo/site keeps its own copyright/licence and terms; none was copied or opened here. Use them only as leads for inspiration; verify each destination’s source/licence before reuse. Brief attributed quotes above are evidence only.

## Sources (direct URLs)
- Fluid live page: https://paveldogreat.github.io/WebGL-Fluid-Simulation/
- Fluid source: https://raw.githubusercontent.com/PavelDoGreat/WebGL-Fluid-Simulation/master/script.js
- Fluid README: https://raw.githubusercontent.com/PavelDoGreat/WebGL-Fluid-Simulation/master/README.md
- Fluid licence: https://raw.githubusercontent.com/PavelDoGreat/WebGL-Fluid-Simulation/master/LICENSE
- GitHub repo metadata: https://api.github.com/repos/PavelDoGreat/WebGL-Fluid-Simulation
- Shadertoy home: https://www.shadertoy.com/ ; shader: https://www.shadertoy.com/view/fXGGzG ; API: https://www.shadertoy.com/api/v1/shaders/fXGGzG ; howto (search snippet only): https://www.shadertoy.com/howto
- PullPush submission: https://api.pullpush.io/reddit/search/submission/?ids=17gljde
- PullPush comments: https://api.pullpush.io/reddit/search/comment/?link_id=17gljde&size=100&sort=asc
- Reddit thread: https://www.reddit.com/r/webdev/comments/17gljde/whats_the_coolest_thing_youve_seen_using_webgl/
