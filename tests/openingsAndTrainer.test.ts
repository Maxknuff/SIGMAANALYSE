import { describe, expect, it } from 'vitest';
import { lookupOpeningByMoves, parseEcoUrlName } from '@/lib/openings/ecoDatabase';
import { computeOpeningStats } from '@/lib/stats/analytics';
import { applyTrainerReview, buildTrainerCardsFromGames } from '@/lib/openings/trainerBuilder';
import { normalizeManualPgnGame } from '@/lib/chess/pgnParser';

describe('Openings & Repertoire Trainer', () => {
  it('matches known ECO lines accurately without inventing unknown openings', () => {
    expect(lookupOpeningByMoves(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'])?.eco).toBe('B90');
    expect(lookupOpeningByMoves(['h3', 'a6', 'g4'])).toBeNull();
    expect(parseEcoUrlName('https://www.chess.com/openings/Caro-Kann-Defense-Advance-Variation')).toBe(
      'Caro Kann Defense Advance Variation'
    );
  });

  it('marks small samples honestly in opening statistics', () => {
    const g1 = normalizeManualPgnGame(
      '[White "Max"]\n[Black "A"]\n[Result "1-0"]\n[ECO "C50"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0',
      'max'
    ).game!;
    const g2 = normalizeManualPgnGame(
      '[White "Max"]\n[Black "B"]\n[Result "1-0"]\n[ECO "C50"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0',
      'max'
    ).game!;

    const stats = computeOpeningStats([g1, g2], new Map(), 'white', 5);
    expect(stats.length).toBe(1);
    expect(stats[0].games).toBe(2);
    expect(stats[0].scoreRate).toBe(100);
    expect(stats[0].smallSample).toBe(true);
  });

  it('builds personalized trainer cards and updates spaced repetition intervals', () => {
    const g1 = normalizeManualPgnGame(
      '[White "Max"]\n[Black "A"]\n[Result "1-0"]\n[ECO "B10"]\n\n1. e4 c6 2. d4 d5 3. e5 Bf5 1-0',
      'max'
    ).game!;

    const cards = buildTrainerCardsFromGames([g1], new Map(), [], { maxPly: 6, minVisits: 1 });
    expect(cards.length).toBe(3); // White's first 3 moves
    const first = cards[0];
    expect(first.userColor).toBe('white');
    expect(first.expectedMoves.length).toBeGreaterThan(0);

    const reviewed = applyTrainerReview(first, 'correct', 1000);
    expect(reviewed.attempts).toBe(1);
    expect(reviewed.successes).toBe(1);
    expect(reviewed.streak).toBe(1);
    expect(reviewed.nextDueAt).toBeGreaterThan(1000);

    const wrong = applyTrainerReview(reviewed, 'wrong', 2000);
    expect(wrong.streak).toBe(0);
    expect(wrong.lastResult).toBe('wrong');
  });
});
