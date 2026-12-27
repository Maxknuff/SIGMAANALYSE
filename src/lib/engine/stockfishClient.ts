import type {
  EngineDownloadProgress,
  EnginePvLine,
  EngineScore,
  EngineTier,
} from '@/types/chess';
import {
  parseBestMoveLine,
  parseUciInfoLine,
  toEnginePvLine,
  type ParsedUciInfo,
} from '@/lib/engine/uciParser';

interface ManifestFile {
  file: string;
  url?: string;
  bytes: number;
  tier: 'fast' | 'strong' | 'meta';
  kind?: 'js' | 'wasm';
  remote?: boolean;
}

interface StockfishManifest {
  generatedAt: string;
  version?: string;
  files: ManifestFile[];
}

export interface EngineAssetSet {
  tier: EngineTier;
  jsUrl: string;
  wasmUrl: string;
  wasmBytes: number;
  label: string;
}

export interface PositionEvalResult {
  fen: string;
  depth: number;
  score: EngineScore; // White perspective
  bestMoveUci: string | null;
  pvLines: EnginePvLine[];
}

const CACHE_NAME = 'sigmaanalyse-stockfish-v1';

let cachedManifest: StockfishManifest | null = null;

export async function loadStockfishManifest(): Promise<StockfishManifest> {
  if (cachedManifest) return cachedManifest;
  const res = await fetch('/stockfish/manifest.json', { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error('Stockfish-Manifest konnte nicht geladen werden. Sind die WASM-Dateien vorhanden?');
  }
  const json = (await res.json()) as StockfishManifest;
  cachedManifest = json;
  return json;
}

export function resolveAssetsForTier(
  manifest: StockfishManifest,
  requestedTier: EngineTier
): { assets: EngineAssetSet; fallbackUsed: boolean } {
  const findPair = (tier: EngineTier): EngineAssetSet | null => {
    const js = manifest.files.find((f) => f.tier === tier && f.file.endsWith('.js'));
    const wasm = manifest.files.find((f) => f.tier === tier && f.file.endsWith('.wasm'));
    if (!js || !wasm) return null;
    const versionMatch = js.file.match(/stockfish-([\d.]+)/i);
    const ver = manifest.version ?? (versionMatch ? versionMatch[1] : 'WASM');
    return {
      tier,
      jsUrl: js.url ?? `/stockfish/${js.file}`,
      wasmUrl: wasm.url ?? `/stockfish/${wasm.file}`,
      wasmBytes: wasm.bytes,
      label:
        tier === 'fast'
          ? `Stockfish ${ver} Lite (Schnell)`
          : `Stockfish ${ver} Voll (Stark)`,
    };
  };

  const preferred = findPair(requestedTier);
  if (preferred) return { assets: preferred, fallbackUsed: false };

  const altTier: EngineTier = requestedTier === 'strong' ? 'fast' : 'strong';
  const fallback = findPair(altTier);
  if (fallback) return { assets: fallback, fallbackUsed: true };

  throw new Error('Keine kompatible Stockfish-WASM-Datei gefunden.');
}

async function warmEngineCache(
  assets: EngineAssetSet,
  onProgress?: (p: EngineDownloadProgress) => void
): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return;
  }
  try {
    const cache = await window.caches.open(CACHE_NAME);
    const existingWasm = await cache.match(assets.wasmUrl);
    if (existingWasm) {
      onProgress?.({
        tier: assets.tier,
        loadedBytes: assets.wasmBytes,
        totalBytes: assets.wasmBytes,
        percent: 100,
        cached: true,
        stage: 'initializing',
      });
      return;
    }

    onProgress?.({
      tier: assets.tier,
      loadedBytes: 0,
      totalBytes: assets.wasmBytes,
      percent: 0,
      cached: false,
      stage: 'downloading',
    });

    const response = await fetch(assets.wasmUrl);
    if (!response.ok) {
      throw new Error(`Engine-Download fehlgeschlagen (${response.status}).`);
    }

    const headerLen = Number(response.headers.get('content-length') ?? '0');
    const totalBytes = headerLen > 0 ? headerLen : assets.wasmBytes;

    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          const percent = totalBytes > 0 ? Math.min(99, Math.round((loaded / totalBytes) * 100)) : 0;
          onProgress?.({
            tier: assets.tier,
            loadedBytes: loaded,
            totalBytes,
            percent,
            cached: false,
            stage: 'downloading',
          });
        }
      }

      const combined = new Uint8Array(loaded);
      let offset = 0;
      for (const c of chunks) {
        combined.set(c, offset);
        offset += c.byteLength;
      }

      const cacheResponse = new Response(combined, {
        status: 200,
        headers: {
          'Content-Type': 'application/wasm',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
      await cache.put(assets.wasmUrl, cacheResponse);
    } else {
      await cache.put(assets.wasmUrl, response.clone());
    }

    onProgress?.({
      tier: assets.tier,
      loadedBytes: totalBytes,
      totalBytes,
      percent: 100,
      cached: false,
      stage: 'initializing',
    });
  } catch {
    // Non-fatal: browser HTTP cache can still load the file directly in the Worker
  }
}

