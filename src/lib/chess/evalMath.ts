import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import type {
  AnalyzedMove,
  CriticalMoment,
  EnginePvLine,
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

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 300,
  b: 320,
  r: 500,
  q: 900,
  k: 0,
};

/**
 * Normalize a Stockfish UCI score (always from side-to-move's perspective)
 * into White's perspective so every stored/displayed score uses one consistent sign.
 */
export function normalizeScoreToWhite(score: EngineScore, sideToMove: 'w' | 'b'): EngineScore {
  const sign = sideToMove === 'w' ? 1 : -1;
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
  return 0;
}

/**
 * Logistic win-probability curve [0..100] from White's perspective (public Lichess sigmoid constant).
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

export function winPercentForColor(scoreWhite: EngineScore, color: PlayerColor): number {
  const wp = winPercentWhite(scoreWhite);
  return color === 'white' ? wp : 100 - wp;
}

/**
 * Detect whether a played move involves a genuine non-pawn material sacrifice.
 *
 * Transparent SIGMA-ANALYSE rule (independent, NOT Chess.com's formula):
 * 1. The move places a non-pawn piece (N, B, R, Q) onto a square where the opponent can
 *    capture it with lower-value material (or for free if undefended by the mover), OR
 *    leaves a valuable friendly non-pawn piece newly en prise after a forcing move.
 * 2. It is NOT a simple winning/equal capture (capturedValue < movedValue for destination sacrifices).
 * 3. It is NOT just escaping a worse attack on a trivial hanging square with zero tactical compensation.
 */
export function detectMaterialSacrifice(
  fenBefore: string,
  uci: string
): { isSacrifice: boolean; reason?: string; sacrificedValue: number } {
  if (!uci || uci.length < 4) return { isSacrifice: false, sacrificedValue: 0 };

  try {
    const before = new Chess(fenBefore);
    const moverSide: Color = before.turn();
    const oppSide: Color = moverSide === 'w' ? 'b' : 'w';
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length >= 5 ? (uci[4].toLowerCase() as PieceSymbol) : undefined;

    const movingPiece = before.get(from);
    if (!movingPiece || movingPiece.type === 'k') {
      return { isSacrifice: false, sacrificedValue: 0 };
    }

    const applied = before.move({ from, to, promotion });
    if (!applied) return { isSacrifice: false, sacrificedValue: 0 };

    const after = before; // `before` is now positioned right after the move
    const movedValue = PIECE_VALUES[applied.promotion ?? movingPiece.type];
    const capturedValue = applied.captured ? PIECE_VALUES[applied.captured] : 0;

    // Case A: Direct piece sacrifice onto destination square (N, B, R, Q)
    if (movedValue >= 300 && capturedValue < movedValue) {
      const oppCapturesOnTo = after
        .moves({ verbose: true })
        .filter((m) => m.to === to && m.captured);

      if (oppCapturesOnTo.length > 0) {
        const cheapestMove = oppCapturesOnTo.reduce((best, cur) =>
          PIECE_VALUES[cur.piece] < PIECE_VALUES[best.piece] ? cur : best
        );
        const cheapestAttacker = PIECE_VALUES[cheapestMove.piece];
        const netLossOnExchange = movedValue - capturedValue;

        // Check if mover defends the destination square after move
        const isDefended = after.isAttacked(to, moverSide);

        // Pawn/lower-piece/king takes higher piece, OR undefended piece sacrifice (e.g. Greek Gift Bxh7+ / Qxg7 / Nxd5)
        if (cheapestAttacker < movedValue && netLossOnExchange >= 180) {
          const pieceName = germanPieceName(applied.promotion ?? movingPiece.type);
          const attackerName =
            cheapestMove.piece === 'k'
              ? 'den König'
              : `geringeren Materialwert (${germanPieceName(cheapestMove.piece).replace(/n$/, '')})`;
          return {
            isSacrifice: true,
            reason: `${pieceName}-Opfer auf ${to}: schlagbar durch ${attackerName}, bleibt laut Stockfish objektiv stark.`,
            sacrificedValue: Math.max(0, movedValue - Math.max(capturedValue, cheapestAttacker)),
          };
        }

        if (!isDefended && netLossOnExchange >= 280) {
          const pieceName = germanPieceName(applied.promotion ?? movingPiece.type);
          return {
            isSacrifice: true,
            reason: `${pieceName}-Opfer auf ${to}: ungedeckt angeboten, laut Stockfish taktisch gerechtfertigt.`,
            sacrificedValue: netLossOnExchange,
          };
        }
      }
    }

    // Case B: Quiet/intermediate sacrifice leaving another valuable piece (>= 300) newly hanging
    const oppMoves = after.moves({ verbose: true });
    let beforeCheck: Chess | null = null;
    for (const m of oppMoves) {
      if (!m.captured || m.to === to) continue;
      const victimVal = PIECE_VALUES[m.captured];
      if (victimVal < 300) continue;
      const attackerVal = PIECE_VALUES[m.piece];
      const victimDefended = after.isAttacked(m.to, moverSide);
      // Was this victim already hanging BEFORE the move? If so, not a newly offered sacrifice.
      if (!beforeCheck) beforeCheck = new Chess(fenBefore);
      const oppCouldTakeBefore = beforeCheck.isAttacked(m.to, oppSide);
      if (!oppCouldTakeBefore && (!victimDefended || attackerVal < victimVal - 100)) {
        const netOffer = victimDefended ? victimVal - attackerVal : victimVal;
        if (netOffer >= 250) {
          return {
            isSacrifice: true,
            reason: `Opfert ${germanPieceName(m.captured)} auf ${m.to} zugunsten eines taktisch stärkeren Gegenschlags.`,
            sacrificedValue: netOffer,
          };
        }
      }
    }

    return { isSacrifice: false, sacrificedValue: 0 };
  } catch {
    return { isSacrifice: false, sacrificedValue: 0 };
  }
}

