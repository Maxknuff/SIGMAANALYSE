export type GameResult = 'win' | 'loss' | 'draw';
export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily' | 'other';
export type PlayerColor = 'white' | 'black';
export type EngineIntensity = 'fast' | 'standard' | 'deep';
export type AnalysisProfile = 'quick' | 'deep' | 'compact';
export type AnalysisTier = 'detailed' | 'compact' | 'none';
export type ResourceProfile = 'quiet' | 'balanced' | 'fast' | 'max' | 'custom';
export type BoardTheme = 'slate' | 'wood' | 'sage' | 'ocean';
export type GamePhase = 'opening' | 'middlegame' | 'endgame';
export type AnalysisSource = 'chesscom_game_only' | 'chesscom_annotated_pgn' | 'local_stockfish';

export type MoveClassification =
  | 'brilliant'
  | 'best'
  | 'excellent'
  | 'good'
  | 'ok'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface EngineScore {
  type: 'cp' | 'mate';
  /**
   * ALWAYS normalized to White's perspective:
   * - Positive cp/mate => White is better / mating.
   * - Negative cp/mate => Black is better / mating.
   */
  value: number;
}

export interface EnginePvLine {
  multipv: number;
  depth: number;
  score: EngineScore;
  pvUci: string[];
  pvSan: string[];
  nodes?: number;
  nps?: number;
}

export interface AnalyzedMove {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: EngineScore;
  evalAfter: EngineScore;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  cpLoss: number;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
  classification: MoveClassification;
  brilliantReason?: string;
  depth: number;
  pvLines: EnginePvLine[];
  phase: GamePhase;
  isUserMove: boolean;
  isCritical: boolean;
  clockSeconds?: number;
  comment?: string;
}

export type CriticalMomentKind =
  | 'brilliant'
  | 'missed_mate'
  | 'allowed_mate'
  | 'missed_win'
  | 'blunder'
  | 'thrown_advantage'
  | 'tactical_mistake'
  | 'strong_move'
  | 'defense_missed'
  | 'endgame_turning_point';

export interface CriticalMoment {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  isUserMove: boolean;
  kind: CriticalMomentKind;
  title: string;
  summary: string;
  san: string;
  bestMoveSan: string | null;
  evalBefore: EngineScore;
  evalAfter: EngineScore;
  winProbLoss: number;
  cpLoss: number;
}

export interface PlayerAnalysisSummary {
  movesCount: number;
  acpl: number;
  accuracyEstimate: number;
  brilliant: number;
  best: number;
  excellent: number;
  good: number;
  ok: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
}

export interface PhaseBucket {
  moves: number;
  acpl: number;
  brilliant: number;
  inaccuracies: number;
  mistakes: number;
  blunders: number;
}

export interface PhaseStats {
  opening: PhaseBucket;
  middlegame: PhaseBucket;
  endgame: PhaseBucket;
}

export interface StoredAnalysis {
  gameId: string;
  profile?: AnalysisProfile; // 'quick' (Erst-Analyse) | 'deep' (Vertiefende Analyse)
  pgnHash?: string;
  source: AnalysisSource;
  engineVersion: string;
  engineName: string;
  intensity: EngineIntensity;
  depth: number;
  moveTimeMs: number;
  multiPv: number;
  analyzedAt: number;
  moves: AnalyzedMove[];
  criticalMoments: CriticalMoment[];
  whiteSummary: PlayerAnalysisSummary;
  blackSummary: PlayerAnalysisSummary;
  userSummary: PlayerAnalysisSummary;
  opponentSummary: PlayerAnalysisSummary;
  phaseStatsUser: PhaseStats;
}

export interface CompactAnalysis {
  gameId: string;
  pgnHash: string;
  profile: 'compact';
  source: AnalysisSource;
  confidence: 'compact_estimate' | 'derived_from_detailed';
  engineVersion: string;
  depth: number;
  analyzedAt: number;
  totalUserMoves: number;
  sampledMoves: number;
  accuracyEstimate: number;
  acpl: number;
  goodOrBetterRate: number;
  okRate: number;
  inaccuracyRate: number;
  mistakeRate: number;
  blunderRate: number;
  /** Always false for compact-only evaluations; never claim "0 Brilliants" without full move scan! */
  brilliantChecked: boolean;
  brilliantCount?: number;
  result: GameResult;
  eco: string;
  openingName: string;
  moveCount: number;
}

