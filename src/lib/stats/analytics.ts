import type {
  GameResult,
  PlayerColor,
  StoredAnalysis,
  StoredGame,
  TimeClass,
} from '@/types/chess';

export interface OverallStats {
  total: number;
  standardCount: number;
  variantCount: number;
  unanalyzedStandardCount: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  avgMoves: number;
  white: { total: number; wins: number; losses: number; draws: number; winRate: number };
  black: { total: number; wins: number; losses: number; draws: number; winRate: number };
  byTimeClass: Record<TimeClass, { total: number; wins: number; losses: number; draws: number; winRate: number }>;
  monthlyResults: Array<{ month: string; wins: number; losses: number; draws: number; total: number; winRate: number }>;
}

export interface RatingPoint {
  date: string;
  dateOnly?: string;
  timeOnly?: string;
  timestamp: number;
  timestampMs?: number;
  rating: number;
  previousRating?: number | null;
  ratingDelta?: number | null;
  timeClass: TimeClass;
  result: GameResult;
  opponent: string;
  gameId: string;
}

export interface QualityStats {
  analyzedGames: number;
  totalMovesAnalyzed: number;
  avgAcpl: number;
  avgAccuracyEstimate: number;
  brilliant: number;
  best: number;
  excellent: number;
  good: number;
  ok: number;
  inaccuracies: number;
  mistakes: number;
  blunders: number;
  opening: { moves: number; avgAcpl: number; errors: number; blunders: number };
  middlegame: { moves: number; avgAcpl: number; errors: number; blunders: number };
  endgame: { moves: number; avgAcpl: number; errors: number; blunders: number };
  trend: Array<{
    date: string;
    gameId: string;
    opponent: string;
    acpl: number;
    accuracyEstimate: number;
    brilliant: number;
    blunders: number;
    mistakes: number;
  }>;
}

export interface OpeningStatRow {
  key: string;
  eco: string;
  openingName: string;
  color: PlayerColor | 'both';
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  drawRate: number;
  lossRate: number;
  scoreRate: number;
  avgUserRating: number | null;
  smallSample: boolean;
  analyzedGames: number;
  avgAcpl: number | null;
  totalMistakesAndBlunders: number;
  commonMistakeCount: number;
  recentWinRate: number | null;
  trendDelta: number | null;
  sampleGameIds: string[];
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function computeOverallStats(games: StoredGame[], includeVariants = false): OverallStats {
  const variantCount = games.filter((g) => !g.isStandardVariant).length;
  const standardGames = games.filter((g) => g.isStandardVariant);
  const standardCount = standardGames.length;
  const unanalyzedStandardCount = standardGames.filter((g) => !g.analyzed).length;
  const scoped = includeVariants ? games : standardGames;

  let wins = 0;
  let losses = 0;
  let draws = 0;
  let moveSum = 0;

  const white = { total: 0, wins: 0, losses: 0, draws: 0, winRate: 0 };
  const black = { total: 0, wins: 0, losses: 0, draws: 0, winRate: 0 };

  const byTimeClass: OverallStats['byTimeClass'] = {
    bullet: { total: 0, wins: 0, losses: 0, draws: 0, winRate: 0 },
    blitz: { total: 0, wins: 0, losses: 0, draws: 0, winRate: 0 },
    rapid: { total: 0, wins: 0, losses: 0, draws: 0, winRate: 0 },
    daily: { total: 0, wins: 0, losses: 0, draws: 0, winRate: 0 },
    other: { total: 0, wins: 0, losses: 0, draws: 0, winRate: 0 },
  };

  const monthMap = new Map<string, { wins: number; losses: number; draws: number; total: number }>();

  for (const g of scoped) {
    moveSum += g.moveCount;
    if (g.result === 'win') wins++;
    else if (g.result === 'loss') losses++;
    else draws++;

    const side = g.userColor === 'white' ? white : black;
    side.total++;
    if (g.result === 'win') side.wins++;
    else if (g.result === 'loss') side.losses++;
    else side.draws++;

    const tc = byTimeClass[g.timeClass] ?? byTimeClass.other;
    tc.total++;
    if (g.result === 'win') tc.wins++;
    else if (g.result === 'loss') tc.losses++;
    else tc.draws++;

    const mKey = g.archiveKey || g.dateIso.slice(0, 7);
    const mEntry = monthMap.get(mKey) ?? { wins: 0, losses: 0, draws: 0, total: 0 };
    mEntry.total++;
    if (g.result === 'win') mEntry.wins++;
    else if (g.result === 'loss') mEntry.losses++;
    else mEntry.draws++;
    monthMap.set(mKey, mEntry);
  }

  white.winRate = pct(white.wins, white.total);
  black.winRate = pct(black.wins, black.total);
  for (const key of Object.keys(byTimeClass) as TimeClass[]) {
    byTimeClass[key].winRate = pct(byTimeClass[key].wins, byTimeClass[key].total);
  }

  const monthlyResults = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      ...v,
      winRate: pct(v.wins, v.total),
    }));

  return {
    total: scoped.length,
    standardCount,
    variantCount,
    unanalyzedStandardCount,
    wins,
    losses,
    draws,
    winRate: pct(wins, scoped.length),
    avgMoves: scoped.length > 0 ? Math.round((moveSum / scoped.length) * 10) / 10 : 0,
    white,
    black,
    byTimeClass,
    monthlyResults,
  };
}

