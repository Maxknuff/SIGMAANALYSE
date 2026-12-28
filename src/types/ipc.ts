import type {
  AnalysisProfile,
  AppBuildInfo,
  AppNotification,
  AppSettings,
  BackgroundQueueStatus,
  CompactAnalysis,
  DiagnosticBundle,
  EngineDiagnostics,
  EngineIntensity,
  EnginePvLine,
  EngineScore,
  FeedbackCategory,
  FeedbackReport,
  FeedbackStatus,
  GameSearchHit,
  ImportDiagnosticsSummary,
  ImportProgress,
  OpeningDetailSummary,
  PlayerColor,
  QueueEntry,
  StockfishStatus,
  StorageBreakdown,
  StoredAnalysis,
  StoredGame,
  StoredProfileRecord,
  SystemResources,
  TrainerCard,
  TrainerPageResult,
  TrainerStatsSummary,
  TrainingDiagnostics,
} from '@/types/chess';
import type { OpeningStatRow } from '@/lib/stats/analytics';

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

export interface TrainerQueryOptions {
  mode: 'all' | 'mistakes' | 'opening' | 'endgame';
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  colorFilter: PlayerColor | 'both';
  offset?: number;
  limit?: number;
}

export interface SigmaDesktopApi {
  // Meta & System
  getSystemResources: () => Promise<SystemResources>;
  getPathsInfo: () => Promise<DbPathsInfo>;
  getAppBuildInfo: () => Promise<AppBuildInfo>;
  getStorageBreakdown: () => Promise<StorageBreakdown>;
  getEngineDiagnostics: () => Promise<EngineDiagnostics>;
  exportDiagnosticsReport: () => Promise<BackupResult>;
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
    opts?: { depth?: number; moveTimeMs?: number; multiPv?: number; chess960?: boolean }
  ) => Promise<LiveEvalResult>;
  stopLiveEval: () => Promise<void>;

  // Chess.com sync & import
  connectProfile: (username: string, backfillLimit?: number) => Promise<StoredProfileRecord>;
  refreshProfile: () => Promise<{
    profile: StoredProfileRecord | null;
    sync: {
      imported: number;
      skipped: number;
      found: number;
      errors: number;
      failedArchives: number;
      statusReason: string;
      apiCacheAgeSeconds: number | null;
      diagnosticMessage: string;
    } | null;
  } | null>;
  importGames: (opts: {
    mode: 'backfill' | 'latest' | 'range' | 'all' | 'update' | 'resume';
    limit?: number;
    fromMonth?: string;
    toMonth?: string;
  }) => Promise<{
    imported: number;
    skipped: number;
    found: number;
    errors: number;
    failedArchives: number;
    complete: boolean;
    cancelled: boolean;
    diagnosticMessage?: string;
    statusReason?: 'new_games' | 'up_to_date' | 'unchanged_304' | 'api_error' | 'import_error' | 'cancelled';
    apiCacheAgeSeconds?: number | null;
    checkedUsername?: string;
    newGameIds?: string[];
  }>;
  cancelImport: () => Promise<void>;
  getImportDiagnostics: () => Promise<ImportDiagnosticsSummary>;
  retryImportError: (errorId: string) => Promise<{ ok: boolean; message: string }>;
  clearImportErrors: () => Promise<void>;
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
  searchGames: (query: string, limit?: number) => Promise<GameSearchHit[]>;
  getGameById: (id: string) => Promise<StoredGame | null>;
  deleteGame: (id: string) => Promise<void>;
  getAnalyses: () => Promise<StoredAnalysis[]>;
  getAnalysisByGameId: (gameId: string, profile?: AnalysisProfile) => Promise<StoredAnalysis | null>;
  getCompactAnalysisByGameId: (gameId: string) => Promise<CompactAnalysis | null>;
  setGamePinnedDetailed: (gameId: string, pinned: boolean) => Promise<void>;
  clearAllData: (onlyCurrentUser?: boolean) => Promise<void>;
  disconnectProfile: () => Promise<void>;

  // Notifications (persistent, deduplicated, Brilliant alerts)
  getNotifications: (limit?: number) => Promise<AppNotification[]>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;

  // Cached Openings
  getOpeningStatsCached: (colorFilter?: PlayerColor | 'both') => Promise<OpeningStatRow[]>;
  getOpeningDetail: (
    eco: string,
    openingName: string,
    colorFilter?: PlayerColor | 'both'
  ) => Promise<OpeningDetailSummary>;

  // Background Analysis Queue (3-phase, paginated)
  getQueueStatus: () => Promise<BackgroundQueueStatus>;
  getQueueEntries: (opts?: { limit?: number; offset?: number }) => Promise<QueueEntry[]>;
  startQueue: () => Promise<void>;
  pauseQueue: () => Promise<void>;
  resumeQueue: () => Promise<void>;
  cancelCurrentAnalysis: () => Promise<void>;
  cancelAllAnalyses: () => Promise<void>;
  cancelAllBackgroundTasks: () => Promise<void>;
  enqueuePendingBackfill: (limit?: number) => Promise<number>;
  enqueueAllUnanalyzed: () => Promise<number>;
  enqueueDeepPass: (limit?: number) => Promise<number>;
  prioritizeGame: (
    gameId: string,
    forceReanalyze?: boolean,
    intensity?: EngineIntensity,
    profile?: AnalysisProfile
  ) => Promise<void>;
  resetQueue: () => Promise<void>;

  // Paginated Training (never loads all 2,340+ cards at once!)
  getTrainerStats: () => Promise<TrainerStatsSummary>;
  getTrainerCardsPage: (opts: TrainerQueryOptions) => Promise<TrainerPageResult>;
  getTrainerCards: () => Promise<TrainerCard[]>;
  rebuildTrainerCards: () => Promise<{ stats: TrainerStatsSummary; diagnostics: TrainingDiagnostics }>;
  getTrainingDiagnostics: () => Promise<TrainingDiagnostics>;
  saveTrainerCard: (card: TrainerCard) => Promise<void>;

  // Feedback & Diagnostics (privacy-first local reports, ZIP/JSON/MD export)
  getFeedbackReports: () => Promise<FeedbackReport[]>;
  createFeedbackReport: (input: {
    category: FeedbackCategory;
    description: string;
    redactUsername?: boolean;
  }) => Promise<{ report: FeedbackReport; bundle: DiagnosticBundle }>;
  previewDiagnosticBundle: (redactUsername?: boolean, category?: FeedbackCategory, description?: string) => Promise<DiagnosticBundle>;
  updateFeedbackStatus: (id: string, status: FeedbackStatus, resolutionNote?: string, resolvedInVersion?: string) => Promise<void>;
  deleteFeedbackReport: (id: string) => Promise<void>;
  exportDiagnosticZip: (bundle: DiagnosticBundle) => Promise<BackupResult>;
  exportDiagnosticJson: (bundle: DiagnosticBundle) => Promise<BackupResult>;
  exportDiagnosticMarkdown: (bundle: DiagnosticBundle) => Promise<BackupResult>;
  importFeedbackResultJson: () => Promise<{ ok: boolean; count?: number; cancelled?: boolean; error?: string }>;

  // Backup / Export
  backupDatabase: () => Promise<BackupResult>;
  restoreDatabase: () => Promise<BackupResult>;
  exportAllJson: () => Promise<BackupResult>;
  exportPgnFile: (pgn: string, defaultName: string) => Promise<BackupResult>;
  exportHtmlFile: (html: string, defaultName: string) => Promise<BackupResult>;
  exportPdfFromHtml: (html: string, defaultName: string) => Promise<BackupResult>;

  // Push event subscriptions
  onImportProgress: (cb: (p: ImportProgress) => void) => () => void;
  onQueueStatus: (cb: (s: BackgroundQueueStatus) => void) => () => void;
  onStockfishStatus: (cb: (s: StockfishStatus) => void) => () => void;
  onNotificationsChanged: (cb: () => void) => () => void;
  onDataChanged: (cb: (reason?: string) => void) => () => void;
  onNavigate: (cb: (path: string) => void) => () => void;
}

declare global {
  interface Window {
    sigmaApi?: SigmaDesktopApi;
  }
}
