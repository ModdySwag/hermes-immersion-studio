# Contributing

Issues and pull requests are welcome.

1. Install: `npm install`, then `npm install --prefix kit` and `npm install --prefix plugin`
   (Node 20+).
2. Check: `npm run check` (registry in sync) and `npm test` (effect modules parse).
3. Serve the project root (`python3 -m http.server 8899`) and open
   <http://127.0.0.1:8899/studio/>; `node plugin/server.mjs --http 8898` adds Build.
4. Do not hand-edit the generated `deploy/studio-site/` copy; `_probe/stage-studio-site.py`
   rebuilds it. `deploy/` outputs are generated.
5. The paper/graphite finish is viewer chrome: never write it into a scene, a template or a built
   page. Built pages keep their own look palette.

By contributing you agree your work is licensed MIT, like the rest of the repository.
