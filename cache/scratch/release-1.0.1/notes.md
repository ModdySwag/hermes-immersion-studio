## Hermes Web Design Immersion Studio 1.0.1

The WebGL effect stack, browser studio and MCP server, packaged for install without the npm registry.

Packed from `main` at f3a67e6. Since 1.0.0 this carries the finish system and the surfaces chassis into the kit, a rebuilt library bundle, and the studio shell work now live at moddys.net/studio.

### What is new since 1.0.0

**immersive-kit 0.1.1**

- `src/ui/finish.css` + `finish.js` — the eleven-position finish system: surfaces, inks, accents, text-safe accent tokens, and the grain overlays, plus its boot helper.
- `src/ui/surfaces.css` — the opt-in `chrome:'surfaces'` chassis (34px strip + 28px ink footer).
- The assets that make the finish real are now inside the tarball (`assets/finish/`): Archivo variable and Plex Mono 400/500, paper grain and graphite grain.
- Foliage effect rewritten: anchored garden-wall cards with live colour, motion and drag.
- `dist/kit.esm.js` and `dist/kit.js` rebuilt from current sources — the 1.0.0 tarballs carried a stale bundle.
- `three` remains a peer dependency at 0.187.0.

**design-effects-mcp 0.1.1**

- `server.mjs` and the effect/preset registry updated; the foliage-wind effect data, presets and thumbnail refreshed.

**Studio (repo and site, not in the tarballs)**

- The machine-room studio shell: graphite default, 320/300 rails, grouped inspector, status strip, drawers under 1024px.
- `/surfaces/` gallery route and five rebuilt surface demos on the finish chassis.
- Front door Surfaces unit; Black renamed to Graphite with stored-key migration.

### Install from these tarballs

```bash
npm install ./immersive-kit-0.1.1.tgz
npm install ./design-effects-mcp-0.1.1.tgz
```

The kit is the library (three is a peer dependency). The plugin is the stdio MCP server; register `design-effects` in your client with `node <path>/server.mjs`.

### Checksums (SHA-256)

```
945b3d8e7d5f427b14ae70b2cc96e71ed34fdf9e9dd9c1e6c19857547f72d0b8  immersive-kit-0.1.1.tgz
e4eae97ef06b0800489b7adeaf050d9251337e148c2ea613d49de925496f6396  design-effects-mcp-0.1.1.tgz
```

npm registry: `immersive-kit@0.1.1` and `design-effects-mcp@0.1.1` are published; the tarballs here are the same build.
