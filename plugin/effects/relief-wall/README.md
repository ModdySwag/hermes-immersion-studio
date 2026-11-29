# relief-wall (folder effect)

This folder overrides the `relief-wall` entry in `../registry/effects.json`.
Edit `meta.json` here and the catalogue, the studio palette and `effects_list`
all change — no code.

## Contract

```
effects/<id>/
  meta.json    required: id, name, status (built|recipe), tags, cost,
               oneLiner, params{key:{default,min,max}}, degrade
  module.js    optional: an ES module the scaffolder copies into the project
               as src/<id>.js when this effect is composed
  README.md    optional
```

Install someone else's effect folder:

```
node plugin/server.mjs --add <path-or-git-url>
```

Restart the MCP child (or the studio's HTTP server) so the catalogue reloads.
