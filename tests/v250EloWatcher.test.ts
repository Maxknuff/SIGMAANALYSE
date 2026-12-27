import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalDatabase, computePgnHash } from '../electron/database';
import {
  computeNextEloRetryDelayMs,
  detectEloChanges,
  extractRatingSnapshot,
  loadEloSyncState,
  recordStatsAndDetectEloChange,
  saveEloSyncState,
  selectNewEligibleGamesNewestFirst,
} from '../electron/eloWatcher';
import { normalizeChessComGame } from '@/lib/chess/pgnParser';
import type { ChessComStats, StoredAnalysis, StoredGame } from '@/types/chess';

function makeStats(opts: {
  rapid?: number;
  rapidGames?: number;
  rapidDate?: number;
  blitz?: number;
  blitzGames?: number;
  blitzDate?: number;
  bullet?: number;
  bulletGames?: number;
  bulletDate?: number;
}): ChessComStats {
  return {
    rapid: { last: opts.rapid ?? 1300, lastDate: opts.rapidDate ?? 1000, wins: opts.rapidGames ?? 10, losses: 5, draws: 0 },
    blitz: { last: opts.blitz ?? 1200, lastDate: opts.blitzDate ?? 1000, wins: opts.blitzGames ?? 20, losses: 10, draws: 0 },
    bullet: { last: opts.bullet ?? 1100, lastDate: opts.bulletDate ?? 1000, wins: opts.bulletGames ?? 15, losses: 5, draws: 0 },
    fetchedAt: Date.now(),
  };
}

function makeGame(
  idNum: number,
  owner: string,
  opp: string,
  endTimeSec: number,
  userRating: number,
  timeClass: 'rapid' | 'blitz' | 'bullet' = 'rapid',
  rules = 'chess'
): StoredGame {
  return normalizeChessComGame(
    {
      url: `https://www.chess.com/game/live/${idNum}`,
      pgn: `[White "${owner}"]\n[Black "${opp}"]\n[Result "1-0"]\n[ECO "C50"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0`,
      end_time: endTimeSec,
      rules,
      time_class: timeClass,
      white: { username: owner, rating: userRating, result: 'win' },
      black: { username: opp, rating: 1300, result: 'resigned' },
    },
    owner
  )!;
}

