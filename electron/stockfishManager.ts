import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { StockfishStatus } from '@/types/chess';

const FALLBACK_RELEASE_URL =
  'https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-windows-x86-64-universal.zip';
const FALLBACK_VERSION = 'Stockfish 19 (sf_19)';

interface MetaFile {
  version: string;
  binaryPath: string;
  licensePath: string | null;
  installedAt: number;
}

export class StockfishManager {
  public readonly baseDir: string;
  private readonly metaPath: string;
  private installing = false;
  private installProgress = 0;
  private installMessage = '';
  private lastError: string | undefined;
  private cachedMeta: MetaFile | null = null;
  private onStatusChange?: (status: StockfishStatus) => void;

  constructor(baseDir: string, onStatusChange?: (status: StockfishStatus) => void) {
    this.baseDir = baseDir;
    this.metaPath = path.join(baseDir, 'engine-meta.json');
    this.onStatusChange = onStatusChange;
    fs.mkdirSync(baseDir, { recursive: true });
    this.loadMeta();
  }

  private loadMeta(): void {
    try {
      if (fs.existsSync(this.metaPath)) {
        const meta = JSON.parse(fs.readFileSync(this.metaPath, 'utf8')) as MetaFile;
        if (meta?.binaryPath && fs.existsSync(meta.binaryPath)) {
          this.cachedMeta = meta;
          return;
        }
      }
    } catch {
      // ignore broken meta
    }
    // Also discover if a binary was already extracted directly in baseDir
    const found = this.findBinaryRecursive(this.baseDir);
    if (found) {
      this.cachedMeta = {
        version: FALLBACK_VERSION,
        binaryPath: found,
        licensePath: this.findLicenseRecursive(this.baseDir),
        installedAt: Date.now(),
      };
    }
  }

  getStatus(): StockfishStatus {
    const installed = Boolean(this.cachedMeta?.binaryPath && fs.existsSync(this.cachedMeta.binaryPath));
    return {
      installed,
      installing: this.installing,
      installProgress: this.installProgress,
      installMessage: this.installMessage,
      binaryPath: installed ? this.cachedMeta!.binaryPath : null,
      version: installed ? this.cachedMeta!.version : null,
      source: installed ? 'native' : 'none',
      licensePath: this.cachedMeta?.licensePath ?? null,
      error: this.lastError,
    };
  }

  private emit(): void {
    this.onStatusChange?.(this.getStatus());
  }