function germanPieceName(symbol: PieceSymbol): string {
  switch (symbol) {
    case 'q':
      return 'Damen';
    case 'r':
      return 'Turm';
    case 'b':
      return 'Läufer';
    case 'n':
      return 'Springer';
    case 'p':
      return 'Bauern';
    default:
      return 'Figuren';
  }
}

/**
 * Evaluate a played move strictly from the moving player's perspective using
 * 8 mutually exclusive classifications (including Brilliant & Okay).
 */
export function evaluateMoveLoss(
  evalBeforeWhite: EngineScore,
  evalAfterWhite: EngineScore,
  moverColor: PlayerColor,
  playedUci: string,
  bestMoveUci: string | null,
  context?: {
    fenBefore?: string;
    pvLines?: EnginePvLine[];
  }
): {
  cpLoss: number;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
  classification: MoveClassification;
  brilliantReason?: string;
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

  const allowedMate = !beforeMateAgainstMover && afterMateAgainstMover;
  const missedMate = beforeMateForMover && !afterMateForMover && !isPlayedBest;

  // Transparent Brilliant rule (SIGMA-ANALYSE own engine rule — NOT Chess.com's formula)
  let brilliantReason: string | undefined;
  if (context?.fenBefore && !allowedMate && !missedMate) {
    const isNearBest = isPlayedBest || (winProbLoss <= 1.8 && cpLoss <= 25);
    const notTriviallyCrushing = cpBeforePlayer < 650;
    const staysObjectivelyStrong =
      cpAfterPlayer >= 50 ||
      (cpBeforePlayer <= -150 && cpAfterPlayer >= -25) ||
      afterMateForMover;

    // If MultiPV >= 2 exists, check that move isn't tied with 3 mundane equally-winning moves
    let meaningfulEdge = true;
    if (context.pvLines && context.pvLines.length >= 2) {
      const topWp = winPercentForColor(context.pvLines[0].score, moverColor);
      const secondWp = winPercentForColor(context.pvLines[1].score, moverColor);
      const gap = Math.max(0, topWp - secondWp);
      meaningfulEdge = gap >= 3.5 || afterMateForMover;
    }

    if (isNearBest && notTriviallyCrushing && staysObjectivelyStrong && meaningfulEdge) {
      const sac = detectMaterialSacrifice(context.fenBefore, playedUci);
      if (sac.isSacrifice) {
        brilliantReason = sac.reason;
      }
    }
  }

  let classification: MoveClassification;
  if (brilliantReason) {
    classification = 'brilliant';
  } else if (isPlayedBest) {
    classification = 'best';
  } else if (allowedMate) {
    classification = 'blunder';
  } else if (missedMate && winProbAfter < 95) {
    classification = winProbAfter < 70 ? 'blunder' : 'mistake';
  } else if (winProbLoss <= 0.6 && cpLoss <= 15) {
    classification = 'best';
  } else if (winProbLoss <= 2.5) {
    classification = 'excellent';
  } else if (winProbLoss <= 5.5) {
    classification = 'good';
  } else if (winProbLoss <= 9.5) {
    classification = 'ok';
  } else if (winProbLoss <= 15.0) {
    classification = 'inaccuracy';
  } else if (winProbLoss <= 25.0) {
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
    brilliantReason,
    allowedMate,
    missedMate,
  };
}

