import * as esbuild from 'esbuild';
const watch = process.argv.includes('--watch');
const options = {
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  outfile: 'dist/kit.js',
  sourcemap: true,
  minify: !watch,
  logLevel: 'info',
};
// The library build: same sources, ESM, three left external so an app keeps a
// single copy of the renderer. src/main.js is the gallery page, not the API.
const libraryOptions = {
  entryPoints: ['src/index.js'],
  bundle: true,
  format: 'esm',
  target: 'es2020',
  outfile: 'dist/kit.esm.js',
  sourcemap: true,
  minify: !watch,
  external: ['three'],
  logLevel: 'info',
};
if (watch) { const ctx = await esbuild.context(options); await ctx.watch(); console.log('watching'); }
else { await esbuild.build(options); await esbuild.build(libraryOptions); }
