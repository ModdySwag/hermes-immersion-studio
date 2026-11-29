# DECISIONS — 2026-11-30 (S2 · S3 · L3 · S4, links and the install prompt)

**Status: LIVE and sha-verified.** These are the four owner-review items from
`SHELL-DELIVERY-AUDIT-2026-11-30.md`, decided and shipped, plus the cross-site link pass and a
one-click agent install prompt. Site source is `radio-browser/deploy/`; studio and gallery sources
are this repo. Deployed by `upload-site.py --only`, `deploy-studio.py --apply`,
`deploy-surface.py deploy/surfaces-index surfaces`.

## S2 — one paper: the Machine Room plaster

The site's `paper` position now *is* the studio's paper material; the old site paper
(`#F4F1E8`, rust `#B5482A`) retires. One paper on the front door, the body pages and the studio.

| token | value |
|---|---|
| `--bg` | `#F2EEE3` |
| `--panel` / `--panel2` | `#FFFCF4` / `#FFFFFF` |
| `--line` / `--line-soft` | `#CFCBC1` / `#E0DCD1` |
| `--ink` | `#17150F` |
| `--mut` / `--dim` | `#4C4942` / `#66635B` |
| `--accent` / `--accent-ink` | `#1F6F6F` / `#FFFFFF` |
| `--led` / `--led-ink` | `#2E7D4E` / `#FFFFFF` |

Accent decision: the studio's amber `#FFB454` is a signal/fill colour, not text — on `#F2EEE3`
it measures ≈1.5:1 raw and ≈2.4:1 even mixed 75/25 with ink. The paper's text accent is the
studio's teal `#1F6F6F` (5.09:1 on ground, 5.75:1 on panel; white on it 5.90:1). Raw `--led`
is 4.35:1 and is used as a fill only; the text-safe `--ok-t` mix is 6.15:1.

Measured on the new block: ink 15.74, mut 7.74, dim 5.17, accent 5.09 (ground); mut 8.76,
dim 5.85, accent 5.75 (panel). `theme-audit.py radio.html`: **11 positions, 0 findings,
0 text regressions**.

Carriers changed: `theme-tokens.css` and `themes.css` paper blocks, the front door's inline
palette, `site-chrome.js` `THEMES`/`META`, the seven body pages' pre-paint maps, and the front
door's paper swatch in the finish menu.

## S3 — flat surfaces + generated grain (gradients retired)

The front door no longer uses `--metal` gradients or `--brushed` repeating gradients. The rack
and monitor are flat `--panel` surfaces carrying the kit's generated material:

- light positions (`chrome`, `paper`): `frontdoor/paper-grain.png`, 420px, `multiply`;
- dark positions: `frontdoor/graphite-grain.png`, 340px, `soft-light`.

All 11 theme blocks were rewired to `--mat` / `--mat-size` / `--mat-blend`; `.rack::before` and
`.monitor::before` (the brushed overlays) were removed. Computed style on the live page returns
`url(…/graphite-grain.png)` + `soft-light` in graphite and `url(…/paper-grain.png)` + `multiply`
in paper/chrome. Rack pixels (empty strip, 40×430): paper p5/p50/p95 `232/241/248`, graphite
`20/22/36` — texture present, no gradient; the studio proof's graphite panels measure `21/26/41`.

## L3 — Help docs point at GitHub

Decision: do not deploy `/site/` (the catalogue stays a local build). The studio's Help panel now
links the public README and the `docs/` tree on GitHub. `_probe/build-studio-site.py` no longer
strips a Docs block; it asserts the GitHub URL survives and that no `../site/` reference remains.
README states the catalogue is local-only and Help links to GitHub.

## S4 — the finish never touches a built page

Documented in three places:

- Help table: “Finish (paper/graphite) … Built page: its look palette, not the finish”.
- Help “Saved work”: **What survives a reload** (scene, last build, first-run state, finish) and
  **“A built project is your art”** — the finish is chrome only and never enters a scene or build.
- README “Finish” paragraph and an AGENTS.md rule: the finish lives in `localStorage`
  `moddys-theme` and must never be written into a scene, template or built page.

## Cross-site links — audited and fixed

- `/surfaces/` (gallery) had **no link to `/`** — the MODDYS brand was a `<div>`. It is now a link
  to `/` (and the footer has a `MODDYS` link too). It also gained a hero-level
  **Open the studio →** CTA next to the intro (bottom 234 px at 1440) beside the existing strip
  button, plate 06 and footer link — four studio routes.
- `/surfaces/<demo>/` pages already carried `/` (strip brand), `/surfaces/`, the five siblings and
  three `/studio/` links; all five return 200 live.