export async function clearStockfishCache(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  await window.caches.delete(CACHE_NAME);
}

/**
 * Manages a dedicated Stockfish WASM Web Worker communicating via UCI protocol.
 * Guarantees clean cancellation, non-blocking UI, and deterministic lifecycle disposal.
 */
export class StockfishClient {
  private worker: Worker | null = null;
  private ready = false;
  private tier: EngineTier = 'fast';
  private label = 'Stockfish';
  private fallbackUsed = false;
  private multiPv = 1;
  private activeSearchId = 0;
  private messageListeners = new Set<(line: string) => void>();
  private disposed = false;

  get engineName(): string {
    return this.label;
  }

  get activeTier(): EngineTier {
    return this.tier;
  }

  get usedFallback(): boolean {
    return this.fallbackUsed;
  }

  get isReady(): boolean {
    return this.ready && this.worker !== null && !this.disposed;
  }

  async init(
    requestedTier: EngineTier,
    multiPv = 3,
    onProgress?: (p: EngineDownloadProgress) => void
  ): Promise<{ label: string; tier: EngineTier; fallbackUsed: boolean }> {
    if (this.disposed) {
      throw new Error('Engine-Instanz wurde bereits beendet.');
    }

    if (this.worker && this.tier === requestedTier && this.ready) {
      await this.setMultiPv(multiPv);
      return { label: this.label, tier: this.tier, fallbackUsed: this.fallbackUsed };
    }

    this.terminate();

    const manifest = await loadStockfishManifest();
    const { assets, fallbackUsed } = resolveAssetsForTier(manifest, requestedTier);
    this.tier = assets.tier;
    this.label = assets.label;
    this.fallbackUsed = fallbackUsed;
    this.multiPv = Math.max(1, Math.min(4, multiPv));

    await warmEngineCache(assets, onProgress);

    onProgress?.({
      tier: assets.tier,
      loadedBytes: assets.wasmBytes,
      totalBytes: assets.wasmBytes,
      percent: 100,
      cached: true,
      stage: 'initializing',
    });

    await this.spawnWorker(assets);

    onProgress?.({
      tier: assets.tier,
      loadedBytes: assets.wasmBytes,
      totalBytes: assets.wasmBytes,
      percent: 100,
      cached: true,
      stage: 'ready',
    });

    return { label: this.label, tier: this.tier, fallbackUsed };
  }

  private spawnWorker(assets: EngineAssetSet): Promise<void> {
    return new Promise((resolve, reject) => {
      if (typeof Worker === 'undefined') {
        reject(new Error('Web Workers werden von diesem Browser nicht unterstützt.'));
        return;
      }

      const workerUrl = `${assets.jsUrl}#${encodeURIComponent(assets.wasmUrl)}`;
      let worker: Worker;
      try {
        worker = new Worker(workerUrl);
      } catch (err) {
        reject(
          new Error(
            err instanceof Error
              ? `Stockfish Worker konnte nicht gestartet werden: ${err.message}`
              : 'Stockfish Worker konnte nicht gestartet werden.'
          )
        );
        return;
      }

      this.worker = worker;
      this.ready = false;

      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.terminate();
          reject(
            new Error(
              'Zeitüberschreitung beim Starten von Stockfish. Bitte „Schnelle Analyse“ versuchen.'
            )
          );
        }
      }, 45000);

      worker.onmessage = (evt: MessageEvent) => {
        const line = typeof evt.data === 'string' ? evt.data : String(evt.data ?? '');
        if (!settled) {
          if (line.includes('uciok')) {
            worker.postMessage(`setoption name MultiPV value ${this.multiPv}`);
            worker.postMessage('setoption name Hash value 32');
            worker.postMessage('isready');
          } else if (line.includes('readyok')) {
            settled = true;
            clearTimeout(timeout);
            this.ready = true;
            resolve();
          }
        }
        for (const listener of this.messageListeners) {
          listener(line);
        }
      };

