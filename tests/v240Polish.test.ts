import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { LocalDatabase, computePgnHash, createDefaultSettings } from '../electron/database';
import { normalizeChessComGame } from '@/lib/chess/pgnParser';
import {
  TIMEFRAME_OPTIONS,
  computeTimeframeStats,
  formatRatingAxisTick,
} from '@/lib/stats/analytics';
import type { StoredAnalysis, StoredGame } from '@/types/chess';

function makeGame(
  idNum: number,
  endTimeSec: number,
  userRating: number,
  result: 'win' | 'resigned' | 'agreed',
  opponent: string
): StoredGame {
  const pgnRes = result === 'win' ? '1-0' : result === 'resigned' ? '0-1' : '1/2-1/2';
  return normalizeChessComGame(
    {
      url: `https://www.chess.com/game/live/${idNum}`,
      pgn: `[White "hero"]\n[Black "${opponent}"]\n[Result "${pgnRes}"]\n[ECO "C50"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ${pgnRes}`,
      end_time: endTimeSec,
      rules: 'chess',
      time_class: 'rapid',
      white: { username: 'hero', rating: userRating, result },
      black: {
        username: opponent,
        rating: 1350,
        result: result === 'win' ? 'resigned' : result === 'resigned' ? 'win' : 'agreed',
      },
    },
    'hero'
  )!;
}