export interface StorageBreakdown {
  dbPath: string;
  dbSizeBytes: number;
  schemaVersion: number;
  legacyMigratedFrom: string | null;
  detailedWindowLimit: number;
  totalGames: number;
  standardGames: number;
  variantGames: number;
  detailedGames: number;
  pinnedDetailedGames: number;
  compactGames: number;
  unanalyzedGames: number;
  trainerCardsCount: number;
}

export interface AppBuildInfo {
  appName: string;
  appVersion: string;
  buildDate: string;
  gitCommit: string;
  dbSchemaVersion: number;
  dbPath: string;
  stockfishVersion: string | null;
  platform: string;
  arch: string;
}

export interface EngineDiagnostics {
  // Engine identity (from real UCI handshake)
  installed: boolean;
  installedVersion: string | null;
  lastStartedVersion: string | null;
  engineAuthor: string | null;
  binaryPath: string | null;
  binarySizeBytes: number | null;
  buildVariant: string;
  architecture: string;
  // Configured vs. Actually applied vs. Measured
  configuredProfile: ResourceProfile;
  configuredCpuLimitPercent: number;
  configuredThreads: number;
  configuredHashMb: number;
  configuredMultiPv: number;
  appliedThreads: number;
  appliedHashMb: number;
  appliedMultiPv: number;
  appliedPriority: 'BELOW_NORMAL' | 'NORMAL' | 'unbekannt';
  cpuEnforcementMethod: string;
  cpuEnforcementHonestNote: string;
  isEngineProcessRunning: boolean;
  activePid: number | null;
  measuredEngineCpuPercent: number;
  measuredEngineSingleCorePercent: number;
  measuredSystemCpuPercent: number | null;
  lastSearchMs: number;
  lastDepth: number;
  lastThrottlePauseMs: number;
  // App & DB metadata
  appName: string;
  appVersion: string;
  buildDate: string;
  gitCommit: string;
  dbSchemaVersion: number;
  dbPath: string;
  dbSizeBytes: number;
  storage: StorageBreakdown;
  generatedAt: string;
}

export interface PgnAnnotationMeta {
  hasEvalTags: boolean;
  hasClockTags: boolean;
  hasComments: boolean;
  evalCount: number;
  clockCount: number;
  commentCount: number;
}

export interface StoredGame {
  id: string;
  source: 'chesscom' | 'pgn';
  dataSourceLabel: AnalysisSource;
  ownerUsername: string;
  url?: string;
  pgn: string;
  whiteName: string;
  blackName: string;
  whiteRating: number | null;
  blackRating: number | null;
  userColor: PlayerColor;
  opponentName: string;
  userRating: number | null;
  opponentRating: number | null;
  result: GameResult;
  pgnResult: '1-0' | '0-1' | '1/2-1/2' | '*';
  termination: string;
  timeClass: TimeClass;
  timeControl: string;
  rated: boolean;
  endTime: number;
  dateIso: string;
  rules: string;
  isStandardVariant: boolean;
  eco: string;
  openingName: string;
  openingSource: 'pgn' | 'eco-url' | 'local-db' | 'unknown';
  ecoUrl?: string;
  openingSeq?: string; // Precomputed first 6 SAN moves for fast opening details
  moveCount: number;
  plyCount: number;
  archiveKey: string;
  hasChessComAnnotations: boolean;
  pgnMeta?: PgnAnnotationMeta;
  analyzed: boolean;
  analysisTier?: AnalysisTier;
  pinnedDetailed?: boolean;
  pgnHash?: string;
  brilliantChecked?: boolean;
  hasQuickAnalysis?: boolean;
  hasDeepAnalysis?: boolean;
  hasCompactAnalysis?: boolean;
  analysisProfile?: AnalysisProfile;
  analysisSource?: AnalysisSource;
  analysisEngineVersion?: string;
  analysisDepth?: number;
  analysisIntensity?: EngineIntensity;
  accuracyEstimateUser?: number;
  acplUser?: number;
  brilliantCount?: number;
  bestCount?: number;
  goodCount?: number;
  okCount?: number;
  inaccuracyCount?: number;
  mistakeCount?: number;
  blunderCount?: number;
  createdAt: number;
}

export interface ChessComProfile {
  username: string;
  playerId?: number;
  url?: string;
  name?: string;
  avatar?: string;
  country?: string;
  title?: string;
  followers?: number;
  status?: string;
  joined?: number;
  lastOnline?: number;
  league?: string;
}