export function buildRatingHistory(
  games: StoredGame[],
  timeClass?: TimeClass
): RatingPoint[] {
  const filtered = games
    .filter((g) => g.isStandardVariant && typeof g.userRating === 'number' && g.userRating > 0)
    .filter((g) => !timeClass || g.timeClass === timeClass)
    .sort((a, b) => a.endTime - b.endTime);

  return filtered.map((g) => ({
    date: g.dateIso.slice(0, 10),
    timestamp: g.endTime,
    rating: g.userRating as number,
    timeClass: g.timeClass,
    result: g.result,
    opponent: g.opponentName,
    gameId: g.id,
  }));
}

export function computeQualityStats(
  games: StoredGame[],
  analyses: StoredAnalysis[]
): QualityStats {
  const gameMap = new Map(games.map((g) => [g.id, g]));
  const scoped = analyses
    .filter((a) => gameMap.has(a.gameId))
    .sort((a, b) => (gameMap.get(a.gameId)?.endTime ?? 0) - (gameMap.get(b.gameId)?.endTime ?? 0));

  let totalMovesAnalyzed = 0;
  let acplWeighted = 0;
  let accWeighted = 0;
  let brilliant = 0;
  let best = 0;
  let excellent = 0;
  let good = 0;
  let ok = 0;
  let inaccuracies = 0;
  let mistakes = 0;
  let blunders = 0;

  const phaseAcc = {
    opening: { moves: 0, cpSum: 0, errors: 0, blunders: 0 },
    middlegame: { moves: 0, cpSum: 0, errors: 0, blunders: 0 },
    endgame: { moves: 0, cpSum: 0, errors: 0, blunders: 0 },
  };

  const trend: QualityStats['trend'] = [];

  for (const a of scoped) {
    const g = gameMap.get(a.gameId)!;
    const u = a.userSummary;
    if (u.movesCount > 0) {
      totalMovesAnalyzed += u.movesCount;
      acplWeighted += u.acpl * u.movesCount;
      accWeighted += u.accuracyEstimate * u.movesCount;
    }
    brilliant += u.brilliant ?? 0;
    best += u.best;
    excellent += u.excellent;
    good += u.good;
    ok += u.ok ?? 0;
    inaccuracies += u.inaccuracy;
    mistakes += u.mistake;
    blunders += u.blunder;

    for (const phase of ['opening', 'middlegame', 'endgame'] as const) {
      const b = a.phaseStatsUser[phase];
      phaseAcc[phase].moves += b.moves;
      phaseAcc[phase].cpSum += b.acpl * b.moves;
      phaseAcc[phase].errors += b.inaccuracies + b.mistakes + b.blunders;
      phaseAcc[phase].blunders += b.blunders;
    }

    trend.push({
      date: g.dateIso.slice(0, 10),
      gameId: g.id,
      opponent: g.opponentName,
      acpl: u.acpl,
      accuracyEstimate: u.accuracyEstimate,
      brilliant: u.brilliant ?? 0,
      blunders: u.blunder,
      mistakes: u.mistake,
    });
  }

  return {
    analyzedGames: scoped.length,
    totalMovesAnalyzed,
    avgAcpl: totalMovesAnalyzed > 0 ? Math.round(acplWeighted / totalMovesAnalyzed) : 0,
    avgAccuracyEstimate:
      totalMovesAnalyzed > 0 ? Math.round((accWeighted / totalMovesAnalyzed) * 10) / 10 : 0,
    brilliant,
    best,
    excellent,
    good,
    ok,
    inaccuracies,
    mistakes,
    blunders,
    opening: {
      moves: phaseAcc.opening.moves,
      avgAcpl: phaseAcc.opening.moves > 0 ? Math.round(phaseAcc.opening.cpSum / phaseAcc.opening.moves) : 0,
      errors: phaseAcc.opening.errors,
      blunders: phaseAcc.opening.blunders,
    },
    middlegame: {
      moves: phaseAcc.middlegame.moves,
      avgAcpl:
        phaseAcc.middlegame.moves > 0
          ? Math.round(phaseAcc.middlegame.cpSum / phaseAcc.middlegame.moves)
          : 0,
      errors: phaseAcc.middlegame.errors,
      blunders: phaseAcc.middlegame.blunders,
    },
    endgame: {
      moves: phaseAcc.endgame.moves,
      avgAcpl: phaseAcc.endgame.moves > 0 ? Math.round(phaseAcc.endgame.cpSum / phaseAcc.endgame.moves) : 0,
      errors: phaseAcc.endgame.errors,
      blunders: phaseAcc.endgame.blunders,
    },
    trend,
  };
}

