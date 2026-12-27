import { Chess } from 'chess.js';
import type {
  AnalyzedMove,
  EngineDownloadProgress,
  EngineScore,
  EngineTier,
  StoredAnalysis,
  StoredGame,
} from '@/types/chess';
import {
  computePhaseStats,
  detectGamePhase,
  evaluateMoveLoss,
  extractCriticalMoments,
  summarizeMoves,
} from '@/lib/chess/evalMath';
import { parsePgnMoves } from '@/lib/chess/pgnParser';
import { uciMoveToSan } from '@/lib/engine/uciParser';
import { StockfishClient, type PositionEvalResult } from '@/lib/engine/stockfishClient';

export interface GameAnalysisProgress {
  currentPly: number;
  totalPlies: number;
  currentDepth: number;
  targetDepth: number;
  engineName: string;
  tier: EngineTier;
  fallbackUsed: boolean;
  percent: number;
}

export interface AnalyzeGameOptions {
  game: StoredGame;
  tier: EngineTier;
  depth: number;
  multiPv: number;
  client?: StockfishClient;
  signal?: AbortSignal;
  isPaused?: () => boolean;
  onEngineProgress?: (p: EngineDownloadProgress) => void;
  onProgress?: (p: GameAnalysisProgress) => void;
}

function terminalPositionEval(fen: string): PositionEvalResult | null {
  try {
    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
      // Side to move is checkmated, so the opposite color won!
      const score: EngineScore = {
        type: 'mate',
        value: chess.turn() === 'b' ? 1 : -1,
      };
      return { fen, depth: 0, score, bestMoveUci: null, pvLines: [] };
    }
    if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial() || chess.isThreefoldRepetition()) {
      return { fen, depth: 0, score: { type: 'cp', value: 0 }, bestMoveUci: null, pvLines: [] };
    }
  } catch {
    return null;
  }
  return null;
}

async function waitWhilePaused(isPaused?: () => boolean, signal?: AbortSignal): Promise<void> {
  if (!isPaused) return;
  while (isPaused()) {
    if (signal?.aborted) {
      throw new DOMException('Analyse abgebrochen', 'AbortError');
    }
    await new Promise((r) => setTimeout(r, 150));
  }
}

/**
 * Perform a complete move-by-move Stockfish analysis of a StoredGame.
 * Evaluates each unique position exactly once (N+1 evaluations for N plies).
 */
export async function analyzeGameWithStockfish(
  options: AnalyzeGameOptions
): Promise<StoredAnalysis> {
  const { game, tier, depth, multiPv, signal, isPaused, onEngineProgress, onProgress } = options;

  if (!game.isStandardVariant) {
    throw new Error(`Variante „${game.rules}“ wird für Standard-Stockfish-Analysen nicht unterstützt.`);
  }

  const parsed = parsePgnMoves(game.pgn);
  if (parsed.error || parsed.moves.length === 0) {
    throw new Error(parsed.error ?? 'Die Partie enthält keine gültigen Züge.');
  }

  const ownsClient = !options.client;
  const client = options.client ?? new StockfishClient();

  try {
    const initInfo = await client.init(tier, multiPv, onEngineProgress);
    await client.newGame();

    const totalPlies = parsed.moves.length;
    const positionEvals: PositionEvalResult[] = [];

    const uniqueFens: string[] = [parsed.startFen, ...parsed.moves.map((m) => m.fenAfter)];

    for (let i = 0; i < uniqueFens.length; i++) {
      await waitWhilePaused(isPaused, signal);
      if (signal?.aborted) {
        throw new DOMException('Analyse abgebrochen', 'AbortError');
      }

      const fen = uniqueFens[i];
      const terminal = terminalPositionEval(fen);
      if (terminal) {
        positionEvals.push(terminal);
      } else {
        const evalResult = await client.evaluateFen(fen, {
          depth,
          multiPv,
          signal,
          onUpdate: (liveDepth) => {
            onProgress?.({
              currentPly: i,
              totalPlies,
              currentDepth: liveDepth,
              targetDepth: depth,
              engineName: initInfo.label,
              tier: initInfo.tier,
              fallbackUsed: initInfo.fallbackUsed,
              percent: Math.min(99, Math.round((i / uniqueFens.length) * 100)),
            });
          },
        });
        positionEvals.push(evalResult);
      }

      onProgress?.({
        currentPly: Math.min(i, totalPlies),
        totalPlies,
        currentDepth: depth,
        targetDepth: depth,
        engineName: initInfo.label,
        tier: initInfo.tier,
        fallbackUsed: initInfo.fallbackUsed,
        percent: Math.round(((i + 1) / uniqueFens.length) * 100),
      });
    }

    // Build analyzed moves from consecutive position evaluations
    const analyzedMoves: AnalyzedMove[] = [];
    for (let i = 0; i < parsed.moves.length; i++) {
      const m = parsed.moves[i];
      const before = positionEvals[i];
      const after = positionEvals[i + 1];

      // Handle explicit checkmate delivered by this move accurately
      const effectiveAfterScore: EngineScore = m.isCheckmate
        ? { type: 'mate', value: m.color === 'white' ? 1 : -1 }
        : after.score;

      const bestMoveUci = before.bestMoveUci;
      const bestMoveSan = bestMoveUci ? uciMoveToSan(m.fenBefore, bestMoveUci) : null;

      const metrics = evaluateMoveLoss(
        before.score,
        effectiveAfterScore,
        m.color,
        m.uci,
        bestMoveUci
      );

      const isUserMove = m.color === game.userColor;
      const phase = detectGamePhase(m.fenBefore, m.ply);

      analyzedMoves.push({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        san: m.san,
        uci: m.uci,
        from: m.from,
        to: m.to,
        promotion: m.promotion,
        fenBefore: m.fenBefore,
        fenAfter: m.fenAfter,
        evalBefore: before.score,
        evalAfter: effectiveAfterScore,
        bestMoveUci,
        bestMoveSan,
        cpLoss: metrics.cpLoss,
        winProbBefore: metrics.winProbBefore,
        winProbAfter: metrics.winProbAfter,
        winProbLoss: metrics.winProbLoss,
        classification: metrics.classification,
        depth: before.depth || depth,
        pvLines: before.pvLines,
        phase,
        isUserMove,
        isCritical: false,
      });
    }

    const criticalMoments = extractCriticalMoments(analyzedMoves, 10);
    const criticalPlies = new Set(criticalMoments.map((c) => c.ply));
    for (const am of analyzedMoves) {
      am.isCritical = criticalPlies.has(am.ply);
    }

    const whiteMoves = analyzedMoves.filter((m) => m.color === 'white');
    const blackMoves = analyzedMoves.filter((m) => m.color === 'black');
    const userMoves = analyzedMoves.filter((m) => m.isUserMove);

    return {
      gameId: game.id,
      engineTier: initInfo.tier,
      engineName: initInfo.label,
      depth,
      multiPv,
      analyzedAt: Date.now(),
      moves: analyzedMoves,
      criticalMoments,
      whiteSummary: summarizeMoves(whiteMoves),
      blackSummary: summarizeMoves(blackMoves),
      userSummary: summarizeMoves(userMoves),
      phaseStatsUser: computePhaseStats(userMoves),
    };
  } finally {
    if (ownsClient) {
      client.dispose();
    }
  }
}
