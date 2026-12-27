export type GameResult = 'win' | 'loss' | 'draw';
export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily' | 'other';
export type PlayerColor = 'white' | 'black';
export type EngineIntensity = 'fast' | 'standard' | 'deep';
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
  moveCount: number;
  plyCount: number;
  archiveKey: string;
  hasChessComAnnotations: boolean;
  pgnMeta?: PgnAnnotationMeta;
  analyzed: boolean;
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
  backfillLimit: number; // default 500
  autoMode: 'watch_new' | 'backfill_then_watch';
  autoCheckNewGames: boolean;
  autoCheckIntervalMinutes: number;
  minimizeToTray: boolean;
  launchAtStartup: boolean; // default false!
  engineIntensity: EngineIntensity;
  resourceProfile: ResourceProfile;
  engineThreads: number;
  engineHashMb: number;
  engineDepth: number;
  engineMoveTimeMs: number;
  multiPv: number;
  boardTheme: BoardTheme;
  showCoordinates: boolean;
  showEvalBar: boolean;
  showBestMoveArrow: boolean;
  includeVariantsByDefault: boolean;
  theme: 'system' | 'light' | 'dark';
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

export interface TrainingDiagnostics {
  importedGames: number;
  eligibleGames: number;
  analyzedGames: number;
  processedGames: number;
  openingCards: number;
  mistakeCards: number;
  endgameCards: number;
  totalCards: number;
  excludedReasons: Array<{ reason: string; count: number; sampleGameIds: string[] }>;
}

export interface QueueEntry {
  gameId: string;
  priority: number; // higher = sooner (e.g. 1000 for newly arrived / user prioritized)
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
  // joined display fields
  opponentName?: string;
  dateIso?: string;
  userColor?: PlayerColor;
  timeClass?: TimeClass;
  moveCount?: number;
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
  mode: 'watch_new' | 'backfill_then_watch' | 'idle';
  importedCount: number;
  analyzedCount: number;
  pendingCount: number;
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
  activeThreads: number;
  activeHashMb: number;
  activeIntensity: EngineIntensity;
  engineVersion: string | null;
  cpuPercent: number | null;
  freeRamMb: number;
  totalRamMb: number;
  recentErrors: Array<{ gameId: string; message: string; at: number }>;
}

export interface ImportProgress {
  running: boolean;
  phase: 'idle' | 'archives' | 'fetching' | 'parsing' | 'saving' | 'done' | 'cancelled' | 'error';
  archivesTotal: number;
  archivesDone: number;
  currentArchive: string;
  gamesFound: number;
  gamesImported: number;
  gamesSkipped: number;
  gamesRemaining: number;
  message: string;
  error?: string;
}
