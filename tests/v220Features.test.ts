import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DB_SCHEMA_VERSION,
  DETAILED_WINDOW_LIMIT,
  LocalDatabase,
  computePgnHash,
} from '../electron/database';
import { normalizeChessComGame } from '@/lib/chess/pgnParser';
import { computeTimeframeStats } from '@/lib/stats/analytics';
import { buildAnnotatedPgn, buildStandaloneShareHtml } from '@/lib/share/exportGameShare';
import type { StoredAnalysis, StoredGame } from '@/types/chess';

function makeGame(
  idNum: number,
  owner: string,
  opp: string,
  endTimeSec: number,
  userRating: number,
  result: 'win' | 'resigned' | 'agreed',
  timeClass: 'rapid' | 'blitz' | 'bullet' = 'rapid',
  userColor: 'white' | 'black' = 'white'
): StoredGame {
  const whiteName = userColor === 'white' ? owner : opp;
  const blackName = userColor === 'white' ? opp : owner;
  const pgnRes =
    result === 'agreed'
      ? '1/2-1/2'
      : (result === 'win' && userColor === 'white') || (result === 'resigned' && userColor === 'black')
      ? '1-0'
      : '0-1';

  return normalizeChessComGame(
    {
      url: `https://www.chess.com/game/live/${idNum}`,
      pgn: `[White "${whiteName}"]\n[Black "${blackName}"]\n[Result "${pgnRes}"]\n[ECO "B01"]\n\n1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 ${pgnRes}`,
      end_time: endTimeSec,
      rules: 'chess',
      time_class: timeClass,
      white: {
        username: whiteName,
        rating: userColor === 'white' ? userRating : 1300,
        result: userColor === 'white' ? result : result === 'win' ? 'resigned' : result === 'resigned' ? 'win' : 'agreed',
      },
      black: {
        username: blackName,
        rating: userColor === 'black' ? userRating : 1300,
        result: userColor === 'black' ? result : result === 'win' ? 'resigned' : result === 'resigned' ? 'win' : 'agreed',
      },
    },
    owner
  )!;
}