export function computeOpeningStats(
  games: StoredGame[],
  analysesByGameId: Map<string, StoredAnalysis>,
  colorFilter: PlayerColor | 'both' = 'both',
  smallSampleThreshold = 5
): OpeningStatRow[] {
  const scoped = games
    .filter((g) => g.isStandardVariant)
    .filter((g) => colorFilter === 'both' || g.userColor === colorFilter);

  const map = new Map<string, StoredGame[]>();
  for (const g of scoped) {
    const label = g.openingName || 'Unbekannte Eröffnung';
    const key = `${g.eco}|${label}`;
    const bucket = map.get(key) ?? [];
    bucket.push(g);
    map.set(key, bucket);
  }

  const rows: OpeningStatRow[] = [];
  for (const [key, list] of map.entries()) {
    list.sort((a, b) => a.endTime - b.endTime);
    const [eco, openingName] = key.split('|');
    const wins = list.filter((g) => g.result === 'win').length;
    const losses = list.filter((g) => g.result === 'loss').length;
    const draws = list.filter((g) => g.result === 'draw').length;
    const gamesCount = list.length;

    const ratedList = list.filter((g) => typeof g.userRating === 'number' && g.userRating > 0);
    const avgUserRating =
      ratedList.length > 0
        ? Math.round(ratedList.reduce((acc, g) => acc + (g.userRating as number), 0) / ratedList.length)
        : null;

    let analyzedGames = 0;
    let acplSum = 0;
    let totalMistakesAndBlunders = 0;
    let commonMistakeCount = 0;

    for (const g of list) {
      const analysis = analysesByGameId.get(g.id);
      if (!analysis) continue;
      analyzedGames++;
      acplSum += analysis.userSummary.acpl;
      totalMistakesAndBlunders += analysis.userSummary.mistake + analysis.userSummary.blunder;
      const openingBucket = analysis.phaseStatsUser.opening;
      commonMistakeCount += openingBucket.inaccuracies + openingBucket.mistakes + openingBucket.blunders;
    }

    let recentWinRate: number | null = null;
    let trendDelta: number | null = null;
    if (gamesCount >= 6) {
      const half = Math.floor(gamesCount / 2);
      const older = list.slice(0, half);
      const newer = list.slice(gamesCount - half);
      const olderScore = older.reduce((acc, g) => acc + (g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0), 0) / older.length;
      const newerScore = newer.reduce((acc, g) => acc + (g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0), 0) / newer.length;
      recentWinRate = Math.round(newerScore * 1000) / 10;
      trendDelta = Math.round((newerScore - olderScore) * 1000) / 10;
    }

    rows.push({
      key,
      eco,
      openingName,
      color: colorFilter,
      games: gamesCount,
      wins,
      losses,
      draws,
      winRate: pct(wins, gamesCount),
      drawRate: pct(draws, gamesCount),
      lossRate: pct(losses, gamesCount),
      scoreRate: pct(wins + draws * 0.5, gamesCount),
      avgUserRating,
      smallSample: gamesCount < smallSampleThreshold,
      analyzedGames,
      avgAcpl: analyzedGames > 0 ? Math.round(acplSum / analyzedGames) : null,
      totalMistakesAndBlunders,
      commonMistakeCount,
      recentWinRate,
      trendDelta,
      sampleGameIds: list.slice(-6).map((g) => g.id).reverse(),
    });
  }

  rows.sort((a, b) => b.games - a.games || b.scoreRate - a.scoreRate);
  return rows;
}