- `/studio/` keeps its toolnav chips (`MODDYS → /`, `Surfaces → /surfaces/`); the front door has
  unit 09 (Surfaces) and a footer link. Every direction in the cluster is now reachable both ways.

## Install prompt — web demo to local studio in one copy

The live demo's mode chip (top bar, “Live demo”) now opens a **Take it local** card:

- **Copy install prompt** — one click puts a self-contained agent prompt on the clipboard;
- **Show the prompt** — the same text in a disclosure, for manual copy or review;
- **Manual install** — the GitHub repo; **Open local studio** for users who already have it.

The first-run card's second action is now **Copy install prompt** — the one-click path.

The prompt names the repo, the Node 20 check, the three installs, both servers, the two checks
(mode chip reads **Local studio**; `curl …/health` answers `ok`), points at AGENTS.md and requires
a report of commands/URLs/failures — no success claim without the checks. Clipboard uses
`navigator.clipboard` with an `execCommand` fallback; on failure the prompt opens for manual copy.
Nothing installs until the user pastes it.

Live verified: first-run button visible, clipboard 868 chars, toast
“Install prompt copied — paste it into your agent”, popover 320 px wide, prompt 853 chars,
Help shows the reload line, the art line and the GitHub link, 0 page errors.

## Defect found and fixed — the /surfaces/ CSP killed inline scripts

The host serves `/surfaces/**` with
`script-src 'self' 'sha256-rgTB2taK…' 'sha256-KYWVefOb…'`. The gallery's inline pre-paint and
inline module were not in that list: the console filled with CSP errors, a stored paper did not
boot and the finish switch did nothing. Fixed by externalising both to
`/surfaces/assets/finish-boot.js` (464 B) and `/surfaces/assets/gallery.js` (71 B), which
`script-src 'self'` allows and `deploy-surface.py` uploads with `assets/**`. The header is
host-level, not in this repo — a new inline script under `/surfaces/` is silently dead otherwise.
Live re-test: stored paper boots `paper` (`--ground #F2EEE3`), a click switches and stores,
stored `black` lands on graphite, **0 CSP console errors, 0 page errors**.

## Live hashes (HTTP/1.1, `?cb=`, sha-256 first 8)

| file | bytes | sha |
|---|---:|---|
| `/` index.html | 42,530 | `76918923` |
| `/site-chrome.js` | 21,025 | `7c70a359` |
| `/theme-tokens.css` | 6,131 | `360db7cd` |
| `/themes.css` | 4,638 | `d5b41a7d` |
| `/404.html` | 2,309 | `48cfd649` |
| `/downloads.html` | 18,760 | `ef066ecf` |
| `/moddys-downloads.html` | 72,693 | `9a93eda8` |
| `/podcasts.html` | 118,622 | `e4ac7ca1` |
| `/radio.html` | 180,252 | `4e7dd51e` |
| `/ssh-it/index.html` | 11,437 | `f94e0ee7` |
| `/world.html` | 33,830 | `e6700a4a` |
| `/frontdoor/paper-grain.png` | 57,127 | `acf9e432` |
| `/frontdoor/graphite-grain.png` | 96,470 | `98b5605d` |
| `/studio/` index | 32,517 | `4891a90c` |
| `/studio/studio.js` | 81,548 | `e5228abb` |
| `/surfaces/` index | 7,876 | `da2a269d` |
| `/surfaces/assets/finish-boot.js` | 464 | `3eb2e76d` |
| `/surfaces/assets/gallery.js` | 71 | `f43ac081` |

## Gates

- `check-site-landing.py`: **55/55**, local tree and `--live`.
- Studio: topbar **20/20**, leftpanel **14/14**, pageshape **10/10**, explainer **7/7**,
  foliage **32/32**.
- `theme-audit.py radio.html`: **11 positions, 0 findings** (run with
  `--allow '#btnWorldView'` for the deliberate LED fill; the audit itself was re-keyed from
  `black` to `graphite`).
- Live probes: finish migration on all seven body pages, gallery finish switching under CSP,
  install-prompt copy, Help text; 0 page errors.

## Files

- Site: `radio-browser/deploy/{index.html, site-chrome.js, theme-tokens.css, themes.css,
  404.html, downloads.html, moddys-downloads.html, podcasts.html, radio.html, ssh-it/index.html,
  world.html, frontdoor/{paper-grain.png, graphite-grain.png}}`.
- Studio: `studio/{index.html, studio.js}`, `_probe/build-studio-site.py`, built copy under
  `deploy/studio-site/studio/`.
- Gallery: `surfaces-index/index.html`, `surfaces-index/assets/{finish-boot.js, gallery.js}`.
- Docs: `README.md`, `AGENTS.md`; this file. Pre-edit backups:
  `cache/scratch/before-decisions/` (untracked).
