import { contextBridge, ipcRenderer } from 'electron';
import type { SigmaDesktopApi } from '../src/types/ipc';

const api: SigmaDesktopApi = {
  getSystemResources: () => ipcRenderer.invoke('system:resources'),
  getPathsInfo: () => ipcRenderer.invoke('system:paths'),
  getAppBuildInfo: () => ipcRenderer.invoke('system:buildInfo'),
  getStorageBreakdown: () => ipcRenderer.invoke('system:storageBreakdown'),
  getEngineDiagnostics: () => ipcRenderer.invoke('stockfish:diagnostics'),
  exportDiagnosticsReport: () => ipcRenderer.invoke('stockfish:exportDiagnostics'),
  openPathInExplorer: (targetPath) => ipcRenderer.invoke('system:openPath', targetPath),
  openExternalUrl: (url) => ipcRenderer.invoke('system:openExternal', url),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  resetSettings: () => ipcRenderer.invoke('settings:reset'),

  getStockfishStatus: () => ipcRenderer.invoke('stockfish:status'),
  ensureStockfishInstalled: (force) => ipcRenderer.invoke('stockfish:ensure', force),
  evaluatePositionLive: (fen, opts) => ipcRenderer.invoke('stockfish:evalLive', fen, opts),
  stopLiveEval: () => ipcRenderer.invoke('stockfish:stopLive'),

  connectProfile: (username, backfillLimit) =>
    ipcRenderer.invoke('chesscom:connect', username, backfillLimit),
  refreshProfile: () => ipcRenderer.invoke('chesscom:refreshProfile'),
  importGames: (opts) => ipcRenderer.invoke('chesscom:import', opts),
  cancelImport: () => ipcRenderer.invoke('chesscom:cancelImport'),
  getImportDiagnostics: () => ipcRenderer.invoke('chesscom:importDiagnostics'),
  retryImportError: (errorId) => ipcRenderer.invoke('chesscom:retryImportError', errorId),
  clearImportErrors: () => ipcRenderer.invoke('chesscom:clearImportErrors'),
  importManualPgn: (rawPgn) => ipcRenderer.invoke('pgn:importManual', rawPgn),

  getProfile: (username) => ipcRenderer.invoke('db:getProfile', username),
  getGames: (username?: string) => ipcRenderer.invoke('db:getGames', username),
  searchGames: (query: string, limit?: number) => ipcRenderer.invoke('db:searchGames', query, limit),
  getGameById: (id) => ipcRenderer.invoke('db:getGameById', id),
  deleteGame: (id) => ipcRenderer.invoke('db:deleteGame', id),
  getAnalyses: () => ipcRenderer.invoke('db:getAnalyses'),
  getAnalysisByGameId: (gameId, profile) =>
    ipcRenderer.invoke('db:getAnalysisByGameId', gameId, profile),
  getCompactAnalysisByGameId: (gameId) =>
    ipcRenderer.invoke('db:getCompactAnalysisByGameId', gameId),
  setGamePinnedDetailed: (gameId, pinned) =>
    ipcRenderer.invoke('db:setGamePinnedDetailed', gameId, pinned),
  clearAllData: (onlyCurrentUser) => ipcRenderer.invoke('db:clearAll', onlyCurrentUser),
  disconnectProfile: () => ipcRenderer.invoke('db:disconnectProfile'),

  getNotifications: (limit) => ipcRenderer.invoke('notifications:get', limit),
  markNotificationRead: (id) => ipcRenderer.invoke('notifications:markRead', id),
  markAllNotificationsRead: () => ipcRenderer.invoke('notifications:markAllRead'),
  deleteNotification: (id) => ipcRenderer.invoke('notifications:delete', id),

  getOpeningStatsCached: (colorFilter) =>
    ipcRenderer.invoke('openings:stats', colorFilter),
  getOpeningDetail: (eco, openingName, colorFilter) =>
    ipcRenderer.invoke('openings:detail', eco, openingName, colorFilter),

  getQueueStatus: () => ipcRenderer.invoke('queue:status'),
  getQueueEntries: (opts) => ipcRenderer.invoke('queue:entries', opts),
  startQueue: () => ipcRenderer.invoke('queue:start'),
  pauseQueue: () => ipcRenderer.invoke('queue:pause'),
  resumeQueue: () => ipcRenderer.invoke('queue:resume'),
  cancelCurrentAnalysis: () => ipcRenderer.invoke('queue:cancelCurrent'),
  cancelAllAnalyses: () => ipcRenderer.invoke('queue:cancelAll'),
  cancelAllBackgroundTasks: () => ipcRenderer.invoke('queue:cancelAllBackground'),
  enqueuePendingBackfill: (limit) => ipcRenderer.invoke('queue:enqueueBackfill', limit),
  enqueueAllUnanalyzed: () => ipcRenderer.invoke('queue:enqueueAll'),
  enqueueDeepPass: (limit) => ipcRenderer.invoke('queue:enqueueDeepPass', limit),
  prioritizeGame: (gameId, forceReanalyze, intensity, profile) =>
    ipcRenderer.invoke('queue:prioritize', gameId, forceReanalyze, intensity, profile),
  resetQueue: () => ipcRenderer.invoke('queue:reset'),

  getTrainerStats: () => ipcRenderer.invoke('trainer:stats'),
  getTrainerCardsPage: (opts) => ipcRenderer.invoke('trainer:page', opts),
  getTrainerCards: () => ipcRenderer.invoke('trainer:getCards'),
  rebuildTrainerCards: () => ipcRenderer.invoke('trainer:rebuild'),
  getTrainingDiagnostics: () => ipcRenderer.invoke('trainer:diagnostics'),
  saveTrainerCard: (card) => ipcRenderer.invoke('trainer:saveCard', card),

  getFeedbackReports: () => ipcRenderer.invoke('feedback:list'),
  createFeedbackReport: (input) => ipcRenderer.invoke('feedback:create', input),
  previewDiagnosticBundle: (redactUsername, category, description) =>
    ipcRenderer.invoke('feedback:preview', redactUsername, category, description),
  updateFeedbackStatus: (id, status, resolutionNote, resolvedInVersion) =>
    ipcRenderer.invoke('feedback:updateStatus', id, status, resolutionNote, resolvedInVersion),
  deleteFeedbackReport: (id) => ipcRenderer.invoke('feedback:delete', id),
  exportDiagnosticZip: (bundle) => ipcRenderer.invoke('feedback:exportZip', bundle),
  exportDiagnosticJson: (bundle) => ipcRenderer.invoke('feedback:exportJson', bundle),
  exportDiagnosticMarkdown: (bundle) => ipcRenderer.invoke('feedback:exportMarkdown', bundle),
  importFeedbackResultJson: () => ipcRenderer.invoke('feedback:importResultJson'),

  backupDatabase: () => ipcRenderer.invoke('backup:db'),
  restoreDatabase: () => ipcRenderer.invoke('backup:restoreDb'),
  exportAllJson: () => ipcRenderer.invoke('backup:json'),
  exportPgnFile: (pgn, defaultName) => ipcRenderer.invoke('backup:pgn', pgn, defaultName),
  exportHtmlFile: (html, defaultName) => ipcRenderer.invoke('backup:html', html, defaultName),
  exportPdfFromHtml: (html, defaultName) => ipcRenderer.invoke('backup:pdf', html, defaultName),

  onImportProgress: (cb) => {
    const handler = (_evt: Electron.IpcRendererEvent, data: any) => cb(data);
    ipcRenderer.on('event:importProgress', handler);
    return () => ipcRenderer.removeListener('event:importProgress', handler);
  },
  onQueueStatus: (cb) => {
    const handler = (_evt: Electron.IpcRendererEvent, data: any) => cb(data);
    ipcRenderer.on('event:queueStatus', handler);
    return () => ipcRenderer.removeListener('event:queueStatus', handler);
  },
  onStockfishStatus: (cb) => {
    const handler = (_evt: Electron.IpcRendererEvent, data: any) => cb(data);
    ipcRenderer.on('event:stockfishStatus', handler);
    return () => ipcRenderer.removeListener('event:stockfishStatus', handler);
  },
  onNotificationsChanged: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('event:notificationsChanged', handler);
    return () => ipcRenderer.removeListener('event:notificationsChanged', handler);
  },
  onDataChanged: (cb) => {
    const handler = (_evt: Electron.IpcRendererEvent, reason?: string) => cb(reason);
    ipcRenderer.on('event:dataChanged', handler);
    return () => ipcRenderer.removeListener('event:dataChanged', handler);
  },
  onNavigate: (cb) => {
    const handler = (_evt: Electron.IpcRendererEvent, targetPath: string) => cb(targetPath);
    ipcRenderer.on('event:navigate', handler);
    return () => ipcRenderer.removeListener('event:navigate', handler);
  },
};

contextBridge.exposeInMainWorld('sigmaApi', api);
