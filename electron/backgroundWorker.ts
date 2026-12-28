import fs from 'node:fs';
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import type {
  AnalysisProfile,
  AppBuildInfo,
  AppNotification,
  BackgroundQueueStatus,
  EngineDiagnostics,
  EngineIntensity,
  ImportProgress,
} from '@/types/chess';
import {
  DB_SCHEMA_VERSION,
  DETAILED_WINDOW_LIMIT,
  computePgnHash,
  getProfileEngineParams,
  getResourcePreset,
  type LocalDatabase,
} from './database';
import {
  analyzeGameNative,
  NativeStockfishEngine,
} from './stockfishEngine';
import type { StockfishManager } from './stockfishManager';
import {
  fetchStats,
  importChessComArchiveGames,
  syncProfile,
  type DesktopImportResult,
} from './chesscomClient';
import {
  ELO_MAX_FAST_RETRIES,
  ELO_POLL_INTERVAL_MS,
  computeNextEloRetryDelayMs,
  loadEloSyncState,
  recordStatsAndDetectEloChange,
  saveEloSyncState,
  selectNewEligibleGamesNewestFirst,
} from './eloWatcher';
import type { AppLogger } from './logger';

function readBuildMeta(): { appName: string; appVersion: string; buildDate: string; gitCommit: string } {
  return {
    appName: typeof __APP_NAME__ !== 'undefined' ? __APP_NAME__ : 'SIGMA-ANALYSE',
    appVersion: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '2.1.0',
    buildDate: typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : new Date().toISOString(),
    gitCommit: typeof __GIT_COMMIT__ !== 'undefined' ? __GIT_COMMIT__ : 'dev',
  };
}

export class BackgroundQueueManager {
  private engine: NativeStockfishEngine | null = null;
  private liveEngine: NativeStockfishEngine | null = null;
  private liveIdleTimer: NodeJS.Timeout | null = null;
  private engineCpuTimer: NodeJS.Timeout | null = null;

  private loopRunning = false;
  private paused = false;
  private isShuttingDown = false;
  private autoRestartBlocked = false;
  private suspendedBySystem = false;
  private currentAbort: AbortController | null = null;
  private syncAbort: AbortController | null = null;
  private activeSyncPromise: Promise<DesktopImportResult | null> | null = null;
  private syncTimer: NodeJS.Timeout | null = null;
  private eloPollTimer: NodeJS.Timeout | null = null;
  private eloPollInFlight = false;
  private lastEloPollAt = 0;
  private eloTriggeredGameIds = new Set<string>();

  private currentGameId: string | null = null;
  private currentProfile: AnalysisProfile | null = null;
  private currentPhase: 0 | 1 | 2 | 3 | 4 = 0;
  private currentOpponent: string | null = null;
  private currentPly = 0;
  private totalPlies = 0;
  private positionsEvaluated = 0;
  private currentDepth = 0;
  private targetDepth = 10;
  private currentNps = 0;
  private lastThrottlePauseMs = 0;
  private lastQueuePersistTs = 0;

  // Snapshot of last real UCI-reported engine runtime values (persisted even when idle)
  private lastEngineVersion: string | null = null;
  private lastEngineAuthor: string | null = null;
  private lastAppliedThreads = 1;
  private lastAppliedHashMb = 128;
  private lastAppliedMultiPv = 2;
  private lastAppliedPriority: 'BELOW_NORMAL' | 'NORMAL' = 'BELOW_NORMAL';
  private lastSearchMs = 0;
  private lastMeasuredDepth = 0;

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
      onNotification?: (n: AppNotification, showNative?: boolean) => void;
      logger?: AppLogger;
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
      : {
          imported: 0,
          analyzed: 0,
          standard: 0,
          quickDone: 0,
          deepDone: 0,
          detailedDone: 0,
          compactDone: 0,
        };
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
      autoRestartBlocked: this.autoRestartBlocked,
      mode,
      activePhase: this.currentPhase,
      activeProfile: this.currentProfile,
      importedCount: counts.standard,
      analyzedCount: counts.analyzed,
      detailedDoneCount: counts.detailedDone,
      compactDoneCount: counts.compactDone,
      quickDoneCount: counts.quickDone,
      deepDoneCount: counts.deepDone,
      pendingCount: qCounts.pending,
      pendingQuickCount: qCounts.pendingQuick,
      pendingDeepCount: qCounts.pendingDeep,
      pendingCompactCount: qCounts.pendingCompact,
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
      engineVersion: this.lastEngineVersion || sf.version,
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

  getAppBuildInfo(): AppBuildInfo {
    const meta = readBuildMeta();
    const sf = this.stockfishManager.getStatus();
    return {
      appName: meta.appName,
      appVersion: meta.appVersion,
      buildDate: meta.buildDate,
      gitCommit: meta.gitCommit,
      dbSchemaVersion: DB_SCHEMA_VERSION,
      dbPath: this.db.dbPath,
      stockfishVersion: this.lastEngineVersion || sf.version,
      platform: process.platform,
      arch: process.arch,
    };
  }

