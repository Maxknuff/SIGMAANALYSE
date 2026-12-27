import os from 'node:os';
import type {
  BackgroundQueueStatus,
  EngineIntensity,
  ImportProgress,
} from '@/types/chess';
import { getIntensityParams, getResourcePreset, type LocalDatabase } from './database';
import { analyzeGameNative, NativeStockfishEngine } from './stockfishEngine';
import type { StockfishManager } from './stockfishManager';
import { importChessComArchiveGames, syncProfile } from './chesscomClient';

export class BackgroundQueueManager {
  private engine: NativeStockfishEngine | null = null;
  private liveEngine: NativeStockfishEngine | null = null;
  private loopRunning = false;
  private paused = false;
  private suspendedBySystem = false;
  private currentAbort: AbortController | null = null;
  private syncAbort: AbortController | null = null;
  private syncTimer: NodeJS.Timeout | null = null;

  private currentGameId: string | null = null;
  private currentOpponent: string | null = null;
  private currentPly = 0;
  private totalPlies = 0;
  private positionsEvaluated = 0;
  private currentDepth = 0;
  private targetDepth = 14;
  private currentNps = 0;
  private lastSyncAt: number | null = null;
  private syncStatusMessage = 'Bereit';
  private recentErrors: Array<{ gameId: string; message: string; at: number }> = [];

  private lastCpuSample = os.cpus();
  private lastCpuPercent: number | null = null;
  private lastEmitTs = 0;

  constructor(
    private readonly db: LocalDatabase,
    private readonly stockfishManager: StockfishManager,
    private readonly hooks: {
      onQueueStatus: (status: BackgroundQueueStatus) => void;
      onImportProgress: (p: ImportProgress) => void;
      onDataChanged: () => void;
    }
  ) {
    this.lastSyncAt = this.db.getKv<number>('last_chesscom_sync_at');
  }

  private sampleCpuPercent(): number | null {
    const curr = os.cpus();
    let idleDiff = 0;
    let totalDiff = 0;
    for (let i = 0; i < curr.length; i++) {
      const a = this.lastCpuSample[i]?.times;
      const b = curr[i]?.times;
      if (!a || !b) continue;
      const aTotal = a.user + a.nice + a.sys + a.idle + a.irq;
      const bTotal = b.user + b.nice + b.sys + b.idle + b.irq;
      idleDiff += b.idle - a.idle;
      totalDiff += bTotal - aTotal;
    }
    this.lastCpuSample = curr;
    if (totalDiff > 0) {
      this.lastCpuPercent = Math.round(((totalDiff - idleDiff) / totalDiff) * 100);
    }
    return this.lastCpuPercent;
  }

