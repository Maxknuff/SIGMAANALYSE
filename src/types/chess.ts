export type GameResult = 'win' | 'loss' | 'draw';
export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily' | 'other';
export type PlayerColor = 'white' | 'black';
export type EngineTier = 'fast' | 'strong';
export type BoardTheme = 'slate' | 'wood' | 'sage' | 'ocean';
export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export type MoveClassification =
  | 'best'
  | 'excellent'
  | 'good'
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
  /** Non-negative centipawn loss from the moving player's perspective (clamped for display). */
  cpLoss: number;
  /** Win probability [0..100] from the moving player's perspective before the move. */
  winProbBefore: number;
  /** Win probability [0..100] from the moving player's perspective after the move. */
  winProbAfter: number;
  /** Non-negative win probability loss [0..100]. */
  winProbLoss: number;
  classification: MoveClassification;
  depth: number;
  pvLines: EnginePvLine[];
  phase: GamePhase;
  isUserMove: boolean;
  isCritical: boolean;
}

export type CriticalMomentKind =
  | 'missed_mate'
  | 'allowed_mate'
  | 'missed_win'
  | 'blunder'
  | 'thrown_advantage'
  | 'tactical_mistake'
  | 'strong_move'
  | 'turning_point';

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
  best: number;
  excellent: number;
  good: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
}

export interface PhaseBucket {
  moves: number;
  acpl: number;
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
  engineTier: EngineTier;
  engineName: string;
  depth: number;
  multiPv: number;
  analyzedAt: number;
  moves: AnalyzedMove[];
  criticalMoments: CriticalMoment[];
  whiteSummary: PlayerAnalysisSummary;
  blackSummary: PlayerAnalysisSummary;
  userSummary: PlayerAnalysisSummary;
  phaseStatsUser: PhaseStats;
}

export interface StoredGame {
  id: string;
  source: 'chesscom' | 'pgn';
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
  analyzed: boolean;
  analysisDepth?: number;
  analysisTier?: EngineTier;
  accuracyEstimateUser?: number;
  acplUser?: number;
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
  updatedAt: number;
}

export interface ArchiveCacheEntry {
  key: string; // `${username}:${YYYY}/${MM}`
  username: string;
  year: number;
  month: number;
  etag?: string;
  lastFetchedAt: number;
  gameCount: number;
}

export interface AppSettings {
  username: string;
  defaultEngineTier: EngineTier;
  fastDepth: number;
  strongDepth: number;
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

export interface TrainerCard {
  id: string;
  ownerUsername: string;
  fen: string;
  userColor: PlayerColor;
  eco: string;
  openingName: string;
  ply: number;
  moveHistorySan: string[];
  expectedMoves: TrainerExpectedMove[];
  bestEngineMoveUci?: string;
  bestEngineMoveSan?: string;
  evalBefore?: EngineScore;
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

export interface AnalysisQueueItem {
  gameId: string;
  opponentName: string;
  dateIso: string;
  status: 'queued' | 'running' | 'paused' | 'done' | 'cancelled' | 'error';
  currentPly: number;
  totalPlies: number;
  currentDepth: number;
  targetDepth: number;
  engineTier: EngineTier;
  error?: string;
}

export interface EngineDownloadProgress {
  tier: EngineTier;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  cached: boolean;
  stage: 'idle' | 'downloading' | 'initializing' | 'ready' | 'error';
}