export interface RatingRecord {
  last?: number;
  lastDate?: number;
  best?: number;
  bestDate?: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface ChessComStats {
  rapid?: RatingRecord;
  blitz?: RatingRecord;
  bullet?: RatingRecord;
  daily?: RatingRecord;
  tacticsHighest?: number;
  fetchedAt: number;
}

export interface StoredProfileRecord {
  username: string;
  profile: ChessComProfile;
  stats: ChessComStats | null;
  archives: string[];
  lastSyncAt?: number;
  updatedAt: number;
}

export interface AppSettings {
  username: string;
  /** `'all'` = all available Chess.com games (default), `'limited'` = explicit cap in `backfillLimit`. */
  importMode?: 'all' | 'limited';
  backfillLimit: number; // 0 = unlimited when importMode === 'all'; explicit positive int when 'limited'
  autoMode: 'watch_new' | 'backfill_then_watch';
  autoCheckNewGames: boolean;
  autoCheckIntervalMinutes: number;
  minimizeToTray: boolean;
  launchAtStartup: boolean; // default false!
  desktopNotifications: boolean; // Optional native Windows toast notifications
  sidebarCollapsed: boolean; // Collapsible left sidebar preference
  enableDeepPass: boolean; // Optional deeper pass on top 10
  engineIntensity: EngineIntensity;
  resourceProfile: ResourceProfile;
  cpuLimitPercent: number; // Target % of TOTAL logical PC CPU capacity (default 10%)
  engineThreads: number; // Default 1!
  engineHashMb: number; // Default conservative (e.g. 128 MB)
  engineDepth: number; // Detailed target depth (top 10)
  quickDepth: number; // Fast pass depth
  engineMoveTimeMs: number;
  multiPv: number;
  boardTheme: BoardTheme;
  showCoordinates: boolean;
  showEvalBar: boolean;
  showBestMoveArrow: boolean;
  includeVariantsByDefault: boolean;
  favoriteOpenings?: string[];
  theme: 'system' | 'light' | 'dark';
}

export type NotificationKind =
  | 'brilliant'
  | 'import'
  | 'analysis_done'
  | 'analysis_error'
  | 'update'
  | 'info';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  gameId?: string;
  ply?: number;
  moveLabel?: string;
  opponentName?: string;
  dateIso?: string;
  read: boolean;
  createdAt: number;
}

export interface GameSearchHit {
  id: string;
  opponentName: string;
  dateIso: string;
  result: GameResult;
  userColor: PlayerColor;
  timeClass: TimeClass;
  eco: string;
  openingName: string;
  userRating: number | null;
  opponentRating: number | null;
  analyzed: boolean;
  brilliantCount?: number;
}

export interface ShareOptions {
  includeInfo: boolean;
  includeBoard: boolean;
  includeMoves: boolean;
  includeEvals: boolean;
  includeBrilliants: boolean;
  includeCritical: boolean;
  includeGraph: boolean;
  includeSummary: boolean;
}

export type ImportArchiveStatus = 'pending' | 'partial' | 'completed' | 'failed';

export interface ImportArchiveRecord {
  key: string;
  username: string;
  year: number;
  month: number;
  label: string;
  status: ImportArchiveStatus;
  httpStatus: number | null;
  gamesInArchive: number;
  processedCount: number;
  importedCount: number;
  skippedCount: number;
  errorCount: number;
  lastError: string | null;
  lastBlockIndex: number;
  totalBlocks: number;
  etag: string | null;
  lastModified: string | null;
  lastFetchedAt: number;
  updatedAt: number;
}

export interface ImportErrorRecord {
  id: string;
  gameId: string;
  archiveKey: string;
  dateIso: string | null;
  reason: string;
  rawPayload?: string;
  retries: number;
  createdAt: number;
  updatedAt: number;
}

export interface ImportCheckpointState {
  username: string;
  mode: 'all' | 'limited' | 'update' | 'resume' | 'range';
  limit: number;
  status: 'idle' | 'running' | 'paused' | 'cancelled' | 'complete' | 'incomplete' | 'error';
  activeArchive: string | null;
  blockIndex: number;
  totalBlocks: number;
  processedInArchive: number;
  lastGameId: string | null;
  archivesTotal: number;
  archivesCompleted: number;
  archivesFailed: number;
  totalImported: number;
  totalSkipped: number;
  totalErrors: number;
  message: string;
  updatedAt: number;
}

