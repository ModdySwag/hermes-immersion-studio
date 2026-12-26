# WebGL gallery research — notes-galleries

Captured **2026-12-27, 01:40–01:46 ACST (Australia/Adelaide)** for the Hermes Immersion Studio build upgrade (WebGL effects kit + browser studio + MCP server).

**Scope fence.** Read-only external research. All four galleries were fetched live with plain Python requests + lxml over public, unauthenticated HTTP GETs (generic desktop-Chrome UA; no cookies, no login, no Brave profile, no Brave relaunch, no Playwright). Only files written: this file and its companion catalog under _research; no app code was touched. All four galleries answered **HTTP 200** — no bot wall, archive, proxy or login was needed.

**Companion data:** [notes-galleries.catalog.json](./notes-galleries.catalog.json) — all **609** extracted rows (Awwwards 155, CSSDA 180, One Page Love 53, landing.love 221) with live URL, gallery detail URL, page number and facets/thumbnail/video metadata. Every row is OBSERVED from the live listing HTML on the capture date.

**Evidence labels**
- **OBSERVED** — present in the captured gallery HTML on 2026-12-27 (card, title, URL, filter option, meta description). "Live URL" is the outbound link printed by the gallery; it was **not** visited or tested.
- **GALLERY-REPORTED** — the gallery's own editorial description, tagline, "Elements" list or review. Useful and specific, but **not independently verified** on the work's live site.
- **INFERRED** — my proposed studio/effects-kit/MCP feature or implementation, derived from that evidence.
- **NOT DONE** — no live-site interaction testing was run (Playwright unused, no screenshots). Nothing below claims verified runtime behaviour, framework use, FPS, WebGL/WebGPU context, accessibility or reduced-motion support.

## Snapshot: counts, access and coverage (OBSERVED)

| Gallery | Listing URL | HTTP / bytes page 1 | Extracted | Published total / pagination | Inline shortlist below |
|---|---|---|---:|---|---:|
| Awwwards | https://www.awwwards.com/websites/webgl/ | 200 · 581,091 | **155** site cards from pages 1–5, 31/page (1 promoted tile per page skipped) | Numbers 1–5 + Next rendered; Next exists beyond page 5, reliable total not exposed in HTML | 41 |
| CSS Design Awards | https://www.cssdesignawards.com/website-gallery?feature=webgl | 200 · 48,874 | **180** from pages 1–10, 18/page | Pagination shows last page **153** ⇒ up to **2,754** entries (153×18; last page may be short) | 36 |
| One Page Love | https://onepagelove.com/tag/webgl | 200 · 52,399 | **53 = whole tag** (7 pages: 8/8/8/8/8/8/5) | Page copy "53 Real Examples" — matches extracted count | all 53 |
| landing.love | https://www.landing.love/collection/webgl/ | 200 · 265,947 | **221 = whole collection** (14 pages: 16/page, last 13) | Title says 220+; copy says "221 WebGL websites" — matches extracted count | 52 |

