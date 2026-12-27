import type {
  PlayerColor,
  StoredAnalysis,
  StoredGame,
  TrainerCard,
  TrainerCardKind,
  TrainerExpectedMove,
  TrainingDiagnostics,
} from '@/types/chess';
import { hashString, parsePgnMoves } from '@/lib/chess/pgnParser';
import { formatScore } from '@/lib/chess/evalMath';

interface RepertoireNode {
  fen: string;
  ply: number;
  moveNumber: number;
  userColor: PlayerColor;
  eco: string;
  openingName: string;
  moveHistorySan: string[];
  moves: Map<
    string,
    {
      uci: string;
      san: string;
      count: number;
      wins: number;
      draws: number;
      losses: number;
    }
  >;
  mistakeCount: number;
  bestEngineMoveUci?: string;
  bestEngineMoveSan?: string;
  evalBefore?: TrainerCard['evalBefore'];
  sourceGameIds: Set<string>;
}

export type TrainerDifficulty = 'beginner' | 'intermediate' | 'advanced';

/**
 * Repaired Training Builder:
 * - Uses ALL eligible imported games (no silent minVisits=2 cutoff, no silent 300-card truncation!)
 * - Generates BOTH Opening Repertoire cards (plies 1..16) AND Mistake/Tactic/Defense/Endgame cards
 *   from FULL game length using completed Stockfish analyses.
 * - Produces a transparent TrainingDiagnostics summary explaining every excluded game and reason.
 */
