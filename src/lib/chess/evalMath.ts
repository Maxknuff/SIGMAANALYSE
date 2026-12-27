import { Chess } from 'chess.js';
import type {
  AnalyzedMove,
  CriticalMoment,
  EngineScore,
  GamePhase,
  MoveClassification,
  PhaseBucket,
  PhaseStats,
  PlayerAnalysisSummary,
  PlayerColor,
} from '@/types/chess';

const MATE_CP_BASE = 10000;
const CP_LOSS_CAP = 1200;

/**
 * Normalize a Stockfish UCI score (which is always from the side-to-move's perspective)
 * into White's perspective so every stored and displayed score uses one consistent sign convention.
 */
export function normalizeScoreToWhite(score: EngineScore, sideToMove: 'w' | 'b'): EngineScore {
  const sign = sideToMove === 'w' ? 1 : -1;
  // Normalize -0 to 0
  const raw = score.value * sign;
  return {
    type: score.type,
    value: raw === 0 ? 0 : raw,
  };
}

/**
 * Convert a White-perspective EngineScore into a numeric centipawn equivalent for comparisons.
 * Shorter mates strictly outrank longer mates.
 */
export function scoreToEffectiveCp(score: EngineScore): number {
  if (score.type === 'cp') return score.value;
  const dist = Math.min(99, Math.abs(score.value));
  if (score.value > 0) return MATE_CP_BASE - dist * 10;
  if (score.value < 0) return -(MATE_CP_BASE - dist * 10);
  // Mate value 0 means checkmated position; caller handles explicit checkmate separately if needed.
  return 0;
}

/**
 * Logistic win-probability curve [0..100] from White's perspective.
 * Uses the widely documented public Lichess sigmoid constant (0.00368208).
 */