      worker.onerror = (evt) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.terminate();
          reject(
            new Error(
              evt.message ||
                'Fehler beim Laden der Stockfish-WASM-Engine (möglicherweise zu wenig Arbeitsspeicher).'
            )
          );
        }
      };

      worker.postMessage('uci');
    });
  }

  async setMultiPv(value: number): Promise<void> {
    const clamped = Math.max(1, Math.min(4, Math.round(value)));
    this.multiPv = clamped;
    if (!this.worker || !this.ready) return;
    this.worker.postMessage(`setoption name MultiPV value ${clamped}`);
    await this.waitReady();
  }

  private waitReady(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.worker) {
        resolve();
        return;
      }
      const timeout = setTimeout(resolve, 4000);
      const handler = (line: string) => {
        if (line.includes('readyok')) {
          clearTimeout(timeout);
          this.messageListeners.delete(handler);
          resolve();
        }
      };
      this.messageListeners.add(handler);
      this.worker.postMessage('isready');
    });
  }

  stop(): void {
    this.activeSearchId++;
    if (this.worker && this.ready) {
      this.worker.postMessage('stop');
    }
  }

  async newGame(): Promise<void> {
    if (!this.worker || !this.ready) return;
    this.worker.postMessage('ucinewgame');
    await this.waitReady();
  }

  evaluateFen(
    fen: string,
    options: {
      depth: number;
      multiPv?: number;
      signal?: AbortSignal;
      onUpdate?: (depth: number, pvLines: EnginePvLine[]) => void;
    }
  ): Promise<PositionEvalResult> {
    if (!this.worker || !this.ready) {
      return Promise.reject(new Error('Stockfish ist nicht initialisiert.'));
    }

    const searchId = ++this.activeSearchId;
    const sideToMove: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const worker = this.worker;

    if (typeof options.multiPv === 'number' && options.multiPv !== this.multiPv) {
      this.multiPv = Math.max(1, Math.min(4, Math.round(options.multiPv)));
      worker.postMessage(`setoption name MultiPV value ${this.multiPv}`);
    }

    return new Promise((resolve, reject) => {
      const latestByPv = new Map<number, ParsedUciInfo>();
      let maxDepthSeen = 0;
      let finished = false;

      const cleanup = () => {
        this.messageListeners.delete(handler);
        options.signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (finished) return;
        finished = true;
        worker.postMessage('stop');
        cleanup();
        reject(new DOMException('Analyse abgebrochen', 'AbortError'));
      };

      const buildLines = (): EnginePvLine[] =>
        Array.from(latestByPv.values())
          .sort((a, b) => a.multipv - b.multipv)
          .map((info) => toEnginePvLine(info, fen));

      const handler = (line: string) => {
        if (finished || searchId !== this.activeSearchId) return;

        const info = parseUciInfoLine(line, sideToMove);
        if (info && !info.isBound) {
          const prev = latestByPv.get(info.multipv);
          if (!prev || info.depth >= prev.depth) {
            latestByPv.set(info.multipv, info);
          }
          if (info.depth > maxDepthSeen) {
            maxDepthSeen = info.depth;
          }
          if (options.onUpdate) {
            options.onUpdate(maxDepthSeen, buildLines());
          }
          return;
        }

        const bm = parseBestMoveLine(line);
        if (bm) {
          finished = true;
          cleanup();
          const pvLines = buildLines();
          const primary = pvLines[0];
          const score: EngineScore = primary?.score ?? { type: 'cp', value: 0 };
          resolve({
            fen,
            depth: maxDepthSeen || options.depth,
            score,
            bestMoveUci: bm.bestmove ?? primary?.pvUci[0] ?? null,
            pvLines,
          });
        }
      };

      if (options.signal?.aborted) {
        onAbort();
        return;
      }

      options.signal?.addEventListener('abort', onAbort, { once: true });
      this.messageListeners.add(handler);

      worker.postMessage('stop');
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go depth ${Math.max(6, Math.min(24, Math.round(options.depth)))}`);
    });
  }

  terminate(): void {
    this.activeSearchId++;
    this.ready = false;
    this.messageListeners.clear();
    if (this.worker) {
      try {
        this.worker.postMessage('quit');
      } catch {
        // ignore
      }
      this.worker.terminate();
      this.worker = null;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.terminate();
  }
}
