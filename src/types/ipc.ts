import type {
  AppSettings,
  BackgroundQueueStatus,
  EngineIntensity,
  EnginePvLine,
  EngineScore,
  ImportProgress,
  QueueEntry,
  StockfishStatus,
  StoredAnalysis,
  StoredGame,
  StoredProfileRecord,
  SystemResources,
  TrainerCard,
  TrainingDiagnostics,
} from '@/types/chess';

export interface LiveEvalResult {
  fen: string;
  depth: number;
  score: EngineScore;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  pvLines: EnginePvLine[];
}

export interface BackupResult {
  ok: boolean;
  filePath?: string;
  cancelled?: boolean;
  error?: string;
}

export interface DbPathsInfo {
  dbPath: string;
  userDataDir: string;
  stockfishDir: string;
}

export interface SigmaDesktopApi {
  // Meta & System
  getSystemResources: () => Promise<SystemResources>;
  getPathsInfo: () => Promise<DbPathsInfo>;
  openPathInExplorer: (targetPath: string) => Promise<void>;
  openExternalUrl: (url: string) => Promise<void>;

  // Settings
  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  resetSettings: () => Promise<AppSettings>;

  // Stockfish native manager
  getStockfishStatus: () => Promise<StockfishStatus>;
  ensureStockfishInstalled: (force?: boolean) => Promise<StockfishStatus>;
  evaluatePositionLive: (
    fen: string,
    opts?: { depth?: number; moveTimeMs?: number; multiPv?: number }
  ) => Promise<LiveEvalResult>;
  stopLiveEval: () => Promise<void>;

  // Chess.com sync & import
  connectProfile: (username: string, backfillLimit?: number) => Promise<StoredProfileRecord>;
  refreshProfile: () => Promise<StoredProfileRecord | null>;
  importGames: (opts: {
    mode: 'backfill' | 'latest' | 'range' | 'all' | 'update';
    limit?: number;
    fromMonth?: string;
    toMonth?: string;
  }) => Promise<{ imported: number; skipped: number; found: number; cancelled: boolean }>;
  cancelImport: () => Promise<void>;
  importManualPgn: (rawPgn: string) => Promise<{
    inserted: number;
    skipped: number;
    annotated: number;
    invalid: number;
    errors: string[];
  }>;

  // Data CRUD
  getProfile: (username?: string) => Promise<StoredProfileRecord | null>;
  getGames: (username?: string) => Promise<StoredGame[]>;
  getGameById: (id: string) => Promise<StoredGame | null>;
  deleteGame: (id: string) => Promise<void>;
  getAnalyses: () => Promise<StoredAnalysis[]>;
  getAnalysisByGameId: (gameId: string) => Promise<StoredAnalysis | null>;
  clearAllData: (onlyCurrentUser?: boolean) => Promise<void>;

  // Background Analysis Queue
  getQueueStatus: () => Promise<BackgroundQueueStatus>;
  getQueueEntries: () => Promise<QueueEntry[]>;
  startQueue: () => Promise<void>;
  pauseQueue: () => Promise<void>;
  resumeQueue: () => Promise<void>;
  cancelCurrentAnalysis: () => Promise<void>;
  enqueuePendingBackfill: (limit?: number) => Promise<number>;
  enqueueAllUnanalyzed: () => Promise<number>;
  prioritizeGame: (gameId: string, forceReanalyze?: boolean, intensity?: EngineIntensity) => Promise<void>;
  resetQueue: () => Promise<void>;

  // Training
  getTrainerCards: () => Promise<TrainerCard[]>;
  rebuildTrainerCards: () => Promise<{ cards: TrainerCard[]; diagnostics: TrainingDiagnostics }>;
  getTrainingDiagnostics: () => Promise<TrainingDiagnostics>;
  saveTrainerCard: (card: TrainerCard) => Promise<void>;

  // Backup / Export
  backupDatabase: () => Promise<BackupResult>;
  restoreDatabase: () => Promise<BackupResult>;
  exportAllJson: () => Promise<BackupResult>;
  exportPgnFile: (pgn: string, defaultName: string) => Promise<BackupResult>;

  // Push event subscriptions
  onImportProgress: (cb: (p: ImportProgress) => void) => () => void;
  onQueueStatus: (cb: (s: BackgroundQueueStatus) => void) => () => void;
  onStockfishStatus: (cb: (s: StockfishStatus) => void) => () => void;
  onDataChanged: (cb: () => void) => () => void;
  onNavigate: (cb: (path: string) => void) => () => void;
}

declare global {
  interface Window {
    sigmaApi?: SigmaDesktopApi;
  }
}