export function winPercentWhite(score: EngineScore): number {
  if (score.type === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  const cp = Math.max(-2500, Math.min(2500, score.value));
  const raw = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  return Math.max(0, Math.min(100, raw));
}

/**
 * Win probability [0..100] from the specified player's perspective.
 */
export function winPercentForColor(scoreWhite: EngineScore, color: PlayerColor): number {
  const wp = winPercentWhite(scoreWhite);
  return color === 'white' ? wp : 100 - wp;
}

/**
 * Evaluate a played move strictly from the moving player's perspective.
 */
export function evaluateMoveLoss(
  evalBeforeWhite: EngineScore,
  evalAfterWhite: EngineScore,
  moverColor: PlayerColor,
  playedUci: string,
  bestMoveUci: string | null
): {
  cpLoss: number;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
  classification: MoveClassification;
  allowedMate: boolean;
  missedMate: boolean;
} {
  const sign = moverColor === 'white' ? 1 : -1;

  const cpBeforePlayer = scoreToEffectiveCp(evalBeforeWhite) * sign;
  const cpAfterPlayer = scoreToEffectiveCp(evalAfterWhite) * sign;
  const rawCpLoss = Math.max(0, cpBeforePlayer - cpAfterPlayer);
  const cpLoss = Math.min(CP_LOSS_CAP, Math.round(rawCpLoss));

  const winProbBefore = winPercentForColor(evalBeforeWhite, moverColor);
  const winProbAfter = winPercentForColor(evalAfterWhite, moverColor);
  const winProbLoss = Math.max(0, winProbBefore - winProbAfter);

  const beforeMateForMover = evalBeforeWhite.type === 'mate' && evalBeforeWhite.value * sign > 0;
  const afterMateForMover = evalAfterWhite.type === 'mate' && evalAfterWhite.value * sign > 0;
  const beforeMateAgainstMover = evalBeforeWhite.type === 'mate' && evalBeforeWhite.value * sign < 0;
  const afterMateAgainstMover = evalAfterWhite.type === 'mate' && evalAfterWhite.value * sign < 0;

  const isPlayedBest = bestMoveUci !== null && playedUci.toLowerCase() === bestMoveUci.toLowerCase();

  // Check for forced-mate blunders/misses
  const allowedMate = !beforeMateAgainstMover && afterMateAgainstMover;
  const missedMate = beforeMateForMover && !afterMateForMover && !isPlayedBest;

  let classification: MoveClassification;
  if (isPlayedBest) {
    classification = 'best';
  } else if (allowedMate) {
    classification = 'blunder';
  } else if (missedMate && winProbAfter < 95) {
    classification = winProbAfter < 70 ? 'blunder' : 'mistake';
  } else if (winProbLoss <= 0.6 && cpLoss <= 15) {
    classification = 'best';
  } else if (winProbLoss <= 2.5) {
    classification = 'excellent';
  } else if (winProbLoss <= 6.0) {
    classification = 'good';
  } else if (winProbLoss <= 12.0) {
    classification = 'inaccuracy';
  } else if (winProbLoss <= 22.0) {
    classification = 'mistake';
  } else {
    classification = 'blunder';
  }

  return {
    cpLoss,
    winProbBefore,
    winProbAfter,
    winProbLoss,
    classification,
    allowedMate,
    missedMate,
  };
}

/**
 * Own accuracy estimate [0..100] from a sequence of move win-probability losses.
 * Explicitly labeled in the UI as an independent estimate (NOT Chess.com's proprietary formula).
 */
export function estimateMoveAccuracy(winProbLoss: number): number {
  if (winProbLoss <= 0) return 100;
  const raw = 103.1668 * Math.exp(-0.04354 * winProbLoss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export function summarizeMoves(moves: AnalyzedMove[]): PlayerAnalysisSummary {
  const counts: PlayerAnalysisSummary = {
    movesCount: moves.length,
    acpl: 0,
    accuracyEstimate: 100,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };

  if (moves.length === 0) {
    counts.accuracyEstimate = 0;
    return counts;
  }

  let totalCpLoss = 0;
  let totalAcc = 0;

  for (const m of moves) {
    totalCpLoss += Math.min(600, m.cpLoss);
    totalAcc += estimateMoveAccuracy(m.winProbLoss);
    counts[m.classification]++;
  }

  counts.acpl = Math.round(totalCpLoss / moves.length);
  counts.accuracyEstimate = Math.round((totalAcc / moves.length) * 10) / 10;
  return counts;
}

/**
 * Format an EngineScore (White perspective) for human display.
 */
export function formatScore(score: EngineScore): string {
  if (score.type === 'mate') {
    if (score.value === 0) return '#';
    return score.value > 0 ? `#${score.value}` : `-#${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

/**
 * Clamp a White-perspective score to a vertical eval-bar fill percentage [2..98].
 */
export function evalBarPercentWhite(score: EngineScore): number {
  if (score.type === 'mate') {
    return score.value >= 0 ? 100 : 0;
  }
  const pct = winPercentWhite(score);
  return Math.max(2, Math.min(98, pct));
}

/**
 * Clamp a White-perspective score in pawns [-10..10] for readable evaluation charts.
 */
export function scoreToChartValue(score: EngineScore): number {
  if (score.type === 'mate') {
    return score.value >= 0 ? 10 : -10;
  }
  return Math.max(-10, Math.min(10, Number((score.value / 100).toFixed(2))));
}

/**
 * Determine game phase from ply index and non-pawn material on the board.
 */
export function detectGamePhase(fen: string, ply: number): GamePhase {
  if (ply <= 18) return 'opening';
  try {
    const chess = new Chess(fen);
    const board = chess.board();
    let nonPawnMaterial = 0;
    for (const row of board) {
      for (const cell of row) {
        if (!cell) continue;
        switch (cell.type) {
          case 'q':
            nonPawnMaterial += 9;
            break;
          case 'r':
            nonPawnMaterial += 5;
            break;
          case 'b':
          case 'n':
            nonPawnMaterial += 3;
            break;
          default:
            break;
        }
      }
    }
    if (nonPawnMaterial <= 22) return 'endgame';
  } catch {
    // Fallback purely on ply if FEN cannot be parsed
    if (ply >= 56) return 'endgame';
  }
  return 'middlegame';
}

export function computePhaseStats(moves: AnalyzedMove[]): PhaseStats {
  const empty = (): PhaseBucket => ({
    moves: 0,
    acpl: 0,
    inaccuracies: 0,
    mistakes: 0,
    blunders: 0,
  });

  const stats: PhaseStats = {
    opening: empty(),
    middlegame: empty(),
    endgame: empty(),
  };

  const totals: Record<GamePhase, number> = {
    opening: 0,
    middlegame: 0,
    endgame: 0,
  };

  for (const m of moves) {
    const bucket = stats[m.phase];
    bucket.moves++;
    totals[m.phase] += Math.min(600, m.cpLoss);
    if (m.classification === 'inaccuracy') bucket.inaccuracies++;
    if (m.classification === 'mistake') bucket.mistakes++;
    if (m.classification === 'blunder') bucket.blunders++;
  }

  for (const phase of ['opening', 'middlegame', 'endgame'] as const) {
    if (stats[phase].moves > 0) {
      stats[phase].acpl = Math.round(totals[phase] / stats[phase].moves);
    }
  }

  return stats;
}

/**
 * Extract strictly fact-based critical moments from analyzed moves.
 * Never fabricates positional reasons beyond what the numeric engine evaluation proves.
 */
export function extractCriticalMoments(moves: AnalyzedMove[], maxItems = 10): CriticalMoment[] {
  const candidates: Array<CriticalMoment & { priority: number }> = [];

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const sign = m.color === 'white' ? 1 : -1;
    const beforeCpWhite = scoreToEffectiveCp(m.evalBefore);
    const afterCpWhite = scoreToEffectiveCp(m.evalAfter);
    const beforePlayerCp = beforeCpWhite * sign;
    const afterPlayerCp = afterCpWhite * sign;

    const bestText = m.bestMoveSan ? ` Empfohlen war ${m.bestMoveSan}.` : '';
    const evalSwingText = `${formatScore(m.evalBefore)} → ${formatScore(m.evalAfter)}`;

    const beforeMateAgainst = m.evalBefore.type === 'mate' && m.evalBefore.value * sign < 0;
    const afterMateAgainst = m.evalAfter.type === 'mate' && m.evalAfter.value * sign < 0;
    const beforeMateFor = m.evalBefore.type === 'mate' && m.evalBefore.value * sign > 0;
    const afterMateFor = m.evalAfter.type === 'mate' && m.evalAfter.value * sign > 0;

    if (!beforeMateAgainst && afterMateAgainst) {
      candidates.push({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        isUserMove: m.isUserMove,
        kind: 'allowed_mate',
        title: m.isUserMove ? 'Matt zugelassen' : 'Gegner lässt Matt zu',
        summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san} erlaubt eine erzwungene Mattfolge (${evalSwingText}).${bestText}`,
        san: m.san,
        bestMoveSan: m.bestMoveSan,
        evalBefore: m.evalBefore,
        evalAfter: m.evalAfter,
        winProbLoss: m.winProbLoss,
        cpLoss: m.cpLoss,
        priority: 100 + (m.isUserMove ? 15 : 0),
      });
      continue;
    }

    if (beforeMateFor && !afterMateFor && m.classification !== 'best') {
      candidates.push({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        isUserMove: m.isUserMove,
        kind: 'missed_mate',
        title: m.isUserMove ? 'Mattfolge verpasst' : 'Gegner verpasst Matt',
        summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san} vergibt eine erzwungene Mattsetzung (${evalSwingText}).${bestText}`,
        san: m.san,
        bestMoveSan: m.bestMoveSan,
        evalBefore: m.evalBefore,
        evalAfter: m.evalAfter,
        winProbLoss: m.winProbLoss,
        cpLoss: m.cpLoss,
        priority: 95 + (m.isUserMove ? 15 : 0),
      });
      continue;
    }

    if (beforePlayerCp >= 250 && afterPlayerCp <= 70 && m.winProbLoss >= 20) {
      candidates.push({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        isUserMove: m.isUserMove,
        kind: 'thrown_advantage',
        title: m.isUserMove ? 'Entscheidenden Vorteil verspielt' : 'Gegner gibt Vorteil ab',
        summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san} kostet ${Math.round(m.winProbLoss)} % Gewinnwahrscheinlichkeit (${evalSwingText}).${bestText}`,
        san: m.san,
        bestMoveSan: m.bestMoveSan,
        evalBefore: m.evalBefore,
        evalAfter: m.evalAfter,
        winProbLoss: m.winProbLoss,
        cpLoss: m.cpLoss,
        priority: 80 + m.winProbLoss * 0.4 + (m.isUserMove ? 10 : 0),
      });
      continue;
    }

    if (m.classification === 'blunder') {
      candidates.push({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        isUserMove: m.isUserMove,
        kind: 'blunder',
        title: m.isUserMove ? 'Schwerer Fehler' : 'Schwerer Fehler des Gegners',
        summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san} verliert rund ${Math.round(m.winProbLoss)} % Gewinnchance (${evalSwingText}).${bestText}`,
        san: m.san,
        bestMoveSan: m.bestMoveSan,
        evalBefore: m.evalBefore,
        evalAfter: m.evalAfter,
        winProbLoss: m.winProbLoss,
        cpLoss: m.cpLoss,
        priority: 65 + m.winProbLoss * 0.5 + (m.isUserMove ? 10 : 0),
      });
      continue;
    }

    if (m.classification === 'mistake' && m.winProbLoss >= 14) {
      const prevMove = i > 0 ? moves[i - 1] : null;
      const isMissedOpportunity = prevMove !== null && prevMove.classification === 'blunder';
      candidates.push({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        isUserMove: m.isUserMove,
        kind: isMissedOpportunity ? 'missed_win' : 'tactical_mistake',
        title: isMissedOpportunity
          ? m.isUserMove
            ? 'Gute Gelegenheit übersehen'
            : 'Gegner nutzt Fehler nicht'
          : m.isUserMove
          ? 'Spürbarer Fehler'
          : 'Fehler des Gegners',
        summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san} führt zu einem Verlust von ${Math.round(m.winProbLoss)} % Gewinnchance (${evalSwingText}).${bestText}`,
        san: m.san,
        bestMoveSan: m.bestMoveSan,
        evalBefore: m.evalBefore,
        evalAfter: m.evalAfter,
        winProbLoss: m.winProbLoss,
        cpLoss: m.cpLoss,
        priority: 45 + m.winProbLoss * 0.5 + (m.isUserMove ? 8 : 0),
      });
      continue;
    }

    // Highlight strong user moves found in sharp/complex positions after an opponent error
    if (m.isUserMove && m.classification === 'best' && m.pvLines.length >= 2) {
      const second = m.pvLines[1];
      const gap = Math.abs(winPercentForColor(m.pvLines[0].score, m.color) - winPercentForColor(second.score, m.color));
      if (gap >= 12) {
        candidates.push({
          ply: m.ply,
          moveNumber: m.moveNumber,
          color: m.color,
          isUserMove: m.isUserMove,
          kind: 'strong_move',
          title: 'Starker einziger Zug',
          summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san} war der beste Engine-Zug (ca. ${Math.round(gap)} % besser als die zweitbeste Alternative ${second.pvSan[0] ?? ''}).`,
          san: m.san,
          bestMoveSan: m.bestMoveSan,
          evalBefore: m.evalBefore,
          evalAfter: m.evalAfter,
          winProbLoss: m.winProbLoss,
          cpLoss: m.cpLoss,
          priority: 50 + gap * 0.4,
        });
      }
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  const top = candidates.slice(0, maxItems);
  top.sort((a, b) => a.ply - b.ply);

  return top.map((item) => ({
    ply: item.ply,
    moveNumber: item.moveNumber,
    color: item.color,
    isUserMove: item.isUserMove,
    kind: item.kind,
    title: item.title,
    summary: item.summary,
    san: item.san,
    bestMoveSan: item.bestMoveSan,
    evalBefore: item.evalBefore,
    evalAfter: item.evalAfter,
    winProbLoss: item.winProbLoss,
    cpLoss: item.cpLoss,
  }));
}
