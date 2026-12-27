import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

fs.mkdirSync('dist-electron', { recursive: true });

await esbuild.build({
  entryPoints: ['electron/main.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: 'dist-electron/main.cjs',
  external: ['electron', 'node:sqlite'],
  alias: {
    '@': path.resolve(process.cwd(), 'src'),
  },
  sourcemap: false,
  minify: false,
});

await esbuild.build({
  entryPoints: ['electron/preload.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: 'dist-electron/preload.cjs',
  external: ['electron'],
  sourcemap: false,
  minify: false,
});

console.log('[build-electron] Built dist-electron/main.cjs and dist-electron/preload.cjs');
