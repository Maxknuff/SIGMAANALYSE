import { describe, expect, it } from 'vitest';
import {
  extractPgnAnnotationMeta,
  normalizeChessComGame,
  normalizeManualPgnGame,
  parseClockTagSeconds,
  parseEvalTagValue,
  parsePgnMoves,
  splitMultiPgn,
} from '@/lib/chess/pgnParser';

const SAMPLE_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.10"]
[White "MaxPlayer"]
[Black "Opponent42"]
[Result "0-1"]
[WhiteElo "1420"]
[BlackElo "1455"]
[TimeControl "180+2"]
[ECO "C50"]
[ECOUrl "https://www.chess.com/openings/Italian-Game"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6 5. O-O d6 0-1`;

const ANNOTATED_PGN = `[Event "Rated Rapid game"]
[Site "https://www.chess.com/game/live/12345"]
[White "MaxPlayer"]
[Black "Rival"]
[Result "1-0"]

1. e4 {[%eval 0.30] [%clk 0:09:58] Guter Auftakt} 1... e5 {[%eval 0.25] [%clk 0:09:57]} 2. Nf3 {[%eval #3] [%clk 0:09:55]} 1-0`;

describe('PGN & Chess.com normalization + annotation honesty', () => {
  it('labels plain Chess.com archive games as chesscom_game_only', () => {
    const g = normalizeChessComGame(
      {
        url: 'https://www.chess.com/game/live/123456',
        pgn: SAMPLE_PGN,
        time_control: '180+2',
        end_time: 1765368000,
        rules: 'chess',
        time_class: 'blitz',
        white: { username: 'MaxPlayer', rating: 1420, result: 'resigned' },
        black: { username: 'Opponent42', rating: 1455, result: 'win' },
      },
      'maxplayer'
    );
    expect(g).not.toBeNull();
    expect(g!.dataSourceLabel).toBe('chesscom_game_only');
    expect(g!.hasChessComAnnotations).toBe(false);
    expect(g!.result).toBe('loss');
    expect(g!.userColor).toBe('white');
  });

  it('detects [%eval], [%clk] and comments honestly as chesscom_annotated_pgn', () => {
    expect(parseEvalTagValue('0.35')).toEqual({ type: 'cp', value: 35 });
    expect(parseEvalTagValue('-1.5')).toEqual({ type: 'cp', value: -150 });
    expect(parseEvalTagValue('#-3')).toEqual({ type: 'mate', value: -3 });
    expect(parseClockTagSeconds('0:09:58')).toBe(598);

    const meta = extractPgnAnnotationMeta(ANNOTATED_PGN);
    expect(meta.hasEvalTags).toBe(true);
    expect(meta.hasClockTags).toBe(true);
    expect(meta.hasComments).toBe(true);
    expect(meta.evalCount).toBe(3);

    const parsed = parsePgnMoves(ANNOTATED_PGN);
    expect(parsed.moves[0].evalTagWhite).toEqual({ type: 'cp', value: 30 });
    expect(parsed.moves[0].clockSeconds).toBe(598);
    expect(parsed.moves[0].comment).toContain('Guter Auftakt');

    const manual = normalizeManualPgnGame(ANNOTATED_PGN, 'maxplayer');
    expect(manual.game?.hasChessComAnnotations).toBe(true);
    expect(manual.game?.dataSourceLabel).toBe('chesscom_annotated_pgn');
  });

  it('handles non-standard variants and invalid PGN cleanly', () => {
    const varGame = normalizeChessComGame(
      {
        url: 'https://www.chess.com/game/live/555',
        rules: 'chess960',
        time_class: 'blitz',
        end_time: 1765368000,
        white: { username: 'MaxPlayer', rating: 1400, result: 'win' },
        black: { username: 'Bot', rating: 1400, result: 'resigned' },
      },
      'maxplayer'
    );
    expect(varGame?.isStandardVariant).toBe(false);

    const multi = `${SAMPLE_PGN}\n\n[Event "Game 2"]\n[White "MaxPlayer"]\n[Black "Other"]\n[Result "1-0"]\n\n1. d4 d5 2. c4 e6 1-0`;
    expect(splitMultiPgn(multi).length).toBe(2);
    expect(parsePgnMoves('1. e4 e99 invalid').error).toBeDefined();
  });
});