export type TimeframeKey = '24h' | '48h' | '7d' | '1m' | '6m' | '1y' | 'all';

export const TIMEFRAME_OPTIONS: Array<{ key: TimeframeKey; label: string; short: string }> = [
  { key: '24h', label: 'Letzte 24 Stunden', short: 'Letzte 24 Std.' },
  { key: '48h', label: 'Letzte 48 Stunden', short: '48h' },
  { key: '7d', label: 'Letzte 7 Tage', short: '7T' },
  { key: '1m', label: 'Letzter Monat', short: '1M' },
  { key: '6m', label: 'Letzte 6 Monate', short: '6M' },
  { key: '1y', label: 'Letztes Jahr', short: '1J' },
  { key: 'all', label: 'Alle Partien', short: 'Alle' },
];

/**
 * Returns local-timezone epoch start (ms) for the requested rolling timeframe.
 * `24h` is strictly rolling (`nowMs - 24h`), never clipped to calendar midnight.
 */
export function getTimeframeStartMs(timeframe: TimeframeKey, nowMs = Date.now()): number {
  switch (timeframe) {
    case '24h':
      return nowMs - 24 * 60 * 60 * 1000;
    case '48h':
      return nowMs - 48 * 60 * 60 * 1000;
    case '7d':
      return nowMs - 7 * 24 * 60 * 60 * 1000;
    case '1m': {
      const d = new Date(nowMs);
      d.setMonth(d.getMonth() - 1);
      return d.getTime();
    }
    case '6m': {
      const d = new Date(nowMs);
      d.setMonth(d.getMonth() - 6);
      return d.getTime();
    }
    case '1y': {
      const d = new Date(nowMs);
      d.setFullYear(d.getFullYear() - 1);
      return d.getTime();
    }
    case 'all':
    default:
      return 0;
  }
}

export interface TimeframeRatingStats {
  timeframe: TimeframeKey;
  timeClass: TimeClass;
  totalGames: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  white: { total: number; wins: number; draws: number; losses: number; winRate: number };
  black: { total: number; wins: number; draws: number; losses: number; winRate: number };
  startRating: number | null;
  endRating: number | null;
  eloDelta: number | null;
  bestRating: number | null;
  analyzedGames: number;
  totalEvaluatedMoves: number;
  avgAccuracyEstimate: number | null;
  avgAcpl: number | null;
  hasMultipleGamesSameDay: boolean;
  ratingHistory: Array<RatingPoint & { label: string; timestampMs: number; dateOnly: string; timeOnly: string; previousRating: number | null; ratingDelta: number | null }>;
}

export function formatRatingAxisTick(
  timestampMs: number,
  timeframe: TimeframeKey,
  showTimes: boolean
): string {
  const d = new Date(timestampMs);
  if (timeframe === '24h' || timeframe === '48h') {
    const day = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
    const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    return `${day} ${time}`;
  }
  if (showTimes && timeframe === '7d') {
    const day = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
    const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    return `${day} ${time}`;
  }
  return d.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    ...(timeframe === 'all' || timeframe === '1y' ? { year: '2-digit' } : {}),
  });
}

