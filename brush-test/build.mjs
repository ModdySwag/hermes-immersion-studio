import * as esbuild from 'esbuild';
await esbuild.build({ entryPoints: ['src/scene.js'], bundle: true, format: 'iife', target: 'es2020', outfile: 'dist/scene.js', minify: true });
