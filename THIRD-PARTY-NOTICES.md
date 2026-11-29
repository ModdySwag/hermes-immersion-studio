# Third-party notices

The project is MIT-licensed (see `LICENSE`). It depends on, bundles or ships the
following third-party work:

## three.js

- MIT License, Copyright © 2010–2026 three.js authors.
- Used as the renderer and maths library. `kit/dist/kit.esm.js` leaves `three`
  external (the consuming project supplies it). `kit/dist/kit.js` is a gallery
  bundle and includes three.js.
- <https://github.com/mrdoob/three.js>

## esbuild

- MIT License, Copyright © 2020 Evan Wallace.
- Build-time dependency only; not shipped in the library or the pages.

## DM Serif Display

- SIL Open Font License 1.1, Copyright © 2014–2026 Colophon Foundry.
- The MSDF atlas in `kit/assets/fonts/` is generated from the font; the full
  licence text ships beside it as `kit/assets/fonts/OFL.txt`.

## three.js addons

- `GLTFLoader.js` and `BufferGeometryUtils.js` are part of three.js examples and
  carry the same MIT licence. They are copied into the studio's vendor folder for
  the deployed tool only.

## Generated artwork

- `kit/assets/` (plaster, mask, cards, foliage atlas, packs, models, video loop)
  was generated for this project with local models and tooling. It is not
  third-party stock and carries the project's MIT licence.
- No third-party study art, stock footage or vendor meshes are included in this
  repository or in any package built from it.
