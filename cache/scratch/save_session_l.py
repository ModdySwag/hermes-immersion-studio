import pathlib

p = pathlib.Path(r"C:/Users/Moddy/immersive-g-clone/CONTINUATION-2026-11-28.md")
raw = p.read_bytes().decode("utf-8")
crlf = "\r\n" in raw
s = raw.replace("\r\n", "\n")

start_marker = "**SAVE POINT — 2026-11-29, session L"
end_marker = "\n---\n\n**SAVE POINT — 2026-11-29, session K"
i = s.find(start_marker)
j = s.find(end_marker)
assert i > 0 and j > i, (i, j)

block = """**SAVE POINT — 2026-11-29, session L — front door 8 units, Anvil 1.15.2 shipped, site verify CLEAN.
READ THIS FIRST; session K and the older blocks below are history.**

## STATE AT SAVE

**Front door (moddys.net/)** — 8 rack units: 01 Radio, 02 Resonance, 03 Forge, 04 Anvil,
05 SynthHub, 06 Comics, 07 Immersion Studio, 08 SSH-it ("Tool · new release",
`data-cta="Download SSH-it"`). Nav has all eight links (Studio + SSH-it added); rail
`RACK / 8 UNITS`; copy "Eight machines"; meta/og updated. `index.html` 42,598 B
`77faab63…` live and in sync. Gate `check-site-landing.py` **52 checks, 0 failed**;
RACK8 PASS at 1440/720/390/360 (CTA -> /ssh-it/, still loads, loop plays, studio hover
stops it, focus moves the caption). Bug fixed: a unit with no `LOOPS` entry left the
previous clip playing over its still — `playLoop()` now calls `stopLoop()` when
`loopFor()` is null; the studio slot in LOOPS is intentionally empty. The old SSH-it
variant is preserved at `radio-browser/deploy/_preview-index-ssh-it-pending-2026-11-11.html`
(uploader excludes `_preview-`); its card/JS were merged, not deployed as-is.

**Studio (/studio/)** — MODDYS (/) and Surfaces (/surfaces/) chips bottom-left, lifted
above the phone drawers, hidden in preview mode. Source `studio/index.html`; rebuilt
`studio.js ?v=eca7aa65`; the three comment-scrubbed kit modules (cards, fish-ink,
glb-card) uploaded so the versioned URLs match served bytes. Commit `d1370de` pushed.

**Anvil 1.15.2 SHIPPED** — bundle `index.html` `d1a4d843…`, 6,153,338 B (title bar now
carries MODDYS + DOWNLOADS links, status bar v1.15.2); 23 rig pins swept; SW_VERSION
d1a4d843. Rigs on these bytes: smoke 81/0, a11y 37/0, cockpit 21/0, fit 49/0. Installer
`Anvil-1.15.2-Setup.exe` 100,937,784 B `7394b91f…`; **install journey 28/0** (per-user,
installed index byte-identical to d1a4d843, desktop suite 32/32, upgrade keeps user data,
uninstall keeps %APPDATA%). GitHub release **v1.15.2 Latest** (exe + sha256.txt). Site:
`downloads/Anvil-1.15.2-Setup.exe.zip` 100,458,879 B `242aadf7…`,
`Anvil-1.15.2-source.zip` 45,710,027 B `350141be…`, downloads page at v1.15.2 with all
three real hashes; the dead `v1.15.1-beta` GitHub link now points at v1.15.2. Live zips
downloaded and re-hashed = same. Anvil repo commits `d9a20bb`, `34a8089`, docs pushed.

**Music Hub** — openDAW delisted (andremichelle-opendaw; third-party AGPL mirror, owner
call). hub_data 77->76 with counts adjusted, apps.html regenerated (76 links), index/browse
"all 76 apps", sitemap rebuilt from the live copy minus its four URLs (399->395), the
partial 133 MB upload deleted (388 files; folder 404s). pverrecchia-opendaw mirror kept
(200). Every hub page carries 0 andremichelle refs; the five changed files verify in sync.
Recorded in `webmusic-hub/CONTINUATION-2026-09-28.md`.

**Downloads** — Pattern Forge card rolled back to **1.0f**: labels said 1.0g but every
SHA-256 and the 97.1 MB size were the 1.0f artefacts', and no 1.0g build exists anywhere;
11 strings changed, deployed, PF zips 200, GitHub v1.0f-beta exists. Resonance's genuine
1.0g block untouched.

**Site verify** — `upload-site.py --verify` now has `never_public()` (shots-src/,
shots/.render/, *-bak, pod-i/, vault/files/*/pkg-*, three superseded installers) and counts
.htaccess as uncheckable; it prints "N file(s) skipped" separately. **NIGHTVERIFY
2026-11-29: 0 file(s) not in sync, 798 in sync, 118 skipped** (112 never-public +
6 .htaccess). Log `C:/Users/Moddy/radio-browser/verify-night.log`. Found and fixed during
the sweep: `radio/privacy/index.html` was missing live (the Play privacy URL) — uploaded,
`/radio/privacy/` now 200.

**Resonance drift** — 16 stale screenshots (12 `shots/resonance-*`, 4 `resonance/shots/*`)
replaced with the Nov-6 master set that matches `webmusic-hub/site` and `windows/payload`;
`downloads/resonance-studio-v2.0.5-beta.apk` was a misnamed 2.1.5 copy -> replaced with the
real 2.0.5 build (badging 2.0.5-beta / vc13). All 17 in sync.

**Linux / agent install** — repo docs answer "point an agent at the repo": `AGENTS.md` has
"Install the studio (Linux, macOS, Windows)" with commands + verification; README and
`docs/INSTALL.md` use `python3 -m http.server` (Windows alternative noted). Pushed
`9745ec0` + `0fc6f47`. Raw CDN lags minutes; the API at 0fc6f47 confirms the block.
Judgment: no .deb/AppImage needed (npm + static server is the right shape for a browser
studio); headless GL matters only for CI (`--use-angle=swiftshader`); numpy/pillow only for
the optional art packer.

## OPEN QUEUE

1. Studio social-preview image (GitHub) + publish `EXPLAINER.html` as a page; docs site
   stays local-only.
2. Optional: a one-command launcher (`bin/immersive-studio` that starts the static server
   and opens the browser) — judged nice-to-have, not needed.
3. Nothing blocking: Anvil parity closed, NIGHTVERIFY clean, hub delist done, drift fixed.

## TRAPS PAID (session L)

- Resolve every relative link against the page it sits on, never the site root (the first
  crawler invented ~400 phantom 404s that way).
- A rack unit without a LOOPS entry leaves the previous video playing over its still.
- `msedge` headless cannot resolve moddys.net on this host (ERR_NAME_NOT_RESOLVED); use
  Playwright's bundled Chromium.
- Python `.replace` on CRLF files misses silently — normalise CRLF to LF, patch, write
  back CRLF.
- Never regenerate `radio-browser/deploy/sitemap.xml` while `deploy/musichub/` is unstaged:
  the generator scans the deploy tree and drops 291 URLs. Edit the live sitemap instead.
- `upload-site.py` compares large files by size only; same-size content changes are caught
  for small files only — download and hash big artefacts after upload.
- The host answers **HTTP 300** (not 404) for missing files under `/downloads/`.

## FIRST MOVES NEXT SESSION

1. `ls` the front door: 8 units, SSH-it CTA "Download SSH-it ->", studio unit intact;
   gate `python3 check-site-landing.py` (expect 52/0).
2. NIGHTVERIFY any time: `python3 upload-site.py --verify > verify-night.log 2>&1`
   (expect "0 file(s) not in sync", ~118 skipped).
3. Optional: studio social preview + explainer page.

"""

s = s[:i] + block + s[j:]
out = s.replace("\n", "\r\n") if crlf else s
p.write_bytes(out.encode("utf-8"))
print("save block written; total bytes", len(out))
