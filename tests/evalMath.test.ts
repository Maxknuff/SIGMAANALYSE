import { describe, expect, it } from 'vitest';
import {
  detectMaterialSacrifice,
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

describe('evalMath: 8-tier classification, perspectives & Brilliant detection', () => {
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
    expect(winPercentForColor(whiteAdv, 'white') + winPercentForColor(whiteAdv, 'black')).toBeCloseTo(100, 5);
  });

  it('does NOT flip signs when Black makes a blunder', () => {
    const res = evaluateMoveLoss(
      { type: 'cp', value: -250 },
      { type: 'cp', value: 250 },
      'black',
      'h7h6',
      'd5e4'
    );
    expect(res.cpLoss).toBe(500);
    expect(res.classification).toBe('blunder');
  });

  it('classifies Okay distinctly between Good and Inaccuracy', () => {
    // Drop of ~7.5% win prob should land cleanly in 'ok'
    const res = evaluateMoveLoss(
      { type: 'cp', value: 100 },
      { type: 'cp', value: 10 },
      'white',
      'a2a3',
      'e2e4'
    );
    expect(res.winProbLoss).toBeGreaterThan(5.5);
    expect(res.winProbLoss).toBeLessThanOrEqual(9.5);
    expect(res.classification).toBe('ok');
  });

  it('detects a genuine tactical piece sacrifice (Greek Gift Bxh7+) as Brilliant', () => {
    // Classic Greek Gift setup: White bishop on d3 captures pawn on h7, Black king can capture back
    const fen = 'rnbq1rk1/ppp2ppp/4pn2/3p4/3P4/3BPN2/PPP2PPP/RNBQ1RK1 w - - 0 1';
    const sac = detectMaterialSacrifice(fen, 'd3h7');
    expect(sac.isSacrifice).toBe(true);
    expect(sac.sacrificedValue).toBeGreaterThanOrEqual(200);

    const res = evaluateMoveLoss(
      { type: 'cp', value: 80 },
      { type: 'cp', value: 380 },
      'white',
      'd3h7',
      'd3h7',
      {
        fenBefore: fen,
        pvLines: [
          { multipv: 1, depth: 16, score: { type: 'cp', value: 380 }, pvUci: ['d3h7'], pvSan: ['Bxh7+'] },
          { multipv: 2, depth: 16, score: { type: 'cp', value: 60 }, pvUci: ['b1c3'], pvSan: ['Nc3'] },
        ],
      }
    );
    expect(res.classification).toBe('brilliant');
    expect(res.brilliantReason).toBeDefined();
  });

  it('does NOT randomly mark an ordinary best move (e.g. 1. e4) as Brilliant', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(detectMaterialSacrifice(startFen, 'e2e4').isSacrifice).toBe(false);

    const res = evaluateMoveLoss(
      { type: 'cp', value: 25 },
      { type: 'cp', value: 30 },
      'white',
      'e2e4',
      'e2e4',
      { fenBefore: startFen }
    );
    expect(res.classification).toBe('best');
    expect(res.brilliantReason).toBeUndefined();
  });

  it('detects a genuine Black-perspective tactical sacrifice (...Bxh2+) as Brilliant', () => {
    const fen = 'rnbq1rk1/ppp2ppp/4p3/3p4/3P4/3BPN2/PPP2PPP/RNBQ1RK1 b - - 0 1';
    // Mirror Greek Gift for Black: bishop on d6 takes h2
    const blackFen = 'rnbq1rk1/ppp2ppp/3bpn2/3p4/3P4/4PN2/PPP2PPP/RNBQ1RK1 b - - 0 1';
    const sac = detectMaterialSacrifice(blackFen, 'd6h2');
    expect(sac.isSacrifice).toBe(true);
    const res = evaluateMoveLoss(
      { type: 'cp', value: -90 },
      { type: 'cp', value: -350 },
      'black',
      'd6h2',
      'd6h2',
      {
        fenBefore: blackFen,
        pvLines: [
          { multipv: 1, depth: 15, score: { type: 'cp', value: -350 }, pvUci: ['d6h2'], pvSan: ['Bxh2+'] },
          { multipv: 2, depth: 15, score: { type: 'cp', value: -40 }, pvUci: ['b8c6'], pvSan: ['Nc6'] },
        ],
      }
    );
    expect(res.classification).toBe('brilliant');
    expect(res.brilliantReason).toBeDefined();
    expect(fen.length).toBeGreaterThan(0);
  });

  it('rejects blunder sacrifices and trivially crushing positions as NOT Brilliant', () => {
    const fen = 'rnbq1rk1/ppp2ppp/4pn2/3p4/3P4/3BPN2/PPP2PPP/RNBQ1RK1 w - - 0 1';
    // Bad sacrifice: drops huge eval
    const blunder = evaluateMoveLoss(
      { type: 'cp', value: 50 },
      { type: 'cp', value: -450 },
      'white',
      'd3h7',
      'b1c3',
      { fenBefore: fen }
    );
    expect(blunder.classification).toBe('blunder');
    expect(blunder.brilliantReason).toBeUndefined();

    // Trivially crushing (+9.0): should NOT label ordinary piece offer Brilliant
    const trivial = evaluateMoveLoss(
      { type: 'cp', value: 900 },
      { type: 'cp', value: 920 },
      'white',
      'd3h7',
      'd3h7',
      { fenBefore: fen }
    );
    expect(trivial.classification).toBe('best');
    expect(trivial.brilliantReason).toBeUndefined();
  });

  it('handles forced mate transitions properly', () => {
    const allowed = evaluateMoveLoss({ type: 'cp', value: 20 }, { type: 'mate', value: -3 }, 'white', 'f2f3', 'g1f3');
    expect(allowed.allowedMate).toBe(true);
    expect(allowed.classification).toBe('blunder');

    const missed = evaluateMoveLoss({ type: 'mate', value: -2 }, { type: 'cp', value: 0 }, 'black', 'a7a6', 'd8h4');
    expect(missed.missedMate).toBe(true);
    expect(missed.classification).toBe('blunder');
  });

  it('ensures mutually exclusive 8-category sums exactly equal move count', () => {
    const sampleMove = (ply: number, cls: AnalyzedMove['classification']): AnalyzedMove => ({
      ply,
      moveNumber: Math.ceil(ply / 2),
      color: ply % 2 === 1 ? 'white' : 'black',
      san: 'e4',
      uci: 'e2e4',
      from: 'e2',
      to: 'e4',
      fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      evalBefore: { type: 'cp', value: 20 },
      evalAfter: { type: 'cp', value: 20 },
      bestMoveUci: 'e2e4',
      bestMoveSan: 'e4',
      cpLoss: cls === 'blunder' ? 400 : 10,
      winProbBefore: 52,
      winProbAfter: cls === 'blunder' ? 20 : 52,
      winProbLoss: cls === 'blunder' ? 32 : 0,
      classification: cls,
      depth: 14,
      pvLines: [],
      phase: 'opening',
      isUserMove: true,
      isCritical: cls === 'blunder' || cls === 'brilliant',
    });

    const list: AnalyzedMove[] = [
      sampleMove(1, 'brilliant'),
      sampleMove(3, 'best'),
      sampleMove(5, 'excellent'),
      sampleMove(7, 'good'),
      sampleMove(9, 'ok'),
      sampleMove(11, 'inaccuracy'),
      sampleMove(13, 'mistake'),
      sampleMove(15, 'blunder'),
    ];
    const s = summarizeMoves(list);
    const total = s.brilliant + s.best + s.excellent + s.good + s.ok + s.inaccuracy + s.mistake + s.blunder;
    expect(total).toBe(list.length);
    expect(s.brilliant).toBe(1);
    expect(s.ok).toBe(1);
    expect(formatScore({ type: 'mate', value: -2 })).toBe('-#2');
    expect(scoreToChartValue({ type: 'mate', value: 1 })).toBe(10);

    const cms = extractCriticalMoments(list);
    expect(cms.some((c) => c.kind === 'brilliant')).toBe(true);
  });
});
