import { describe, expect, it } from 'vitest';
import { parseBestMoveLine, parseUciInfoLine, pvUciToSan } from '@/lib/engine/uciParser';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const BLACK_TO_MOVE_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('UCI parser', () => {
  it('parses centipawn info lines and flips score for Black to move', () => {
    const line = 'info depth 14 seldepth 19 multipv 1 score cp 45 nodes 12345 nps 54000 pv e7e5 g1f3 b8c6';
    const parsedWhite = parseUciInfoLine(line, 'w');
    expect(parsedWhite?.score).toEqual({ type: 'cp', value: 45 });
    expect(parsedWhite?.depth).toBe(14);
    expect(parsedWhite?.multipv).toBe(1);
    expect(parsedWhite?.pvUci).toEqual(['e7e5', 'g1f3', 'b8c6']);

    const parsedBlack = parseUciInfoLine(line, 'b');
    expect(parsedBlack?.score).toEqual({ type: 'cp', value: -45 });
  });

  it('parses mate scores correctly', () => {
    const line = 'info depth 18 multipv 2 score mate -3 pv d1h5 g6h5';
    const parsed = parseUciInfoLine(line, 'b');
    expect(parsed?.score).toEqual({ type: 'mate', value: 3 });
    expect(parsed?.multipv).toBe(2);
  });

  it('ignores non-score info lines and parses bestmove', () => {
    expect(parseUciInfoLine('info string NNUE evaluation using network', 'w')).toBeNull();
    expect(parseBestMoveLine('bestmove e2e4 ponder e7e5')).toEqual({
      bestmove: 'e2e4',
      ponder: 'e7e5',
    });
    expect(parseBestMoveLine('bestmove (none)')).toEqual({
      bestmove: null,
      ponder: null,
    });
  });

  it('converts UCI PV sequences into SAN cleanly', () => {
    expect(pvUciToSan(START_FEN, ['e2e4', 'e7e5', 'g1f3'])).toEqual(['e4', 'e5', 'Nf3']);
    expect(pvUciToSan(BLACK_TO_MOVE_FEN, ['c7c5', 'g1f3'])).toEqual(['c5', 'Nf3']);
  });
});
