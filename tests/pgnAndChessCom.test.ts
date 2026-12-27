import { describe, expect, it } from 'vitest';
import {
  normalizeChessComGame,
  normalizeManualPgnGame,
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

describe('PGN & Chess.com game normalization', () => {
  it('identifies color, opponent, ratings and result correctly when user is White', () => {
    const game = normalizeChessComGame(
      {
        url: 'https://www.chess.com/game/live/123456',
        pgn: SAMPLE_PGN,
        time_control: '180+2',
        end_time: 1765368000,
        rated: true,
        rules: 'chess',
        time_class: 'blitz',
        white: { username: 'MaxPlayer', rating: 1420, result: 'resigned' },
        black: { username: 'Opponent42', rating: 1455, result: 'win' },
      },
      'maxplayer'
    );

    expect(game).not.toBeNull();
    expect(game!.userColor).toBe('white');
    expect(game!.opponentName).toBe('Opponent42');
    expect(game!.userRating).toBe(1420);
    expect(game!.opponentRating).toBe(1455);
    expect(game!.result).toBe('loss');
    expect(game!.timeClass).toBe('blitz');
    expect(game!.isStandardVariant).toBe(true);
    expect(game!.eco).toBe('C50');
    expect(game!.moveCount).toBe(5);
  });

  it('identifies color and win result correctly when user is Black', () => {
    const game = normalizeChessComGame(
      {
        url: 'https://www.chess.com/game/live/987654',
        pgn: SAMPLE_PGN,
        time_control: '180+2',
        end_time: 1765368000,
        rules: 'chess',
        time_class: 'blitz',
        white: { username: 'MaxPlayer', rating: 1420, result: 'checkmated' },
        black: { username: 'Opponent42', rating: 1455, result: 'win' },
      },
      'Opponent42'
    );

    expect(game).not.toBeNull();
    expect(game!.userColor).toBe('black');
    expect(game!.opponentName).toBe('MaxPlayer');
    expect(game!.result).toBe('win');
  });

  it('flags non-standard variants (e.g. chess960) cleanly', () => {
    const game = normalizeChessComGame(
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

    expect(game).not.toBeNull();
    expect(game!.isStandardVariant).toBe(false);
    expect(game!.rules).toBe('chess960');
  });

  it('parses multi-PGN imports and handles invalid PGN gracefully', () => {
    const multi = `${SAMPLE_PGN}\n\n[Event "Game 2"]\n[White "MaxPlayer"]\n[Black "Other"]\n[Result "1-0"]\n\n1. d4 d5 2. c4 e6 1-0`;
    const chunks = splitMultiPgn(multi);
    expect(chunks.length).toBe(2);

    const parsed = normalizeManualPgnGame(chunks[1], 'maxplayer');
    expect(parsed.error).toBeUndefined();
    expect(parsed.game?.result).toBe('win');
    expect(parsed.game?.openingName).toContain('Damengambit');

    const invalid = parsePgnMoves('1. e4 e99 invalid');
    expect(invalid.moves.length).toBe(0);
    expect(invalid.error).toBeDefined();
  });
});
