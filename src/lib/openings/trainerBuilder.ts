import type {
  PlayerColor,
  StoredAnalysis,
  StoredGame,
  TrainerCard,
  TrainerExpectedMove,
} from '@/types/chess';
import { hashString, parsePgnMoves } from '@/lib/chess/pgnParser';

export interface RepertoireTreeNode {
  fen: string;
  ply: number;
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
 * Build personalized opening trainer flashcards exclusively from the user's own imported games
 * and (when available) Stockfish analyses. Positions with recurring mistakes are prioritized!
 */
export function buildTrainerCardsFromGames(
  games: StoredGame[],
  analysesByGameId: Map<string, StoredAnalysis>,
  existingCards: TrainerCard[] = [],
  options: { maxPly?: number; minVisits?: number } = {}
): TrainerCard[] {
  const maxPly = options.maxPly ?? 14;
  const minVisits = options.minVisits ?? 1;

  const existingMap = new Map(existingCards.map((c) => [c.id, c]));
  const nodeMap = new Map<string, RepertoireTreeNode>();

  const standardGames = games.filter((g) => g.isStandardVariant && g.pgn);

  for (const game of standardGames) {
    const parsed = parsePgnMoves(game.pgn);
    if (parsed.moves.length === 0) continue;

    const analysis = analysesByGameId.get(game.id);
    const analyzedByPly = new Map<number, StoredAnalysis['moves'][number]>();
    if (analysis) {
      for (const am of analysis.moves) {
        analyzedByPly.set(am.ply, am);
      }
    }

    const limit = Math.min(maxPly, parsed.moves.length);
    for (let i = 0; i < limit; i++) {
      const m = parsed.moves[i];
      if (m.color !== game.userColor) continue;

      const fenKey = m.fenBefore.split(' ').slice(0, 4).join(' ');
      const nodeKey = `${game.ownerUsername}|${game.userColor}|${fenKey}`;

      let node = nodeMap.get(nodeKey);
      if (!node) {
        node = {
          fen: m.fenBefore,
          ply: m.ply,
          userColor: game.userColor,
          eco: game.eco || '—',
          openingName: game.openingName || 'Unbekannte Eröffnung',
          moveHistorySan: parsed.sanList.slice(0, i),
          moves: new Map(),
          mistakeCount: 0,
          sourceGameIds: new Set(),
        };
        nodeMap.set(nodeKey, node);
      }

      node.sourceGameIds.add(game.id);
      if (node.openingName === 'Unbekannte Eröffnung' && game.openingName !== 'Unbekannte Eröffnung') {
        node.openingName = game.openingName;
        node.eco = game.eco || node.eco;
      }

      const moveEntry = node.moves.get(m.uci) ?? {
        uci: m.uci,
        san: m.san,
        count: 0,
        wins: 0,
        draws: 0,
        losses: 0,
      };
      moveEntry.count++;
      if (game.result === 'win') moveEntry.wins++;
      else if (game.result === 'draw') moveEntry.draws++;
      else moveEntry.losses++;
      node.moves.set(m.uci, moveEntry);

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
  }

  const now = Date.now();
  const cards: TrainerCard[] = [];

  for (const [nodeKey, node] of nodeMap.entries()) {
    const visits = node.sourceGameIds.size;
    // Always keep mistake positions even from 1 game; otherwise honor minVisits
    if (visits < minVisits && node.mistakeCount === 0) continue;

    // Skip trivial ply-1 positions where we only want deeper lines if user already has plenty of cards
    const expectedMoves: TrainerExpectedMove[] = Array.from(node.moves.values())
      .sort((a, b) => b.count - a.count)
      .map((entry) => ({
        uci: entry.uci,
        san: entry.san,
        count: entry.count,
        winRate: Math.round(((entry.wins + entry.draws * 0.5) / entry.count) * 100),
        isEngineBest: node.bestEngineMoveUci ? entry.uci === node.bestEngineMoveUci : undefined,
      }));

    // Ensure engine best move is surfaced as a candidate when user made mistakes here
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
    const ownerUsername = nodeKey.split('|')[0];

    cards.push({
      id,
      ownerUsername,
      fen: node.fen,
      userColor: node.userColor,
      eco: node.eco,
      openingName: node.openingName,
      ply: node.ply,
      moveHistorySan: node.moveHistorySan,
      expectedMoves,
      bestEngineMoveUci: node.bestEngineMoveUci,
      bestEngineMoveSan: node.bestEngineMoveSan,
      evalBefore: node.evalBefore,
      mistakeCount: node.mistakeCount,
      sourceGameIds: Array.from(node.sourceGameIds).slice(0, 10),
      attempts: prev?.attempts ?? 0,
      successes: prev?.successes ?? 0,
      streak: prev?.streak ?? 0,
      ease: prev?.ease ?? 2.5,
      nextDueAt: prev?.nextDueAt ?? (node.mistakeCount > 0 ? now - 1000 : now),
      lastResult: prev?.lastResult,
      updatedAt: now,
    });
  }

  // Prioritize recurring mistakes and frequently reached positions
  cards.sort((a, b) => {
    if (b.mistakeCount !== a.mistakeCount) return b.mistakeCount - a.mistakeCount;
    return b.sourceGameIds.length - a.sourceGameIds.length || a.ply - b.ply;
  });

  return cards.slice(0, 300);
}

/**
 * Filter and rank cards for a training session by difficulty level and spaced repetition due time.
 */
export function selectCardsForDifficulty(
  cards: TrainerCard[],
  difficulty: TrainerDifficulty,
  colorFilter: PlayerColor | 'both' = 'both'
): TrainerCard[] {
  const scoped = cards.filter((c) => colorFilter === 'both' || c.userColor === colorFilter);
  const now = Date.now();

  let filtered: TrainerCard[];
  if (difficulty === 'beginner') {
    filtered = scoped.filter((c) => c.ply <= 6 || c.mistakeCount > 0);
  } else if (difficulty === 'intermediate') {
    filtered = scoped.filter((c) => c.ply >= 3 && c.ply <= 10);
  } else {
    filtered = scoped.filter((c) => c.ply >= 5 || c.mistakeCount > 0);
  }

  const pool = filtered.length > 0 ? filtered : scoped;

  return [...pool].sort((a, b) => {
    const aDue = a.nextDueAt <= now ? 1 : 0;
    const bDue = b.nextDueAt <= now ? 1 : 0;
    if (aDue !== bDue) return bDue - aDue;
    if (a.mistakeCount !== b.mistakeCount) return b.mistakeCount - a.mistakeCount;
    if (a.nextDueAt !== b.nextDueAt) return a.nextDueAt - b.nextDueAt;
    return b.sourceGameIds.length - a.sourceGameIds.length;
  });
}

/**
 * Update spaced-repetition scheduling after a user answers a trainer position.
 */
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
    intervalHours = 0.25; // Retry in ~15 minutes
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