export function computeTimeframeStats(
  games: StoredGame[],
  analysesByGameId: Map<string, StoredAnalysis>,
  timeClass: 'rapid' | 'blitz' | 'bullet',
  timeframe: TimeframeKey,
  nowMs = Date.now()
): TimeframeRatingStats {
  const startMs = getTimeframeStartMs(timeframe, nowMs);
  const allForClass = games
    .filter((g) => g.isStandardVariant && g.timeClass === timeClass)
    .sort((a, b) => a.endTime - b.endTime);

  // Build map of previous recorded rating for accurate per-game delta even at the start of a filtered window
  const prevRatingByGameId = new Map<string, number | null>();
  let lastSeenRating: number | null = null;
  for (const g of allForClass) {
    prevRatingByGameId.set(g.id, lastSeenRating);
    if (typeof g.userRating === 'number' && g.userRating > 0) {
      lastSeenRating = g.userRating;
    }
  }

  const scoped = allForClass.filter(
    (g) => g.endTime * 1000 >= startMs && g.endTime * 1000 <= nowMs + 60_000
  );

  const white = { total: 0, wins: 0, draws: 0, losses: 0, winRate: 0 };
  const black = { total: 0, wins: 0, draws: 0, losses: 0, winRate: 0 };
  let wins = 0;
  let draws = 0;
  let losses = 0;

  let analyzedGames = 0;
  let totalEvaluatedMoves = 0;
  let accSum = 0;
  let acplWeightedSum = 0;
  let acplGamesOnlySum = 0;
  let acplGamesOnlyCount = 0;
  let bestRating: number | null = null;

  const dayCounts = new Map<string, number>();
  const rawPoints: Array<{
    game: StoredGame;
    d: Date;
    dateOnly: string;
    timeOnly: string;
    timestampMs: number;
  }> = [];

  for (const g of scoped) {
    if (g.result === 'win') wins++;
    else if (g.result === 'draw') draws++;
    else losses++;

    const side = g.userColor === 'white' ? white : black;
    side.total++;
    if (g.result === 'win') side.wins++;
    else if (g.result === 'draw') side.draws++;
    else side.losses++;

    if (typeof g.userRating === 'number' && g.userRating > 0) {
      if (bestRating === null || g.userRating > bestRating) bestRating = g.userRating;
      const timestampMs = g.endTime * 1000;
      const d = new Date(timestampMs);
      const dateOnly = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const timeOnly = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      dayCounts.set(dateOnly, (dayCounts.get(dateOnly) ?? 0) + 1);
      rawPoints.push({ game: g, d, dateOnly, timeOnly, timestampMs });
    }

    // Strictly count accuracy & ACPL ONLY for actually analyzed games (never fabricate or mix with winRate!)
    const an = analysesByGameId.get(g.id);
    if (an && an.userSummary.movesCount > 0) {
      analyzedGames++;
      totalEvaluatedMoves += an.userSummary.movesCount;
      accSum += an.userSummary.accuracyEstimate;
      acplWeightedSum += an.userSummary.acpl * an.userSummary.movesCount;
    } else if (typeof g.accuracyEstimateUser === 'number' && g.analyzed && typeof g.acplUser === 'number') {
      analyzedGames++;
      accSum += g.accuracyEstimateUser;
      acplGamesOnlySum += g.acplUser;
      acplGamesOnlyCount++;
    }
  }

  const hasMultipleGamesSameDay = Array.from(dayCounts.values()).some((c) => c > 1);
  const ratingHistory = rawPoints.map(({ game: g, dateOnly, timeOnly, timestampMs }) => {
    const prevR = prevRatingByGameId.get(g.id) ?? null;
    const rating = g.userRating as number;
    const ratingDelta = prevR !== null ? rating - prevR : null;
    const shortDate = dateOnly.slice(0, 6);
    const label = hasMultipleGamesSameDay || timeframe === '24h' || timeframe === '48h'
      ? `${shortDate} ${timeOnly}`
      : formatRatingAxisTick(timestampMs, timeframe, false);

    return {
      date: `${dateOnly} – ${timeOnly} Uhr`,
      dateOnly,
      timeOnly,
      label,
      timestamp: g.endTime,
      timestampMs,
      rating,
      previousRating: prevR,
      ratingDelta,
      timeClass: g.timeClass,
      result: g.result,
      opponent: g.opponentName,
      gameId: g.id,
    };
  });

  white.winRate = pct(white.wins, white.total);
  black.winRate = pct(black.wins, black.total);

  const startRating = ratingHistory.length > 0 ? ratingHistory[0].rating : null;
  const endRating = ratingHistory.length > 0 ? ratingHistory[ratingHistory.length - 1].rating : null;
  const eloDelta =
    startRating !== null && endRating !== null && ratingHistory.length >= 2
      ? endRating - startRating
      : null;

  const avgAcpl =
    totalEvaluatedMoves > 0
      ? Math.round(acplWeightedSum / totalEvaluatedMoves)
      : acplGamesOnlyCount > 0
      ? Math.round(acplGamesOnlySum / acplGamesOnlyCount)
      : null;

  return {
    timeframe,
    timeClass,
    totalGames: scoped.length,
    wins,
    draws,
    losses,
    winRate: pct(wins, scoped.length),
    white,
    black,
    startRating,
    endRating,
    eloDelta,
    bestRating,
    analyzedGames,
    totalEvaluatedMoves,
    avgAccuracyEstimate: analyzedGames > 0 ? Math.round((accSum / analyzedGames) * 10) / 10 : null,
    avgAcpl,
    hasMultipleGamesSameDay,
    ratingHistory,
  };
}