export function buildTrainerDataFromGames(
  games: StoredGame[],
  analysesByGameId: Map<string, StoredAnalysis>,
  existingCards: TrainerCard[] = [],
  options: { maxOpeningPly?: number; maxCards?: number } = {}
): { cards: TrainerCard[]; diagnostics: TrainingDiagnostics } {
  const maxOpeningPly = options.maxOpeningPly ?? 16;
  const maxCards = options.maxCards ?? 5000;

  const existingMap = new Map(existingCards.map((c) => [c.id, c]));
  const openingNodes = new Map<string, RepertoireNode>();
  const tacticCardsMap = new Map<string, TrainerCard>();

  const excludedBuckets = new Map<string, { count: number; sampleGameIds: string[] }>();
  const addExcluded = (reason: string, gameId: string) => {
    const b = excludedBuckets.get(reason) ?? { count: 0, sampleGameIds: [] };
    b.count++;
    if (b.sampleGameIds.length < 5) b.sampleGameIds.push(gameId);
    excludedBuckets.set(reason, b);
  };

  let eligibleGames = 0;
  let analyzedGames = 0;
  let processedGames = 0;

  for (const game of games) {
    if (!game.isStandardVariant) {
      addExcluded(`Nicht unterstützte Variante (${game.rules || 'Sondervariante'})`, game.id);
      continue;
    }
    if (!game.pgn || game.pgn.trim().length === 0) {
      addExcluded('Keine PGN-Daten in der Partie vorhanden', game.id);
      continue;
    }

    const parsed = parsePgnMoves(game.pgn);
    if (parsed.error) {
      addExcluded(`Ungültige PGN-Syntax: ${parsed.error}`, game.id);
      continue;
    }
    if (parsed.moves.length === 0) {
      addExcluded('Partie enthält 0 gültige Züge (z. B. sofort abgebrochen)', game.id);
      continue;
    }

    // Check that the user actually played at least one move
    const userMovesInGame = parsed.moves.filter((m) => m.color === game.userColor);
    if (userMovesInGame.length === 0) {
      addExcluded('Kein Zug der eigenen Spielerfarbe vorhanden', game.id);
      continue;
    }

    eligibleGames++;
    processedGames++;

    const analysis = analysesByGameId.get(game.id);
    if (analysis) analyzedGames++;

    const analyzedByPly = new Map<number, StoredAnalysis['moves'][number]>();
    if (analysis) {
      for (const am of analysis.moves) analyzedByPly.set(am.ply, am);
    }

    // 1. Opening Repertoire Nodes (no artificial minVisits drop!)
    const openingLimit = Math.min(maxOpeningPly, parsed.moves.length);
    for (let i = 0; i < openingLimit; i++) {
      const m = parsed.moves[i];
      if (m.color !== game.userColor) continue;

      const fenKey = m.fenBefore.split(' ').slice(0, 4).join(' ');
      const nodeKey = `open|${game.ownerUsername}|${game.userColor}|${fenKey}`;

      let node = openingNodes.get(nodeKey);
      if (!node) {
        node = {
          fen: m.fenBefore,
          ply: m.ply,
          moveNumber: m.moveNumber,
          userColor: game.userColor,
          eco: game.eco || '—',
          openingName: game.openingName || 'Unbekannte Eröffnung',
          moveHistorySan: parsed.sanList.slice(0, i),
          moves: new Map(),
          mistakeCount: 0,
          sourceGameIds: new Set(),
        };
        openingNodes.set(nodeKey, node);
      }

      node.sourceGameIds.add(game.id);
      if (node.openingName === 'Unbekannte Eröffnung' && game.openingName && game.openingName !== 'Unbekannte Eröffnung') {
        node.openingName = game.openingName;
        node.eco = game.eco || node.eco;
      }

      const entry = node.moves.get(m.uci) ?? {
        uci: m.uci,
        san: m.san,
        count: 0,
        wins: 0,
        draws: 0,
        losses: 0,
      };
      entry.count++;
      if (game.result === 'win') entry.wins++;
      else if (game.result === 'draw') entry.draws++;
      else entry.losses++;
      node.moves.set(m.uci, entry);

      const am = analyzedByPly.get(m.ply);
      if (am) {
        if (am.bestMoveUci && am.bestMoveSan) {
          node.bestEngineMoveUci = am.bestMoveUci;
          node.bestEngineMoveSan = am.bestMoveSan;
        }
        node.evalBefore = am.evalBefore;
        if (
          am.classification === 'inaccuracy' ||
          am.classification === 'mistake' ||
          am.classification === 'blunder'
        ) {
          node.mistakeCount++;
        }
      }
    }

    // 2. Mistake / Tactic / Defense / Endgame Cards from FULL game analyses
    if (analysis) {
      for (const am of analysis.moves) {
        if (!am.isUserMove) continue;
        if (
          am.classification !== 'inaccuracy' &&
          am.classification !== 'mistake' &&
          am.classification !== 'blunder'
        ) {
          continue;
        }
        if (!am.bestMoveUci || !am.bestMoveSan || am.bestMoveUci === am.uci) continue;
        if (am.cpLoss < 60 && am.classification === 'inaccuracy') continue;

        let kind: TrainerCardKind = 'mistake_tactic';
        if (am.phase === 'endgame') {
          kind = 'endgame';
        } else {
          const sign = am.color === 'white' ? 1 : -1;
          const beforeCp = (am.evalBefore.type === 'mate' ? (am.evalBefore.value > 0 ? 10000 : -10000) : am.evalBefore.value) * sign;
          if (beforeCp < -40) kind = 'defense';
        }

        const fenKey = am.fenBefore.split(' ').slice(0, 4).join(' ');
        const cardKey = `tac|${game.ownerUsername}|${game.userColor}|${fenKey}`;
        const id = `tac:${hashString(cardKey)}`;

        if (tacticCardsMap.has(id)) {
          const existing = tacticCardsMap.get(id)!;
          existing.mistakeCount++;
          if (!existing.sourceGameIds.includes(game.id)) {
            existing.sourceGameIds.push(game.id);
          }
          continue;
        }

        const prev = existingMap.get(id);
        const now = Date.now();
        const clsLabel =
          am.classification === 'blunder'
            ? 'Blunder'
            : am.classification === 'mistake'
            ? 'Fehler'
            : 'Ungenauigkeit';

        tacticCardsMap.set(id, {
          id,
          ownerUsername: game.ownerUsername,
          kind,
          fen: am.fenBefore,
          userColor: game.userColor,
          eco: game.eco || '—',
          openingName: game.openingName || 'Unbekannte Eröffnung',
          ply: am.ply,
          moveNumber: am.moveNumber,
          moveHistorySan: parsed.sanList.slice(Math.max(0, am.ply - 7), am.ply - 1),
          expectedMoves: [
            {
              uci: am.bestMoveUci,
              san: am.bestMoveSan,
              count: 0,
              winRate: 100,
              isEngineBest: true,
            },
          ],
          bestEngineMoveUci: am.bestMoveUci,
          bestEngineMoveSan: am.bestMoveSan,
          playedBadMoveSan: am.san,
          evalBefore: am.evalBefore,
          evalAfterBad: am.evalAfter,
          cpLoss: am.cpLoss,
          explanation: `In deiner Partie gegen ${game.opponentName} führte ${am.moveNumber}.${
            am.color === 'black' ? '.. ' : ' '
          }${am.san} (${clsLabel}: ${formatScore(am.evalBefore)} → ${formatScore(
            am.evalAfter
          )}, −${am.cpLoss} cp). Stockfish empfiehlt ${am.bestMoveSan}.`,
          mistakeCount: 1,
          sourceGameIds: [game.id],
          attempts: prev?.attempts ?? 0,
          successes: prev?.successes ?? 0,
          streak: prev?.streak ?? 0,
          ease: prev?.ease ?? 2.5,
          nextDueAt: prev?.nextDueAt ?? now - 1000,
          lastResult: prev?.lastResult,
          updatedAt: now,
        });
      }
    }
  }

  const now = Date.now();
  const openingCards: TrainerCard[] = [];

  for (const [nodeKey, node] of openingNodes.entries()) {
    const expectedMoves: TrainerExpectedMove[] = Array.from(node.moves.values())
      .sort((a, b) => b.count - a.count)
      .map((entry) => ({
        uci: entry.uci,
        san: entry.san,
        count: entry.count,
        winRate: Math.round(((entry.wins + entry.draws * 0.5) / entry.count) * 100),
        isEngineBest: node.bestEngineMoveUci ? entry.uci === node.bestEngineMoveUci : undefined,
      }));

    if (
      node.bestEngineMoveUci &&
      node.bestEngineMoveSan &&
      !expectedMoves.some((e) => e.uci === node.bestEngineMoveUci)
    ) {
      expectedMoves.unshift({
        uci: node.bestEngineMoveUci,
        san: node.bestEngineMoveSan,
        count: 0,
        winRate: 100,
        isEngineBest: true,
      });
    }

    const id = `tr:${hashString(nodeKey)}`;
    const prev = existingMap.get(id);
    const ownerUsername = nodeKey.split('|')[1];

    openingCards.push({
      id,
      ownerUsername,
      kind: 'opening',
      fen: node.fen,
      userColor: node.userColor,
      eco: node.eco,
      openingName: node.openingName,
      ply: node.ply,
      moveNumber: node.moveNumber,
      moveHistorySan: node.moveHistorySan,
      expectedMoves,
      bestEngineMoveUci: node.bestEngineMoveUci,
      bestEngineMoveSan: node.bestEngineMoveSan,
      evalBefore: node.evalBefore,
      mistakeCount: node.mistakeCount,
      sourceGameIds: Array.from(node.sourceGameIds),
      attempts: prev?.attempts ?? 0,
      successes: prev?.successes ?? 0,
      streak: prev?.streak ?? 0,
      ease: prev?.ease ?? 2.5,
      nextDueAt: prev?.nextDueAt ?? (node.mistakeCount > 0 ? now - 1000 : now),
      lastResult: prev?.lastResult,
      updatedAt: now,
    });
  }

  openingCards.sort((a, b) => {
    if (b.mistakeCount !== a.mistakeCount) return b.mistakeCount - a.mistakeCount;
    return b.sourceGameIds.length - a.sourceGameIds.length || a.ply - b.ply;
  });

  const tacticCards = Array.from(tacticCardsMap.values()).sort((a, b) => {
    if (b.mistakeCount !== a.mistakeCount) return b.mistakeCount - a.mistakeCount;
    return (b.cpLoss ?? 0) - (a.cpLoss ?? 0);
  });

  const combined = [...tacticCards, ...openingCards].slice(0, maxCards);

  const mistakeCountFinal = combined.filter((c) => c.kind === 'mistake_tactic' || c.kind === 'defense').length;
  const endgameCountFinal = combined.filter((c) => c.kind === 'endgame').length;
  const openingCountFinal = combined.filter((c) => c.kind === 'opening').length;

  const diagnostics: TrainingDiagnostics = {
    importedGames: games.length,
    eligibleGames,
    analyzedGames,
    processedGames,
    openingCards: openingCountFinal,
    mistakeCards: mistakeCountFinal,
    endgameCards: endgameCountFinal,
    totalCards: combined.length,
    excludedReasons: Array.from(excludedBuckets.entries()).map(([reason, data]) => ({
      reason,
      count: data.count,
      sampleGameIds: data.sampleGameIds,
    })),
  };

  return { cards: combined, diagnostics };
}

