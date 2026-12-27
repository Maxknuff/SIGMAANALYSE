import { execFile } from 'node:child_process';
import os from 'node:os';
import type {
  AnalysisProfile,
  BackgroundQueueStatus,
  EngineIntensity,
  ImportProgress,
} from '@/types/chess';
import {
  getProfileEngineParams,
  getResourcePreset,
  type LocalDatabase,
} from './database';
import { analyzeGameNative, NativeStockfishEngine } from './stockfishEngine';
import type { StockfishManager } from './stockfishManager';
import { importChessComArchiveGames, syncProfile } from './chesscomClient';

export class BackgroundQueueManager {
  private engine: NativeStockfishEngine | null = null;
  private liveEngine: NativeStockfishEngine | null = null;
  private liveIdleTimer: NodeJS.Timeout | null = null;
  private engineCpuTimer: NodeJS.Timeout | null = null;

  private loopRunning = false;
  private paused = false;
  private suspendedBySystem = false;
  private currentAbort: AbortController | null = null;
  private syncAbort: AbortController | null = null;
  private syncTimer: NodeJS.Timeout | null = null;

  private currentGameId: string | null = null;
  private currentProfile: AnalysisProfile | null = null;
  private currentPhase: 0 | 1 | 2 | 3 = 0;
  private currentOpponent: string | null = null;
  private currentPly = 0;
  private totalPlies = 0;
  private positionsEvaluated = 0;
  private currentDepth = 0;
  private targetDepth = 10;
  private currentNps = 0;
  private lastThrottlePauseMs = 0;
  private lastQueuePersistTs = 0;

  private lastSyncAt: number | null = null;
  private syncStatusMessage = 'Bereit';
  private recentErrors: Array<{ gameId: string; message: string; at: number }> = [];

  // Real per-process Stockfish CPU tracking (NOT mislabeled os.cpus()!)
  private lastSfCpuSec: number | null = null;
  private lastSfCpuSampleTs: number | null = null;
  private engineCpuPercent = 0;
  private engineSingleCorePercent = 0;

  private lastSysSample = os.cpus();
  private lastSysPercent: number | null = null;
  private lastEmitTs = 0;

  constructor(
    private readonly db: LocalDatabase,
    private readonly stockfishManager: StockfishManager,
    private readonly hooks: {
      onQueueStatus: (status: BackgroundQueueStatus) => void;
      onImportProgress: (p: ImportProgress) => void;
      onDataChanged: (reason?: string) => void;
    }
  ) {
    this.lastSyncAt = this.db.getKv<number>('last_chesscom_sync_at');
  }

  private sampleSystemCpuPercent(): number | null {
    const curr = os.cpus();
    let idleDiff = 0;
    let totalDiff = 0;
    for (let i = 0; i < curr.length; i++) {
      const a = this.lastSysSample[i]?.times;
      const b = curr[i]?.times;
      if (!a || !b) continue;
      const aTotal = a.user + a.nice + a.sys + a.idle + a.irq;
      const bTotal = b.user + b.nice + b.sys + b.idle + b.irq;
      idleDiff += b.idle - a.idle;
      totalDiff += bTotal - aTotal;
    }
    this.lastSysSample = curr;
    if (totalDiff > 0) {
      this.lastSysPercent = Math.round(((totalDiff - idleDiff) / totalDiff) * 100);
    }
    return this.lastSysPercent;
  }