describe('SIGMA-ANALYSE v2.4.0 polish & fixes', () => {
  it('defaults minimizeToTray to false, migrates legacy true once, and allows explicit opt-in afterwards', () => {
    expect(createDefaultSettings().minimizeToTray).toBe(false);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v240-'));
    const dbPath = path.join(tmpDir, 'sigma-analysis.db');
    try {
      // Seed a legacy DB where minimizeToTray was true and close_behavior_v240 has not run
      const seed = new LocalDatabase(dbPath);
      seed.saveSettings({ ...seed.getSettings(), minimizeToTray: true, favoriteOpenings: ['C50|Italian Game|white'] });
      seed.close();

      // Remove the migration marker to simulate an upgrade from v2.3.0
      const raw = new DatabaseSync(dbPath);
      raw.prepare(`DELETE FROM schema_meta WHERE key = 'close_behavior_v240'`).run();
      raw.close();

      // Reopen -> one-time migration flips minimizeToTray to false while preserving favoriteOpenings
      const upgraded = new LocalDatabase(dbPath);
      expect(upgraded.getSettings().minimizeToTray).toBe(false);
      expect(upgraded.getSettings().favoriteOpenings).toEqual(['C50|Italian Game|white']);

      // User explicitly re-enables tray mode -> reopening again MUST preserve their explicit choice
      upgraded.saveSettings({ ...upgraded.getSettings(), minimizeToTray: true });
      upgraded.close();

      const reopened = new LocalDatabase(dbPath);
      expect(reopened.getSettings().minimizeToTray).toBe(true);
      reopened.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('removes duplicate Heute filter and keeps rolling 24h as the first timeframe', () => {
    const keys = TIMEFRAME_OPTIONS.map((o) => o.key as string);
    expect(keys).not.toContain('today');
    expect(keys[0]).toBe('24h');
    expect(TIMEFRAME_OPTIONS[0].label).toContain('24');
    expect(keys).toEqual(['24h', '48h', '7d', '1m', '6m', '1y', 'all']);
  });

  it('plots multiple same-day games individually with real timestamps, clock times, and rating deltas', () => {
    const now = new Date(2026, 11, 27, 21, 0, 0, 0).getTime();
    const t0 = Math.floor(new Date(2026, 11, 26, 12, 0, 0, 0).getTime() / 1000); // baseline before window
    const t1 = Math.floor(new Date(2026, 11, 27, 10, 15, 0, 0).getTime() / 1000);
    const t2 = Math.floor(new Date(2026, 11, 27, 13, 42, 0, 0).getTime() / 1000);
    const t3 = Math.floor(new Date(2026, 11, 27, 19, 35, 0, 0).getTime() / 1000);

    const g0 = makeGame(1, t0, 1300, 'win', 'BaseOpp');
    const g1 = makeGame(2, t1, 1309, 'win', 'MorningOpp');
    const g2 = makeGame(3, t2, 1301, 'resigned', 'NoonOpp');
    const g3 = makeGame(4, t3, 1312, 'win', 'EveningOpp');

    const stats = computeTimeframeStats([g0, g1, g2, g3], new Map(), 'rapid', '24h', now);

    expect(stats.totalGames).toBe(3);
    expect(stats.hasMultipleGamesSameDay).toBe(true);
    expect(stats.ratingHistory.length).toBe(3);

    // Real timestamps strictly increasing and not collapsed to one point
    expect(stats.ratingHistory[0].timestampMs).toBe(t1 * 1000);
    expect(stats.ratingHistory[1].timestampMs).toBe(t2 * 1000);
    expect(stats.ratingHistory[2].timestampMs).toBe(t3 * 1000);
    expect(stats.ratingHistory[1].timestampMs - stats.ratingHistory[0].timestampMs).toBe((t2 - t1) * 1000);
    expect(stats.ratingHistory[2].timestampMs - stats.ratingHistory[1].timestampMs).toBe((t3 - t2) * 1000);

    // Clock times & rating deltas per game (including previous rating from before window!)
    expect(stats.ratingHistory[0].timeOnly).toContain('10:15');
    expect(stats.ratingHistory[0].previousRating).toBe(1300);
    expect(stats.ratingHistory[0].ratingDelta).toBe(9);
    expect(stats.ratingHistory[1].timeOnly).toContain('13:42');
    expect(stats.ratingHistory[1].previousRating).toBe(1309);
    expect(stats.ratingHistory[1].ratingDelta).toBe(-8);
    expect(stats.ratingHistory[2].timeOnly).toContain('19:35');
    expect(stats.ratingHistory[2].previousRating).toBe(1301);
    expect(stats.ratingHistory[2].ratingDelta).toBe(11);

    // Axis tick formatter includes time on short windows
    expect(formatRatingAxisTick(t1 * 1000, '24h', true)).toContain('10:15');
    expect(formatRatingAxisTick(t2 * 1000, '7d', true)).toContain('13:42');
  });

  it('computes move-weighted avgAcpl strictly in CP, separate from accuracy %, ignoring unanalyzed games', () => {
    const now = new Date(2026, 11, 27, 21, 0, 0, 0).getTime();
    const g1 = makeGame(11, Math.floor(now / 1000) - 7200, 1400, 'win', 'Opp1');
    const g2 = makeGame(12, Math.floor(now / 1000) - 3600, 1410, 'resigned', 'Opp2');
    const gUnanalyzed = makeGame(13, Math.floor(now / 1000) - 1800, 1402, 'win', 'Opp3');

    const mkAnalysis = (g: StoredGame, movesCount: number, acpl: number, accuracy: number): StoredAnalysis => ({
      gameId: g.id,
      profile: 'deep',
      pgnHash: computePgnHash(g.pgn),
      source: 'local_stockfish',
      engineVersion: 'Stockfish 19',
      engineName: 'Stockfish 19',
      intensity: 'standard',
      depth: 14,
      moveTimeMs: 0,
      multiPv: 2,
      analyzedAt: now,
      moves: [],
      criticalMoments: [],
      whiteSummary: { movesCount, acpl, accuracyEstimate: accuracy, brilliant: 0, best: 0, excellent: 0, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      blackSummary: { movesCount, acpl: 50, accuracyEstimate: 70, brilliant: 0, best: 0, excellent: 0, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      userSummary: { movesCount, acpl, accuracyEstimate: accuracy, brilliant: 0, best: 0, excellent: 0, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      opponentSummary: { movesCount, acpl: 50, accuracyEstimate: 70, brilliant: 0, best: 0, excellent: 0, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      phaseStatsUser: {
        opening: { moves: movesCount, acpl, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
        middlegame: { moves: 0, acpl: 0, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
        endgame: { moves: 0, acpl: 0, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
      },
    });

    const map = new Map<string, StoredAnalysis>([
      [g1.id, mkAnalysis(g1, 10, 40, 88.0)], // 400 CP sum
      [g2.id, mkAnalysis(g2, 30, 120, 62.0)], // 3600 CP sum
    ]);
    // Weighted avgAcpl = (400 + 3600) / (10 + 30) = 100 CP
    const stats = computeTimeframeStats([g1, g2, gUnanalyzed], map, 'rapid', 'all', now);
    expect(stats.totalGames).toBe(3);
    expect(stats.analyzedGames).toBe(2);
    expect(stats.totalEvaluatedMoves).toBe(40);
    expect(stats.avgAcpl).toBe(100);
    expect(stats.avgAccuracyEstimate).toBe(75.0);
  });
});