export function selectCardsForSession(
  cards: TrainerCard[],
  options: {
    mode: 'all' | 'opening' | 'mistakes' | 'endgame';
    difficulty: TrainerDifficulty;
    colorFilter: PlayerColor | 'both';
    nowTs?: number;
  }
): TrainerCard[] {
  const now = options.nowTs ?? Date.now();
  let scoped = cards.filter((c) => options.colorFilter === 'both' || c.userColor === options.colorFilter);

  if (options.mode === 'opening') {
    scoped = scoped.filter((c) => c.kind === 'opening');
  } else if (options.mode === 'mistakes') {
    scoped = scoped.filter((c) => c.kind === 'mistake_tactic' || c.kind === 'defense' || c.mistakeCount > 0);
  } else if (options.mode === 'endgame') {
    scoped = scoped.filter((c) => c.kind === 'endgame');
  }

  let filtered: TrainerCard[];
  if (options.difficulty === 'beginner') {
    filtered = scoped.filter((c) => c.ply <= 8 || c.mistakeCount > 0);
  } else if (options.difficulty === 'intermediate') {
    filtered = scoped.filter((c) => c.ply >= 3 || c.kind !== 'opening');
  } else {
    filtered = scoped.filter((c) => c.ply >= 5 || c.mistakeCount > 0 || c.kind !== 'opening');
  }

  const pool = filtered.length > 0 ? filtered : scoped;

  return [...pool].sort((a, b) => {
    const aDue = a.nextDueAt <= now ? 1 : 0;
    const bDue = b.nextDueAt <= now ? 1 : 0;
    if (aDue !== bDue) return bDue - aDue;
    if (a.mistakeCount !== b.mistakeCount) return b.mistakeCount - a.mistakeCount;
    if ((b.cpLoss ?? 0) !== (a.cpLoss ?? 0)) return (b.cpLoss ?? 0) - (a.cpLoss ?? 0);
    return b.sourceGameIds.length - a.sourceGameIds.length;
  });
}

export function applyTrainerReview(
  card: TrainerCard,
  outcome: 'correct' | 'suboptimal' | 'wrong',
  now = Date.now()
): TrainerCard {
  const attempts = card.attempts + 1;
  let successes = card.successes;
  let streak = card.streak;
  let ease = card.ease;
  let intervalHours = 1;

  if (outcome === 'correct') {
    successes++;
    streak++;
    ease = Math.min(3.0, ease + 0.1);
    intervalHours = streak === 1 ? 12 : streak === 2 ? 36 : Math.round(24 * Math.pow(ease, streak - 1));
  } else if (outcome === 'suboptimal') {
    streak = Math.max(0, streak - 1);
    intervalHours = 6;
  } else {
    streak = 0;
    ease = Math.max(1.3, ease - 0.2);
    intervalHours = 0.25;
  }

  return {
    ...card,
    attempts,
    successes,
    streak,
    ease: Math.round(ease * 100) / 100,
    nextDueAt: now + intervalHours * 3600 * 1000,
    lastResult: outcome,
    updatedAt: now,
  };
}