  private findBinaryRecursive(dir: string): string | null {
    if (!fs.existsSync(dir)) return null;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isFile() && /^stockfish.*\.exe$/i.test(e.name)) {
        return full;
      }
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        const sub = this.findBinaryRecursive(path.join(dir, e.name));
        if (sub) return sub;
      }
    }
    return null;
  }

  private findLicenseRecursive(dir: string): string | null {
    if (!fs.existsSync(dir)) return null;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isFile() && /^(copying|license)(\.txt)?$/i.test(e.name)) {
        return full;
      }
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        const sub = this.findLicenseRecursive(path.join(dir, e.name));
        if (sub) return sub;
      }
    }
    return null;
  }

  private async resolveLatestWindowsRelease(): Promise<{ url: string; version: string }> {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch('https://api.github.com/repos/official-stockfish/Stockfish/releases/latest', {
        headers: {
          'User-Agent': 'SIGMA-ANALYSE/2.0',
          Accept: 'application/vnd.github+json',
        },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as {
          tag_name?: string;
          name?: string;
          prerelease?: boolean;
          assets?: Array<{ name?: string; browser_download_url?: string }>;
        };
        if (!data.prerelease && Array.isArray(data.assets)) {
          const archAsset =
            process.arch === 'arm64'
              ? data.assets.find((a) => a.name && /windows.*arm64.*\.zip$/i.test(a.name))
              : data.assets.find((a) => a.name && /windows.*x86-64-universal\.zip$/i.test(a.name)) ??
                data.assets.find((a) => a.name && /windows.*avx2.*\.zip$/i.test(a.name));
          if (archAsset?.browser_download_url) {
            return {
              url: archAsset.browser_download_url,
              version: `${data.name || 'Stockfish'} (${data.tag_name || 'stable'})`,
            };
          }
        }
      }
    } catch {
      // Fall back to verified Stockfish 19 official release URL
    }
    return { url: FALLBACK_RELEASE_URL, version: FALLBACK_VERSION };
  }

  private async downloadFileWithProgress(url: string, destPath: string): Promise<void> {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SIGMA-ANALYSE/2.0' },
      redirect: 'follow',
    });
    if (!res.ok || !res.body) {
      throw new Error(`Stockfish-Download fehlgeschlagen (HTTP ${res.status}).`);
    }

    const total = Number(res.headers.get('content-length') ?? '0') || 81431614;
    const fileStream = fs.createWriteStream(destPath);
    const reader = res.body.getReader();
    let loaded = 0;
    let lastEmit = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          fileStream.write(Buffer.from(value));
          loaded += value.byteLength;
          const now = Date.now();
          if (now - lastEmit > 150 || loaded >= total) {
            lastEmit = now;
            this.installProgress = Math.min(82, Math.round((loaded / total) * 82));
            const mbLoaded = (loaded / (1024 * 1024)).toFixed(1);
            const mbTotal = (total / (1024 * 1024)).toFixed(1);
            this.installMessage = `Lade Stockfish herunter (${mbLoaded} / ${mbTotal} MB)…`;
            this.emit();
          }
        }
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        fileStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
      });
    }
  }

  private extractZipWindows(zipPath: string, destDir: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const cmd = `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`;
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', cmd],
        { windowsHide: true, timeout: 120000 },
        (err, _stdout, stderr) => {
          if (err) {
            reject(new Error(`Entpacken fehlgeschlagen: ${stderr || err.message}`));
          } else {
            resolve();
          }
        }
      );
    });
  }

  public testUciHandshake(binaryPath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn(binaryPath, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });

      let detectedName = FALLBACK_VERSION;
      let uciOk = false;
      let readyOk = false;
      let finished = false;
      let buf = '';

      const done = (err?: Error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try {
          proc.stdin.write('quit\n');
        } catch {
          // ignore
        }
        setTimeout(() => {
          try {
            proc.kill();
          } catch {
            // ignore
          }
        }, 200);
        if (err) reject(err);
        else resolve(detectedName);
      };

      const timer = setTimeout(() => {
        done(new Error('Zeitüberschreitung beim UCI-Starttest von Stockfish.'));
      }, 15000);

      proc.on('error', (err) => done(new Error(`Stockfish konnte nicht gestartet werden: ${err.message}`)));

      proc.stdout.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (line.startsWith('id name ')) {
            detectedName = line.slice('id name '.length).trim();
          } else if (line.trim() === 'uciok') {
            uciOk = true;
            proc.stdin.write('isready\n');
          } else if (line.trim() === 'readyok' && uciOk) {
            readyOk = true;
            done();
          }
        }
      });

      proc.on('exit', (code) => {
        if (!readyOk && !finished) {
          done(new Error(`Stockfish wurde unerwartet beendet (Code ${code}).`));
        }
      });

      proc.stdin.write('uci\n');
    });
  }

  async ensureInstalled(force = false): Promise<StockfishStatus> {
    if (this.installing) return this.getStatus();
    if (!force && this.cachedMeta?.binaryPath && fs.existsSync(this.cachedMeta.binaryPath)) {
      return this.getStatus();
    }

    this.installing = true;
    this.installProgress = 2;
    this.lastError = undefined;
    this.installMessage = 'Prüfe neueste stabile Stockfish-Version…';
    this.emit();

    const zipPath = path.join(this.baseDir, 'stockfish-download.zip');
    const extractDir = path.join(this.baseDir, 'native');

    try {
      const release = await this.resolveLatestWindowsRelease();
      this.installMessage = `Lade ${release.version} herunter…`;
      this.emit();

      await this.downloadFileWithProgress(release.url, zipPath);

      this.installProgress = 86;
      this.installMessage = 'Entpacke Stockfish…';
      this.emit();

      if (fs.existsSync(extractDir)) {
        fs.rmSync(extractDir, { recursive: true, force: true });
      }
      fs.mkdirSync(extractDir, { recursive: true });
      await this.extractZipWindows(zipPath, extractDir);

      try {
        fs.unlinkSync(zipPath);
      } catch {
        // ignore
      }

      const binaryPath = this.findBinaryRecursive(extractDir);
      if (!binaryPath) {
        throw new Error('Stockfish-.exe wurde im heruntergeladenen Archiv nicht gefunden.');
      }

      this.installProgress = 94;
      this.installMessage = 'Teste UCI-Kommunikation…';
      this.emit();

      const detectedVersion = await this.testUciHandshake(binaryPath);
      const licensePath = this.findLicenseRecursive(extractDir);

      this.cachedMeta = {
        version: detectedVersion || release.version,
        binaryPath,
        licensePath,
        installedAt: Date.now(),
      };
      fs.writeFileSync(this.metaPath, JSON.stringify(this.cachedMeta, null, 2));

      this.installProgress = 100;
      this.installMessage = `${this.cachedMeta.version} erfolgreich eingerichtet.`;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Stockfish-Installation fehlgeschlagen.';
      this.installMessage = this.lastError;
      try {
        if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
      } catch {
        // ignore
      }
    } finally {
      this.installing = false;
      this.emit();
    }

    return this.getStatus();
  }
}
