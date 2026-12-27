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
  timestamp: number;
  rating: number;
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