  getEngineDiagnostics(): EngineDiagnostics {
    const meta = readBuildMeta();
    const settings = this.db.getSettings();
    const sf = this.stockfishManager.getStatus();
    const params = this.getActiveEngineParams();
    const runtime = this.engine?.getRuntimeInfo();
    const storage = this.db.getStorageBreakdown(settings.username);

    let binarySizeBytes: number | null = null;
    let buildVariant = 'Unbekannt';
    if (sf.binaryPath && fs.existsSync(sf.binaryPath)) {
      try {
        binarySizeBytes = fs.statSync(sf.binaryPath).size;
      } catch {
        // ignore
      }
      const base = path.basename(sf.binaryPath);
      if (/universal/i.test(base)) buildVariant = 'x86-64 Universal';
      else if (/avx2/i.test(base)) buildVariant = 'x86-64 AVX2';
      else if (/arm64/i.test(base)) buildVariant = 'ARM64';
      else buildVariant = base;
    }

    const appliedThreads = runtime?.alive ? runtime.threads : this.lastAppliedThreads;
    const appliedHashMb = runtime?.alive ? runtime.hashMb : this.lastAppliedHashMb;
    const appliedMultiPv = runtime?.alive ? runtime.multiPv : this.lastAppliedMultiPv;
    const appliedPriority: EngineDiagnostics['appliedPriority'] = runtime?.alive
      ? runtime.lowPriority
        ? 'BELOW_NORMAL'
        : 'NORMAL'
      : this.lastAppliedPriority;

    return {
      installed: sf.installed,
      installedVersion: sf.version,
      lastStartedVersion: runtime?.engineName || this.lastEngineVersion || sf.version,
      engineAuthor: runtime?.engineAuthor || this.lastEngineAuthor,
      binaryPath: sf.binaryPath,
      binarySizeBytes,
      buildVariant,
      architecture: `${process.platform}/${process.arch}`,
      configuredProfile: settings.resourceProfile,
      configuredCpuLimitPercent: params.cpuLimitPercent,
      configuredThreads: params.threads,
      configuredHashMb: params.hashMb,
      configuredMultiPv: params.multiPv,
      appliedThreads,
      appliedHashMb,
      appliedMultiPv,
      appliedPriority,
      cpuEnforcementMethod:
        params.cpuLimitPercent >= 99
          ? 'Keine Begrenzung (Profil Maximal)'
          : 'Prozesspriorität (BELOW_NORMAL) + exakte Duty-Cycle-Pause zwischen Stellungen',
      cpuEnforcementHonestNote:
        params.cpuLimitPercent >= 99
          ? 'Die Engine darf im Profil „Maximal“ alle zugewiesenen Threads ohne Pause nutzen.'
          : `Die Begrenzung auf ${params.cpuLimitPercent} % Gesamt-PC-CPU ist eine zeitgemittelte Drosselung zwischen Stellungen (kein hartes Windows-Job-Object-OS-Limit). Während einer einzelnen kurzen Stellungssuche kann ein Kern kurzzeitig höher ausgelastet sein.`,
      isEngineProcessRunning: Boolean(runtime?.alive),
      activePid: runtime?.pid ?? null,
      measuredEngineCpuPercent: this.loopRunning && !this.paused ? this.engineCpuPercent : 0,
      measuredEngineSingleCorePercent:
        this.loopRunning && !this.paused ? this.engineSingleCorePercent : 0,
      measuredSystemCpuPercent: this.sampleSystemCpuPercent(),
      lastSearchMs: runtime?.alive ? runtime.lastSearchMs : Math.round(this.lastSearchMs),
      lastDepth: runtime?.alive ? runtime.lastDepth : this.lastMeasuredDepth,
      lastThrottlePauseMs: this.lastThrottlePauseMs,
      appName: meta.appName,
      appVersion: meta.appVersion,
      buildDate: meta.buildDate,
      gitCommit: meta.gitCommit,
      dbSchemaVersion: DB_SCHEMA_VERSION,
      dbPath: this.db.dbPath,
      dbSizeBytes: storage.dbSizeBytes,
      storage,
      generatedAt: new Date().toISOString(),
    };
  }

  private emit(force = false): void {
    if (this.isShuttingDown) return;
    const now = Date.now();
    if (!force && now - this.lastEmitTs < 550) return;
    this.lastEmitTs = now;
    try {
      this.hooks.onQueueStatus(this.getStatus());
    } catch {
      // Ignore emits during teardown when DB/window may already be closed
    }
  }

  startAutoWatchTimer(): void {
    this.stopAutoWatchTimer();
    const settings = this.db.getSettings();
    if (!settings.autoCheckNewGames || !settings.username) return;
    const ms = Math.max(5, settings.autoCheckIntervalMinutes || 15) * 60 * 1000;
    this.syncTimer = setInterval(() => {
      void this.checkNewGamesFromChessCom();
    }, ms);
    // Lightweight Elo poll timer (checks pending retries every 30s, polls /stats every 90s)
    this.eloPollTimer = setInterval(() => {
      void this.onEloPollTick();
    }, 30_000);
  }

