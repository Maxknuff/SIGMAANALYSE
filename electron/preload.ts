import { contextBridge, ipcRenderer } from 'electron';
import type { SigmaDesktopApi } from '../src/types/ipc';

const api: SigmaDesktopApi = {
  getSystemResources: () => ipcRenderer.invoke('system:resources'),
  getPathsInfo: () => ipcRenderer.invoke('system:paths'),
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
  importManualPgn: (rawPgn) => ipcRenderer.invoke('pgn:importManual', rawPgn),

  getProfile: (username) => ipcRenderer.invoke('db:getProfile', username),
  getGames: (username) => ipcRenderer.invoke('db:getGames', username),
  getGameById: (id) => ipcRenderer.invoke('db:getGameById', id),
  deleteGame: (id) => ipcRenderer.invoke('db:deleteGame', id),
  getAnalyses: () => ipcRenderer.invoke('db:getAnalyses'),
  getAnalysisByGameId: (gameId) => ipcRenderer.invoke('db:getAnalysisByGameId', gameId),
  clearAllData: (onlyCurrentUser) => ipcRenderer.invoke('db:clearAll', onlyCurrentUser),

  getQueueStatus: () => ipcRenderer.invoke('queue:status'),
  getQueueEntries: () => ipcRenderer.invoke('queue:entries'),
  startQueue: () => ipcRenderer.invoke('queue:start'),
  pauseQueue: () => ipcRenderer.invoke('queue:pause'),
  resumeQueue: () => ipcRenderer.invoke('queue:resume'),
  cancelCurrentAnalysis: () => ipcRenderer.invoke('queue:cancelCurrent'),
  enqueuePendingBackfill: (limit) => ipcRenderer.invoke('queue:enqueueBackfill', limit),
  enqueueAllUnanalyzed: () => ipcRenderer.invoke('queue:enqueueAll'),
  prioritizeGame: (gameId, forceReanalyze, intensity) =>
    ipcRenderer.invoke('queue:prioritize', gameId, forceReanalyze, intensity),
  resetQueue: () => ipcRenderer.invoke('queue:reset'),

  getTrainerCards: () => ipcRenderer.invoke('trainer:getCards'),
  rebuildTrainerCards: () => ipcRenderer.invoke('trainer:rebuild'),
  getTrainingDiagnostics: () => ipcRenderer.invoke('trainer:diagnostics'),
  saveTrainerCard: (card) => ipcRenderer.invoke('trainer:saveCard', card),

  backupDatabase: () => ipcRenderer.invoke('backup:db'),
  restoreDatabase: () => ipcRenderer.invoke('backup:restoreDb'),
  exportAllJson: () => ipcRenderer.invoke('backup:json'),
  exportPgnFile: (pgn, defaultName) => ipcRenderer.invoke('backup:pgn', pgn, defaultName),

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
  onDataChanged: (cb) => {
    const handler = () => cb();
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
