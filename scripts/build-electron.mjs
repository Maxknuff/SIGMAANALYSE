import { execSync } from 'node:child_process';
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

fs.mkdirSync('dist-electron', { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));

let gitCommit = 'unknown';
try {
  gitCommit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
} catch {
  // ignore when git is unavailable
}

const buildDate = new Date().toISOString();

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
  define: {
    __APP_NAME__: JSON.stringify(pkg.productName || 'SIGMA-ANALYSE'),
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(buildDate),
    __GIT_COMMIT__: JSON.stringify(gitCommit),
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

console.log(
  `[build-electron] Built v${pkg.version} (${gitCommit}) dist-electron/main.cjs and dist-electron/preload.cjs`
);