  private startEngineCpuMonitor(): void {
    this.stopEngineCpuMonitor();
    this.lastSfCpuSec = null;
    this.lastSfCpuSampleTs = null;
    const cores = Math.max(1, os.cpus().length || 4);

    // Lightweight async probe of Stockfish PID CPU time ONLY while analyzing!
    this.engineCpuTimer = setInterval(() => {
      const pid = this.engine?.getPid();
      if (!pid || this.paused || !this.loopRunning) {
        this.engineCpuPercent = 0;
        this.engineSingleCorePercent = 0;
        this.lastSfCpuSec = null;
        this.lastSfCpuSampleTs = null;
        return;
      }

      if (process.platform === 'win32') {
        execFile(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).CPU`],
          { windowsHide: true, timeout: 2000 },
          (err, stdout) => {
            if (err) return;
            const val = Number(stdout.trim().replace(',', '.'));
            const now = Date.now();
            if (!Number.isFinite(val)) return;
            if (this.lastSfCpuSec !== null && this.lastSfCpuSampleTs !== null) {
              const dtSec = (now - this.lastSfCpuSampleTs) / 1000;
              const dCpu = Math.max(0, val - this.lastSfCpuSec);
              if (dtSec > 0.4) {
                this.engineSingleCorePercent = Math.min(cores * 100, Math.round((dCpu / dtSec) * 100));
                this.engineCpuPercent = Math.min(100, Math.round((dCpu / (dtSec * cores)) * 1000) / 10);
              }
            }
            this.lastSfCpuSec = val;
            this.lastSfCpuSampleTs = now;
            this.emit(false);
          }
        );
      }
    }, 3000);
  }

  private stopEngineCpuMonitor(): void {
    if (this.engineCpuTimer) {
      clearInterval(this.engineCpuTimer);
      this.engineCpuTimer = null;
    }
    this.engineCpuPercent = 0;
    this.engineSingleCorePercent = 0;
    this.lastSfCpuSec = null;
    this.lastSfCpuSampleTs = null;
  }

  getActiveEngineParams(profileOverride?: AnalysisProfile) {
    const settings = this.db.getSettings();
    const cpuCores = Math.max(1, os.cpus().length || 4);
    const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));

    let threads = settings.engineThreads;
    let hashMb = settings.engineHashMb;
    let cpuLimitPercent = settings.cpuLimitPercent;

    if (settings.resourceProfile !== 'custom') {
      const preset = getResourcePreset(settings.resourceProfile, cpuCores, totalRamMb);
      threads = preset.threads;
      hashMb = preset.hashMb;
      cpuLimitPercent = preset.cpuLimitPercent;
    }

    const activeProfile = profileOverride ?? this.currentProfile ?? 'quick';
    const profileDefaults = getProfileEngineParams(activeProfile, settings);

    return {
      threads: Math.max(1, threads),
      hashMb: Math.max(32, hashMb),
      cpuLimitPercent: Math.max(3, Math.min(100, cpuLimitPercent)),
      resourceProfile: settings.resourceProfile,
      depth: profileDefaults.depth,
      moveTimeMs: profileDefaults.moveTimeMs,
      multiPv: profileDefaults.multiPv,
      intensity: profileDefaults.intensity,
      lowPriority: settings.resourceProfile !== 'max',
    };
  }

  getStatus(): BackgroundQueueStatus {
    const settings = this.db.getSettings();
    const counts = settings.username
      ? this.db.getGameCounts(settings.username)
      : { imported: 0, analyzed: 0, standard: 0, quickDone: 0, deepDone: 0 };
    const qCounts = this.db.getQueueCounts();
    const params = this.getActiveEngineParams();
    const sf = this.stockfishManager.getStatus();

    const mode: BackgroundQueueStatus['mode'] = !settings.username
      ? 'idle'
      : qCounts.pending > 0
      ? settings.autoMode
      : 'watch_new';

    return {
      running: this.loopRunning && !this.paused && !this.suspendedBySystem,
      paused: this.paused || this.suspendedBySystem,
      mode,
      activePhase: this.currentPhase,
      activeProfile: this.currentProfile,
      importedCount: counts.standard,
      analyzedCount: counts.analyzed,
      quickDoneCount: counts.quickDone,
      deepDoneCount: counts.deepDone,
      pendingCount: qCounts.pending,
      pendingQuickCount: qCounts.pendingQuick,
      pendingDeepCount: qCounts.pendingDeep,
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
      resourceProfile: params.resourceProfile,
      cpuLimitPercent: params.cpuLimitPercent,
      activeThreads: params.threads,
      activeHashMb: params.hashMb,
      activeIntensity: params.intensity,
      engineVersion: sf.version,
      engineCpuPercent: this.loopRunning && !this.paused ? this.engineCpuPercent : 0,
      engineSingleCorePercent: this.loopRunning && !this.paused ? this.engineSingleCorePercent : 0,
      systemCpuPercent: this.sampleSystemCpuPercent(),
      throttlePauseMs: this.lastThrottlePauseMs,
      cpuPercent: this.loopRunning && !this.paused ? this.engineCpuPercent : 0,
      freeRamMb: Math.round(os.freemem() / (1024 * 1024)),
      totalRamMb: Math.round(os.totalmem() / (1024 * 1024)),
      recentErrors: this.recentErrors.slice(0, 6),
    };
  }

  private emit(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastEmitTs < 550) return;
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
    if (!settings.username || this.syncAbort) return;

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
        const quickParams = this.getActiveEngineParams('quick');
        // Phase 1 highest priority for newly arrived games!
        this.db.enqueueGames(res.insertedIds, {
          profile: 'quick',
          phase: 1,
          priority: 2000,
          intensity: quickParams.intensity,
          targetDepth: quickParams.depth,
        });
        this.syncStatusMessage = `${res.insertedIds.length} neue Partie(n) gefunden — Phase 1 Schnell-Analyse priorisiert.`;
        this.hooks.onDataChanged('games');
        void this.startLoop();
      } else {
        this.syncStatusMessage = 'Aktuell (frische Partien erscheinen ggf. leicht verzögert durch Chess.com-Caching).';
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Aktualisierung fehlgeschlagen.';
      this.syncStatusMessage = `Sync-Hinweis: ${msg}`;
    } finally {
      this.syncAbort = null;
      this.emit(true);
    }
  }

  /**
   * Three-phase incremental enqueueing:
   * - Phase 1 (highest): newest 5 unanalyzed games with lightweight `quick` pass
   * - Phase 2 (normal): remaining games up to `limit` (default 500) with lightweight `quick` pass
   * - Never creates duplicates for already completed or already pending jobs!
   */
  enqueuePendingBackfill(limit?: number): number {
    const settings = this.db.getSettings();
    if (!settings.username) return 0;
    const cap = limit ?? settings.backfillLimit ?? 500;
    const ids = this.db.getNewestUnanalyzedGameIds(settings.username, cap, 'quick');
    const quickParams = this.getActiveEngineParams('quick');

    const top5 = ids.slice(0, 5);
    const rest = ids.slice(5);

    const added1 = this.db.enqueueGames(top5, {
      profile: 'quick',
      phase: 1,
      priority: 1000,
      intensity: quickParams.intensity,
      targetDepth: quickParams.depth,
    });
    const added2 = this.db.enqueueGames(rest, {
      profile: 'quick',
      phase: 2,
      priority: 200,
      intensity: quickParams.intensity,
      targetDepth: quickParams.depth,
    });

    const total = added1 + added2;
    this.emit(true);
    if ((total > 0 || this.db.getQueueCounts().pending > 0) && !this.paused) {
      void this.startLoop();
    }
    return total;
  }

  enqueueDeepPass(limit = 30): number {
    const settings = this.db.getSettings();
    if (!settings.username) return 0;
    const ids = this.db.getDeepPassCandidates(settings.username, limit);
    const deepParams = this.getActiveEngineParams('deep');
    const added = this.db.enqueueGames(ids, {
      profile: 'deep',
      phase: 3,
      priority: 50,
      intensity: deepParams.intensity,
      targetDepth: deepParams.depth,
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

  prioritizeGame(
    gameId: string,
    forceReanalyze = false,
    intensityOverride?: EngineIntensity,
    profileOverride?: AnalysisProfile
  ): void {
    const profile: AnalysisProfile =
      profileOverride ?? (intensityOverride === 'deep' ? 'deep' : intensityOverride === 'fast' ? 'quick' : 'deep');
    const params = this.getActiveEngineParams(profile);
    const targetDepth =
      intensityOverride === 'fast' ? 10 : intensityOverride === 'deep' ? Math.max(15, params.depth) : params.depth;

    this.db.enqueueGames([gameId], {
      profile,
      phase: 1,
      priority: 3000,
      intensity: intensityOverride ?? params.intensity,
      targetDepth,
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
    this.stopEngineCpuMonitor();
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
    this.stopEngineCpuMonitor();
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
    if (this.currentGameId && this.currentProfile) {
      this.db.updateQueueItem(this.currentGameId, this.currentProfile, { status: 'cancelled' });
    }
    this.currentAbort?.abort();
    this.emit(true);
  }

  resetQueue(): void {
    this.currentAbort?.abort();
    this.db.resetQueue();
    this.currentGameId = null;
    this.currentProfile = null;
    this.currentPhase = 0;
    this.currentOpponent = null;
    this.currentPly = 0;
    this.totalPlies = 0;
    this.currentDepth = 0;
    this.currentNps = 0;
    this.stopEngineCpuMonitor();
    this.emit(true);
  }

  async reconfigureEngine(): Promise<void> {
    if (!this.engine) return;
    const params = this.getActiveEngineParams();
    try {
      await this.engine.configure(
        params.threads,
        params.hashMb,
        params.multiPv,
        undefined,
        params.lowPriority
      );
    } catch {
      // Restart cleanly on next position
    }
    this.emit(true);
  }

  private async ensureNativeEngine(profile: AnalysisProfile, chess960 = false): Promise<NativeStockfishEngine> {
    let status = this.stockfishManager.getStatus();
    if (!status.installed || !status.binaryPath) {
      status = await this.stockfishManager.ensureInstalled(false);
    }
    if (!status.installed || !status.binaryPath) {
      throw new Error(status.error || 'Native Stockfish-Engine konnte nicht eingerichtet werden.');
    }

    const params = this.getActiveEngineParams(profile);
    if (!this.engine) {
      this.engine = new NativeStockfishEngine(status.binaryPath);
    }
    await this.engine.start({
      threads: params.threads,
      hashMb: params.hashMb,
      multiPv: params.multiPv,
      chess960,
      lowPriority: params.lowPriority,
    });
    return this.engine;
  }

  async evaluateLive(
    fen: string,
    opts: { depth?: number; moveTimeMs?: number; multiPv?: number; chess960?: boolean } = {}
  ) {
    let status = this.stockfishManager.getStatus();
    if (!status.installed || !status.binaryPath) {
      status = await this.stockfishManager.ensureInstalled(false);
    }
    if (!status.installed || !status.binaryPath) {
      throw new Error(status.error || 'Stockfish nicht verfügbar.');
    }

    if (this.liveIdleTimer) clearTimeout(this.liveIdleTimer);

    if (!this.liveEngine) {
      this.liveEngine = new NativeStockfishEngine(status.binaryPath);
    }
    const multiPv = opts.multiPv ?? 2;
    await this.liveEngine.start({
      threads: 1,
      hashMb: 64,
      multiPv,
      chess960: opts.chess960,
      lowPriority: true,
    });

    try {
      return await this.liveEngine.evaluateFen(fen, {
        depth: opts.depth ?? 12,
        moveTimeMs: opts.moveTimeMs,
        multiPv,
        chess960: opts.chess960,
      });
    } finally {
      // Automatically terminate the live engine after 30s idle so no second process stays resident!
      this.liveIdleTimer = setTimeout(() => {
        this.liveEngine?.stopAndKill();
        this.liveEngine = null;
      }, 30000);
    }
  }

  stopLiveEval(): void {
    this.liveEngine?.abortSearch();
  }

  private async startLoop(): Promise<void> {
    if (this.loopRunning || this.paused || this.suspendedBySystem) return;
    this.loopRunning = true;
    this.startEngineCpuMonitor();
    this.emit(true);

    try {
      while (!this.paused && !this.suspendedBySystem) {
        let next = this.db.getNextPendingQueueItem();

        // When Phase 1 & 2 (quick) are done and user enabled Phase 3, queue small batch of deep candidates
        if (!next) {
          const settings = this.db.getSettings();
          if (settings.enableDeepPass && settings.username) {
            const deepCandidates = this.db.getDeepPassCandidates(settings.username, 5);
            if (deepCandidates.length > 0) {
              const deepParams = this.getActiveEngineParams('deep');
              const added = this.db.enqueueGames(deepCandidates, {
                profile: 'deep',
                phase: 3,
                priority: 50,
                intensity: deepParams.intensity,
                targetDepth: deepParams.depth,
              });
              if (added > 0) {
                next = this.db.getNextPendingQueueItem();
              }
            }
          }
        }

        if (!next) break;

        const game = this.db.getGameById(next.gameId);
        if (!game || !game.isStandardVariant) {
          this.db.updateQueueItem(next.gameId, next.profile, {
            status: 'error',
            error: game ? `Variante „${game.rules}“ nicht unterstützt.` : 'Partie nicht gefunden.',
          });
          continue;
        }

        // Strict duplicate guard right before executing!
        if (this.db.hasCompletedAnalysis(game.id, next.profile) && next.priority < 2500) {
          this.db.updateQueueItem(game.id, next.profile, { status: 'done' });
          continue;
        }

        const params = this.getActiveEngineParams(next.profile);
        const depth = next.targetDepth || params.depth;

        this.currentGameId = game.id;
        this.currentProfile = next.profile;
        this.currentPhase = next.phase;
        this.currentOpponent = game.opponentName;
        this.currentPly = 0;
        this.totalPlies = game.plyCount;
        this.currentDepth = 0;
        this.targetDepth = depth;
        this.currentNps = 0;
        this.lastThrottlePauseMs = 0;

        this.db.updateQueueItem(game.id, next.profile, {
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
          const engine = await this.ensureNativeEngine(next.profile, game.rules === 'chess960');
          this.db.updateQueueItem(game.id, next.profile, { engineVersion: engine.engineName });

          const analysis = await analyzeGameNative({
            engine,
            game,
            profile: next.profile,
            intensity: next.intensity || params.intensity,
            depth,
            moveTimeMs: params.moveTimeMs,
            multiPv: next.profile === 'quick' ? 1 : params.multiPv,
            threads: params.threads,
            cpuLimitPercent: params.cpuLimitPercent,
            signal: ctrl.signal,
            isPaused: () => this.paused || this.suspendedBySystem,
            onProgress: (p) => {
              this.currentPly = p.currentPly;
              this.totalPlies = p.totalPlies;
              this.currentDepth = p.currentDepth;
              this.currentNps = p.nps;
              this.lastThrottlePauseMs = p.pauseMs;
              this.positionsEvaluated++;

              const now = Date.now();
              if (now - this.lastQueuePersistTs >= 2000 || p.currentPly >= p.totalPlies) {
                this.lastQueuePersistTs = now;
                this.db.updateQueueItem(game.id, next.profile, {
                  currentPly: p.currentPly,
                  totalPlies: p.totalPlies,
                  currentDepth: p.currentDepth,
                });
              }
              this.emit(false);
            },
          });

          this.db.saveAnalysis(analysis);
          this.db.updateQueueItem(game.id, next.profile, {
            status: 'done',
            currentPly: game.plyCount,
            currentDepth: depth,
            engineVersion: analysis.engineVersion,
            error: null,
          });
          this.hooks.onDataChanged('analysis');

          // Gentle breather between games so PC stays responsive
          if (params.cpuLimitPercent < 99) {
            await new Promise((r) => setTimeout(r, 350));
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            if (this.paused || this.suspendedBySystem) {
              this.db.updateQueueItem(game.id, next.profile, { status: 'pending' });
            }
          } else {
            const msg = err instanceof Error ? err.message : 'Analyse fehlgeschlagen.';
            this.db.updateQueueItem(game.id, next.profile, { status: 'error', error: msg });
            this.recentErrors.unshift({ gameId: game.id, message: msg, at: Date.now() });
            if (this.recentErrors.length > 20) this.recentErrors.pop();
          }
        } finally {
          this.currentAbort = null;
          this.currentGameId = null;
          this.currentProfile = null;
          this.currentPhase = 0;
          this.currentOpponent = null;
          this.currentNps = 0;
          this.lastThrottlePauseMs = 0;
          this.emit(true);
        }
      }
    } finally {
      this.loopRunning = false;
      this.stopEngineCpuMonitor();
      // Terminate background Stockfish process when idle to free 100% RAM/CPU!
      if (this.engine) {
        this.engine.stopAndKill();
        this.engine = null;
      }
      this.emit(true);
    }
  }

  shutdown(): void {
    this.stopAutoWatchTimer();
    this.stopEngineCpuMonitor();
    if (this.liveIdleTimer) clearTimeout(this.liveIdleTimer);
    this.syncAbort?.abort();
    this.currentAbort?.abort();
    if (this.currentGameId && this.currentProfile) {
      try {
        this.db.updateQueueItem(this.currentGameId, this.currentProfile, { status: 'pending' });
      } catch {
        // ignore
      }
    }
    this.engine?.stopAndKill();
    this.engine = null;
    this.liveEngine?.stopAndKill();
    this.liveEngine = null;
  }
}