export interface ImportDiagnosticsSummary {
  checkpoint: ImportCheckpointState | null;
  archives: ImportArchiveRecord[];
  archivesTotal: number;
  archivesCompleted: number;
  archivesPartial: number;
  archivesFailed: number;
  archivesPending: number;
  errors: ImportErrorRecord[];
  totalStoredGames: number;
  lastFullSyncAt: number | null;
  lastIncrementalSyncAt: number | null;
  hasIncompleteImport: boolean;
  statusHeadline: string;
}

export type FeedbackCategory =
  | 'import'
  | 'crash'
  | 'performance'
  | 'stockfish'
  | 'training'
  | 'statistics'
  | 'ui'
  | 'suggestion'
  | 'other';

export type FeedbackStatus = 'open' | 'exported' | 'resolved';

export interface FeedbackReport {
  id: string;
  category: FeedbackCategory;
  description: string;
  appVersion: string;
  buildCommit: string;
  status: FeedbackStatus;
  exportedAt: number | null;
  resolutionNote: string | null;
  resolvedInVersion: string | null;
  redacted: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface DiagnosticBundle {
  reportId: string;
  generatedAt: string;
  category?: FeedbackCategory;
  userDescription?: string;
  redacted: boolean;
  usernameLabel: string;
  appVersion: string;
  buildDate: string;
  gitCommit: string;
  os: { platform: string; release: string; arch: string; cpuCores: number; totalRamMb: number; freeRamMb: number };
  processMemoryMb: { rss: number; heapUsed: number };
  database: {
    schemaVersion: number;
    dbSizeBytes: number;
    totalGames: number;
    standardGames: number;
    variantGames: number;
    detailedAnalyses: number;
    trainerCards: number;
  };
  importSummary: {
    status: string;
    archivesTotal: number;
    archivesCompleted: number;
    archivesPartial: number;
    archivesFailed: number;
    failedArchives: Array<{ label: string; httpStatus: number | null; error: string | null }>;
    lastCheckpoint: ImportCheckpointState | null;
    errorCount: number;
    lastFullSyncAt: number | null;
    lastIncrementalSyncAt: number | null;
  };
  engine: {
    installed: boolean;
    version: string | null;
    resourceProfile: ResourceProfile;
    configuredCpuLimitPercent: number;
    appliedThreads: number;
    appliedHashMb: number;
    appliedMultiPv: number;
    appliedPriority: string;
    measuredEngineCpuPercent: number;
    measuredSystemCpuPercent: number | null;
  };
  queue: {
    running: boolean;
    paused: boolean;
    autoRestartBlocked: boolean;
    pendingCount: number;
    detailedDoneCount: number;
    errorCount: number;
    recentErrors: Array<{ gameId: string; message: string; at: number }>;
  };
  lastError: { message: string; stack?: string; ts: string } | null;
  recentLogs: Array<{ ts: string; level: string; scope: string; message: string; detail?: string }>;
  privacyNote: string;
}

export interface TrainerExpectedMove {
  uci: string;
  san: string;
  count: number;
  winRate: number;
  isEngineBest?: boolean;
  evalAfter?: EngineScore;
}

export type TrainerCardKind = 'opening' | 'mistake_tactic' | 'endgame' | 'defense';

export interface TrainerCard {
  id: string;
  ownerUsername: string;
  kind: TrainerCardKind;
  fen: string;
  userColor: PlayerColor;
  eco: string;
  openingName: string;
  ply: number;
  moveNumber: number;
  moveHistorySan: string[];
  expectedMoves: TrainerExpectedMove[];
  bestEngineMoveUci?: string;
  bestEngineMoveSan?: string;
  playedBadMoveSan?: string;
  evalBefore?: EngineScore;
  evalAfterBad?: EngineScore;
  cpLoss?: number;
  explanation?: string;
  mistakeCount: number;
  sourceGameIds: string[];
  attempts: number;
  successes: number;
  streak: number;
  ease: number;
  nextDueAt: number;
  lastResult?: 'correct' | 'suboptimal' | 'wrong';
  updatedAt: number;
}

export interface TrainerStatsSummary {
  total: number;
  due: number;
  mistakes: number;
  openings: number;
  endgames: number;
  totalAttempts: number;
  totalSuccesses: number;
  hitRate: number;
}

export interface TrainerPageResult {
  cards: TrainerCard[];
  totalMatching: number;
  offset: number;
  limit: number;
  stats: TrainerStatsSummary;
}

export interface TrainingDiagnostics {
  importedGames: number;
  eligibleGames: number;
  analyzedGames: number;
  processedGames: number;
  openingCards: number;
  mistakeCards: number;
  endgameCards: number;
  totalCards: number;
  computedAt?: number;
  excludedReasons: Array<{ reason: string; count: number; sampleGameIds: string[] }>;
}

export interface QueueEntry {
  gameId: string;
  profile: AnalysisProfile;
  phase: 1 | 2 | 3 | 4; // 1 = newest game, 2 = next 4 newest (top 5), 3 = remaining top 50 detailed, 4 = older compact
  priority: number;
  status: 'pending' | 'running' | 'paused' | 'done' | 'error' | 'cancelled';
  currentPly: number;
  totalPlies: number;
  currentDepth: number;
  targetDepth: number;
  engineVersion?: string;
  intensity: EngineIntensity;
  error?: string;
  addedAt: number;
  updatedAt: number;
  opponentName?: string;
  dateIso?: string;
  userColor?: PlayerColor;
  timeClass?: TimeClass;
  moveCount?: number;
  rules?: string;
}

export interface SystemResources {
  cpuCores: number;
  totalRamMb: number;
  freeRamMb: number;
  cpuModel: string;
  platform: string;
  arch: string;
  appCpuPercent?: number;
}

export interface StockfishStatus {
  installed: boolean;
  installing: boolean;
  installProgress: number;
  installMessage: string;
  binaryPath: string | null;
  version: string | null;
  source: 'native' | 'none';
  licensePath: string | null;
  error?: string;
}

export interface BackgroundQueueStatus {
  running: boolean;
  paused: boolean;
  autoRestartBlocked?: boolean;
  mode: 'watch_new' | 'backfill_then_watch' | 'idle';
  activePhase: 0 | 1 | 2 | 3 | 4;
  activeProfile: AnalysisProfile | null;
  importedCount: number;
  analyzedCount: number;
  detailedDoneCount: number;
  compactDoneCount: number;
  quickDoneCount: number;
  deepDoneCount: number;
  pendingCount: number;
  pendingQuickCount: number;
  pendingDeepCount: number;
  pendingCompactCount: number;
  errorCount: number;
  currentGameId: string | null;
  currentOpponent: string | null;
  currentPly: number;
  totalPlies: number;
  positionsEvaluated: number;
  currentDepth: number;
  targetDepth: number;
  currentNps: number;
  lastChessComSyncAt: number | null;
  syncStatusMessage: string;
  resourceProfile: ResourceProfile;
  cpuLimitPercent: number;
  activeThreads: number;
  activeHashMb: number;
  activeIntensity: EngineIntensity;
  engineVersion: string | null;
  /** Actual measured Stockfish process CPU % relative to TOTAL logical CPU capacity (0..100). */
  engineCpuPercent: number;
  /** Stockfish share relative to a single logical core (0..N*100). */
  engineSingleCorePercent: number;
  /** Overall OS CPU load from all processes (0..100). */
  systemCpuPercent: number | null;
  /** Current duty-cycle throttle pause (ms) between positions. */
  throttlePauseMs: number;
  /** Backwards-compat alias (= engineCpuPercent when running, 0 when idle). */
  cpuPercent: number | null;
  freeRamMb: number;
  totalRamMb: number;
  recentErrors: Array<{ gameId: string; message: string; at: number }>;
}

export interface ImportProgress {
  running: boolean;
  phase: 'idle' | 'archives' | 'fetching' | 'parsing' | 'saving' | 'done' | 'incomplete' | 'cancelled' | 'error';
  archivesTotal: number;
  archivesDone: number;
  archivesFailed?: number;
  currentArchive: string;
  currentBlock?: number;
  totalBlocks?: number;
  lastSyncAt?: number;
  gamesFound: number;
  gamesImported: number;
  gamesSkipped: number;
  gamesErrors?: number;
  gamesRemaining: number;
  message: string;
  error?: string;
}

export interface OpeningDetailSummary {
  eco: string;
  openingName: string;
  gamesCount: number;
  wins: number;
  draws: number;
  losses: number;
  scoreRate: number;
  avgUserRating: number | null;
  analyzedGames: number;
  openingMistakes: number;
  openingBlunders: number;
  topSequences: Array<{ sequence: string; count: number }>;
  goodGames: Array<{ id: string; opponentName: string; dateIso: string; result: GameResult }>;
  recentGames: Array<{ id: string; opponentName: string; dateIso: string; result: GameResult }>;
}
