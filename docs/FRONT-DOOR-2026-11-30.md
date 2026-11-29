# FRONT DOOR — Surfaces unit + Black → Graphite (2026-11-30)

**Status: LIVE.** The last open item of the Surfaces port is closed. The front door
(`https://moddys.net/`) is the RACK page; its source is `radio-browser/deploy/index.html`
(not a git repo — backups and this record are the history). Deployed with
`python3 upload-site.py --only …`, 12 files in one pass.

> **Follow-up, same day:** S2/S3 (one paper, flat + grain) changed the paper palette and the rack
> material after this first deploy. The unit 09 / Graphite rename record below stands; the current
> live hashes for every carrier are in `docs/DECISIONS-2026-11-30.md`.

## What changed

1. **Rack unit 09 — Surfaces.** New row after SSH-it, `→ https://moddys.net/surfaces/`,
   `data-name="Surfaces"`, `data-tag="GALLERY"`, `data-cta="Open the gallery"`, still
   `frontdoor/surfaces.webp` (1600×1000, 46,596 B — a capture of the live gallery). The rail
   now reads `RACK / 8 UNITS + GALLERY`; the page footer gained a `surfaces` link; the monitor
   has a ninth `SHORT` name and an empty `LOOPS` slot (still only, no clip).
2. **Black → Graphite, one vocabulary.** Renamed in every theme carrier, values unchanged
   (`#0B0C0E` ground / `#FFB454` accent / `#7DFF9E` ledger):
   - `index.html` — inline `:root[data-theme="graphite"]` palette, pre-paint default, `COLORS`
     and `NAMES` maps, chip label, menu button, swatch rule, fallbacks.
   - `site-chrome.js` — `THEMES[0]`, `META`, `syncTheme` default, `applyTheme`.
   - `theme-tokens.css` — shared palette for the seven older pages.
   - `themes.css` — the unreferenced eleven-position palette (kept consistent).
   - the seven pages' own pre-paint scripts and `<html data-theme>` attrs: `404.html`,
     `downloads.html`, `moddys-downloads.html`, `podcasts.html`, `radio.html`,
     `ssh-it/index.html`, `world.html`.
3. **Stored `black` migrates on read** in every pre-paint and in `site-chrome.js`: the value is
   mapped to `graphite` and written back before first paint, so a returning visitor lands on
   Graphite with the chip and menu pressed on Graphite. The other ten positions are untouched.
4. `site-chrome.js?v=` bumped 5/8 → **9** on every page that loads it; `theme-tokens.css?v=1`
   → **2** on the seven pages. Both files are cached 7 days, so an un-bumped page would keep
   old JS that repaints the chip as "Black".

## Verification (real output)

- `python3 check-site-landing.py` — **55 checks, 0 failed** (local deploy tree).
- `python3 check-site-landing.py --live` — **55 checks, 0 failed** (https://moddys.net/).
  The gate now asserts nine units, unit 09 = Surfaces → `/surfaces/` with tag GALLERY, eleven
  positions starting `graphite`, the gallery hover caption/CTA, and stored-`black` → Graphite
  with the key rewritten.
- Live byte-for-byte over HTTPS with cache-buster (`?cb=`), HTTP/1.1:

| file | bytes | sha256 (first 8) |
|---|---:|---|
| `index.html` | 43,423 | `477400c4` |
| `site-chrome.js` | 21,025 | `fda52aee` |
| `theme-tokens.css` | 6,131 | `d49844ad` |
| `themes.css` | 4,638 | `bef97284` |
| `404.html` | 2,308 | `fe1c564d` |
| `downloads.html` | 18,759 | `fd892fb1` |
| `moddys-downloads.html` | 72,692 | `62775a1e` |
| `podcasts.html` | 118,621 | `fb375641` |
| `radio.html` | 180,251 | `30d2dbb9` |
| `ssh-it/index.html` | 11,436 | `e280cc9e` |
| `world.html` | 33,829 | `0c317269` |
| `frontdoor/surfaces.webp` | 46,596 | `6911987b` |

- Live browser sweep: each of the seven older pages, with `localStorage['moddys-theme']='black'`
  written before load, boots `data-theme=graphite`, `--bg:#0B0C0E`, strip name **Graphite**,
  stored key rewritten to `graphite`, zero page errors.
- Live front door: chip **GRAPHITE**, menu 11 rows `graphite … arcade` (Graphite first and
  pressed), nine rack rows, rail on one line at 360/390/720/1440, no horizontal overflow,
  no page errors. `/surfaces/` answers 200 with the gallery sha `966a123c`.

## Files

- Shipped source: `C:/Users/Moddy/radio-browser/deploy/{index.html, site-chrome.js,
  theme-tokens.css, themes.css, 404.html, downloads.html, moddys-downloads.html, podcasts.html,
  radio.html, ssh-it/index.html, world.html, frontdoor/surfaces.webp}`.
- Gate: `C:/Users/Moddy/radio-browser/check-site-landing.py` (55 checks).
- Backups of the pre-edit files: `immersive-g-clone/cache/scratch/before-frontdoor/`
  (untracked); assert-first edit script `cache/scratch/frontdoor-edit.py`.

## Traps paid

- `site-chrome.js` is shared by eleven pages and page-cached by `?v=`; renaming a position
  without bumping that query lets cached JS repaint the front door's chip as "Black".
- Every themed page carries its OWN pre-paint map and palette selector — a theme rename is
  nine HTML files, not one.
- `themes.css` is deployed but referenced by no page; it still carried the old key.
- `upload-site.py --only` compared sizes, uploaded all twelve, and its smoke test passed; the
  `--verify` fetch needs a cache-buster for HTML (1 h `must-revalidate`).
