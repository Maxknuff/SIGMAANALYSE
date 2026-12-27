import fs from 'node:fs';
import path from 'node:path';

const binDir = path.resolve(process.cwd(), 'node_modules', 'stockfish', 'bin');
const outDir = path.resolve(process.cwd(), 'public', 'stockfish');

fs.mkdirSync(outDir, { recursive: true });

// If node_modules/stockfish/bin exists, refresh local light assets (keep Vercel Hobby bundle tiny!)
if (fs.existsSync(binDir)) {
  const liteJs = 'stockfish-19-lite-single.js';
  const liteWasm = 'stockfish-19-lite-single.wasm';
  const strongJs = 'stockfish-19-single.js';
  const strongWasm = 'stockfish-19-single.wasm';

  for (const f of [liteJs, liteWasm, strongJs]) {
    const src = path.join(binDir, f);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(outDir, f));
    }
  }

  // Remove oversized full wasm from public/ if present (strong tier streams lazily via CDN with CORS)
  const localStrongWasm = path.join(outDir, strongWasm);
  if (fs.existsSync(localStrongWasm)) {
    fs.unlinkSync(localStrongWasm);
  }

  const pkgLicense = path.resolve(process.cwd(), 'node_modules', 'stockfish', 'Copying.txt');
  if (fs.existsSync(pkgLicense)) {
    fs.copyFileSync(pkgLicense, path.join(outDir, 'STOCKFISH_LICENSE.txt'));
  }

  const liteBytes = fs.existsSync(path.join(outDir, liteWasm))
    ? fs.statSync(path.join(outDir, liteWasm)).size
    : 1845971;
  const strongBytes = fs.existsSync(path.join(binDir, strongWasm))
    ? fs.statSync(path.join(binDir, strongWasm)).size
    : 99169054;

  const manifest = {
    generatedAt: new Date().toISOString(),
    version: '19',
    files: [
      {
        file: liteJs,
        url: `/stockfish/${liteJs}`,
        bytes: fs.statSync(path.join(outDir, liteJs)).size,
        tier: 'fast',
        kind: 'js',
      },
      {
        file: liteWasm,
        url: `/stockfish/${liteWasm}`,
        bytes: liteBytes,
        tier: 'fast',
        kind: 'wasm',
      },
      {
        file: strongJs,
        url: `/stockfish/${strongJs}`,
        bytes: fs.statSync(path.join(outDir, strongJs)).size,
        tier: 'strong',
        kind: 'js',
      },
      {
        file: strongWasm,
        url: 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-single.wasm',
        bytes: strongBytes,
        tier: 'strong',
        kind: 'wasm',
        remote: true,
      },
    ],
  };

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('[copy-stockfish] Prepared lightweight Vercel-safe public/stockfish/ assets.');
} else if (fs.existsSync(path.join(outDir, 'manifest.json'))) {
  console.log('[copy-stockfish] Using pre-staged public/stockfish/ assets.');
} else {
  console.warn('[copy-stockfish] No stockfish assets found.');
}
