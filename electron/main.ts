import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  shell,
  Tray,
} from 'electron';
import type {
  AnalysisProfile,
  AppSettings,
  BackgroundQueueStatus,
  EngineIntensity,
  PlayerColor,
  TrainerCard,
  TrainingDiagnostics,
} from '@/types/chess';
import { normalizeManualPgnGame, splitMultiPgn } from '@/lib/chess/pgnParser';
import { uciMoveToSan } from '@/lib/engine/uciParser';
import { buildTrainerDataFromGames } from '@/lib/openings/trainerBuilder';
import { LocalDatabase, resolveCentralDbPath } from './database';
import { StockfishManager } from './stockfishManager';
import { BackgroundQueueManager } from './backgroundWorker';
import { importChessComArchiveGames, syncProfile } from './chesscomClient';

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let db: LocalDatabase;
let stockfishManager: StockfishManager;
let queueManager: BackgroundQueueManager;
let activeImportAbort: AbortController | null = null;
let trainerRebuildInFlight = false;

function resolveIconPath(): string {
  const candidates = [
    path.join(process.resourcesPath ?? '', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(process.cwd(), 'build', 'icon.png'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) ?? '';
}

function broadcast(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function updateTrayMenu(status?: BackgroundQueueStatus): void {
  if (!tray) return;
  const st = status ?? queueManager?.getStatus();
  const phaseLabel =
    st?.activePhase === 1
      ? 'P1 (Neueste)'
      : st?.activePhase === 2
      ? 'P2 (Top 10)'
      : '';
  const statusLabel = st
    ? st.currentGameId
      ? `${phaseLabel}: vs. ${st.currentOpponent ?? '…'} (${st.currentPly}/${st.totalPlies})`
      : st.paused
      ? `Pausiert · ${st.pendingCount} offen`
      : st.pendingCount > 0
      ? `Warteschlange: ${st.pendingCount} offen`
      : `Bereit · ${st.detailedDoneCount} Detail / ${st.compactDoneCount} Kompakt`
    : 'Bereit';

  tray.setToolTip(`SIGMA-ANALYSE — ${statusLabel}`);
  const menu = Menu.buildFromTemplate([
    { label: 'SIGMA-ANALYSE', enabled: false },
    { label: statusLabel, enabled: false },
    { type: 'separator' },
    {
      label: 'Anwendung öffnen',
      click: () => {
        if (!mainWindow) createWindow();
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    {
      label: 'Analysewarteschlange öffnen',
      click: () => {
        if (!mainWindow) createWindow();
        mainWindow?.show();
        mainWindow?.focus();
        broadcast('event:navigate', '/analyses');
      },
    },
    { type: 'separator' },
    {
      label: 'Analyse pausieren',
      enabled: Boolean(st && !st.paused),
      click: () => queueManager?.pause(),
    },
    {
      label: 'Analyse fortsetzen',
      enabled: Boolean(st && st.paused),
      click: () => queueManager?.resume(),
    },
    { type: 'separator' },
    {
      label: 'Vollständig beenden',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray(): void {
  const iconPath = resolveIconPath();
  const icon = iconPath ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }) : nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.on('double-click', () => {
    if (!mainWindow) createWindow();
    mainWindow?.show();
    mainWindow?.focus();
  });
  updateTrayMenu();
}

function createWindow(): void {
  const iconPath = resolveIconPath();
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 940,
    minHeight: 640,
    show: false,
    title: 'SIGMA-ANALYSE',
    icon: iconPath || undefined,
    backgroundColor: '#f5f5f7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('close', (evt) => {
    const settings = db.getSettings();
    if (!isQuitting && settings.minimizeToTray) {
      evt.preventDefault();
      mainWindow?.hide();
    }
  });

  if (DEV_SERVER_URL) {
    void mainWindow.loadURL(DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist-renderer', 'index.html'));
  }
}

/**
 * Compute lightweight cached training diagnostics in SQLite WITHOUT re-parsing 500 PGNs!
 * Only does a full rebuild when the user explicitly requests "Aus allen Partien neu aufbauen"
 * or after an explicit import.
 */
function getFastTrainingDiagnostics(): TrainingDiagnostics {
  const u = db.getSettings().username;
  if (!u) {
    return {
      importedGames: 0,
      eligibleGames: 0,
      analyzedGames: 0,
      processedGames: 0,
      openingCards: 0,
      mistakeCards: 0,
      endgameCards: 0,
      totalCards: 0,
      excludedReasons: [],
    };
  }

  const cached = db.getTrainingDiagnosticsCached(u);
  const tStats = db.getTrainerStats(u);
  const gCounts = db.getGameCounts(u);

  if (cached) {
    return {
      ...cached,
      importedGames: gCounts.imported,
      eligibleGames: gCounts.standard,
      analyzedGames: gCounts.analyzed,
      openingCards: tStats.openings,
      mistakeCards: tStats.mistakes,
      endgameCards: tStats.endgames,
      totalCards: tStats.total,
    };
  }

  // Synthesize instant SQL-only diagnostics (zero PGN parsing!) while preserving ALL 2,340+ existing cards!
  const games = db.getGames(u);
  const excludedMap = new Map<string, { count: number; sampleGameIds: string[] }>();
  let eligible = 0;
  for (const g of games) {
    if (!g.isStandardVariant) {
      const reason = `Nicht unterstützte Variante (${g.rules || 'Sondervariante'})`;
      const b = excludedMap.get(reason) ?? { count: 0, sampleGameIds: [] };
      b.count++;
      if (b.sampleGameIds.length < 5) b.sampleGameIds.push(g.id);
      excludedMap.set(reason, b);
    } else if (!g.pgn || g.plyCount === 0) {
      const reason = 'Keine gültigen Züge vorhanden';
      const b = excludedMap.get(reason) ?? { count: 0, sampleGameIds: [] };
      b.count++;
      if (b.sampleGameIds.length < 5) b.sampleGameIds.push(g.id);
      excludedMap.set(reason, b);
    } else {
      eligible++;
    }
  }

  const instant: TrainingDiagnostics = {
    importedGames: gCounts.imported,
    eligibleGames: eligible,
    analyzedGames: gCounts.analyzed,
    processedGames: eligible,
    openingCards: tStats.openings,
    mistakeCards: tStats.mistakes,
    endgameCards: tStats.endgames,
    totalCards: tStats.total,
    computedAt: Date.now(),
    excludedReasons: Array.from(excludedMap.entries()).map(([reason, data]) => ({
      reason,
      count: data.count,
      sampleGameIds: data.sampleGameIds,
    })),
  };
  db.saveTrainingDiagnostics(u, instant);
  return instant;
}

async function rebuildAndStoreTrainerAsync(): Promise<{
  stats: ReturnType<LocalDatabase['getTrainerStats']>;
  diagnostics: TrainingDiagnostics;
}> {
  const settings = db.getSettings();
  if (!settings.username || trainerRebuildInFlight) {
    return {
      stats: settings.username
        ? db.getTrainerStats(settings.username)
        : { total: 0, due: 0, mistakes: 0, openings: 0, endgames: 0, totalAttempts: 0, totalSuccesses: 0, hitRate: 0 },
      diagnostics: getFastTrainingDiagnostics(),
    };
  }

  trainerRebuildInFlight = true;
  try {
    // Yield to event loop before parsing so IPC/UI stays responsive
    await new Promise((r) => setImmediate(r));
    const games = db.getGames(settings.username);
    const analyses = db.getAnalyses();
    const analysisMap = new Map(analyses.map((a) => [a.gameId, a]));
    const existing = db.getTrainerCards(settings.username);

    const built = buildTrainerDataFromGames(games, analysisMap, existing, {
      maxOpeningPly: 16,
      maxCards: 5000,
    });
    db.replaceTrainerCards(settings.username, built.cards);
    db.saveTrainingDiagnostics(settings.username, built.diagnostics);
    return {
      stats: db.getTrainerStats(settings.username),
      diagnostics: built.diagnostics,
    };
  } finally {
    trainerRebuildInFlight = false;
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('system:resources', () => ({
    cpuCores: Math.max(1, os.cpus().length || 4),
    totalRamMb: Math.round(os.totalmem() / (1024 * 1024)),
    freeRamMb: Math.round(os.freemem() / (1024 * 1024)),
    cpuModel: os.cpus()[0]?.model ?? 'Unbekannte CPU',
    platform: process.platform,
    arch: process.arch,
  }));

  ipcMain.handle('system:paths', () => ({
    dbPath: db.dbPath,
    userDataDir: app.getPath('userData'),
    stockfishDir: stockfishManager.baseDir,
  }));

  ipcMain.handle('system:buildInfo', () => queueManager.getAppBuildInfo());

  ipcMain.handle('system:storageBreakdown', () =>
    db.getStorageBreakdown(db.getSettings().username)
  );

  ipcMain.handle('stockfish:diagnostics', () => queueManager.getEngineDiagnostics());

  ipcMain.handle('stockfish:exportDiagnostics', async () => {
    const diag = queueManager.getEngineDiagnostics();
    const res = await dialog.showSaveDialog({
      title: 'Technischen Diagnosebericht exportieren',
      defaultPath: `sigma-analyse-diagnose-v${diag.appVersion}-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON-Diagnosebericht', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true };
    try {
      // Strictly technical metadata — zero passwords, tokens or private account credentials!
      fs.writeFileSync(res.filePath, JSON.stringify(diag, null, 2), 'utf8');
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Export fehlgeschlagen.' };
    }
  });

  ipcMain.handle('system:openPath', async (_e, targetPath: string) => {
    if (targetPath && fs.existsSync(targetPath)) {
      await shell.openPath(targetPath);
    }
  });

  ipcMain.handle('system:openExternal', async (_e, url: string) => {
    if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
      await shell.openExternal(url);
    }
  });

  // Settings
  ipcMain.handle('settings:get', () => db.getSettings());
  ipcMain.handle('settings:update', async (_e, patch: Partial<AppSettings>) => {
    const prev = db.getSettings();
    const saved = db.saveSettings({ ...prev, ...patch });
    if (prev.launchAtStartup !== saved.launchAtStartup) {
      app.setLoginItemSettings({ openAtLogin: saved.launchAtStartup });
    }
    if (
      prev.engineThreads !== saved.engineThreads ||
      prev.engineHashMb !== saved.engineHashMb ||
      prev.multiPv !== saved.multiPv ||
      prev.resourceProfile !== saved.resourceProfile ||
      prev.cpuLimitPercent !== saved.cpuLimitPercent
    ) {
      await queueManager.reconfigureEngine();
    }
    if (
      prev.autoCheckNewGames !== saved.autoCheckNewGames ||
      prev.autoCheckIntervalMinutes !== saved.autoCheckIntervalMinutes
    ) {
      queueManager.startAutoWatchTimer();
    }
    return saved;
  });
  ipcMain.handle('settings:reset', () => {
    const s = db.resetSettings();
    app.setLoginItemSettings({ openAtLogin: false });
    return s;
  });

  // Stockfish
  ipcMain.handle('stockfish:status', () => stockfishManager.getStatus());
  ipcMain.handle('stockfish:ensure', (_e, force?: boolean) =>
    stockfishManager.ensureInstalled(Boolean(force))
  );
  ipcMain.handle(
    'stockfish:evalLive',
    async (
      _e,
      fen: string,
      opts?: { depth?: number; moveTimeMs?: number; multiPv?: number; chess960?: boolean }
    ) => {
      const res = await queueManager.evaluateLive(fen, opts);
      return {
        ...res,
        bestMoveSan: res.bestMoveUci ? uciMoveToSan(fen, res.bestMoveUci) : null,
      };
    }
  );
  ipcMain.handle('stockfish:stopLive', () => queueManager.stopLiveEval());

  // Chess.com
  ipcMain.handle('chesscom:connect', async (_e, username: string, backfillLimit?: number) => {
    const record = await syncProfile(db, username);
    const settings = db.getSettings();
    const limit = typeof backfillLimit === 'number' && backfillLimit > 0 ? backfillLimit : 0; // 0 = ALL games!
    db.saveSettings({
      ...settings,
      username: record.username.toLowerCase(),
      backfillLimit: limit,
    });

    activeImportAbort?.abort();
    const ctrl = new AbortController();
    activeImportAbort = ctrl;
    try {
      const res = await importChessComArchiveGames({
        db,
        username: record.username,
        mode: limit > 0 ? 'backfill' : 'all',
        limit,
        signal: ctrl.signal,
        onProgress: (p) => broadcast('event:importProgress', p),
      });
      if (!res.cancelled && limit === 0) {
        db.setKv('last_full_archive_sync_at', Date.now());
        db.setKv('new_games_since_full_sync', 0);
      }
      db.addNotification({
        id: `connect:${Date.now()}:${res.imported}`,
        kind: 'import',
        title: `Vollimport fertig (${res.imported} Partien)`,
        body: `Profil ${record.username} verbunden. Die neuesten 10 Partien werden detailliert analysiert.`,
        createdAt: Date.now(),
      });
      broadcast('event:notificationsChanged');
    } finally {
      if (activeImportAbort === ctrl) activeImportAbort = null;
    }

    db.setKv('last_chesscom_sync_at', Date.now());
    // Queue ONLY newest 10 games for detailed analysis!
    queueManager.enqueuePendingBackfill();
    queueManager.startAutoWatchTimer();
    broadcast('event:dataChanged', 'games');
    return record;
  });

  ipcMain.handle('chesscom:refreshProfile', async () => {
    const settings = db.getSettings();
    if (!settings.username) return null;
    const rec = await syncProfile(db, settings.username);
    broadcast('event:dataChanged', 'profile');
    return rec;
  });

  ipcMain.handle(
    'chesscom:import',
    async (
      _e,
      opts: { mode: 'backfill' | 'latest' | 'range' | 'all' | 'update'; limit?: number; fromMonth?: string; toMonth?: string }
    ) => {
      const settings = db.getSettings();
      if (!settings.username) {
        throw new Error('Bitte zuerst einen Chess.com-Benutzernamen verbinden.');
      }
      activeImportAbort?.abort();
      const ctrl = new AbortController();
      activeImportAbort = ctrl;
      try {
        const res = await importChessComArchiveGames({
          db,
          username: settings.username,
          mode: opts.mode,
          limit: opts.limit ?? settings.backfillLimit,
          fromMonth: opts.fromMonth,
          toMonth: opts.toMonth,
          signal: ctrl.signal,
          onProgress: (p) => broadcast('event:importProgress', p),
        });
        db.setKv('last_chesscom_sync_at', Date.now());
        if (res.insertedIds.length > 0) {
          queueManager.enqueuePendingBackfill(
            opts.mode === 'update' ? Math.max(5, res.insertedIds.length) : settings.backfillLimit
          );
        }
        broadcast('event:dataChanged', 'games');
        return {
          imported: res.imported,
          skipped: res.skipped,
          found: res.found,
          cancelled: res.cancelled,
        };
      } finally {
        if (activeImportAbort === ctrl) activeImportAbort = null;
      }
    }
  );

  ipcMain.handle('chesscom:cancelImport', () => {
    activeImportAbort?.abort();
  });

  ipcMain.handle('pgn:importManual', (_e, rawPgn: string) => {
    const settings = db.getSettings();
    const owner = settings.username || 'local';
    const chunks = splitMultiPgn(rawPgn);
    const valid = [];
    const errors: string[] = [];
    let annotated = 0;

    for (const chunk of chunks) {
      const { game, error } = normalizeManualPgnGame(chunk, owner);
      if (game) {
        if (game.hasChessComAnnotations) annotated++;
        valid.push(game);
      } else if (error) {
        errors.push(error);
      }
    }

    const { inserted, skipped } = db.upsertGames(valid);
    broadcast('event:dataChanged', 'games');
    return { inserted, skipped, annotated, invalid: errors.length, errors: errors.slice(0, 5) };
  });

  // DB CRUD
  ipcMain.handle('db:getProfile', (_e, username?: string) => {
    const u = username || db.getSettings().username;
    return u ? db.getProfile(u) : null;
  });
  ipcMain.handle('db:getGames', (_e, username?: string) => {
    const u = username ?? db.getSettings().username;
    return u ? db.getGames(u) : [];
  });
  ipcMain.handle('db:searchGames', (_e, query: string, limit?: number) => {
    const u = db.getSettings().username;
    return u ? db.searchGames(u, query, limit ?? 15) : [];
  });
  ipcMain.handle('db:getGameById', (_e, id: string) => db.getGameById(id));
  ipcMain.handle('db:disconnectProfile', () => {
    queueManager.pause();
    const prev = db.getSettings();
    db.saveSettings({ ...prev, username: '' });
    broadcast('event:dataChanged', 'clear');
  });

  // Notifications
  ipcMain.handle('notifications:get', (_e, limit?: number) => db.getNotifications(limit ?? 50));
  ipcMain.handle('notifications:markRead', (_e, id: string) => {
    db.markNotificationRead(id);
    broadcast('event:notificationsChanged');
  });
  ipcMain.handle('notifications:markAllRead', () => {
    db.markAllNotificationsRead();
    broadcast('event:notificationsChanged');
  });
  ipcMain.handle('notifications:delete', (_e, id: string) => {
    db.deleteNotification(id);
    broadcast('event:notificationsChanged');
  });
  ipcMain.handle('db:deleteGame', (_e, id: string) => {
    db.deleteGame(id);
    broadcast('event:dataChanged', 'games');
  });
  ipcMain.handle('db:getAnalyses', () => db.getAnalyses());
  ipcMain.handle('db:getAnalysisByGameId', (_e, gameId: string, profile?: AnalysisProfile) =>
    db.getAnalysisByGameId(gameId, profile)
  );
  ipcMain.handle('db:getCompactAnalysisByGameId', (_e, gameId: string) =>
    db.getCompactAnalysisByGameId(gameId)
  );
  ipcMain.handle('db:setGamePinnedDetailed', (_e, gameId: string, pinned: boolean) => {
    db.setGamePinnedDetailed(gameId, Boolean(pinned));
    broadcast('event:dataChanged', 'games');
  });
  ipcMain.handle('db:clearAll', (_e, onlyCurrentUser = true) => {
    queueManager.resetQueue();
    db.clearUserData(onlyCurrentUser ? db.getSettings().username : undefined);
    if (!onlyCurrentUser) db.resetSettings();
    broadcast('event:dataChanged', 'clear');
  });

  // Cached Openings & Instant Details
  ipcMain.handle('openings:stats', (_e, colorFilter?: PlayerColor | 'both') => {
    const u = db.getSettings().username;
    return u ? db.getOpeningStatsCached(u, colorFilter ?? 'both') : [];
  });
  ipcMain.handle(
    'openings:detail',
    (_e, eco: string, openingName: string, colorFilter?: PlayerColor | 'both') => {
      const u = db.getSettings().username;
      if (!u) {
        return {
          eco,
          openingName,
          gamesCount: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          scoreRate: 0,
          avgUserRating: null,
          analyzedGames: 0,
          openingMistakes: 0,
          openingBlunders: 0,
          topSequences: [],
          goodGames: [],
          recentGames: [],
        };
      }
      return db.getOpeningDetail(u, eco, openingName, colorFilter ?? 'both');
    }
  );

  // Queue (paginated, 3-phase)
  ipcMain.handle('queue:status', () => queueManager.getStatus());
  ipcMain.handle('queue:entries', (_e, opts?: { limit?: number; offset?: number }) =>
    db.getQueueEntries(opts?.limit ?? 40, opts?.offset ?? 0)
  );
  ipcMain.handle('queue:start', () => queueManager.start());
  ipcMain.handle('queue:pause', () => queueManager.pause());
  ipcMain.handle('queue:resume', () => queueManager.resume());
  ipcMain.handle('queue:cancelCurrent', () => queueManager.cancelCurrent());
  ipcMain.handle('queue:enqueueBackfill', (_e, limit?: number) =>
    queueManager.enqueuePendingBackfill(limit)
  );
  ipcMain.handle('queue:enqueueAll', () => queueManager.enqueueAllUnanalyzed());
  ipcMain.handle('queue:enqueueDeepPass', (_e, limit?: number) =>
    queueManager.enqueueDeepPass(limit)
  );
  ipcMain.handle(
    'queue:prioritize',
    (_e, gameId: string, force?: boolean, intensity?: EngineIntensity, profile?: AnalysisProfile) =>
      queueManager.prioritizeGame(gameId, Boolean(force), intensity, profile)
  );
  ipcMain.handle('queue:reset', () => queueManager.resetQueue());

  // Training (FAST SQL-indexed pagination — NEVER loads all 2,340+ cards at once!)
  ipcMain.handle('trainer:stats', () => {
    const u = db.getSettings().username;
    return u
      ? db.getTrainerStats(u)
      : { total: 0, due: 0, mistakes: 0, openings: 0, endgames: 0, totalAttempts: 0, totalSuccesses: 0, hitRate: 0 };
  });
  ipcMain.handle(
    'trainer:page',
    (
      _e,
      opts: {
        mode: 'all' | 'mistakes' | 'opening' | 'endgame';
        difficulty: 'beginner' | 'intermediate' | 'advanced';
        colorFilter: PlayerColor | 'both';
        offset?: number;
        limit?: number;
      }
    ) => {
      const u = db.getSettings().username;
      if (!u) {
        return {
          cards: [],
          totalMatching: 0,
          offset: 0,
          limit: opts.limit ?? 20,
          stats: { total: 0, due: 0, mistakes: 0, openings: 0, endgames: 0, totalAttempts: 0, totalSuccesses: 0, hitRate: 0 },
        };
      }
      return db.getTrainerCardsPage(u, opts);
    }
  );
  ipcMain.handle('trainer:getCards', () => {
    const u = db.getSettings().username;
    return u ? db.getTrainerCards(u, 30) : [];
  });
  ipcMain.handle('trainer:rebuild', () => rebuildAndStoreTrainerAsync());
  ipcMain.handle('trainer:diagnostics', () => getFastTrainingDiagnostics());
  ipcMain.handle('trainer:saveCard', (_e, card: TrainerCard) => {
    db.saveTrainerCard(card);
  });

  // Backups & Export
  ipcMain.handle('backup:db', async () => {
    const res = await dialog.showSaveDialog({
      title: 'SQLite-Datenbank sichern',
      defaultPath: `sigma-analysis-backup-${new Date().toISOString().slice(0, 10)}.db`,
      filters: [{ name: 'SQLite-Datenbank', extensions: ['db', 'sqlite'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true };
    try {
      db.createBackupCopy(res.filePath);
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Backup fehlgeschlagen.' };
    }
  });

  ipcMain.handle('backup:restoreDb', async () => {
    const res = await dialog.showOpenDialog({
      title: 'SQLite-Backup wiederherstellen',
      properties: ['openFile'],
      filters: [{ name: 'SQLite-Datenbank', extensions: ['sqlite', 'db'] }],
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, cancelled: true };
    try {
      queueManager.shutdown();
      db.close();
      fs.copyFileSync(res.filePaths[0], db.dbPath);
      app.relaunch();
      isQuitting = true;
      app.exit(0);
      return { ok: true, filePath: res.filePaths[0] };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Wiederherstellung fehlgeschlagen.' };
    }
  });

  ipcMain.handle('backup:json', async () => {
    const u = db.getSettings().username;
    const res = await dialog.showSaveDialog({
      title: 'Analysedaten als JSON exportieren',
      defaultPath: `sigma-analyse-export-${u || 'daten'}-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true };
    try {
      const payload = {
        app: 'SIGMA-ANALYSE',
        exportedAt: new Date().toISOString(),
        profile: u ? db.getProfile(u) : null,
        games: u ? db.getGames(u) : [],
        analyses: db.getAnalyses(),
        trainerCards: u ? db.getTrainerCards(u) : [],
      };
      fs.writeFileSync(res.filePath, JSON.stringify(payload, null, 2), 'utf8');
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'JSON-Export fehlgeschlagen.' };
    }
  });

  ipcMain.handle('backup:pgn', async (_e, pgn: string, defaultName: string) => {
    const res = await dialog.showSaveDialog({
      title: 'PGN exportieren',
      defaultPath: defaultName || 'sigma-analyse.pgn',
      filters: [{ name: 'PGN-Datei', extensions: ['pgn'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true };
    try {
      fs.writeFileSync(res.filePath, pgn, 'utf8');
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'PGN-Export fehlgeschlagen.' };
    }
  });

  ipcMain.handle('backup:html', async (_e, html: string, defaultName: string) => {
    const res = await dialog.showSaveDialog({
      title: 'Interaktive HTML-Analyse speichern',
      defaultPath: defaultName || 'sigma-analyse-partie.html',
      filters: [{ name: 'Interaktive HTML-Datei', extensions: ['html'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true };
    try {
      fs.writeFileSync(res.filePath, html, 'utf8');
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'HTML-Export fehlgeschlagen.' };
    }
  });

  ipcMain.handle('backup:pdf', async (_e, html: string, defaultName: string) => {
    const res = await dialog.showSaveDialog({
      title: 'PDF-Analysebericht speichern',
      defaultPath: defaultName || 'sigma-analyse-partie.pdf',
      filters: [{ name: 'PDF-Dokument', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true };
    const tmpHtml = path.join(os.tmpdir(), `sigma-pdf-${Date.now()}.html`);
    let win: BrowserWindow | null = null;
    try {
      fs.writeFileSync(tmpHtml, html, 'utf8');
      win = new BrowserWindow({
        show: false,
        width: 1024,
        height: 768,
        webPreferences: { sandbox: true, contextIsolation: true },
      });
      await win.loadFile(tmpHtml);
      const pdfBuf = await win.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
      });
      fs.writeFileSync(res.filePath, pdfBuf);
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'PDF-Export fehlgeschlagen.' };
    } finally {
      if (win && !win.isDestroyed()) win.destroy();
      try {
        if (fs.existsSync(tmpHtml)) fs.unlinkSync(tmpHtml);
      } catch {
        // ignore
      }
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) createWindow();
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    const userData = app.getPath('userData');
    const resolved = resolveCentralDbPath(userData);
    db = new LocalDatabase(resolved.dbPath, resolved.migratedFrom);
    stockfishManager = new StockfishManager(path.join(userData, 'stockfish'), (status) => {
      broadcast('event:stockfishStatus', status);
    });
    queueManager = new BackgroundQueueManager(db, stockfishManager, {
      onQueueStatus: (status) => {
        broadcast('event:queueStatus', status);
        updateTrayMenu(status);
      },
      onImportProgress: (p) => broadcast('event:importProgress', p),
      onDataChanged: (reason) => broadcast('event:dataChanged', reason),
      onNotification: (n, showNative) => {
        broadcast('event:notificationsChanged');
        if (showNative && Notification.isSupported()) {
          try {
            const toast = new Notification({ title: n.title, body: n.body });
            toast.on('click', () => {
              if (!mainWindow) createWindow();
              mainWindow?.show();
              mainWindow?.focus();
              if (n.gameId) {
                broadcast(
                  'event:navigate',
                  `/games/${encodeURIComponent(n.gameId)}${typeof n.ply === 'number' ? `?ply=${n.ply}` : ''}`
                );
              }
            });
            toast.show();
          } catch {
            // ignore
          }
        }
      },
    });

    registerIpcHandlers();
    createTray();
    createWindow();

    powerMonitor.on('suspend', () => queueManager.onSystemSuspend());
    powerMonitor.on('resume', () => queueManager.onSystemResume());

    const settings = db.getSettings();
    if (settings.username) {
      queueManager.startAutoWatchTimer();
      // v2.2.0: On every startup, refresh newest 10 games AND run full archive catch-up if never done or >= 9 new games!
      setTimeout(() => {
        void queueManager.checkNewGamesFromChessCom(true);
      }, 1500);
    }
    if (!stockfishManager.getStatus().installed) {
      void stockfishManager.ensureInstalled(false);
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    queueManager?.shutdown();
    db?.close();
  });

  app.on('window-all-closed', () => {
    if (isQuitting) {
      app.quit();
    }
  });
}