  stopAutoWatchTimer(): void {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.eloPollTimer) {
      clearInterval(this.eloPollTimer);
      this.eloPollTimer = null;
    }
  }

  private async onEloPollTick(): Promise<void> {
    // v2.5.2 FIX: Keep checking Chess.com even if Stockfish analysis is paused!
    if (this.isShuttingDown || this.syncAbort || this.eloPollInFlight) {
      return;
    }
    const settings = this.db.getSettings();
    if (!settings.autoCheckNewGames || !settings.username) return;
    const now = Date.now();
    const pending = loadEloSyncState(this.db, settings.username)?.pending ?? null;

    if (pending && pending.attempts < ELO_MAX_FAST_RETRIES && now >= pending.nextRetryAt) {
      await this.checkNewGamesFromChessCom(false, true);
      return;
    }

    if (now - this.lastEloPollAt >= ELO_POLL_INTERVAL_MS) {
      await this.pollRatingsForChanges();
    }
  }

  async pollRatingsForChanges(
    fetchStatsImpl: (username: string) => Promise<import('@/types/chess').ChessComStats | null> = fetchStats
  ): Promise<{ detected: boolean; triggeredSync: boolean }> {
    if (this.isShuttingDown || this.syncAbort || this.eloPollInFlight) {
      return { detected: false, triggeredSync: false };
    }
    const settings = this.db.getSettings();
    if (!settings.username) return { detected: false, triggeredSync: false };

    this.eloPollInFlight = true;
    this.lastEloPollAt = Date.now();
    try {
      const stats = await fetchStatsImpl(settings.username);
      if (this.isShuttingDown) return { detected: false, triggeredSync: false };
      const { state, detection } = recordStatsAndDetectEloChange(this.db, settings.username, stats);
      if (detection.hasChange) {
        const pendingSummary = state.pending?.summary ?? '';
        this.syncStatusMessage = 'Neue Partie erkannt – Import wird gestartet.';
        this.emitNotification({
          id: `elo:${settings.username.toLowerCase()}:${detection.affectedTimeClasses.join('-')}:${state.pending?.detectedAt ?? Date.now()}:${state.lastKnown.rapid.rating ?? 0}-${state.lastKnown.blitz.rating ?? 0}-${state.lastKnown.bullet.rating ?? 0}`,
          kind: 'import',
          title: 'Neue Partie erkannt – Import wird gestartet.',
          body: pendingSummary ? `Rating-Veränderung erkannt: ${pendingSummary}` : 'Prüfe Chess.com auf neue Partien…',
          createdAt: Date.now(),
        });
        this.emit(true);
        this.hooks.logger?.info('elo', `Rating-Änderung erkannt (${pendingSummary}) — starte automatischen Import.`);
        this.eloPollInFlight = false;
        await this.checkNewGamesFromChessCom(false, true);
        return { detected: true, triggeredSync: true };
      }

      if (state.pending && state.pending.attempts < ELO_MAX_FAST_RETRIES && Date.now() >= state.pending.nextRetryAt) {
        this.eloPollInFlight = false;
        await this.checkNewGamesFromChessCom(false, true);
        return { detected: false, triggeredSync: true };
      }
      return { detected: false, triggeredSync: false };
    } catch (err) {
      this.hooks.logger?.warn('elo', `Rating-Prüfung fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
      return { detected: false, triggeredSync: false };
    } finally {
      this.eloPollInFlight = false;
    }
  }

  handleExternalStatsUpdate(stats: import('@/types/chess').ChessComStats | null): void {
    if (this.isShuttingDown || this.autoRestartBlocked) return;
    const settings = this.db.getSettings();
    if (!settings.username || !stats) return;
    const { state, detection } = recordStatsAndDetectEloChange(this.db, settings.username, stats);
    if (detection.hasChange) {
      const pendingSummary = state.pending?.summary ?? '';
      this.syncStatusMessage = 'Neue Partie erkannt – Import wird gestartet.';
      this.emitNotification({
        id: `elo:${settings.username.toLowerCase()}:${detection.affectedTimeClasses.join('-')}:${state.pending?.detectedAt ?? Date.now()}:${state.lastKnown.rapid.rating ?? 0}-${state.lastKnown.blitz.rating ?? 0}-${state.lastKnown.bullet.rating ?? 0}`,
        kind: 'import',
        title: 'Neue Partie erkannt – Import wird gestartet.',
        body: pendingSummary ? `Rating-Veränderung erkannt: ${pendingSummary}` : 'Prüfe Chess.com auf neue Partien…',
        createdAt: Date.now(),
      });
      this.emit(true);
      void this.checkNewGamesFromChessCom(false, true);
    }
  }

  private emitNotification(input: Omit<AppNotification, 'read'> & { read?: boolean }): void {
    const inserted = this.db.addNotification(input);
    if (inserted) {
      const settings = this.db.getSettings();
      this.hooks.onNotification?.({ ...input, read: Boolean(input.read) }, Boolean(settings.desktopNotifications));
    }
  }

  async checkNewGamesFromChessCom(
    allowFullCatchUp = true,
    fromEloTrigger = false,
    forceRefresh = false
  ): Promise<DesktopImportResult | null> {
    if (this.isShuttingDown) return null;
    const settings = this.db.getSettings();
    if (!settings.username) return null;

    // v2.5.2 FIX: Never silently drop a manual click when a background poll is already running!
    // Wait for the in-flight sync to finish and return its real result (or run a forced follow-up).
    if (this.activeSyncPromise) {
      const prevRes = await this.activeSyncPromise.catch(() => null);
      if (!forceRefresh || this.isShuttingDown) return prevRes;
    }

    const run = this.runSingleChessComSync(allowFullCatchUp, fromEloTrigger, forceRefresh);
    this.activeSyncPromise = run;
    try {
      return await run;
    } finally {
      if (this.activeSyncPromise === run) this.activeSyncPromise = null;
    }
  }

  private async runSingleChessComSync(
    allowFullCatchUp: boolean,
    fromEloTrigger: boolean,
    forceRefresh: boolean
  ): Promise<DesktopImportResult | null> {
    if (this.isShuttingDown) return null;
    const settings = this.db.getSettings();
    if (!settings.username || this.syncAbort) return null;

    const ctrl = new AbortController();
    this.syncAbort = ctrl;
    this.syncStatusMessage = fromEloTrigger
      ? 'Neue Partie erkannt – Import wird gestartet.'
      : 'Prüfe Chess.com auf neue Partien…';
    this.emit(true);

    try {
      const syncedProfile = await syncProfile(this.db, settings.username);
      if (this.isShuttingDown || ctrl.signal.aborted) return null;

      // Record stats & detect any per-time-class Elo change (Rapid / Blitz / Bullet)
      // NOTE v2.5.1: Elo change is strictly an ADDITIONAL hint — game archive check ALWAYS runs!
      const { state: eloState, detection: eloDetection } = recordStatsAndDetectEloChange(
        this.db,
        settings.username,
        syncedProfile?.stats ?? null
      );
      if (eloDetection.hasChange && !fromEloTrigger) {
        const pendingSummary = eloState.pending?.summary ?? '';
        this.syncStatusMessage = 'Neue Partie erkannt – Import wird gestartet.';
        this.emitNotification({
          id: `elo:${settings.username.toLowerCase()}:${eloDetection.affectedTimeClasses.join('-')}:${eloState.pending?.detectedAt ?? Date.now()}:${eloState.lastKnown.rapid.rating ?? 0}-${eloState.lastKnown.blitz.rating ?? 0}-${eloState.lastKnown.bullet.rating ?? 0}`,
          kind: 'import',
          title: 'Neue Partie erkannt – Import wird gestartet.',
          body: pendingSummary ? `Rating-Veränderung erkannt: ${pendingSummary}` : 'Prüfe Chess.com auf neue Partien…',
          createdAt: Date.now(),
        });
        this.emit(true);
      }

      const res = await importChessComArchiveGames({
        db: this.db,
        username: settings.username,
        mode: 'update',
        forceRefresh,
        signal: ctrl.signal,
        logger: this.hooks.logger,
        onProgress: this.hooks.onImportProgress,
      });
      if (this.isShuttingDown || ctrl.signal.aborted) return res;
      this.lastSyncAt = Date.now();
      this.db.setKv('last_chesscom_sync_at', this.lastSyncAt);

      const sfVersion = this.lastEngineVersion || this.stockfishManager.getStatus().version;
      const newEligible = selectNewEligibleGamesNewestFirst(this.db, res.insertedIds, sfVersion);

      // If an Elo trigger was pending and insertedIds was empty, check whether a matching newer game is already in DB
      let resolvedViaExisting = false;
      if (eloState.pending && newEligible.length === 0) {
        const top10Ids = this.db.getTopEligibleGameIds(settings.username, DETAILED_WINDOW_LIMIT);
        const newerInDb = top10Ids
          .map((id) => this.db.getGameById(id))
          .filter((g): g is NonNullable<typeof g> => Boolean(g && g.endTime > eloState.pending!.baselineLatestEndTime));
        if (newerInDb.length > 0) {
          resolvedViaExisting = true;
          const needAnalysis = newerInDb.filter(
            (g) => !this.db.isAnalysisCurrent(g.id, g.pgnHash || computePgnHash(g.pgn), 'deep', sfVersion)
          );
          if (needAnalysis.length > 0) {
            newEligible.push(...needAnalysis.sort((a, b) => b.endTime - a.endTime));
          }
        }
      }

      if (res.insertedIds.length > 0) {
        this.hooks.onDataChanged('games');
      } else {
        this.hooks.onDataChanged('profile');
      }

      let eloEnqueuedCount = 0;
      // v2.5.1 FIX: ALWAYS enqueue newly imported eligible games regardless of whether Elo changed!
      if (newEligible.length > 0 && !this.autoRestartBlocked) {
        // Clear pending Elo trigger — actual game(s) with real PGN were identified & imported!
        const curState = loadEloSyncState(this.db, settings.username);
        if (curState && curState.pending) {
          saveEloSyncState(this.db, { ...curState, pending: null });
        }

        const detailParams = this.getActiveEngineParams('deep');
        const targetDepth = Math.max(12, Math.min(20, settings.engineDepth || detailParams.depth || 14));
        const orderedIds = newEligible.map((g) => g.id);
        eloEnqueuedCount = this.db.enqueueGames(orderedIds, {
          profile: 'deep',
          phase: 1,
          priority: 3500,
          intensity: 'standard',
          targetDepth,
          engineVersion: sfVersion,
        });
        for (const id of orderedIds) this.eloTriggeredGameIds.add(id);

        if (eloEnqueuedCount > 0) {
          this.syncStatusMessage = 'Neue Partie importiert – Stockfish-Analyse gestartet.';
          this.emitNotification({
            id: `elo_import:${orderedIds[0]}:${orderedIds.length}`,
            kind: 'import',
            title: 'Neue Partie importiert – Stockfish-Analyse gestartet.',
            body:
              orderedIds.length === 1
                ? `vs. ${newEligible[0].opponentName} wird automatisch mit höchster Priorität analysiert.`
                : `${orderedIds.length} neue Partien wurden eingereiht (neueste zuerst).`,
            gameId: orderedIds[0],
            opponentName: newEligible[0].opponentName,
            dateIso: newEligible[0].dateIso,
            createdAt: this.lastSyncAt,
          });
          if (!this.paused) {
            void this.startLoop();
          }
        } else {
          this.syncStatusMessage = 'Neue Partie bereits analysiert oder in der Warteschlange.';
        }
      } else if (eloState.pending && resolvedViaExisting) {
        saveEloSyncState(this.db, { ...eloState, pending: null });
        this.syncStatusMessage = 'Neue Partie erkannt – bereits vollständig analysiert.';
      } else if (eloState.pending && newEligible.length === 0) {
        // Chess.com has updated /stats but archive endpoint has not published the game yet -> persist retry!
        const attempts = eloState.pending.attempts + 1;
        const nextRetryAt = Date.now() + computeNextEloRetryDelayMs(attempts);
        saveEloSyncState(this.db, {
          ...eloState,
          pending: {
            ...eloState.pending,
            attempts,
            lastAttemptAt: Date.now(),
            nextRetryAt,
          },
        });
        this.syncStatusMessage = `Rating-Änderung erkannt (${eloState.pending.summary}) – warte auf Veröffentlichung durch Chess.com (Versuch ${attempts}).`;
      } else if (res.insertedIds.length > 0) {
        this.emitNotification({
          id: `import:${this.lastSyncAt}:${res.insertedIds.length}`,
          kind: 'import',
          title: `${res.insertedIds.length} neue Partie(n) importiert`,
          body: `Die neuesten Partien wurden aktualisiert und für die Top-10-Analyse eingereiht.`,
          createdAt: this.lastSyncAt,
        });
      }

      const pendingSinceFull = (this.db.getKv<number>('new_games_since_full_sync') ?? 0) + res.insertedIds.length;
      const hasDoneFull = Boolean(this.db.getKv<number>('last_full_archive_sync_at'));

      // Requirement 3.2: if >= 9 new games since last full sync (or never ran full sync yet), run full archive catch-up!
      if (allowFullCatchUp && (!hasDoneFull || pendingSinceFull >= 9)) {
        this.syncStatusMessage = 'Synchronisiere vollständiges Chess.com-Archiv…';
        this.emit(true);
        const fullRes = await importChessComArchiveGames({
          db: this.db,
          username: settings.username,
          mode: 'all',
          signal: ctrl.signal,
          logger: this.hooks.logger,
          onProgress: this.hooks.onImportProgress,
        });
        if (this.isShuttingDown || ctrl.signal.aborted) return fullRes;
        if (fullRes.complete && !fullRes.cancelled) {
          this.db.setKv('last_full_archive_sync_at', Date.now());
          this.db.setKv('new_games_since_full_sync', 0);
        }
        if (fullRes.imported > 0) {
          this.emitNotification({
            id: `fullsync:${Date.now()}:${fullRes.imported}`,
            kind: 'import',
            title: fullRes.complete
              ? `Vollimport abgeschlossen (+${fullRes.imported} Partien)`
              : `Vollimport unvollständig (+${fullRes.imported} Partien)`,
            body: fullRes.complete
              ? `Alle verfügbaren Chess.com-Monatsarchive wurden lokal gespeichert.`
              : `${fullRes.failedArchives} Archiv(e) konnten nicht geladen werden — jederzeit fortsetzbar.`,
            createdAt: Date.now(),
          });
          this.hooks.onDataChanged('games');
        }
        this.syncStatusMessage = fullRes.diagnosticMessage;
      } else if (!eloState.pending && eloEnqueuedCount === 0) {
        this.db.setKv('new_games_since_full_sync', pendingSinceFull);
        if (res.insertedIds.length > 0) {
          this.syncStatusMessage = res.diagnosticMessage;
        } else if (!resolvedViaExisting) {
          this.syncStatusMessage = res.diagnosticMessage;
        }
      }

      // Always ensure the newest 10 games are queued UNLESS user explicitly clicked Cancel All!
      if (!this.autoRestartBlocked && !this.isShuttingDown) {
        this.enqueuePendingBackfill();
      }
      return res;
    } catch (err) {
      if (this.isShuttingDown) return null;
      const msg = err instanceof Error ? err.message : 'Aktualisierung fehlgeschlagen.';
      this.syncStatusMessage = `Sync-Hinweis: ${msg}`;
      this.hooks.logger?.error('import', 'Synchronisierung fehlgeschlagen', err);
      throw err;
    } finally {
      this.syncAbort = null;
      if (!this.isShuttingDown) {
        this.emit(true);
      }
    }
  }

  /**
   * NEW v2.2.0 Top-10 Detailed Analysis Logic:
   * - Priority 1 (phase 1, prio 3000): Newest 1 eligible game (full detailed analysis + Brilliant check!)
   * - Priority 2 (phase 2, prio 2000): Remaining 9 newest eligible games (top 10 total!)
   * - Older games beyond top 10 are NOT auto-analyzed by Stockfish (manual analysis stays available!).
   * - Existing stored analyses on older games are NEVER deleted!
   */
  enqueuePendingBackfill(_limit?: number): number {
    if (this.isShuttingDown) return 0;
    const settings = this.db.getSettings();
    if (!settings.username) return 0;
    const sfVersion = this.lastEngineVersion || this.stockfishManager.getStatus().version;

    // strictly top 10 newest eligible games!
    const top10Ids = this.db.getTopEligibleGameIds(settings.username, DETAILED_WINDOW_LIMIT);
    const detailParams = this.getActiveEngineParams('deep');
    // Solid quality for the top 10 (depth 14, MultiPV 2 by default)
    const targetDepth = Math.max(12, Math.min(20, settings.engineDepth || detailParams.depth || 14));

    const newest1 = top10Ids.slice(0, 1);
    const next9 = top10Ids.slice(1, DETAILED_WINDOW_LIMIT);

    const added1 = this.db.enqueueGames(newest1, {
      profile: 'deep',
      phase: 1,
      priority: 3000,
      intensity: 'standard',
      targetDepth,
      engineVersion: sfVersion,
    });
    const added2 = this.db.enqueueGames(next9, {
      profile: 'deep',
      phase: 2,
      priority: 2000,
      intensity: 'standard',
      targetDepth,
      engineVersion: sfVersion,
    });

    const total = added1 + added2;
    this.emit(true);
    if ((total > 0 || this.db.getQueueCounts().pending > 0) && !this.paused && !this.autoRestartBlocked) {
      void this.startLoop();
    }
    return total;
  }

  enqueueDeepPass(limit = 10): number {
    const settings = this.db.getSettings();
    if (!settings.username) return 0;
    const sfVersion = this.lastEngineVersion || this.stockfishManager.getStatus().version;
    const top10 = this.db.getTopEligibleGameIds(settings.username, DETAILED_WINDOW_LIMIT);
    const needDeep = top10
      .filter((id) => !this.db.hasCompletedAnalysis(id, 'deep'))
      .slice(0, limit);
    const deepParams = this.getActiveEngineParams('deep');
    const added = this.db.enqueueGames(needDeep, {
      profile: 'deep',
      phase: 2,
      priority: 2000,
      intensity: deepParams.intensity,
      targetDepth: deepParams.depth,
      engineVersion: sfVersion,
    });
    this.emit(true);
    if (added > 0 && !this.paused) {
      void this.startLoop();
    }
    return added;
  }

  enqueueAllUnanalyzed(): number {
    // By user request v2.2.0: automatic queue focuses strictly on the newest 10 games!
    return this.enqueuePendingBackfill();
  }

  prioritizeGame(
    gameId: string,
    forceReanalyze = false,
    intensityOverride?: EngineIntensity,
    profileOverride?: AnalysisProfile
  ): void {
    const profile: AnalysisProfile =
      profileOverride ??
      (intensityOverride === 'deep' ? 'deep' : intensityOverride === 'fast' ? 'quick' : 'deep');
    const params = this.getActiveEngineParams(profile);
    const targetDepth =
      intensityOverride === 'fast'
        ? 10
        : intensityOverride === 'deep'
        ? Math.max(15, params.depth)
        : params.depth;

    // Manual detailed request on an older game pins it so the rolling 50 window preserves it!
    if (profile === 'quick' || profile === 'deep') {
      const settings = this.db.getSettings();
      if (settings.username) {
        const top50 = new Set(this.db.getTopEligibleGameIds(settings.username, DETAILED_WINDOW_LIMIT));
        if (!top50.has(gameId)) {
          this.db.setGamePinnedDetailed(gameId, true);
        }
      }
    }

    this.db.enqueueGames([gameId], {
      profile,
      phase: 1,
      priority: 4000,
      intensity: intensityOverride ?? params.intensity,
      targetDepth,
      forceRequeue: forceReanalyze,
    });
    this.emit(true);
    this.paused = false;
    this.autoRestartBlocked = false;
    void this.startLoop();
  }

  start(): void {
    this.paused = false;
    this.autoRestartBlocked = false;
    this.suspendedBySystem = false;
    this.emit(true);
    void this.startLoop();
  }

  pause(): void {
    this.paused = true;
    this.engine?.abortSearch();
    this.stopEngineCpuMonitor();
    this.syncStatusMessage = 'Analyse pausiert.';
    this.hooks.logger?.info('queue', 'Analyse pausiert.');
    this.emit(true);
  }

  resume(): void {
    this.paused = false;
    this.autoRestartBlocked = false;
    this.suspendedBySystem = false;
    this.syncStatusMessage = 'Analyse fortgesetzt.';
    this.hooks.logger?.info('queue', 'Analyse fortgesetzt.');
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
    if (!this.paused && !this.autoRestartBlocked) {
      void this.startLoop();
    }
  }

  cancelCurrent(): void {
    if (this.currentGameId && this.currentProfile) {
      this.db.updateQueueItem(this.currentGameId, this.currentProfile, { status: 'cancelled' });
    }
    this.currentAbort?.abort();
    this.hooks.logger?.info('queue', `Aktuelle Analyse abgebrochen (${this.currentGameId ?? 'keine'}).`);
    this.emit(true);
  }

  /**
   * Cancels ALL running & pending analysis jobs, kills Stockfish, blocks automatic restart,
   * and preserves ALL imported games and already completed analyses!
   */
  cancelAllAnalyses(): number {
    this.autoRestartBlocked = true;
    this.paused = true;
    this.currentAbort?.abort();
    const cancelledCount = this.db.cancelAllQueueJobs();
    this.currentGameId = null;
    this.currentProfile = null;
    this.currentPhase = 0;
    this.currentOpponent = null;
    this.currentPly = 0;
    this.totalPlies = 0;
    this.currentDepth = 0;
    this.currentNps = 0;
    this.stopEngineCpuMonitor();
    if (this.engine) {
      this.engine.stopAndKill();
      this.engine = null;
    }
    this.syncStatusMessage = 'Alle Analysen wurden abgebrochen.';
    this.hooks.logger?.info('queue', `Alle Analysen abgebrochen (${cancelledCount} Jobs).`);
    this.emit(true);
    return cancelledCount;
  }

  /**
   * Stops EVERY background task: active Chess.com sync, auto-watch timer, live eval,
   * active & pending Stockfish jobs. Preserves all already-saved games & analyses!
   */
  cancelAllBackgroundTasks(): number {
    this.stopAutoWatchTimer();
    this.syncAbort?.abort();
    this.liveEngine?.abortSearch();
    this.liveEngine?.stopAndKill();
    this.liveEngine = null;
    const cancelledCount = this.cancelAllAnalyses();
    this.syncStatusMessage = 'Alle Hintergrundaufgaben wurden beendet.';
    this.hooks.logger?.info('system', 'Alle Hintergrundaufgaben wurden durch den Benutzer beendet.');
    this.emit(true);
    return cancelledCount;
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
    const rt = this.engine.getRuntimeInfo();
    this.lastEngineVersion = rt.engineName;
    this.lastEngineAuthor = rt.engineAuthor;
    this.lastAppliedThreads = rt.threads;
    this.lastAppliedHashMb = rt.hashMb;
    this.lastAppliedMultiPv = rt.multiPv;
    this.lastAppliedPriority = rt.lowPriority ? 'BELOW_NORMAL' : 'NORMAL';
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
        const next = this.db.getNextPendingQueueItem();
        if (!next) break;

        const game = this.db.getGameById(next.gameId);
        if (!game || !game.isStandardVariant) {
          this.db.updateQueueItem(next.gameId, next.profile, {
            status: 'error',
            error: game ? `Variante „${game.rules}“ nicht unterstützt.` : 'Partie nicht gefunden.',
          });
          continue;
        }

        // Strict duplicate guard right before executing (checks gameId + pgnHash + profile)
        if (
          this.db.isAnalysisCurrent(game.id, game.pgnHash || '', next.profile, this.lastEngineVersion) &&
          next.priority < 3500
        ) {
          this.db.updateQueueItem(next.gameId, next.profile, { status: 'done' });
          continue;
        }

        const params = this.getActiveEngineParams(next.profile);
        const depth = next.targetDepth || params.depth;

        this.currentGameId = game.id;
        this.currentProfile = next.profile;
        this.currentPhase = next.phase;
        this.currentOpponent = game.opponentName;
        this.currentPly = 0;
        this.totalPlies = next.profile === 'compact' ? Math.min(12, Math.max(1, game.moveCount)) : game.plyCount;
        this.currentDepth = 0;
        this.targetDepth = depth;
        this.currentNps = 0;
        this.lastThrottlePauseMs = 0;

        this.db.updateQueueItem(game.id, next.profile, {
          status: 'running',
          currentPly: 0,
          totalPlies: this.totalPlies,
          targetDepth: depth,
          error: null,
        });
        this.emit(true);

        const ctrl = new AbortController();
        this.currentAbort = ctrl;

        try {
          const engine = await this.ensureNativeEngine(next.profile, game.rules === 'chess960');
          this.db.updateQueueItem(game.id, next.profile, { engineVersion: engine.engineName });

          // Full move-by-move detailed analysis (top 10 rolling window or manually requested!)
          const analysis = await analyzeGameNative({
            engine,
            game,
            profile: next.profile === 'compact' ? 'deep' : next.profile,
            intensity: next.intensity || params.intensity,
            depth,
            moveTimeMs: params.moveTimeMs,
            multiPv: Math.max(2, params.multiPv), // MultiPV >= 2 for reliable Brilliant verification!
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
              this.lastMeasuredDepth = p.currentDepth;
              this.lastSearchMs = engine.lastSearchMs;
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
          // NOTE v2.2.0: Existing analyses on older games are NEVER deleted when outside top 10!
          this.db.updateQueueItem(game.id, next.profile, {
            status: 'done',
            currentPly: game.plyCount,
            currentDepth: depth,
            engineVersion: analysis.engineVersion,
            error: null,
          });

          // Emit deduplicated Brilliant notifications strictly for verified user Brilliant moves!
          const userBrilliants = analysis.moves.filter(
            (m) => m.isUserMove && m.classification === 'brilliant'
          );
          for (const bm of userBrilliants) {
            const moveLabel = `${bm.moveNumber}.${bm.color === 'black' ? '.. ' : ' '}${bm.san}`;
            this.emitNotification({
              id: `brilliant:${game.id}:${bm.ply}`,
              kind: 'brilliant',
              title: 'Brilliant entdeckt!',
              body: `vs. ${game.opponentName} (${game.dateIso.slice(0, 10)}) — ${moveLabel}`,
              gameId: game.id,
              ply: bm.ply,
              moveLabel,
              opponentName: game.opponentName,
              dateIso: game.dateIso,
              createdAt: Date.now(),
            });
          }

          if (this.eloTriggeredGameIds.delete(game.id)) {
            this.syncStatusMessage = 'Partieanalyse abgeschlossen.';
          }

          this.emitNotification({
            id: `analysis:${game.id}:${analysis.profile}:${analysis.depth}`,
            kind: 'analysis_done',
            title: 'Partieanalyse abgeschlossen.',
            body: `vs. ${game.opponentName} · Genauigkeit (Schätzung): ${analysis.userSummary.accuracyEstimate.toFixed(1)} % · ${userBrilliants.length > 0 ? `${userBrilliants.length}× Brilliant · ` : ''}${analysis.userSummary.blunder} Blunder`,
            gameId: game.id,
            opponentName: game.opponentName,
            dateIso: game.dateIso,
            createdAt: Date.now(),
          });

          this.hooks.onDataChanged('analysis');

          // Gentle breather between games so PC stays responsive
          if (params.cpuLimitPercent < 99) {
            await new Promise((r) => setTimeout(r, 300));
          }
        } catch (err) {
          if (this.isShuttingDown) return;
          if (err instanceof DOMException && err.name === 'AbortError') {
            if (this.paused || this.suspendedBySystem) {
              try {
                this.db.updateQueueItem(game.id, next.profile, { status: 'pending' });
              } catch {
                // ignore during shutdown
              }
            }
          } else {
            const msg = err instanceof Error ? err.message : 'Analyse fehlgeschlagen.';
            try {
              this.db.updateQueueItem(game.id, next.profile, { status: 'error', error: msg });
            } catch {
              // ignore during shutdown
            }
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
    this.isShuttingDown = true;
    this.paused = true;
    this.autoRestartBlocked = true;
    this.stopAutoWatchTimer();
    this.stopEngineCpuMonitor();
    if (this.liveIdleTimer) {
      clearTimeout(this.liveIdleTimer);
      this.liveIdleTimer = null;
    }
    this.syncAbort?.abort();
    this.currentAbort?.abort();
    if (this.currentGameId && this.currentProfile) {
      try {
        this.db.updateQueueItem(this.currentGameId, this.currentProfile, { status: 'pending' });
      } catch {
        // ignore
      }
    }
    this.engine?.stopAndKill(true);
    this.engine = null;
    this.liveEngine?.stopAndKill(true);
    this.liveEngine = null;
  }
}