/**
 * Own accuracy estimate [0..100] from move win-probability losses.
 * Explicitly labeled as an independent estimate (NOT Chess.com's proprietary formula).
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
    brilliant: 0,
    best: 0,
    excellent: 0,
    good: 0,
    ok: 0,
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

export function formatScore(score: EngineScore): string {
  if (score.type === 'mate') {
    if (score.value === 0) return '#';
    return score.value > 0 ? `#${score.value}` : `-#${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

export function evalBarPercentWhite(score: EngineScore): number {
  if (score.type === 'mate') {
    return score.value >= 0 ? 100 : 0;
  }
  const pct = winPercentWhite(score);
  return Math.max(2, Math.min(98, pct));
}

export function scoreToChartValue(score: EngineScore): number {
  if (score.type === 'mate') {
    return score.value >= 0 ? 10 : -10;
  }
  return Math.max(-10, Math.min(10, Number((score.value / 100).toFixed(2))));
}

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
    if (ply >= 56) return 'endgame';
  }
  return 'middlegame';
}

export function computePhaseStats(moves: AnalyzedMove[]): PhaseStats {
  const empty = (): PhaseBucket => ({
    moves: 0,
    acpl: 0,
    brilliant: 0,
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
    if (m.classification === 'brilliant') bucket.brilliant++;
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
export function extractCriticalMoments(moves: AnalyzedMove[], maxItems = 12): CriticalMoment[] {
  const candidates: Array<CriticalMoment & { priority: number }> = [];

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const sign = m.color === 'white' ? 1 : -1;
    const beforePlayerCp = scoreToEffectiveCp(m.evalBefore) * sign;
    const afterPlayerCp = scoreToEffectiveCp(m.evalAfter) * sign;

    const bestText = m.bestMoveSan ? ` Empfohlen war ${m.bestMoveSan}.` : '';
    const evalSwingText = `${formatScore(m.evalBefore)} → ${formatScore(m.evalAfter)}`;

    const beforeMateAgainst = m.evalBefore.type === 'mate' && m.evalBefore.value * sign < 0;
    const afterMateAgainst = m.evalAfter.type === 'mate' && m.evalAfter.value * sign < 0;
    const beforeMateFor = m.evalBefore.type === 'mate' && m.evalBefore.value * sign > 0;
    const afterMateFor = m.evalAfter.type === 'mate' && m.evalAfter.value * sign > 0;

    if (m.classification === 'brilliant') {
      candidates.push({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        isUserMove: m.isUserMove,
        kind: 'brilliant',
        title: m.isUserMove ? 'Brilliant gefunden' : 'Brilliant des Gegners',
        summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san}: ${m.brilliantReason ?? 'Taktisches Opfer mit stabiler Engine-Bewertung'} (${evalSwingText}).`,
        san: m.san,
        bestMoveSan: m.bestMoveSan,
        evalBefore: m.evalBefore,
        evalAfter: m.evalAfter,
        winProbLoss: m.winProbLoss,
        cpLoss: m.cpLoss,
        priority: 120 + (m.isUserMove ? 20 : 0),
      });
      continue;
    }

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
        priority: 105 + (m.isUserMove ? 15 : 0),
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
        priority: 98 + (m.isUserMove ? 15 : 0),
      });
      continue;
    }

    if (beforePlayerCp >= 250 && afterPlayerCp <= 70 && m.winProbLoss >= 20) {
      candidates.push({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        isUserMove: m.isUserMove,
        kind: m.phase === 'endgame' ? 'endgame_turning_point' : 'thrown_advantage',
        title:
          m.phase === 'endgame'
            ? m.isUserMove
              ? 'Endspiel-Wendepunkt verspielt'
              : 'Gegner vergibt Endspielvorteil'
            : m.isUserMove
            ? 'Entscheidenden Vorteil verspielt'
            : 'Gegner gibt Vorteil ab',
        summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san} kostet ${Math.round(m.winProbLoss)} % Gewinnwahrscheinlichkeit (${evalSwingText}).${bestText}`,
        san: m.san,
        bestMoveSan: m.bestMoveSan,
        evalBefore: m.evalBefore,
        evalAfter: m.evalAfter,
        winProbLoss: m.winProbLoss,
        cpLoss: m.cpLoss,
        priority: 82 + m.winProbLoss * 0.4 + (m.isUserMove ? 10 : 0),
      });
      continue;
    }

    if (m.classification === 'blunder') {
      const isDefenseMissed = beforePlayerCp >= -120 && beforePlayerCp <= 60 && afterPlayerCp <= -250;
      candidates.push({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        isUserMove: m.isUserMove,
        kind: isDefenseMissed ? 'defense_missed' : 'blunder',
        title: isDefenseMissed
          ? m.isUserMove
            ? 'Wichtigen Verteidigungszug verpasst'
            : 'Gegner verteidigt ungenau'
          : m.isUserMove
          ? 'Blunder'
          : 'Blunder des Gegners',
        summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san} verliert rund ${Math.round(m.winProbLoss)} % Gewinnchance (${evalSwingText}).${bestText}`,
        san: m.san,
        bestMoveSan: m.bestMoveSan,
        evalBefore: m.evalBefore,
        evalAfter: m.evalAfter,
        winProbLoss: m.winProbLoss,
        cpLoss: m.cpLoss,
        priority: 68 + m.winProbLoss * 0.5 + (m.isUserMove ? 10 : 0),
      });
      continue;
    }

    if (m.classification === 'mistake' && m.winProbLoss >= 15) {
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
            ? 'Gewinnmöglichkeit übersehen'
            : 'Gegner nutzt Fehler nicht'
          : m.isUserMove
          ? 'Fehler'
          : 'Fehler des Gegners',
        summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san} kostet ${Math.round(m.winProbLoss)} % Gewinnchance (${evalSwingText}).${bestText}`,
        san: m.san,
        bestMoveSan: m.bestMoveSan,
        evalBefore: m.evalBefore,
        evalAfter: m.evalAfter,
        winProbLoss: m.winProbLoss,
        cpLoss: m.cpLoss,
        priority: 48 + m.winProbLoss * 0.5 + (m.isUserMove ? 8 : 0),
      });
      continue;
    }

    if (m.isUserMove && m.classification === 'best' && m.pvLines.length >= 2) {
      const second = m.pvLines[1];
      const gap = Math.abs(
        winPercentForColor(m.pvLines[0].score, m.color) -
          winPercentForColor(second.score, m.color)
      );
      if (gap >= 12) {
        candidates.push({
          ply: m.ply,
          moveNumber: m.moveNumber,
          color: m.color,
          isUserMove: m.isUserMove,
          kind: 'strong_move',
          title: 'Starker taktischer Zug',
          summary: `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san} war der beste Engine-Zug (ca. ${Math.round(gap)} % besser als ${second.pvSan[0] ?? 'die Alternative'}).`,
          san: m.san,
          bestMoveSan: m.bestMoveSan,
          evalBefore: m.evalBefore,
          evalAfter: m.evalAfter,
          winProbLoss: m.winProbLoss,
          cpLoss: m.cpLoss,
          priority: 52 + gap * 0.4,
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