Detail pages fetched for concrete feature evidence: Awwwards 16, CSSDA 12, One Page Love 14, landing.love 12 = **54 detail pages** (gallery editorial pages, not the works' own sites).

---

## Strongest feature candidates, ranked for the studio / effects kit / MCP

Ranked by fit-for-build × distinctiveness × strength of evidence. Unless marked OBSERVED, the behaviour is **GALLERY-REPORTED**; the "Build" sentence is **INFERRED**.

1. **Scroll-state product story: exploded view → thermal → wireframe → cutaway → recipe → config.** *Chawan* — Awwwards. Tagline: "a matcha set that closes into one stoneware column. Scroll down and it opens in real-time 3D, piece by piece, until the tea is whisked and ready to drink." Elements list: loader and opening; 3D product explodes by scroll; thermal view by scroll; product details by scroll; 3D wireframe drawing by scroll; 3D cutaway with callouts; product reveal by scroll; hanging-scroll storytelling; sifting and pouring by scroll; whisking matcha by scroll; glaze switch and product overview; pre-order and reservation form; order-to-footer; footer. Tags: WebGL, Three.js, Nuxt.js. **Build:** a "Scroll Story" preset with named keyframed checkpoints (camera, explode distance, material mode, labels, DOM overlay) plus a state-chip strip and scrubber; MCP tools to list/seek checkpoints. **Source:** [Awwwards detail](https://www.awwwards.com/sites/chawan) · live https://chawanset.com/.
2. **DOM-anchored WebGL scenes ("portals"): keep Three.js scenes in sync with HTML layout.** *PORTALGL* — Awwwards + landing.love. Tagline: "An immersive site built entirely with PortalGL, a library that keeps Three.js scenes in sync with your HTML layout." landing.love meta: "PortalGL keeps WebGL scenes aligned with your HTML as the page scrolls, so you keep the renderer, the scenes and the loop"; its tags include Development, **Open Source**, 3D Website, Technology. Awwwards Elements: wireframe disc loader; rocket launch; holographic windows; black hole; live chat; rocket loading; nav pill; mobile menu pill-to-ticket; sound toggle; hanging receipt; wave footer; docs page. Tags: WebGL, Three.js, Next.js. **Build:** a scene registry binding a Three.js scene/object group to a DOM element; one renderer and loop; sync transforms on scroll/resize; DOM remains the content/accessibility layer; overlay real page chrome. MCP: attach/detach/list bound scenes. **Sources:** [Awwwards detail](https://www.awwwards.com/sites/portalgl) · [landing.love detail](https://www.landing.love/sites/portalgl/) · live https://portalgl.com. **Licence:** open-source is a gallery category only — verify the repo and licence before using.
3. **Cursor as a light source + accumulative "visit recap".** *Recto / Verso* — Awwwards. "A one-page exhibition of ordinary things for one visitor. Scroll through live WebGL rooms; at the end the sheet turns over and shows what you actually did." Elements: Lighter as a cursor; Burning through the page; A word for the empty room; He stops when you do; Stir as long as you like; Index and fly-through; The back of the sheet. Tags: WebGL, Three.js, Astro. **Build:** pointer position/luminance uniform driving a reveal/burn mask; idle detection to pause character motion; record dwell/pointer heat and render a "back of the sheet" session card. Cheap and memorable kit demo. **Source:** [Awwwards detail](https://www.awwwards.com/sites/recto-verso) · live https://recto.bratiiev.com/.
4. **Film-physics post-processing stack.** *Latent — A Film Physics Engine* — CSSDA (Special Kudos, Dec 23). "GPU film physics engine recreating halation, grain and weave/flicker from real scans." **Build:** a post-FX chain named "Film Physics": halation threshold/tint, grain amount/size, gate weave (sub-pixel jitter), flicker, with one-click bypass. Applies to every other effect preset. **Source:** [CSSDA detail](https://www.cssdesignawards.com/sites/latent-a-film-physics-engine/51123/) · live https://latentfilm.com.
5. **Style-pack switcher + time-of-day lighting + timeline/speed scrub + POI labels.** *Ultralight: Fly over Pokhara* — Awwwards. Elements: terrain swatch loading bar; painted 3D terrain; "Painted and Realistic style picker"; time of day lighting; landmark labels and cards; flight timeline and speed control; flythrough over Pokhara and the Annapurnas. Tags include WebGL, Three.js, GLSL. **Build:** "Style Packs" swapping materials/palettes; time-of-day presets driving lights/fog/sky; timeline with speed multiplier; annotation pins; loader previews swatches. MCP: set_style, set_time_of_day, seek_timeline. **Source:** [Awwwards detail](https://www.awwwards.com/sites/ultralight-fly-over-pokhara) · live https://ultralight.alexstreza.dev.
6. **Object archive with Wave/Shelf view toggle and object-continuous transitions.** *DISC™ — 3D CD Archive* — Awwwards. "An interactive WebGL archive of 16 fictional CDs … Browse Wave or Shelf view, open jewel cases in 3D, and explore audio, notes, and timelines." Elements: wireframe 3D jewel-case preloader; interactive 3D CD stack, Wave & Shelf views; interactive 360° jewel case & open-lid; interactive spinning-CD 404; elastic overscroll wordmark; seamless 3D CD spin page transition; 3D CD stack scroll and curved year timeline. Tags: WebGL, Three.js, Blender. **Build:** a "3D Object Browser" effect — one item dataset rendered in alternate layouts, inspect/open-lid transition, shared-element page transition, object-themed loader and 404. **Source:** [Awwwards detail](https://www.awwwards.com/sites/disctm-3d-cd-archive) · live https://discarchive.art/.
7. **Raking-light dark-room art gallery with guide + audio tour.** *Caravaggio Immersive Gallery* — CSSDA. "Caravaggio's 64 paintings in seven dark rooms, revealed by a raking light, with an AI guide and audio tour in five languages." **Build:** pointer/device-tilt raking-light reveal shader on artwork planes, dark-room transitions, room/chapter nav, narration player with transcript/i18n. Reusable "Exhibit" template. **Source:** [CSSDA detail](https://www.cssdesignawards.com/sites/caravaggio-immersive-gallery/51045/) · live https://caravaggiogallery.art.
8. **On-device face-tracked avatar studio.** *Broadside 2037 — Avatar Studio* — Awwwards. "Wear your avatar: your face drives a 3D anime character live on camera, fully on-device. Snap, pose, then enter the solarpunk novel and game where you're the hero." Elements: "Wear It: live face-tracked avatar studio"; "Armoury: click any item to wear it"; pick-your-hero covers; built-in game. Tags: WebGL, Three.js, Vanilla JS. **Build:** opt-in webcam → facial landmarks → avatar rig/blendshapes; accessory slots; snapshot/pose card. Keep frames local; no upload. Heavy — prototype after core. **Source:** [Awwwards detail](https://www.awwwards.com/sites/broadside-2037-avatar-studio) · live https://broadside2037.com/.
9. **Live-data dashboard that becomes a playable game.** *Shopify Live Globe 2026* — Awwwards. "Explore realtime sales on Shopify during the Black Friday 2026 weekend in this immersive dashboard and multiplayer skateboarding game." Elements: multiplayer skateboard experience; dashboard-to-game transition; character customizer; realtime sales dashboard; realtime data integrated in game; mobile game and dashboard; countdown; map flythrough. Tags: WebGL, Three.js, React. **Build:** a "data bridge" binding numeric fields to shader/text nodes; scene-mode morph; avatar presets. Backend-heavy; showcase-only for now. **Source:** [Awwwards detail](https://www.awwwards.com/sites/shopify-live-globe-2026) · live https://bfcm.shopify.com/2026.
10. **Press-and-hold reveals, custom cursors, preloader personality, shake gesture.** *Resn* (One Page Love): six sections where "you hold your cursor down to load the interactive animations"; top-right reveals the menu. *Sneaky Santa* (One Page Love): "snatch" preloader, falling snow, mitten custom cursor, shake Santa to retrieve presents. *Aristide Benoist* (One Page Love): birth/copyright year built into the preloader. *Wowww studio*: rotating testimonials and a "contact mailbox". **Build:** "hold to reveal" effect (radial progress ring, release cancels), cursor packs, preloader templates (year counter, snatch), DeviceMotion shake trigger, cursor-following snow layer. **Sources:** https://onepagelove.com/resn · https://onepagelove.com/sneaky-santa · https://onepagelove.com/aristide-benoist-2019 · https://onepagelove.com/wowww-studio.
11. **3D typography FX: HTML/CSS-styled text in 3D, iridescent lettering, particles.** *ultra-text* — landing.love: "an ultra-fast, razor-sharp text library for Three.js: style text with real HTML and CSS, then render it in 3D with WebGPU"; tags 3D Website, Development, **Open Source**, Typography. *Wowww studio* — One Page Love: iridescent 3D lettering, particles, playful scroll-driven transformations, black canvas with chrome details. **Build:** a Text FX family — per-letter transforms, extruded 3D text with CSS-like styling (WebGPU path, WebGL fallback), iridescent/chrome environment material, particle layer. Verify licences and browser support. **Sources:** [landing.love detail](https://www.landing.love/sites/ultra-text/) · https://onepagelove.com/wowww-studio.
12. **Window-blinds reveal + day/night lighting controls.** *Sam Peitz* — One Page Love. "opens through adjustable window blinds, a changing time-of-day environment, lighting controls, and sparse monospaced text." **Build:** "Blinds" intro transition (slat count, angle, open amount; pointer/slider driven) over a day/night sky; expose lighting as studio controls. **Source:** https://onepagelove.com/sam-peitz · live https://www.sam-peitz.com/.
13. **Magnifier lens + auto-running story + hover-swap editorial rows.** *onsenSPA Niseko* — Awwwards. Elements: frost melts into warmth; hand scroll that runs itself to the full; magnifier on the hand scroll dives into it; treatment rows that swap the picture on hover; aerial film hero with bilingual title; time-of-day chapters; booking + tabbed FAQ + frost creeping; opening hours drawn as a line over room photos; brush-written headline and text reveal. Tags: WebGL, Astro. **Build:** lens zoom effect; auto-scrolling story inset; list-row hover swaps a pinned preview (also a model interaction for the inspiration browser); ambient scroll progress. **Source:** [Awwwards detail](https://www.awwwards.com/sites/onsenspa-niseko) · live https://onsenspa-niseko.com/.
14. **3D stage planner and console-style service pages.** *Audiolab* — CSSDA. "AV company as a live show: scenes inspired by its own events, a 3D stage planner and service pages that play like real consoles." **Build (inferred from one sentence):** configurator template — place fixtures/objects on a 3D stage with lighting preview; page chrome behaves like hardware controls. **Source:** [CSSDA detail](https://www.cssdesignawards.com/sites/audiolab/51246/) · live https://audiolab.gr/en/.
15. **Endless-plane faceted photo field with place-reactive score.** *Elsewhere* — CSSDA. "Travel photos on an endless plane. Sort them by hour, country, colour or motif, and the music follows the place." **Build:** infinite pan/scroll plane of cards; facet sort tweens to new layout targets; per-place audio mood. Possible "Explore as field" mode for the inspiration browser. **Source:** [CSSDA detail](https://www.cssdesignawards.com/sites/elsewhere/51245/) · live https://www.gampert.io/elsewhere.

### Also specific, worth mining (all GALLERY-REPORTED)

- **4mg — The Underground World** (CSSDA): "The weight of an ant. The weight of a city. A six-act WebGPU film & game: steer a 4 mg ant into a city nobody planned." — https://www.cssdesignawards.com/sites/4mg/51249/ · live https://www.4mg.au. Signal: a shipping site explicitly described as WebGPU.
- **Monolith** (Awwwards): interactive 3D story where every marketplace becomes a shipping container — click to stack orders/stock/chats into one tower, then scroll the journey; elements include dotted-globe delivery network, highway delivery scroll story, wireframe truck footer with cursor glow, "Dear Monolith" letter contact form; tags WebGL, Three.js. — https://www.awwwards.com/sites/monolith-2 · live https://monolith.odama.io/.
- **SILENCIO SUPERMARKET** (Awwwards): "A 3D store in the browser where each aisle, shelf and label tells part of the story. Share the space with other visitors." Elements: loading screen, transitions, products, cart, multiplayer, studio, camera, vault; tags WebGL, Three.js, Blender, Next.js. Multiplayer — heavy. — https://www.awwwards.com/sites/silencio-supermarket · live https://silencio.es/supermarket.
- **Window to Mars** (CSSDA, Special Kudos): "A real-time window onto Mars: follow NASA rovers, 360° panoramas and 3D flyovers, built from live NASA data, in 8 languages." — https://www.cssdesignawards.com/sites/window-to-mars/50690/ · live https://www.windowtomars.com/.
- **Unhued** (CSSDA, WOTD Dec 22): short exploration game in a forest drained of colour; find companions and bring its colour back; PC only. Elements include "Light Elements", game UI, select screen. — https://www.cssdesignawards.com/sites/unhued/50945/ · live https://unhued.4wide.jp/en/.
- **VEYL / NACRE** (Awwwards): interactive archive of an imagined spider colony; scroll-driven films and 3D studies follow silk from burrow to garments, objects and a robotic spinner; tags WebGL, GSAP, Three.js. — https://www.awwwards.com/sites/veyl-nacre · live https://veylnacre.com.
- **Lantern Valley** (Awwwards): cozy adventure, "20+ hours of gameplay", made with three.js and WebGPU; miniature valley scenes (windmill, glowing mushrooms, campfire, beacon); tags WebGL, Three.js, GSAP. Good WebGPU signal. — https://www.awwwards.com/sites/lantern-valley · live https://lanternvalley.vercel.app.
- **HEDROOM™** (One Page Love): "a live scroll experience, moving through a sparse white 3D environment containing pixelated sculptures, low-poly objects, and soft neon-colored light forms." — https://onepagelove.com/hedroom · live https://www.hedroom.fm/.
- **GoodBytes** (One Page Love): "As you scroll he moves around the screen while he casts WebGL magic on his keyboard (and your screen). It's interactive, fun SFX." — https://onepagelove.com/goodbytes · live https://www.goodbytes.be/.
- **Flashform** (One Page Love): acidic lime green against near-black, fragmented oversized typography, luminous 3D objects, "dramatic (fun) scroll-controlled transitions". — https://onepagelove.com/flashform · live https://flshfrm.com.
- **Oat The Goat** (One Page Love): interactive story teaching children empathy/acceptance/tolerance, commissioned by New Zealand's Ministry of Education; custom score by Tane Upjohn-Beatson. — https://onepagelove.com/oat-the-goat.
- **Solare** (One Page Love): Solare typeface specimen in multiple scenarios "all brought to life as you scroll". — https://onepagelove.com/solare · live https://casadisolare.com/.
- **Sonic Blocks** (One Page Love): "interactive WebGL based One Pager" for the Sonic Blocks startup by Unseen Studio. — https://onepagelove.com/sonic-blocks.
- **Third Dimension Headphones** (One Page Love): fictitious 3D headphones product landing page by Ivan Karabaniuk; "sample the interactive noise cancelling demo". — https://onepagelove.com/third-dimension-headphones.
- **After Us** (CSSDA): immersive cinematic experience of a world after humanity, where nature reclaims Earth. — https://www.cssdesignawards.com/sites/after-us/51234/ · live https://afterus.30fps.studio/.
- **Continuance** (landing.love): near-future thriller novel by Chris Bennett; tagged Books, 3D Website, Art. — https://www.landing.love/sites/continuance/ · live https://continuance.ai/.
- **Sony Walkman** (landing.love): unofficial tribute to the history and models of the Sony Walkman; tagged Technology, Hardware, Music, Design. — https://www.landing.love/sites/sonywalkman/ · live https://sonywalkman.aiziza.com/.
- **Obys® Experiment Space** (landing.love): "a living archive of unpublished concepts, experiments, and side projects" from the Obys design studio. — https://www.landing.love/sites/experiment-obys/ · live https://experiment.obys.agency/.
- **Spherical Waves** (landing.love): landing pages with "vivid 3D animations, atmospheric soundscapes and playful interactions". — https://www.landing.love/sites/sphericalwaves/ · live https://sphericalwaves.com/.
- **The BrAIn** (CSSDA, WOTD Dec 24): website for an AI installation that gave form to collective intelligence of Digital Design Days; description only, little interaction detail captured. — https://www.cssdesignawards.com/sites/the-brain/50972/ · live https://thebrain.aquest.it/.

---

## Gallery-by-gallery browsing evidence (for the studio's inspiration browser)

### Awwwards — https://www.awwwards.com/websites/webgl/

**OBSERVED.** 32 li.collectable per listing page = 31 real site cards + 1 promoted tile with no link (skipped). Card hover overlay shows "WEBSITE" + work title, a VOTE NOW button, an external-link arrow and a collect/bookmark icon; cards also carry PRO and award badges. Pagination "1 2 3 4 5 Next". Five pages fetched → 155 entries; Next existed past page 5, and no reliable total was shown in captured HTML (the page contains data-search-results="3711" but that reads like a global search count — do not cite it as the WebGL total).

**Facet system (OBSERVED).** Searchable dropdown panels inside the nav: **Awards** (12 options: Sites of the Day / Month / Year, Developer, Honorable Mention, Nominees, Typography Honors, No-code Honors, E-commerce Honors, Product Honors, Portfolio Honors, Business & Services Honors) · **Category** (27: Architecture, Art & Illustration, Business & Corporate, Culture & Education, Design Agencies, E-Commerce, Events, Experimental, Fashion, Film & TV, Food & Drink, Games & Entertainment, Hotel / Restaurant, Institutions, Luxury, Magazine / Newspaper / Blog, Mobile & Apps, Music & Sound, Other, Photography, Promotional, Real Estate, Social responsibility, Sports, Startups, Technology, Web & Interactive) · **Tag** (55: 360, 3D, 404 pages, About Page, Animation, App Style, Big Background Images, Clean, Colorful, Contact Page, Content architecture, Copy design, Data Visualization, Filters and Effects, Flat Design, Footer Design, Forms and Input, Fullscreen, Gallery, Gestures / Interaction, Graphic design, Header Design, Horizontal Layout, Icons, Illustration, Infinite Scroll, Interaction Design, Menu – Horizontal/Vertical, Microinteractions, Minimal, Navigation Menu, Parallax, Photo & Video, Photographic, Portfolio, Project Page, Responsive, Retro, SEO, Scrolling, Single page, Social Integration, Sound-Audio, Storytelling, Transitions, Typography, UI design, Unusual Navigation, Vector, Video, Web Fonts, next.js) · **Technology** (117: WebGL, GLSL, GSAP, Three.js, Anime.js, Blender, Canvas API, Curtains.js, D3, Lottie, Matter.js, PixiJS, P5.js, React, Next.js, Nuxt.js, Vue.js, Svelte, Astro, Unity, Unreal Engine, WebVR, VideoJS, etc.) · **Country** (79) · **Font** (71: GT, DM, Circular, Aktiv, Avenir, Druk, Aeonik, Archivo, Bebas, …) · **Color** (27 hex swatches; links like /websites/?technology=webgl&palette=%23B42625). With the WebGL technology filter active the bar shows a count badge (1) and "Reset filters". Dropdowns have their own search box. The panel lists other honours counts (e.g. Sites of the Day 6,569; Sites of the Year 64) but these are site-wide, not WebGL-specific. Detail page = tagline + **Elements** grid (each element get its own titled hover clip: e.g. "Wireframe disc loader", "Hanging receipt") + tag chips + "Visit Site". Its WebGL page description names WebGL API, frameworks and performance tips as external links.

**Browser takeaway (INFERRED):** facet by award, category, tag, technology, country, typeface and exact colour; search within facets; keep active chips + reset; and — the best idea here — split a work into **named "Elements"** (micro-interactions/loading/transitions) so our browser can be searched by effect, not just by whole-site title. Map those element names to our effect preset IDs.

### CSS Design Awards — https://www.cssdesignawards.com/website-gallery?feature=webgl

**OBSERVED.** 18 article.single-project cards per page; pagination up to page 153; pages 1–10 fetched → 180. Card shows a title, status badge (NOMINEE / S.KUDOS / WOTD) + date (e.g. DEC 26), three score-category chips (UI, UX, INN), a Vote label, thumbnail, and a separate external-link icon (sp__project-link). Detail pages carry an ABOUT: tagline (short, concrete one-liner — the source for most CSSDA notes above) and are linked to the live site. Filter vocabulary in the HTML: **Features** (21: animated, colorful, eCommerce, flat design, fullscreen, grid, illustrated, jQuery, liquid, material design, minimal, one page, parallax, photographic, responsive, scroll, SVG, typographic, video/sound, VR, WebGL) · **Industry** (20: agency, app, art, blog, community, education, entertainment, fashion, food/drink, graphic design, photography, products, real estate, services, sport, travel, web design/dev, wellbeing, other) · **Color** (12: Red, Black, Yellow, Blue, Orange, Grey, Purple, Green, Pink, Beige, Brown, White, Multi) · **Awards/period** tabs: Nominees, Winners/WOTD, "Special Kudos, WOTM, WOTY". URLs are shareable query state: feature=WebGL (canonical; input URL was feature=webgl), industry=…, color=…, page=N.

**Browser takeaway (INFERRED):** show status + date badges as first-class facets; expose industry and dominant colour; keep URL-driven filter/pagination state. Use CSSDA as a "what shipped this week" feed (dates visible), Awwwards for curated honours.

### One Page Love — https://onepagelove.com/tag/webgl

**OBSERVED.** 53 cards in 7 pages; every card parsed. Card: muted looping screen-recording video with poster, title linking to the OPL review/detail page, category tags (genre), and an outward "Launch website" arrow pointing to the live site with ?ref=onepagelove. **24 of 53 cards showed no external link in the listing** — only the OPL detail URL is in the catalog for those (not a blocker for names). Infinite-scroll request loader + Next pagination. Header shows "53 Real Examples". The page's own HTML comment advertises the **official API: https://onepagelove.com/api** — clean JSON across 9,000+ human-curated websites, filter by genre, style, platform, tech, typeface, colour and page sections; stable schema, Retina @2x screenshots, free tier + API key. Prefer this API over scraping.

**Taxonomy OBSERVED in the menus:** Category (~20: Portfolio, Landing Page, Digital Product, Launching Soon, App, Service, Personal, Event, Informational, Music Related, Experimental, Restaurant, Finance, Startup, SaaS, Photography, Game, Physical Product, E-commerce, Sport, …) · Style (Scroll Effects, Minimal, Typographic, 3D, Gradients, Brutalism, Futuristic, Glassmorphism, Pixel Art, Luxury, …) · Platform (Webflow, WordPress, Framer, Squarespace, Craft CMS, Shopify, Readymag, Carrd, Wix, Kirby CMS, Figma) · Tech (Tailwind CSS, GSAP, Next.js, Bootstrap, Lottie, Vue.js, Three.js, React, …) · Sections (Hero-style blocks: Social Proof, Lead Capture, Testimonials, FAQ, Pricing, Team, Client Logos, Contact Form, Screenshots, Device Mockup, CTA, Newsletter, Navigation, Header Navigation, Footer, Waitlist, How It Works, …) · Typefaces. The "WebGL" collection is a tag page: /tag/webgl. Detail pages are editorial reviews; the meta description often names precise interactions (quoted in the list above).

**Browser takeaway (INFERRED):** facet by tech, industry, style and page section; autoplay muted preview video on card; an "official API" data-source connector is the cleanest route if we integrate external inspiration.

### landing.love — https://www.landing.love/collection/webgl/

**OBSERVED.** 14 pages, 221 unique /sites/ cards (removed the "Browse All" link that also points to /sites/), 16 cards/page, last page 13. Meta description: "221 WebGL websites with full-page video recordings. Shaders, particle fields and GPU-driven transitions captured as they actually run." Each card: lazy-loaded muted looping **video** (poster at cdn.landing.love/images-960/<slug>-thumb.webp; data-src at cdn.landing.love/videos/<slug>-thumb.mp4) inside the card, title → /sites/<slug>/, category links → /categories/<slug>/, and a hover-revealed external-link circle carrying ?ref=landing.love. Card hover changes background. Detail page meta descriptions are one concrete sentence each (e.g. PortalGL, ultra-text).

**Facet system OBSERVED with counts** (site-wide counts, not WebGL-only):
- Categories (top): Minimal 1,430 · Portfolio 652 · 3D Website 611 · Studio 582 · Agency 407 · Illustration 284 · Photography 206 · eCommerce 204 · Technology 178 · Design 177 · Film 139 · Horizontal Scroll 133 · Lifestyle 128 · Marketing 116 · SaaS 100 · Typography 94 · Business 93 · Development 89 · Fashion 80 · Food Drink 73 · AI 70 · Art 68 · Music 62 · Finance 60 · Hardware 57 · App 55 · Home Living 54 · Education 54 · Architecture 39 · Event 37 · Venture 32 · Health 31 · Crypto 30 · Gaming 29 · Real Estate 28 · NFT 24 · Books 23 · Travel 20 · OS 19 · Sports 19 · Beauty 16 · Automotive 16 · Web3 13 · DeFi 13 · Open Source 11 · Wellness 7 · Marketplace 4 · Newsletter 4.
- Style: Dark Mode 685 · Gradient 172 · Retro 161 · Light Mode 88.
- Collection: GSAP 261 · WebGL 221 · ThreeJS 131.
- Platform: Webflow 134 · Framer 36 · Wix Studio 1.
- Year: 2026 459 · 2025 538 · 2024 596 · 2023 417 · 2022 169 · 2020 179 (as rendered).
- Sections (12,205 total): Hero 1,734 · Menu 178 · Statement 203 · Features 536 · How It Works 78 · Showcase 374 · Work 1,265 · Gallery & Sliders 158 · Store 125 · About 866 · Social Proof 178 · Stats 48 · Pricing 25 · FAQ 77 · Blog 125 · CTA 249 · Contact 279 · Footer 397.
- **Effects**: 3D & WebGL 683 · Scroll Animation 1,535 · Text Animation 1,012 · Image Animation 1,025 · Page Transition 475 · Loading 222 · Cursor & Hover 302.
- Also: Search input (name q) with ⌘K hint in header; nav links Authors, Timeline, Templates, an **/mcp** link (seen, not explored), Sign in (not used), "The Web's Daily" newsletter. Year facets. Collection copy: "recorded as full-page video because a shader is not a picture"; "Watch … the entry … the exit — whether the page still reads once the effect settles". Good editorial framing for our preview quality.

**Browser takeaway (INFERRED):** store/play a real motion preview (video or our own canvas capture) as the primary card; show effect classes and style/tech facets with counts; include "entry/loading" and "exit/page transition" as review criteria; expose a compact command-palette search; link to API/MCP surfaces when available.

### Cross-gallery inspiration-browser shape (INFERRED from all four)

- **Card = moving proof.** landing.love and One Page Love already record full-page video; use muted looping previews with poster fallback (not a static screenshot). On hover reveal the outbound-link arrow. Add in-view start / reduced-motion static poster.
- **Facets with counts + active chips + reset.** Source gallery, category/industry, style, effect type (3D & WebGL, scroll, text, image, page transition, loading, cursor/hover), tech (Three.js, GSAP, GLSL, WebGPU), platform, year, colour swatches, awards/status. Search-inside-facet like Awwwards; ⌘K global search like landing.love; URL-addressable state.
- **Atomise to "Elements".** Awwwards' per-site Elements list is the strongest pattern: index "Wireframe disc loader", "Magnifier on the hand scroll", "Hold to load", "Hover-swap row" as individual, searchable clips that link back to the work and to one of our effect presets. Effects kit presets and inspiration entries then share a vocabulary, and MCP tools can search by both.
- **Status/recency signals.** "Newest first" plus badges: NOMINEE / S.KUDOS / WOTD (CSSDA), SOTD/SOTM/SOTY/Developer/Honorable Mention (Awwwards), collection tags. Each site shows award badge, year, source.
- **Work-in-progress capture criteria** lifted from landing.love's intro: judge the loading/entry moment and the post-effect readability, not only the hero effect.
- **Scale/data:** official OPL API is the clean integration; landing.love exposes /mcp (unverified). Otherwise deep-link, low-rate, store only metadata (title/URL/tags) + our own notes, never copy gallery text/screenshots/videos into the product without permission. Rate-limit and respect robots/ToS.
- **Page sizes to expect:** Awwwards 31/page, CSSDA 18/page, landing.love 16/page, OPL 8/page; lazy/in-view video loading and pagination/infinite-scroll are required for a gallery of this kind.

---

## Licence & clean-room boundaries

- **No copying from reference works.** Do not copy their code, shaders, 3D models, textures, fonts, audio, copy, screenshots or demo videos. All listed works are third-party commercial/portfolio/fan/game sites; being publicly listed is not a licence. Implement the behaviour independently from the written description (clean-room), with our own geometry, materials, copy and assets.
- **Distinctive IP stays out.** Do not reuse characters, logos, real brand names or artwork: e.g. Dune 3 is described as an experimental movie site; DISC's 16 fictional CDs were inspired by Radiohead and Gorillaz; Caravaggio paintings (reproductions may be rights-managed); Shopify/BFCM brand and game; Caravaggio guide. Use only as a high-level interaction reference. Build original stand-ins.
- **Open-source claims need verification.** landing.love's "Open Source" category is not a licence. **PortalGL** and **ultra-text** are the two dependencies worth evaluating: get the actual repo, read LICENSE, pin a version, check maintenance and browser support. No repos/licence files were fetched in this pass. Three.js is widely MIT-licensed but verify the bundled version's licence notice before adoption; all frameworks named in gallery tags are claims, not audited dependencies.
- **Fonts.** Reviews name commercial families (e.g. Founders Grotesk and Schnyder for Aristide Benoist). Do not bundle without a licence; use our licensed or open fonts.
- **Gallery content.** Awwwards/CSSDA/OPL/landing.love editorial descriptions, reviews, screenshots, "Elements" clips and thumbnails belong to them or the works' authors. Our notes paraphrase; a few short quotes are included only for internal research. In-product, store our own tags/notes and link to the gallery detail page for attribution. Do not hotlink or re-host gallery video/thumbnails without permission. Galleries were read at low volume for research only; respect each site's robots/ToS/rate limits for any automated refresh.
- **Privacy.** Broadside 2037's on-device face tracking is described as fully on-device. Any webcam prototype must be explicit opt-in, local-only, with a clear stop button and no frame upload.
- **Performance/accessibility are unverified.** The review site itself says "a shader is not a picture" and suggests judging the loading state and the post-effect readability; test every effect at reduced-motion and low-power settings before shipping.

## Unresolved / follow-ups

1. **No live-site verification.** All interaction/feature claims above come from gallery detail editorial (GALLERY-REPORTED). No Playwright/headless Chromium run was performed and no screenshots were captured. Next step: smoke-test the top 15 live URLs (HTTP status, canvas count, WebGL/WebGPU context creation, prefers-reduced-motion behaviour, JS weight, console errors) before committing to a feature spec.
2. **Awwwards total beyond page 5 unknown.** Fetched pages 1–5 only (155 cards). data-search-results="3711" in page HTML is unreferenced/ambiguous and was not counted as the WebGL total. Continue ?page=N until empty if a full count is needed.
3. **CSSDA only pages 1–10 of 153 enumerated** (180 of up to ~2,754). Remaining pages are a cheap continuation (?feature=WebGL&page=N).
4. **One Page Love: 24 of 53 cards have no outbound live URL in listing markup** (detail URL retained). OPL's advertised official API was not called/tested; it needs an API key.
5. **landing.love /mcp link seen in nav but not opened.** OPL API and landing.love API/MCP surfaces need a separate look if we want programmatic inspiration feeds.
6. **PortalGL and ultra-text repos/licences not checked.** "Open Source" comes only from landing.love's facet. Verify before any code dependency.
7. **No bot wall encountered** — all four listings and all 54 detail pages used for evidence returned 200 to plain GET. No Wayback/Jina/launch-Brave fallback used. No blockers on the requested gallery access.

---

## Appendix — extracted shortlists (name — live URL · gallery detail URL)

### Awwwards — 41 inline (all 31 page-1 cards + 10 notable from pages 2–5; 155 total in catalog)

- **Shopify Live Globe 2026** — <https://bfcm.shopify.com/2026> · [Awwwards detail](https://www.awwwards.com/sites/shopify-live-globe-2026)
- **CLAWFOLIO** — <https://www.madebymargarita.com/> · [Awwwards detail](https://www.awwwards.com/sites/clawfolio)
- **PORTALGL** — <https://portalgl.com> · [Awwwards detail](https://www.awwwards.com/sites/portalgl)
- **DW BEBE PLANET** — <https://planet.dwbebe.com> · [Awwwards detail](https://www.awwwards.com/sites/dw-bebe-planet)
- **Recto / Verso** — <https://recto.bratiiev.com/> · [Awwwards detail](https://www.awwwards.com/sites/recto-verso)
- **Lo que logró la IA en 2026** — <https://2026.primero.com/> · [Awwwards detail](https://www.awwwards.com/sites/lo-que-logro-la-ia-en-2026)
- **LETTRA** — <https://lettra.dev> · [Awwwards detail](https://www.awwwards.com/sites/lettra)
- **onsenSPA Niseko** — <https://onsenspa-niseko.com/> · [Awwwards detail](https://www.awwwards.com/sites/onsenspa-niseko)
- **The Website Ecosystem 2027** — <https://coreconcepts.design/website-ecosystem/> · [Awwwards detail](https://www.awwwards.com/sites/the-website-ecosystem-2027)
- **Craig Jamieson** — <https://craigjamieson.com> · [Awwwards detail](https://www.awwwards.com/sites/craig-jamieson)
- **Milkable** — <https://www.milkable.com.au> · [Awwwards detail](https://www.awwwards.com/sites/milkable-3)
- **The Manor** — <https://jeanmarcledoux.com/> · [Awwwards detail](https://www.awwwards.com/sites/the-manor)
- **Kingston’s Kitchen** — <https://www.kingstonskitchen.com.au/> · [Awwwards detail](https://www.awwwards.com/sites/kingstons-kitchen)
- **KZNO Studio** — <https://kznostudio.com/en> · [Awwwards detail](https://www.awwwards.com/sites/kzno-studio)
- **UZU** — <https://nzn.co.jp> · [Awwwards detail](https://www.awwwards.com/sites/uzu)
- **Chawan** — <https://chawanset.com/> · [Awwwards detail](https://www.awwwards.com/sites/chawan)
- **Monolith** — <https://monolith.odama.io/> · [Awwwards detail](https://www.awwwards.com/sites/monolith-2)
- **METEORA MEDIA** — <https://meteoramediaza.com/> · [Awwwards detail](https://www.awwwards.com/sites/meteora-media)
- **La Vida Group** — <https://lavidagroup.com.au/> · [Awwwards detail](https://www.awwwards.com/sites/la-vida-group)
- **Creative Matter** — <https://jdittmann.com/> · [Awwwards detail](https://www.awwwards.com/sites/creative-matter)
- **JUNKBRANDING** — <https://www.junkbranding.com/> · [Awwwards detail](https://www.awwwards.com/sites/junkbranding-2)
- **Surya Aditya** — <https://surya-aditya.com/> · [Awwwards detail](https://www.awwwards.com/sites/surya-aditya-2)
- **By a Thread** — <https://bythread.vercel.app/> · [Awwwards detail](https://www.awwwards.com/sites/by-a-thread)
- **Spirit Fighter** — <https://spirit-fighter.vercel.app/> · [Awwwards detail](https://www.awwwards.com/sites/spirit-fighter)
- **TypeToSign.com** — <https://www.TypeToSign.com> · [Awwwards detail](https://www.awwwards.com/sites/typetosign-com)
- **konrad.design** — <https://konrad.design> · [Awwwards detail](https://www.awwwards.com/sites/konrad-design)
- **Divith Chhajed | Portfolio** — <https://divithchhajed.com/> · [Awwwards detail](https://www.awwwards.com/sites/divith-chhajed-portfolio)
- **Folio N°4.26** — <https://hmongouachon.com> · [Awwwards detail](https://www.awwwards.com/sites/folio-ndeg4-26)
- **flareshoot** — <https://flareshoot.com> · [Awwwards detail](https://www.awwwards.com/sites/flareshoot)
- **Revive Cosmetics** — <https://revivecosmetics.co.uk/> · [Awwwards detail](https://www.awwwards.com/sites/revive-cosmetics)
- **The Aviator** — <https://aviator.yakudoo.games> · [Awwwards detail](https://www.awwwards.com/sites/the-aviator)
- **DISC™ — 3D CD Archive** — <https://discarchive.art/> · [Awwwards detail](https://www.awwwards.com/sites/disctm-3d-cd-archive)
- **SILENCIO SUPERMARKET** — <https://silencio.es/supermarket> · [Awwwards detail](https://www.awwwards.com/sites/silencio-supermarket)
- **The BrAIn** — <https://thebrain.aquest.it/> · [Awwwards detail](https://www.awwwards.com/sites/the-brain)
- **Latent — A Film Physics Engine** — <https://www.latentfilm.com/> · [Awwwards detail](https://www.awwwards.com/sites/latent-a-film-physics-engine)
- **Unhued** — <https://unhued.4wide.jp/en/> · [Awwwards detail](https://www.awwwards.com/sites/unhued)
- **Lantern Valley** — <https://lanternvalley.vercel.app> · [Awwwards detail](https://www.awwwards.com/sites/lantern-valley)
- **Broadside 2037 - Avatar Studio** — <https://broadside2037.com/> · [Awwwards detail](https://www.awwwards.com/sites/broadside-2037-avatar-studio)
- **Atlas Motion System** — <https://atlasmotion.com/> · [Awwwards detail](https://www.awwwards.com/sites/atlas-motion-system)
- **Ultralight: Fly over Pokhara** — <https://ultralight.alexstreza.dev> · [Awwwards detail](https://www.awwwards.com/sites/ultralight-fly-over-pokhara)
- **VEYL / NACRE** — <https://veylnacre.com> · [Awwwards detail](https://www.awwwards.com/sites/veyl-nacre)

### CSS Design Awards — 36 inline (all 18 page-1 cards + 18 notable from pages 2–10; 180 total in catalog)

- **4mg — The Underground World** — <https://www.4mg.au> · [CSSDA detail](https://www.cssdesignawards.com/sites/4mg/51249/) · NOMINEE DEC 26
- **Zero.** — <https://zero.humanisedigital.com> · [CSSDA detail](https://www.cssdesignawards.com/sites/zero/51247/) · NOMINEE DEC 26
- **Dune 3 Website** — <https://dune3.andrewaden.com/> · [CSSDA detail](https://www.cssdesignawards.com/sites/dune-3-website/51248/) · NOMINEE DEC 26
- **Audiolab** — <https://audiolab.gr/en/> · [CSSDA detail](https://www.cssdesignawards.com/sites/audiolab/51246/) · NOMINEE DEC 26
- **Elsewhere** — <https://www.gampert.io/elsewhere> · [CSSDA detail](https://www.cssdesignawards.com/sites/elsewhere/51245/) · NOMINEE DEC 26
- **Romeo Ferraris Racing** — <https://race.romeoferraris.com/en> · [CSSDA detail](https://www.cssdesignawards.com/sites/romeo-ferraris-racing/51241/) · NOMINEE DEC 25
- **sandro.koeln** — <https://sandro.koeln> · [CSSDA detail](https://www.cssdesignawards.com/sites/sandro-koeln/51239/) · NOMINEE DEC 25
- **After Us** — <https://afterus.30fps.studio/> · [CSSDA detail](https://www.cssdesignawards.com/sites/after-us/51234/) · NOMINEE DEC 24
- **The pearl** — <https://the-pearl.aengel.io> · [CSSDA detail](https://www.cssdesignawards.com/sites/the-pearl/51226/) · NOMINEE DEC 24
- **INGE — Sofía Bug Fixer** — <https://inge.sofiasalud.com/> · [CSSDA detail](https://www.cssdesignawards.com/sites/inge/51223/) · NOMINEE DEC 24
- **Observatory** — <https://observatory.we-go.it/> · [CSSDA detail](https://www.cssdesignawards.com/sites/observatory/51222/) · NOMINEE DEC 24
- **Hello Robo** — <https://www.hellorobo.co/> · [CSSDA detail](https://www.cssdesignawards.com/sites/hello-robo/51227/) · NOMINEE DEC 24
- **SecureVision** — <https://secvision.online> · [CSSDA detail](https://www.cssdesignawards.com/sites/securevision/51218/) · NOMINEE DEC 23
- **Rocketsauce Studios** — <https://rocketsauce-studios.com> · [CSSDA detail](https://www.cssdesignawards.com/sites/rocketsauce-studios/51204/) · NOMINEE DEC 22
- **Unlabeled** — <https://unlabeled.aquest.it> · [CSSDA detail](https://www.cssdesignawards.com/sites/unlabeled/51202/) · NOMINEE DEC 22
- **Siglitos** — <https://www.siglitos.com/en/> · [CSSDA detail](https://www.cssdesignawards.com/sites/siglitos/51198/) · NOMINEE DEC 22
- **AtomicMotion** — <https://atomicmotion.dev> · [CSSDA detail](https://www.cssdesignawards.com/sites/atomicmotion/51190/) · NOMINEE DEC 22
- **Bo Li — Sound Designer & Composer** — <https://bolisound.com> · [CSSDA detail](https://www.cssdesignawards.com/sites/bo-li/51192/) · NOMINEE DEC 22
- **Toma Okugawa — Artist** — <https://t-okugawa.art> · [CSSDA detail](https://www.cssdesignawards.com/sites/toma-okugawa/51195/) · NOMINEE DEC 22
- **D-LAB** — <https://lab.daikifujita.com> · [CSSDA detail](https://www.cssdesignawards.com/sites/d-lab/51183/) · NOMINEE DEC 21
- **unknownsignal.cloud** — <https://unknownsignal.cloud> · [CSSDA detail](https://www.cssdesignawards.com/sites/unknownsignal-cloud/51184/) · NOMINEE DEC 21
- **Movie Advent** — <https://movie-advent.com/> · [CSSDA detail](https://www.cssdesignawards.com/sites/movie-advent/51153/) · NOMINEE DEC 18
- **Continuance** — <https://continuance.ai/> · [CSSDA detail](https://www.cssdesignawards.com/sites/continuance/51130/) · NOMINEE DEC 16
- **Tailor's Time** — <https://tailorstime.alilinlab.com/> · [CSSDA detail](https://www.cssdesignawards.com/sites/tailors-time/51124/) · S.KUDOS DEC 24
- **Harbour Apps — Beyond the Horizon** — <https://harbourapps.co.uk/showcase/journey/> · [CSSDA detail](https://www.cssdesignawards.com/sites/harbour-apps-beyond-the-horizon/51116/) · S.KUDOS DEC 23
- **Latent — A Film Physics Engine** — <https://latentfilm.com> · [CSSDA detail](https://www.cssdesignawards.com/sites/latent-a-film-physics-engine/51123/) · S.KUDOS DEC 23
- **UZU** — <https://nzn.co.jp> · [CSSDA detail](https://www.cssdesignawards.com/sites/uzu/51090/) · NOMINEE DEC 14
- **The Spark** — <https://spark.ethanchiu.io/> · [CSSDA detail](https://www.cssdesignawards.com/sites/the-spark/51082/) · NOMINEE DEC 14
- **Caravaggio Immersive Gallery** — <https://caravaggiogallery.art> · [CSSDA detail](https://www.cssdesignawards.com/sites/caravaggio-immersive-gallery/51045/) · NOMINEE DEC 10
- **DISC™ Archive** — <https://discarchive.art/> · [CSSDA detail](https://www.cssdesignawards.com/sites/disc-archive/50999/) · NOMINEE DEC 6
- **The BrAIn** — <https://thebrain.aquest.it/> · [CSSDA detail](https://www.cssdesignawards.com/sites/the-brain/50972/) · WOTD DEC 24
- **Inside the Burj Al Arab** — <https://mohammadazad.com/labs/burj-al-arab/demo/> · [CSSDA detail](https://www.cssdesignawards.com/sites/inside-the-burj-al-arab/50746/) · S.KUDOS NOV 19
- **OTTO — Vase U (III)** — <https://ottoobjects.com/> · [CSSDA detail](https://www.cssdesignawards.com/sites/otto-vase-u-iii/50738/) · WOTD DEC 5
- **Route 66 - Centennial** — <https://www.expedia.com/route66/> · [CSSDA detail](https://www.cssdesignawards.com/sites/route-66-centennial/50708/) · WOTD DEC 4
- **Window to Mars** — <https://www.windowtomars.com/> · [CSSDA detail](https://www.cssdesignawards.com/sites/window-to-mars/50690/) · S.KUDOS NOV 24
- **Adrien Quechon 2026 Website** — <https://adrienquechon.com/> · [CSSDA detail](https://www.cssdesignawards.com/sites/adrien-quechon-2026-website/50647/) · WOTD DEC 12

### One Page Love — all 53 (the whole tag)

- **Wowww studio** — <https://wowww.art/?ref=onepagelove> · [OPL detail](https://onepagelove.com/wowww-studio) · Landing Page / Service
- **Made by Igor** — <https://madebyigor.com?ref=onepagelove> · [OPL detail](https://onepagelove.com/made-by-igor) · Personal / Portfolio
- **Mathias Adolfsson** — <https://mathiasadolfsson.dev?ref=onepagelove> · [OPL detail](https://onepagelove.com/mathias-adolfsson) · Portfolio
- **HEDROOM™** — <https://www.hedroom.fm/?ref=onepagelove> · [OPL detail](https://onepagelove.com/hedroom) · Music Related
- **Sam Peitz** — <https://www.sam-peitz.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/sam-peitz) · Personal / Portfolio
- **Flashform** — <https://flshfrm.com?ref=onepagelove> · [OPL detail](https://onepagelove.com/flashform) · SaaS / Startup
- **Deeo Studio** — <https://deeo.studio?ref=onepagelove> · [OPL detail](https://onepagelove.com/deeo-studio-2) · No-Code / Portfolio / Service
- **Samuel Räikkönen Portfolio** — <https://honest.fi/?ref=onepagelove> · [OPL detail](https://onepagelove.com/samuel-raikkonen-portfolio) · Personal / Portfolio
- **Razorpay Sprint 2026** — <https://razorpay.com/sprint/26?ref=onepagelove> · [OPL detail](https://onepagelove.com/razorpay-sprint-2026) · Digital Product / Finance / SaaS
- **Pillowtalk** — <https://talkpillowtalk.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/pillowtalk) · App / Launching Soon
- **GoodBytes** — <https://www.goodbytes.be/?ref=onepagelove> · [OPL detail](https://onepagelove.com/goodbytes) · Landing Page / Service
- **Yianni Mathioudakis** — <https://www.yiannifive.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/yianni-mathioudakis-2024) · Personal / Portfolio
- **10 Things by Your Majesty** — <https://300.yourmajesty.co/?ref=onepagelove> · [OPL detail](https://onepagelove.com/10-things-by-your-majesty) · Announcement / Newsletters
- **Solare** — <https://casadisolare.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/solare) · Digital Product / Landing Page
- **Michael Kolesidis** — <https://michaelkolesidis.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/michael-kolesidis) · Portfolio
- **Third Dimension Headphones** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/third-dimension-headphones) · Experimental / Landing Page / Physical Product
- **Dala** — <https://dala.craftedbygc.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/dala) · Launching Soon
- **Michaël Garcia** — <https://michaelg.fr/?ref=onepagelove> · [OPL detail](https://onepagelove.com/michael-garcia) · Personal / Portfolio
- **The State of Independence Report 2021** — <https://contra.com/freelance-industry-report-2021/?ref=onepagelove> · [OPL detail](https://onepagelove.com/independence-report-2021) · Annual Report / Landing Page
- **Karsten Weil** — <https://www.rtz23.de/?ref=onepagelove> · [OPL detail](https://onepagelove.com/karsten-weil) · Portfolio
- **Letter** — <https://letter.craftedbygc.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/letter-banking) · Finance / Landing Page / Launching Soon
- **Gems** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/gems) · Experimental
- **Luigi De Rosa** — <https://luruke.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/luigi-de-rosa) · Portfolio
- **Danny Garcia** — <https://danny-garcia.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/danny-garcia) · Personal
- **Aristide Benoist** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/aristide-benoist-2019) · Portfolio
- **Ugly Christmas Sweater Generator** — <https://merryxmas.ccbng.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/ugly-christmas-sweater-generator) · App / Digital Product / Landing Page
- **Oat The Goat** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/oat-the-goat) · Long-form Journalism
- **Green Chameleon 2018 Year in Review** — <https://2018.craftedbygc.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/green-chameleon-2018-year-in-review) · Annual Report
- **Missing** — <https://www.sbs.com.au/missing/?ref=onepagelove> · [OPL detail](https://onepagelove.com/missing) · Long-form Journalism
- **Federico Mancinelli** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/federico-mancinelli) · Personal / Portfolio
- **Sneaky Santa** — <https://2018.14islands.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/sneaky-santa) · Game
- **Robin Payot** — <https://www.robinpayot.com/?ref=onepagelove> · [OPL detail](https://onepagelove.com/robin-payot) · Case Study / Portfolio
- **Me Too Rising** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/me-too-rising) · Experimental
- **Kelvin Hung** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/kelvin-hung) · Personal
- **I’m Your Man** — <https://www.sbs.com.au/imyourman/?ref=onepagelove> · [OPL detail](https://onepagelove.com/im-your-man) · Game / Long-form Journalism / Sport
- **Feel** — <https://feel.com.au?ref=onepagelove> · [OPL detail](https://onepagelove.com/feel) · Portfolio
- **Go! Eat! Bomb!** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/go-eat-bomb) · Game
- **Grim London** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/grim-london) · Informational
- **Resn** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/resn) · Portfolio
- **Mobius Agency** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/mobius-agency) · Portfolio
- **invstr** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/invstr) · App / Digital Product / Finance
- **Galaxia** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/galaxia) · App / Digital Product / Landing Page
- **LHBZR** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/lhbzr) · Personal
- **Wildflower** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/wildflower) · Experimental
- **The Quant Agency** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/the-quant-agency) · Portfolio
- **Sonic Blocks** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/sonic-blocks) · Music Related / Startup
- **Hello I’m V** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/hello-im-v) · Experimental / Portfolio
- **SpaceLamb** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/spacelamb) · Game
- **Brett Bergeron** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/brett-bergeron) · Personal
- **Northpole “Share the Happiness”** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/northpole-share-the-happiness) · Experimental / Game
- **The Uprising Creative** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/new-the-uprising-creative) · Portfolio
- **robTheBot** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/robthebot) · Game
- **Museum of Mario** — no live link in listing — detail only · [OPL detail](https://onepagelove.com/museum-of-mario) · Game / Landing Page

### landing.love — 52 inline (all page 1 + page 2, 32, plus 20 notable from pages 3–14; 221 total in catalog)

- **ultra-text** — <https://ultra-text.makio.io/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/ultra-text/) · 3D Website / Development / Open Source / Typography
- **Forged** — <https://forged.build/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/forged-2/) · Portfolio / 3D Website / Studio / Technology
- **The Fold** — <https://thefold.news/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/thefold/) · Newsletter / Typography / Design / Technology
- **Sony Walkman** — <https://sonywalkman.aiziza.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/sonywalkman/) · Technology / Hardware / Music / Design
- **Vivian Rosenthal** — <https://vivianrosenthal.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/vivianrosenthal/) · Wellness / Health / Lifestyle / Portfolio
- **neundex** — <https://www.neundex.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/neundex-2/) · Portfolio / Design / Development / Minimal
- **Zero** — <https://learnwithzero.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/learnwithzero/) · Education / AI / App / Marketplace
- **Continuance** — <https://continuance.ai/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/continuance/) · Books / 3D Website / Art
- **PortalGL** — <https://www.portalgl.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/portalgl/) · Development / Open Source / 3D Website / Technology
- **Pheratech** — <https://www.pheratech.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/pheratech/) · Technology / Hardware / Business
- **Josiah Etuk** — <https://jobenetuk.dev/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/jobenetuk-2/) · Portfolio / Development / Technology
- **Rikoutaku** — <https://www.rikoutaku.work/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/rikoutaku/) · Portfolio / 3D Website / Design
- **Of/Horse** — <https://exhibition.ofhorse.se/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/ofhorse/) · 3D Website / Sports / Education / Event
- **BFCM Shopify 2026** — <https://bfcm.shopify.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/bfcm-2/) · 3D Website / Gaming / eCommerce / Technology
- **Kategora** — <https://20.kategora.com/en?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/kategora/) · Real Estate / Design / Typography
- **VONDER** — <https://www.vonder.ai/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/vonder/) · Hardware / eCommerce / AI / Minimal
- **niceunderground** — <https://niceunderground.xyz/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/niceunderground/) · Portfolio / Art / 3D Website / Design
- **Slate** — <https://slateteams.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/slateteams/) · SaaS / AI / Marketing
- **Dialed** — <https://www.dialedcoffee.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/dialedcoffee/) · Food Drink / eCommerce / Lifestyle
- **FOCUSINDUSTRIES** — <https://www.focusindustries.tech/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/focusindustries/) · Hardware / Technology / Minimal
- **Arnaud Alves** — <https://arnaudalves.fr/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/arnaudalves/) · Portfolio / Design / Minimal
- **Katia Smet** — <https://katiasmet.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/katiasmet/) · 3D Website / Portfolio / Development / Design
- **197 Illustrated Stories** — <https://www.197historiasilustradas.com/en?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/197historiasilustradas/) · Illustration / Art / Design / Education
- **Daiki Fujita** — <https://daikifujita.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/daikifujita-2/) · Portfolio / 3D Website / Design / Development
- **NEUROFORM** — <https://www.neuroformtech.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/neuroformtech/) · Hardware / Health / 3D Website / Technology
- **Jimmy ZZ** — <https://zzmax.icu/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/zzmax/) · Portfolio / Design / Development
- **Alaa Alnuaimi** — <https://alaa.works/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/alaa/) · Portfolio / 3D Website / Design
- **Autopilot** — <https://launch.joinautopilot.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/joinautopilot/) · Finance / SaaS / App
- **INHERITED** — <https://mms.inherited.band/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/inherited/) · Music / Art / Film
- **Theca** — <https://theca.media/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/theca/) · Technology / 3D Website / Design / SaaS
- **Jonatan Robin** — <https://jonatanrobin.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/jonatanrobin/) · Portfolio / Design / Development
- **IVERSON** — <https://iverson.inc/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/iverson/) · Agency / Marketing / Design
- **Shopify Supply** — <https://shopify.supply/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/shopify-3/) · eCommerce / 3D Website / Minimal
- **Stripe Press** — <https://stripe.press/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/stripe-press-2/) · 3D Website / Books / Education / Minimal
- **Cartier Into the Wild** — <https://www.cartier.com/en-fr/intothewild#/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/cartier-4/) · 3D Website / Fashion / Business
- **HOLM** — <https://byholm.co/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/byholm/) · 3D Website / Studio / Design / Development
- **Lettra** — <https://lettra.dev/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/lettra/) · 3D Website / Typography / Development / Open Source
- **JOYCO** — <https://joyco.studio/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/joyco-2/) · 3D Website / Agency / Studio / Development
- **SEED** — <https://theseed.volm.studio/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/theseed-volm/) · 3D Website / Art / Design
- **Mathias Adolfsson** — <https://mathiasadolfsson.dev/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/mathiasadolfsson/) · Portfolio / 3D Website / Development / Minimal
- **Obys® Experiment Space** — <https://experiment.obys.agency/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/experiment-obys/) · Agency / Studio / Design / Art
- **Miu Miu** — <https://immersivebags.miumiu.com/en/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/immersivebags/) · 3D Website / Fashion / Art
- **TRIONN** — <https://trionn.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/trionn-2/) · Agency / Design / 3D Website
- **NO CODE-SHADER** — <https://the-nocodeshader.hardikbhansali.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/the-nocodeshader/) · 3D Website / Development / Design / Technology
- **darkroom.engineering** — <https://darkroom.engineering/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/darkroom/) · Studio / Minimal / Development
- **Playlist Studio** — <https://playlist.studio/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/playlist-studio/) · Studio / 3D Website / Minimal
- **Spherical Waves** — <https://sphericalwaves.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/sphericalwaves/) · 3D Website / Studio / Minimal
- **Magic Window AR** — <https://magicwindow.io/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/magicwindow/) · 3D Website / Technology
- **Buttermax: Slosh Seltzer** — <https://sloshseltzer.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/sloshseltzer/) · eCommerce / Food Drink / 3D Website
- **KidSuper World** — <https://kidsuper.world/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/kidsuper/) · 3D Website / eCommerce / Fashion / Illustration / Minimal
- **Portal Defi** — <https://portaldefi.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/portaldefi/) · 3D Website / Finance / DeFi / Crypto / Minimal
- **Aristide Benoist** — <https://www.aristidebenoist.com/?ref=landing.love> · [landing.love detail](https://www.landing.love/sites/aristidebenoist-2022/) · Portfolio / Minimal / Horizontal Scroll
