import { describe, expect, it } from 'vitest';
import {
  evaluateMoveLoss,
  extractCriticalMoments,
  formatScore,
  normalizeScoreToWhite,
  scoreToChartValue,
  summarizeMoves,
  winPercentForColor,
  winPercentWhite,
} from '@/lib/chess/evalMath';
import type { AnalyzedMove } from '@/types/chess';

describe('evalMath perspective & sign correctness', () => {
  it('normalizes Stockfish side-to-move scores to White perspective accurately', () => {
    expect(normalizeScoreToWhite({ type: 'cp', value: 150 }, 'w')).toEqual({ type: 'cp', value: 150 });
    expect(normalizeScoreToWhite({ type: 'cp', value: 150 }, 'b')).toEqual({ type: 'cp', value: -150 });
    expect(normalizeScoreToWhite({ type: 'cp', value: -200 }, 'b')).toEqual({ type: 'cp', value: 200 });
    expect(normalizeScoreToWhite({ type: 'mate', value: 3 }, 'b')).toEqual({ type: 'mate', value: -3 });
    expect(normalizeScoreToWhite({ type: 'mate', value: -2 }, 'b')).toEqual({ type: 'mate', value: 2 });
    expect(normalizeScoreToWhite({ type: 'cp', value: 0 }, 'b').value).toBe(0);
  });

  it('computes win probability symmetrically for White and Black', () => {
    expect(Math.round(winPercentWhite({ type: 'cp', value: 0 }))).toBe(50);
    const whiteAdv = { type: 'cp' as const, value: 300 };
    const wProb = winPercentForColor(whiteAdv, 'white');
    const bProb = winPercentForColor(whiteAdv, 'black');
    expect(wProb).toBeGreaterThan(70);
    expect(wProb + bProb).toBeCloseTo(100, 5);
  });

  it('does NOT flip signs when Black makes a blunder', () => {
    // Before move: Black is winning (-2.50 from White's perspective).
    // After Black's blunder: White is winning (+2.50 from White's perspective).
    const res = evaluateMoveLoss(
      { type: 'cp', value: -250 },
      { type: 'cp', value: 250 },
      'black',
      'h7h6',
      'd5e4'
    );
    expect(res.cpLoss).toBe(500);
    expect(res.winProbBefore).toBeGreaterThan(70);
    expect(res.winProbAfter).toBeLessThan(30);
    expect(res.classification).toBe('blunder');
  });

  it('recognizes a strong Black move accurately', () => {
    // Position stays -1.80 for Black before and after Black plays the best move
    const res = evaluateMoveLoss(
      { type: 'cp', value: -180 },
      { type: 'cp', value: -185 },
      'black',
      'e5d4',
      'e5d4'
    );
    expect(res.cpLoss).toBe(0);
    expect(res.classification).toBe('best');
  });

  it('handles forced mate transitions properly', () => {
    // White allows forced mate in 3 for Black
    const allowed = evaluateMoveLoss(
      { type: 'cp', value: 20 },
      { type: 'mate', value: -3 },
      'white',
      'f2f3',
      'g1f3'
    );
    expect(allowed.allowedMate).toBe(true);
    expect(allowed.classification).toBe('blunder');

    // Black misses forced mate in 2 and drops to equal position
    const missed = evaluateMoveLoss(
      { type: 'mate', value: -2 },
      { type: 'cp', value: 0 },
      'black',
      'a7a6',
      'd8h4'
    );
    expect(missed.missedMate).toBe(true);
    expect(missed.classification).toBe('blunder');
  });

  it('formats cp and mate scores cleanly', () => {
    expect(formatScore({ type: 'cp', value: 125 })).toBe('+1.25');
    expect(formatScore({ type: 'cp', value: -40 })).toBe('-0.40');
    expect(formatScore({ type: 'mate', value: 4 })).toBe('#4');
    expect(formatScore({ type: 'mate', value: -2 })).toBe('-#2');
    expect(scoreToChartValue({ type: 'mate', value: -1 })).toBe(-10);
  });

  it('summarizes accuracy estimate and extracts critical moments deterministically', () => {
    const sampleMove: AnalyzedMove = {
      ply: 20,
      moveNumber: 10,
      color: 'black',
      san: 'h6',
      uci: 'h7h6',
      from: 'h7',
      to: 'h6',
      fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 10',
      fenAfter: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 11',
      evalBefore: { type: 'cp', value: -300 },
      evalAfter: { type: 'cp', value: 200 },
      bestMoveUci: 'd5e4',
      bestMoveSan: 'dxe4',
      cpLoss: 500,
      winProbBefore: 75,
      winProbAfter: 32,
      winProbLoss: 43,
      classification: 'blunder',
      depth: 12,
      pvLines: [],
      phase: 'middlegame',
      isUserMove: true,
      isCritical: true,
    };

    const summary = summarizeMoves([sampleMove]);
    expect(summary.blunder).toBe(1);
    expect(summary.acpl).toBe(500);
    expect(summary.accuracyEstimate).toBeLessThan(30);

    const moments = extractCriticalMoments([sampleMove]);
    expect(moments.length).toBe(1);
    expect(moments[0].kind).toBe('thrown_advantage');
    expect(moments[0].summary).toContain('dxe4');
  });
});
