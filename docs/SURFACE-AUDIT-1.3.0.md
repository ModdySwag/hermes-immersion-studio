# Studio 1.3.0 — GitHub, npm and moddys.net surface audit

**Audited:** 27 Dec 2026 (Australia/Adelaide), after the one-shot loader fix and the public deployment. **Question:** is Studio 1.3 accurately represented on every install/download and public surface?

## Result

**Yes — after this audit closed the gaps below.** The code, hosted studio, GitHub repo metadata/release, npm installers, front-door thumbnail/copy, portfolio, llms.txt, sitemap and downloads page all describe the same Studio 1.3.0 release.

## Gaps found and fixed

| Surface | Found before this pass | Corrected |
|---|---|---|
| npm `immersive-kit` | latest **0.1.1** | published **0.2.0**, rebuilt dist + lab source, latest confirmed |
| npm `design-effects-mcp` | latest **0.1.1**, no kit dependency | published **0.2.0**, 15 tools, kit dependency 0.2.0, latest confirmed |
| npm-installed MCP build path | ROOT resolved to node_modules and kit was a sibling assumption | installed packages now use the user's cwd for builds and resolve `immersive-kit` from dependencies; clean-fixture build proved it |
| GitHub release `1.3.0` assets | none | attached both npm tarballs + `hermes-immersion-studio-1.3.0.zip`; notes updated |
| GitHub repo description | generic pre-1.3 wording | names Compose/Discover/Shader Lab/Fluid Lab/Review + 15-tool MCP; homepage still https://moddys.net/studio/ |
| README current install facts | said npm packages were 0.1.1 / linked missing v1.0.1 release; three.js r180 | npm 0.2.0 commands, 1.3.0 release tarballs, three.js r187; built-module count corrected |
| moddys.net front-door Studio row | old "tune an effect stack / five looks" blurb + old screenshot | new full-studio blurb and new **studio-v13.webp** showing the Inspiration Atlas |
| moddys.net portfolio `/portfolio/` | old Studio description/title/thumbnail | regenerated from updated source data; new title, copy and thumbnail |
| moddys.net `/llms.txt` | old Studio summary | describes all five workspaces, free browser preview and Node local builder / 15-tool MCP |
| moddys.net `/sitemap.xml` | Studio lastmod 2026-11-29; home/portfolio 2026-12-25 | relevant lastmod entries updated to 2026-12-27 |
| moddys.net `/moddys-downloads.html` | no Immersion Studio entry | new card with v1.3.0, feature summary, direct GitHub installer downloads, npm commands, checksum instructions and SHA-256 hashes |
| `/studio/` HTML metadata | old description / five-look copy | new 153-char description in meta, Open Graph, Twitter and JSON-LD; new staged index deployed and hash-checked |
| Local moddys.net deploy mirror | old studio tree could overwrite live on a later upload | synced local `deploy/` allow-list subtree to staged live bytes: 134/134 match |

## Installers and downloads

| Artifact | Size | SHA-256 | Where |
|---|---:|---|---|
| `design-effects-mcp-0.2.0.tgz` | 151,513 B packed | `22fd2270ecc695de96a5e21e040f2d902e64811ecadf47a72fffeac594725bb4` | npm latest **0.2.0**; GitHub release asset; downloads card |
| `immersive-kit-0.2.0.tgz` | 7,116,015 B packed | `b0fc1bef8960c0bb309577a042c17f710e5161790232056415bad42c1107576b` | npm latest **0.2.0**; GitHub release asset; downloads card |
| `hermes-immersion-studio-1.3.0.zip` | 19,875,040 B | `fa0520d78f4b055463ea497a6d5d67c48576da2d57db34bf66176c88e528958b` | GitHub release named source archive |

Release: <https://github.com/ModdySwag/hermes-immersion-studio/releases/tag/1.3.0> · npm: <https://www.npmjs.com/package/immersive-kit> and <https://www.npmjs.com/package/design-effects-mcp>.

The npm registry was polled after its async processing notice: both `dist-tags.latest` now read **0.2.0**. Tarballs fetched back from npm had the **same SHA-256** as the release assets and local packed files. Npm shows `design-effects-mcp@0.2.0` dependencies **esbuild ^0.28.2** and **immersive-kit 0.2.0**.

### Installed-package proof

A clean scratch fixture installed both release tarballs. The installed server advertised **15 tools**, `studio_overview` returned version 1.3.0 with 55 patterns / 5 shader starters / 5 fluid presets, and the installed server's `deploy_build` wrote and bundled a **561,318-byte** scene in the user's current directory. PASS **4/4**. This caught and fixed the installed-package ROOT bug before the installer pass was called complete.

## Live moddys.net proof

- Public **Studio** browser smoke: **9/9**, zero console errors: workspaces, updated metadata, current vendor13 modules, 55-card Atlas + search, Shader Lab compile/draw, Fluid Lab canvas, Review preview-only Agent Bridge, and live one-shot loader.
- **Live loader final trace:** 54 samples, 35 visible, max progress 1.0, resets 0, finally absent.
- **Rendered surface smoke:** **9/9**, zero console errors: Studio row and new copy at the front door, selected preview loads the 1600×1000 `studio-v13.webp`; portfolio Studio card copy + new image; downloads Studio card with both direct asset links.
- **HTTP byte checks:** public root `index.html`, `llms.txt`, `sitemap.xml`, `portfolio/index.html`, `moddys-downloads.html`, `frontdoor/studio-v13.webp` and `studio/index.html` each matched local/staged SHA-256. Existing uploader `--verify` also reported all five upload-stage files in sync.
- **GitHub asset readback:** all three release assets downloaded over HTTPS and matched their local SHA-256 exactly (3/3).
- Visual screenshots of the live front door + downloads card were inspected for layout, not just DOM presence.

## GitHub release state

- Repository: <https://github.com/ModdySwag/hermes-immersion-studio> — public, homepage https://moddys.net/studio/.
- `main` includes the rebased Studio 1.3 code, loader fix, deployment record, installer/packaging fixes and this audit. The annotated tag **1.3.0** points at the packaging commit **b02e188** (retargeted from the earlier code-only commit before this audit closed; the release URL is unchanged). A docs-only audit commit follows on main.
- Release notes list the feature set, loader fix and installer section.
- Optional golden-image comparison remains unrun because `_probe/goldens` is absent; it is not claimed as a pass.

## Re-run

The live studio and live surfaces smoke suites ship under `plugin/tests-v13/` and require internet; all other tests remain offline against the local servers. The package/install verification scripts were run from the session scratch area. The front-door/portfolio source generators in `radio-browser` now produce the updated copy and thumbnail references, and the local deploy tree is mirrored to the staged live tree.