function makeAnalysis(game: StoredGame, engineVersion = 'Stockfish 19'): StoredAnalysis {
  return {
    gameId: game.id,
    profile: 'deep',
    pgnHash: computePgnHash(game.pgn),
    source: 'local_stockfish',
    engineVersion,
    engineName: engineVersion,
    intensity: 'standard',
    depth: 14,
    moveTimeMs: 0,
    multiPv: 2,
    analyzedAt: Date.now(),
    moves: [],
    criticalMoments: [],
    whiteSummary: { movesCount: 3, acpl: 20, accuracyEstimate: 90, brilliant: 0, best: 2, excellent: 1, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    blackSummary: { movesCount: 3, acpl: 55, accuracyEstimate: 72, brilliant: 0, best: 0, excellent: 1, good: 1, ok: 1, inaccuracy: 0, mistake: 0, blunder: 0 },
    userSummary: { movesCount: 3, acpl: 20, accuracyEstimate: 90, brilliant: 0, best: 2, excellent: 1, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    opponentSummary: { movesCount: 3, acpl: 55, accuracyEstimate: 72, brilliant: 0, best: 0, excellent: 1, good: 1, ok: 1, inaccuracy: 0, mistake: 0, blunder: 0 },
    phaseStatsUser: {
      opening: { moves: 3, acpl: 20, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
      middlegame: { moves: 0, acpl: 0, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
      endgame: { moves: 0, acpl: 0, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
    },
  };
}

describe('SIGMA-ANALYSE v2.5.0 Elo-change automatic detection & analysis', () => {
  it('1–3. detects Rapid, Blitz, and Bullet rating changes strictly independently (plus 0-delta draws)', () => {
    const base = extractRatingSnapshot(makeStats({ rapid: 1300, blitz: 1200, bullet: 1100 }));

    // Initial baseline with null previous -> NO false change
    const init = detectEloChanges(null, makeStats({ rapid: 1300, blitz: 1200, bullet: 1100 }));
    expect(init.hasChange).toBe(false);

    // 1. Rapid changed
    const r = detectEloChanges(base, makeStats({ rapid: 1309, blitz: 1200, bullet: 1100 }));
    expect(r.hasChange).toBe(true);
    expect(r.affectedTimeClasses).toEqual(['rapid']);
    expect(r.changes[0].delta).toBe(9);

    // 2. Blitz changed
    const b = detectEloChanges(base, makeStats({ rapid: 1300, blitz: 1192, bullet: 1100 }));
    expect(b.hasChange).toBe(true);
    expect(b.affectedTimeClasses).toEqual(['blitz']);
    expect(b.changes[0].delta).toBe(-8);

    // 3. Bullet changed
    const bu = detectEloChanges(base, makeStats({ rapid: 1300, blitz: 1200, bullet: 1114 }));
    expect(bu.hasChange).toBe(true);
    expect(bu.affectedTimeClasses).toEqual(['bullet']);
    expect(bu.changes[0].delta).toBe(14);

    // Draw where Elo stayed identical, but game count increased
    const draw = detectEloChanges(base, makeStats({ rapid: 1300, rapidGames: 11, blitz: 1200, bullet: 1100 }));
    expect(draw.hasChange).toBe(true);
    expect(draw.affectedTimeClasses).toEqual(['rapid']);
    expect(draw.changes[0].delta).toBe(0);

    // No change at all
    const same = detectEloChanges(base, makeStats({ rapid: 1300, blitz: 1200, bullet: 1100 }));
    expect(same.hasChange).toBe(false);
  });

  it('4, 6 & 7. handles multiple new games newest-first, prevents duplicates, and skips already-analyzed games', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v250-multi-'));
    const db = new LocalDatabase(path.join(tmpDir, 'sigma-analysis.db'));
    try {
      const gOld = makeGame(1, 'hero', 'OldOpp', 1735000100, 1300, 'rapid');
      const gMid = makeGame(2, 'hero', 'MidOpp', 1735000500, 1308, 'rapid');
      const gNew = makeGame(3, 'hero', 'NewOpp', 1735000900, 1317, 'blitz');
      const gVariant = makeGame(4, 'hero', 'VarOpp', 1735001000, 1400, 'rapid', 'chess960');

      db.upsertGames([gOld, gMid, gNew, gVariant]);

      // 7. gOld already has a valid deep analysis
      db.saveAnalysis(makeAnalysis(gOld, 'Stockfish 19'));

      // 4. Multiple games fetched including duplicates and already-analyzed gOld + unsupported chess960
      const selected = selectNewEligibleGamesNewestFirst(
        db,
        [gOld.id, gMid.id, gNew.id, gNew.id, gVariant.id],
        'Stockfish 19'
      );
      expect(selected.map((g) => g.id)).toEqual([gNew.id, gMid.id]); // newest first!

      // Enqueue first time -> adds 2 (gNew highest priority, gMid second)
      const added1 = db.enqueueGames(selected.map((g) => g.id), {
        profile: 'deep',
        phase: 1,
        priority: 3500,
        intensity: 'standard',
        targetDepth: 14,
        engineVersion: 'Stockfish 19',
      });
      expect(added1).toBe(2);

      // Next item dequeued MUST be the newest game (gNew)
      const first = db.getNextPendingQueueItem();
      expect(first?.gameId).toBe(gNew.id);

      // 6. Fetching/enqueueing same games again -> ZERO duplicates
      const addedDup = db.enqueueGames([gOld.id, gMid.id, gNew.id], {
        profile: 'deep',
        phase: 1,
        priority: 3500,
        intensity: 'standard',
        targetDepth: 14,
        engineVersion: 'Stockfish 19',
      });
      expect(addedDup).toBe(0);
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('5, 8 & 9. persists pending Elo change when game is delayed, survives close/restart, and resolves on next sync', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v250-persist-'));
    const dbPath = path.join(tmpDir, 'sigma-analysis.db');
    try {
      const db1 = new LocalDatabase(dbPath);
      const existing = makeGame(100, 'hero', 'BaseOpp', 1735000000, 1300, 'rapid');
      db1.upsertGames([existing]);

      // Baseline stats recorded silently
      const res0 = recordStatsAndDetectEloChange(db1, 'hero', makeStats({ rapid: 1300, blitz: 1200, bullet: 1100 }), 1000);
      expect(res0.detection.hasChange).toBe(false);
      expect(res0.state.pending).toBeNull();

      // 5. Rating changes (Rapid 1300 -> 1309), BUT archive hasn't published the game yet!
      const res1 = recordStatsAndDetectEloChange(db1, 'hero', makeStats({ rapid: 1309, blitz: 1200, bullet: 1100 }), 2000);
      expect(res1.detection.hasChange).toBe(true);
      expect(res1.newlyPending).toBe(true);
      expect(res1.state.pending?.affectedTimeClasses).toEqual(['rapid']);
      expect(res1.state.pending?.summary).toContain('Rapid 1300 → 1309 (+9)');

      // Simulate retry backoff when game is still not available
      const retryDelay1 = computeNextEloRetryDelayMs(1);
      const retryDelay2 = computeNextEloRetryDelayMs(2);
      expect(retryDelay1).toBe(30_000);
      expect(retryDelay2).toBe(60_000);
      saveEloSyncState(db1, {
        ...res1.state,
        pending: {
          ...res1.state.pending!,
          attempts: 1,
          lastAttemptAt: 2500,
          nextRetryAt: 2500 + retryDelay1,
        },
      });

      // 8. Simulate app closing/crashing mid-synchronization
      db1.close();

      // 9. App restarts -> persisted pending Elo change MUST still be intact!
      const db2 = new LocalDatabase(dbPath);
      const reloaded = loadEloSyncState(db2, 'hero');
      expect(reloaded?.pending).not.toBeNull();
      expect(reloaded?.pending?.affectedTimeClasses).toEqual(['rapid']);
      expect(reloaded?.pending?.attempts).toBe(1);
      expect(reloaded?.pending?.baselineLatestEndTime).toBe(1735000000);

      // Chess.com now publishes another change (Blitz too) before first retry resolved -> merged cleanly!
      const merged = recordStatsAndDetectEloChange(db2, 'hero', makeStats({ rapid: 1309, blitz: 1208, bullet: 1100 }), 35000);
      expect(merged.state.pending?.affectedTimeClasses).toEqual(['rapid', 'blitz']);

      // Now actual game appears with real PGN -> eligible & cleared
      const published = makeGame(101, 'hero', 'FreshOpp', 1735001200, 1309, 'rapid');
      const { insertedIds } = db2.upsertGames([published]);
      const eligible = selectNewEligibleGamesNewestFirst(db2, insertedIds, 'Stockfish 19');
      expect(eligible.length).toBe(1);
      expect(eligible[0].id).toBe(published.id);

      const enqueued = db2.enqueueGames([eligible[0].id], {
        profile: 'deep',
        phase: 1,
        priority: 3500,
        intensity: 'standard',
        targetDepth: 14,
        engineVersion: 'Stockfish 19',
      });
      expect(enqueued).toBe(1);

      saveEloSyncState(db2, { ...merged.state, pending: null });
      expect(loadEloSyncState(db2, 'hero')?.pending).toBeNull();
      db2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