  getActiveEngineParams() {
    const settings = this.db.getSettings();
    const cpuCores = Math.max(1, os.cpus().length || 4);
    const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));

    let threads = settings.engineThreads;
    let hashMb = settings.engineHashMb;
    if (settings.resourceProfile !== 'custom') {
      const preset = getResourcePreset(settings.resourceProfile, cpuCores, totalRamMb);
      threads = preset.threads;
      hashMb = preset.hashMb;
    }

    const intensityDefaults = getIntensityParams(settings.engineIntensity);
    const depth = settings.engineDepth || intensityDefaults.depth;
    const moveTimeMs = settings.engineMoveTimeMs || 0;
    const multiPv = settings.multiPv || intensityDefaults.multiPv;

    return { threads, hashMb, depth, moveTimeMs, multiPv, intensity: settings.engineIntensity };
  }

  getStatus(): BackgroundQueueStatus {
    const settings = this.db.getSettings();
    const counts = settings.username
      ? this.db.getGameCounts(settings.username)
      : { imported: 0, analyzed: 0, standard: 0 };
    const qCounts = this.db.getQueueCounts();
    const params = this.getActiveEngineParams();
    const sf = this.stockfishManager.getStatus();

    const mode: BackgroundQueueStatus['mode'] = !settings.username
      ? 'idle'
      : qCounts.pending > 0 || qCounts.running > 0
      ? settings.autoMode
      : 'watch_new';

    return {
      running: this.loopRunning && !this.paused && !this.suspendedBySystem,
      paused: this.paused || this.suspendedBySystem,
      mode,
      importedCount: counts.standard,
      analyzedCount: counts.analyzed,
      pendingCount: qCounts.pending + qCounts.running,
      errorCount: qCounts.error,
      currentGameId: this.currentGameId,
      currentOpponent: this.currentOpponent,
      currentPly: this.currentPly,
      totalPlies: this.totalPlies,
      positionsEvaluated: this.positionsEvaluated,
      currentDepth: this.currentDepth,
      targetDepth: this.targetDepth || params.depth,
      currentNps: this.currentNps,
      lastChessComSyncAt: this.lastSyncAt,
      syncStatusMessage: this.syncStatusMessage,
      activeThreads: params.threads,
      activeHashMb: params.hashMb,
      activeIntensity: params.intensity,
      engineVersion: sf.version,
      cpuPercent: this.sampleCpuPercent(),
      freeRamMb: Math.round(os.freemem() / (1024 * 1024)),
      totalRamMb: Math.round(os.totalmem() / (1024 * 1024)),
      recentErrors: this.recentErrors.slice(0, 6),
    };
  }

  private emit(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastEmitTs < 300) return;
    this.lastEmitTs = now;
    this.hooks.onQueueStatus(this.getStatus());
  }

  startAutoWatchTimer(): void {
    this.stopAutoWatchTimer();
    const settings = this.db.getSettings();
    if (!settings.autoCheckNewGames || !settings.username) return;
    const ms = Math.max(5, settings.autoCheckIntervalMinutes || 15) * 60 * 1000;
    this.syncTimer = setInterval(() => {
      void this.checkNewGamesFromChessCom();
    }, ms);
  }

  stopAutoWatchTimer(): void {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
  }

  async checkNewGamesFromChessCom(): Promise<void> {
    const settings = this.db.getSettings();
    if (!settings.username) return;
    if (this.syncAbort) return;

    const ctrl = new AbortController();
    this.syncAbort = ctrl;
    this.syncStatusMessage = 'Prüfe Chess.com auf neue Partien…';
    this.emit(true);

    try {
      await syncProfile(this.db, settings.username);
      const res = await importChessComArchiveGames({
        db: this.db,
        username: settings.username,
        mode: 'update',
        signal: ctrl.signal,
        onProgress: this.hooks.onImportProgress,
      });
      this.lastSyncAt = Date.now();
      this.db.setKv('last_chesscom_sync_at', this.lastSyncAt);

      if (res.insertedIds.length > 0) {
        const params = this.getActiveEngineParams();
        // Mode A: Prioritize newly arrived games at the top of the queue!
        this.db.enqueueGames(res.insertedIds, {
          priority: 1000,
          intensity: params.intensity,
          targetDepth: params.depth,
        });
        this.syncStatusMessage = `${res.insertedIds.length} neue Partie(n) gefunden und priorisiert.`;
        this.hooks.onDataChanged();
        void this.startLoop();
      } else {
        this.syncStatusMessage = 'Aktuell (frische Partien können durch Chess.com-Caching leicht verzögert erscheinen).';
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Aktualisierung fehlgeschlagen.';
      this.syncStatusMessage = `Sync-Hinweis: ${msg}`;
    } finally {
      this.syncAbort = null;
      this.emit(true);
    }
  }

  enqueuePendingBackfill(limit?: number): number {
    const settings = this.db.getSettings();
    if (!settings.username) return 0;
    const cap = limit ?? settings.backfillLimit ?? 500;
    const ids = this.db.getNewestUnanalyzedGameIds(settings.username, cap);
    const params = this.getActiveEngineParams();
    const added = this.db.enqueueGames(ids, {
      priority: 100,
      intensity: params.intensity,
      targetDepth: params.depth,
    });
    this.emit(true);
    if (added > 0 && !this.paused) {
      void this.startLoop();
    }
    return added;
  }

  enqueueAllUnanalyzed(): number {
    return this.enqueuePendingBackfill(5000);
  }

  prioritizeGame(gameId: string, forceReanalyze = false, intensityOverride?: EngineIntensity): void {
    const params = this.getActiveEngineParams();
    const intensity = intensityOverride ?? params.intensity;
    const depth = intensityOverride ? getIntensityParams(intensityOverride).depth : params.depth;

    this.db.enqueueGames([gameId], {
      priority: 2000,
      intensity,
      targetDepth: depth,
      forceRequeue: forceReanalyze,
    });
    this.emit(true);
    this.paused = false;
    void this.startLoop();
  }

  start(): void {
    this.paused = false;
    this.suspendedBySystem = false;
    this.emit(true);
    void this.startLoop();
  }

  pause(): void {
    this.paused = true;
    this.engine?.abortSearch();
    this.emit(true);
  }

  resume(): void {
    this.paused = false;
    this.suspendedBySystem = false;
    this.emit(true);
    void this.startLoop();
  }

  onSystemSuspend(): void {
    this.suspendedBySystem = true;
    this.engine?.abortSearch();
    this.emit(true);
  }

  onSystemResume(): void {
    this.suspendedBySystem = false;
    this.emit(true);
    if (!this.paused) {
      void this.startLoop();
    }
  }

  cancelCurrent(): void {
    if (this.currentGameId) {
      this.db.updateQueueItem(this.currentGameId, { status: 'cancelled' });
    }
    this.currentAbort?.abort();
    this.emit(true);
  }

  resetQueue(): void {
    this.currentAbort?.abort();
    this.db.resetQueue();
    this.currentGameId = null;
    this.currentOpponent = null;
    this.currentPly = 0;
    this.totalPlies = 0;
    this.currentDepth = 0;
    this.currentNps = 0;
    this.emit(true);
  }

  async reconfigureEngine(): Promise<void> {
    if (!this.engine) return;
    const params = this.getActiveEngineParams();
    try {
      await this.engine.configure(params.threads, params.hashMb, params.multiPv);
    } catch {
      // Next loop iteration will restart cleanly if needed
    }
    this.emit(true);
  }

  private async ensureNativeEngine(): Promise<NativeStockfishEngine> {
    let status = this.stockfishManager.getStatus();
    if (!status.installed || !status.binaryPath) {
      status = await this.stockfishManager.ensureInstalled(false);
    }
    if (!status.installed || !status.binaryPath) {
      throw new Error(status.error || 'Native Stockfish-Engine konnte nicht eingerichtet werden.');
    }

    const params = this.getActiveEngineParams();
    if (!this.engine) {
      this.engine = new NativeStockfishEngine(status.binaryPath);
    }
    await this.engine.start({
      threads: params.threads,
      hashMb: params.hashMb,
      multiPv: params.multiPv,
    });
    return this.engine;
  }

  async evaluateLive(
    fen: string,
    opts: { depth?: number; moveTimeMs?: number; multiPv?: number } = {}
  ) {
    let status = this.stockfishManager.getStatus();
    if (!status.installed || !status.binaryPath) {
      status = await this.stockfishManager.ensureInstalled(false);
    }
    if (!status.installed || !status.binaryPath) {
      throw new Error(status.error || 'Stockfish nicht verfügbar.');
    }

    if (!this.liveEngine) {
      this.liveEngine = new NativeStockfishEngine(status.binaryPath);
    }
    const multiPv = opts.multiPv ?? 2;
    await this.liveEngine.start({ threads: 1, hashMb: 128, multiPv });
    return this.liveEngine.evaluateFen(fen, {
      depth: opts.depth ?? 14,
      moveTimeMs: opts.moveTimeMs,
      multiPv,
    });
  }

  stopLiveEval(): void {
    this.liveEngine?.abortSearch();
  }

  private async startLoop(): Promise<void> {
    if (this.loopRunning || this.paused || this.suspendedBySystem) return;
    this.loopRunning = true;
    this.emit(true);

    try {
      while (!this.paused && !this.suspendedBySystem) {
        const next = this.db.getNextPendingQueueItem();
        if (!next) break;

        const game = this.db.getGameById(next.gameId);
        if (!game || !game.isStandardVariant) {
          this.db.updateQueueItem(next.gameId, {
            status: 'error',
            error: 'Partie fehlt oder ist eine nicht unterstützte Variante.',
          });
          continue;
        }

        const params = this.getActiveEngineParams();
        const depth = next.targetDepth || params.depth;

        this.currentGameId = game.id;
        this.currentOpponent = game.opponentName;
        this.currentPly = 0;
        this.totalPlies = game.plyCount;
        this.currentDepth = 0;
        this.targetDepth = depth;
        this.currentNps = 0;

        this.db.updateQueueItem(game.id, {
          status: 'running',
          currentPly: 0,
          totalPlies: game.plyCount,
          targetDepth: depth,
          error: null,
        });
        this.emit(true);

        const ctrl = new AbortController();
        this.currentAbort = ctrl;

        try {
          const engine = await this.ensureNativeEngine();
          this.db.updateQueueItem(game.id, { engineVersion: engine.engineName });

          const analysis = await analyzeGameNative({
            engine,
            game,
            intensity: next.intensity || params.intensity,
            depth,
            moveTimeMs: params.moveTimeMs,
            multiPv: params.multiPv,
            signal: ctrl.signal,
            isPaused: () => this.paused || this.suspendedBySystem,
            onProgress: (p) => {
              this.currentPly = p.currentPly;
              this.totalPlies = p.totalPlies;
              this.currentDepth = p.currentDepth;
              this.currentNps = p.nps;
              this.positionsEvaluated++;
              this.db.updateQueueItem(game.id, {
                currentPly: p.currentPly,
                totalPlies: p.totalPlies,
                currentDepth: p.currentDepth,
              });
              this.emit(false);
            },
          });

          this.db.saveAnalysis(analysis);
          this.db.updateQueueItem(game.id, {
            status: 'done',
            currentPly: game.plyCount,
            currentDepth: depth,
            engineVersion: analysis.engineVersion,
            error: null,
          });
          this.hooks.onDataChanged();
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            if (this.paused || this.suspendedBySystem) {
              this.db.updateQueueItem(game.id, { status: 'pending' });
            }
          } else {
            const msg = err instanceof Error ? err.message : 'Analyse fehlgeschlagen.';
            this.db.updateQueueItem(game.id, { status: 'error', error: msg });
            this.recentErrors.unshift({ gameId: game.id, message: msg, at: Date.now() });
            if (this.recentErrors.length > 20) this.recentErrors.pop();
          }
        } finally {
          this.currentAbort = null;
          this.currentGameId = null;
          this.currentOpponent = null;
          this.currentNps = 0;
          this.emit(true);
        }
      }
    } finally {
      this.loopRunning = false;
      this.emit(true);
    }
  }

  shutdown(): void {
    this.stopAutoWatchTimer();
    this.syncAbort?.abort();
    this.currentAbort?.abort();
    // Reset any currently running item back to 'pending' so next app start resumes cleanly!
    if (this.currentGameId) {
      try {
        this.db.updateQueueItem(this.currentGameId, { status: 'pending' });
      } catch {
        // ignore
      }
    }
    this.engine?.stopAndKill();
    this.liveEngine?.stopAndKill();
  }
}
