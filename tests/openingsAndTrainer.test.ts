import { describe, expect, it } from 'vitest';
import { lookupOpeningByMoves } from '@/lib/openings/ecoDatabase';
import { findEncyclopediaEntry } from '@/lib/openings/openingEncyclopedia';
import { computeOpeningStats } from '@/lib/stats/analytics';
import { applyTrainerReview, buildTrainerDataFromGames } from '@/lib/openings/trainerBuilder';
import { normalizeManualPgnGame } from '@/lib/chess/pgnParser';
import type { StoredAnalysis } from '@/types/chess';

describe('Opening Encyclopedia & Repaired Training System', () => {
  it('matches encyclopedia entries by name and ECO without fabricating unknown ones', () => {
    expect(findEncyclopediaEntry('C50', 'Italienische Partie')?.id).toBe('italian');
    expect(findEncyclopediaEntry('B90', 'Sicilian Defense Najdorf')?.id).toBe('sicilian');
    expect(findEncyclopediaEntry('C02', 'French Advance')?.id).toBe('french');
    expect(findEncyclopediaEntry('D02', 'London System')?.id).toBe('london');
    expect(findEncyclopediaEntry('Z99', 'Completely Unknown Opening')).toBeNull();
    expect(lookupOpeningByMoves(['e4', 'c6', 'd4', 'd5'])?.eco).toBe('B10');
  });

  it('includes ALL eligible games in training even when >= 25 games exist (fixes old minVisits=2 bug)', () => {
    const games = [];
    for (let i = 0; i < 25; i++) {
      // Every game plays a legal distinct opening move order so old minVisits=2 would have dropped rare lines!
      const reply1 = i % 2 === 0 ? 'e5' : 'c5';
      const reply2 = i % 3 === 0 ? 'Nc6' : 'd6';
      const reply3 = i % 2 === 0 ? 'exd4' : 'cxd4';
      const pgn = `[Event "G${i}"]\n[White "Max"]\n[Black "Opp${i}"]\n[Result "1-0"]\n\n1. e4 ${reply1} 2. Nf3 ${reply2} 3. d4 ${reply3} 1-0`;
      const g = normalizeManualPgnGame(pgn, 'max').game;
      if (g) games.push({ ...g, id: `g-${i}` });
    }
    // Add 1 variant game that MUST appear in diagnostics excludedReasons
    const variantGame = {
      ...games[0],
      id: 'var-1',
      isStandardVariant: false,
      rules: 'chess960',
    };

    const { cards, diagnostics } = buildTrainerDataFromGames([...games, variantGame], new Map());
    expect(diagnostics.importedGames).toBe(26);
    expect(diagnostics.eligibleGames).toBe(25);
    expect(diagnostics.processedGames).toBe(25);
    expect(diagnostics.excludedReasons.length).toBe(1);
    expect(diagnostics.excludedReasons[0].count).toBe(1);
    expect(cards.length).toBeGreaterThan(0);
  });

  it('generates mistake/tactic and endgame trainer cards from analyzed games', () => {
    const g = normalizeManualPgnGame(
      '[White "Max"]\n[Black "Opp"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 0-1',
      'max'
    ).game!;

    const fakeAnalysis: StoredAnalysis = {
      gameId: g.id,
      source: 'local_stockfish',
      engineVersion: 'Stockfish 19',
      engineName: 'Stockfish 19',
      intensity: 'standard',
      depth: 14,
      moveTimeMs: 0,
      multiPv: 3,
      analyzedAt: Date.now(),
      moves: [
        {
          ply: 7,
          moveNumber: 4,
          color: 'white',
          san: 'Ng5',
          uci: 'f3g5',
          from: 'f3',
          to: 'g5',
          fenBefore: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
          fenAfter: 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4',
          evalBefore: { type: 'cp', value: 40 },
          evalAfter: { type: 'cp', value: -210 },
          bestMoveUci: 'd2d3',
          bestMoveSan: 'd3',
          cpLoss: 250,
          winProbBefore: 54,
          winProbAfter: 30,
          winProbLoss: 24,
          classification: 'mistake',
          depth: 14,
          pvLines: [],
          phase: 'middlegame',
          isUserMove: true,
          isCritical: true,
        },
      ],
      criticalMoments: [],
      whiteSummary: { movesCount: 1, acpl: 250, accuracyEstimate: 50, brilliant: 0, best: 0, excellent: 0, good: 0, ok: 0, inaccuracy: 0, mistake: 1, blunder: 0 },
      blackSummary: { movesCount: 0, acpl: 0, accuracyEstimate: 0, brilliant: 0, best: 0, excellent: 0, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      userSummary: { movesCount: 1, acpl: 250, accuracyEstimate: 50, brilliant: 0, best: 0, excellent: 0, good: 0, ok: 0, inaccuracy: 0, mistake: 1, blunder: 0 },
      opponentSummary: { movesCount: 0, acpl: 0, accuracyEstimate: 0, brilliant: 0, best: 0, excellent: 0, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      phaseStatsUser: {
        opening: { moves: 0, acpl: 0, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
        middlegame: { moves: 1, acpl: 250, brilliant: 0, inaccuracies: 0, mistakes: 1, blunders: 0 },
        endgame: { moves: 0, acpl: 0, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
      },
    };

    const { cards, diagnostics } = buildTrainerDataFromGames([g], new Map([[g.id, fakeAnalysis]]));
    expect(diagnostics.analyzedGames).toBe(1);
    expect(diagnostics.mistakeCards).toBe(1);
    const mistakeCard = cards.find((c) => c.kind === 'mistake_tactic');
    expect(mistakeCard?.bestEngineMoveSan).toBe('d3');

    const reviewed = applyTrainerReview(mistakeCard!, 'correct', 1000);
    expect(reviewed.streak).toBe(1);
    expect(reviewed.nextDueAt).toBeGreaterThan(1000);
  });

  it('marks small samples honestly in opening statistics', () => {
    const g1 = normalizeManualPgnGame('[White "Max"]\n[Black "A"]\n[Result "1-0"]\n[ECO "C50"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0', 'max').game!;
    const stats = computeOpeningStats([g1], new Map(), 'white', 5);
    expect(stats[0].smallSample).toBe(true);
  });
});