describe('SIGMA-ANALYSE v2.2.0 features', () => {
  it('supports unlimited games (> 500), fast opponent search, Top-10 window, and deduplicated notifications', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v220-'));
    const dbPath = path.join(tmpDir, 'sigma-analysis.db');
    try {
      const db = new LocalDatabase(dbPath);
      expect(DB_SCHEMA_VERSION).toBeGreaterThanOrEqual(4);
      expect(DETAILED_WINDOW_LIMIT).toBe(10);
      db.saveSettings({ ...db.getSettings(), username: 'withoutmax' });

      // Insert 560 games (> old 500 cap!) including specific opponent "Tenere"
      const batch: StoredGame[] = [];
      const baseTs = 1730000000;
      for (let i = 0; i < 560; i++) {
        const opp = i === 12 ? 'TenereMaster' : i === 420 ? 'tenere_de' : `Opp${i}`;
        batch.push(makeGame(10000 + i, 'withoutmax', opp, baseTs + i * 60, 1200 + (i % 150), i % 2 === 0 ? 'win' : 'resigned', 'rapid', i % 3 === 0 ? 'black' : 'white'));
      }
      const res = db.upsertGames(batch);
      expect(res.inserted).toBe(560);
      expect(db.getGames('withoutmax').length).toBe(560);

      // Search by opponent name "Tenere" (case-insensitive)
      const hits = db.searchGames('withoutmax', 'Tenere', 10);
      expect(hits.length).toBe(2);
      expect(hits.every((h) => h.opponentName.toLowerCase().includes('tenere'))).toBe(true);

      // Top 10 eligible returns strictly newest 10
      const top10 = db.getTopEligibleGameIds('withoutmax', DETAILED_WINDOW_LIMIT);
      expect(top10.length).toBe(10);
      expect(top10[0]).toBe('cc:https://www.chess.com/game/live/10559');

      // Notifications deduplication & read/delete lifecycle
      const n1 = db.addNotification({
        id: 'brilliant:g1:14',
        kind: 'brilliant',
        title: 'Brilliant entdeckt!',
        body: 'vs. TenereMaster — 8. Bxh7+',
        gameId: hits[0].id,
        ply: 14,
        moveLabel: '8. Bxh7+',
        createdAt: Date.now(),
      });
      const n1Dup = db.addNotification({
        id: 'brilliant:g1:14',
        kind: 'brilliant',
        title: 'Brilliant entdeckt!',
        body: 'Duplicate',
        createdAt: Date.now(),
      });
      expect(n1).toBe(true);
      expect(n1Dup).toBe(false);

      const list1 = db.getNotifications(10);
      expect(list1.length).toBe(1);
      expect(list1[0].read).toBe(false);
      expect(list1[0].ply).toBe(14);

      db.markNotificationRead('brilliant:g1:14');
      expect(db.getNotifications(10)[0].read).toBe(true);

      db.deleteNotification('brilliant:g1:14');
      expect(db.getNotifications(10).length).toBe(0);

      db.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('filters rolling 24h window, computes exact Elo delta, and counts accuracy strictly over analyzed games', () => {
    // Anchor at local 2026-12-27 14:00:00
    const now = new Date(2026, 11, 27, 14, 0, 0, 0).getTime();
    const todayMorning = Math.floor(new Date(2026, 11, 27, 9, 0, 0, 0).getTime() / 1000);
    const yesterdayEvening = Math.floor(new Date(2026, 11, 26, 20, 0, 0, 0).getTime() / 1000); // within rolling 24h!
    const lastWeek = Math.floor(new Date(2026, 11, 21, 12, 0, 0, 0).getTime() / 1000);

    const g1 = makeGame(1, 'hero', 'A', lastWeek, 1200, 'win', 'rapid', 'white');
    const g2 = makeGame(2, 'hero', 'B', yesterdayEvening, 1250, 'resigned', 'rapid', 'black');
    const g3 = makeGame(3, 'hero', 'C', todayMorning, 1290, 'win', 'rapid', 'white');
    const gBlitz = makeGame(4, 'hero', 'D', todayMorning, 1100, 'win', 'blitz', 'white');

    const analysisG3: StoredAnalysis = {
      gameId: g3.id,
      profile: 'deep',
      pgnHash: computePgnHash(g3.pgn),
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
      whiteSummary: { movesCount: 3, acpl: 15, accuracyEstimate: 92.4, brilliant: 0, best: 2, excellent: 1, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      blackSummary: { movesCount: 3, acpl: 60, accuracyEstimate: 70.0, brilliant: 0, best: 0, excellent: 0, good: 1, ok: 1, inaccuracy: 1, mistake: 0, blunder: 0 },
      userSummary: { movesCount: 3, acpl: 15, accuracyEstimate: 92.4, brilliant: 0, best: 2, excellent: 1, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      opponentSummary: { movesCount: 3, acpl: 60, accuracyEstimate: 70.0, brilliant: 0, best: 0, excellent: 0, good: 1, ok: 1, inaccuracy: 1, mistake: 0, blunder: 0 },
      phaseStatsUser: {
        opening: { moves: 3, acpl: 15, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
        middlegame: { moves: 0, acpl: 0, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
        endgame: { moves: 0, acpl: 0, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
      },
    };

    const aMap = new Map([[g3.id, analysisG3]]);
    const h24Stats = computeTimeframeStats([g1, g2, g3, gBlitz], aMap, 'rapid', '24h', now);
    const allStats = computeTimeframeStats([g1, g2, g3, gBlitz], aMap, 'rapid', 'all', now);

    // Rolling 24h includes yesterdayEvening (18h ago) AND todayMorning (5h ago), excludes lastWeek
    expect(h24Stats.totalGames).toBe(2);
    expect(h24Stats.eloDelta).toBe(40); // 1290 - 1250
    expect(allStats.totalGames).toBe(3);
    expect(allStats.eloDelta).toBe(90); // 1290 - 1200
    // Accuracy & ACPL MUST only count the 1 analyzed game (g3 = 92.4% / 15 CP), NOT average with unanalyzed games!
    expect(allStats.analyzedGames).toBe(1);
    expect(allStats.avgAccuracyEstimate).toBe(92.4);
    expect(allStats.avgAcpl).toBe(15);
    expect(allStats.totalEvaluatedMoves).toBe(3);
  });

  it('exports privacy-safe standalone interactive HTML and annotated PGN for a single game', () => {
    const game = makeGame(777, 'hero', 'PrivateOpponent', 1730000000, 1450, 'win', 'rapid', 'white');
    const html = buildStandaloneShareHtml(game, null, {
      includeInfo: true,
      includeBoard: true,
      includeMoves: true,
      includeEvals: true,
      includeBrilliants: true,
      includeCritical: true,
      includeGraph: true,
      includeSummary: true,
    });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('PrivateOpponent');
    expect(html).toContain('parseFen');
    expect(html).not.toContain('sigma-analysis.db');
    expect(html).not.toContain('AppData');

    const pgn = buildAnnotatedPgn(game, null);
    expect(pgn).toContain('[White "hero"]');
    expect(pgn).toContain('[Black "PrivateOpponent"]');
    expect(pgn).toContain('1. e4');
  });
});
