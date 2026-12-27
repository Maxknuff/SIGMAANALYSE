import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LocalDatabase,
  computePgnHash,
  getResourcePreset,
  resolveCentralDbPath,
} from '../electron/database';
import {
  computeThrottlePauseMs,
  selectRepresentativeUserMoveIndices,
} from '../electron/stockfishEngine';
import { normalizeChessComGame } from '@/lib/chess/pgnParser';
import type { StoredAnalysis, TrainerCard } from '@/types/chess';

describe('Performance Update: SQLite 3-phase queue, dedup, CPU throttling & pagination', () => {
  it('computes accurate duty-cycle CPU throttle pauses and conservative presets', () => {
    const quiet = getResourcePreset('quiet', 8, 32768);
    const balanced = getResourcePreset('balanced', 8, 32768);
    const fast = getResourcePreset('fast', 8, 32768);
    const max = getResourcePreset('max', 8, 32768);

    expect(quiet.threads).toBe(1);
    expect(quiet.cpuLimitPercent).toBe(5);
    expect(balanced.threads).toBe(1);
    expect(balanced.cpuLimitPercent).toBe(10);
    expect(fast.cpuLimitPercent).toBe(25);
    expect(max.cpuLimitPercent).toBe(100);

    // On 8 cores with 1 thread (12.5% active share):
    // 5% target -> duty cycle 0.40 -> pause = 1.5 * searchMs
    expect(computeThrottlePauseMs(100, 5, 1, 8)).toBe(150);
    // 10% target -> duty cycle 0.80 -> pause = 0.25 * searchMs
    expect(computeThrottlePauseMs(100, 10, 1, 8)).toBe(25);
    // 100% max -> 0 pause
    expect(computeThrottlePauseMs(100, 100, 4, 8)).toBe(0);
    // On 4 cores with 1 thread (25% active share), 10% target -> pause = 1.5 * searchMs
    expect(computeThrottlePauseMs(100, 10, 1, 4)).toBe(150);
  });

  it('prevents duplicate jobs, orders Phase 1 -> Phase 2 -> Phase 3, preserves variants, and paginates trainer cards', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-perf-test-'));
    const dbPath = path.join(tmpDir, 'perf.sqlite');

    try {
      const db = new LocalDatabase(dbPath);
      db.saveSettings({ ...db.getSettings(), username: 'playerx' });

      const games = [];
      for (let i = 0; i < 8; i++) {
        games.push(
          normalizeChessComGame(
            {
              url: `https://www.chess.com/game/live/${100 + i}`,
              pgn: `[White "playerx"]\n[Black "Opp${i}"]\n[Result "1-0"]\n[ECO "B01"]\n\n1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 1-0`,
              end_time: 1700000000 + i * 100,
              rules: 'chess',
              time_class: 'rapid',
              white: { username: 'playerx', rating: 1300 + i, result: 'win' },
              black: { username: `Opp${i}`, rating: 1300, result: 'resigned' },
            },
            'playerx'
          )!
        );
      }

      // Include a non-standard variant game — must be preserved!
      const oddGame = normalizeChessComGame(
        {
          url: 'https://www.chess.com/game/live/999',
          rules: 'oddschess',
          time_class: 'blitz',
          end_time: 1700009000,
          white: { username: 'playerx', rating: 1300, result: 'win' },
          black: { username: 'Bot', rating: 1200, result: 'resigned' },
        },
        'playerx'
      )!;

      const ins = db.upsertGames([...games, oddGame]);
      expect(ins.inserted).toBe(9);
      // Variants remain in DB!
      expect(db.getGames('playerx').length).toBe(9);

      // Phase 1: newest 5 quick, Phase 2: remaining 3 quick, Phase 3: deep
      const newest = db.getNewestUnanalyzedGameIds('playerx', 500, 'quick');
      expect(newest.length).toBe(8);
      expect(newest[0]).toBe('cc:https://www.chess.com/game/live/107');

      expect(db.enqueueGames(newest.slice(0, 5), { profile: 'quick', phase: 1, priority: 1000 })).toBe(5);
      expect(db.enqueueGames(newest.slice(5), { profile: 'quick', phase: 2, priority: 200 })).toBe(3);
      // Duplicate enqueue MUST add 0!
      expect(db.enqueueGames(newest, { profile: 'quick', phase: 2, priority: 200 })).toBe(0);

      // Deep pass can coexist independently under (game_id, 'deep')!
      expect(db.enqueueGames([newest[0]], { profile: 'deep', phase: 3, priority: 50 })).toBe(1);
      expect(db.enqueueGames([newest[0]], { profile: 'deep', phase: 3, priority: 50 })).toBe(0);

      // First item dequeued MUST be Phase 1 newest game
      const next = db.getNextPendingQueueItem();
      expect(next?.gameId).toBe(newest[0]);
      expect(next?.phase).toBe(1);
      expect(next?.profile).toBe('quick');

      // Recover 'running' on simulated restart
      db.updateQueueItem(newest[0], 'quick', { status: 'running', currentPly: 3 });
      db.close();

      const reopened = new LocalDatabase(dbPath);
      const afterRestart = reopened.getNextPendingQueueItem();
      expect(afterRestart?.gameId).toBe(newest[0]);
      expect(afterRestart?.status).toBe('pending');

      // Cached opening stats & detail work instantly
      const oStats = reopened.getOpeningStatsCached('playerx', 'both');
      expect(oStats.length).toBe(1);
      expect(oStats[0].games).toBe(8);
      const detail = reopened.getOpeningDetail('playerx', oStats[0].eco, oStats[0].openingName, 'both');
      expect(detail.gamesCount).toBe(8);
      expect(detail.topSequences[0]?.sequence).toContain('e4 d5');

      // Paginated Trainer Cards preserve ALL rows while returning only small page!
      const mockCards: TrainerCard[] = Array.from({ length: 120 }, (_, i) => ({
        id: `c-${i}`,
        ownerUsername: 'playerx',
        kind: i % 5 === 0 ? 'mistake_tactic' : 'opening',
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        userColor: i % 2 === 0 ? 'white' : 'black',
        eco: 'B01',
        openingName: 'Skandinavisch',
        ply: 4,
        moveNumber: 2,
        moveHistorySan: ['e4', 'd5'],
        expectedMoves: [{ uci: 'e4d5', san: 'exd5', count: 1, winRate: 100 }],
        mistakeCount: i % 5 === 0 ? 2 : 0,
        sourceGameIds: [newest[0]],
        attempts: 0,
        successes: 0,
        streak: 0,
        ease: 2.5,
        nextDueAt: Date.now() - 1000,
        updatedAt: Date.now(),
      }));
      reopened.replaceTrainerCards('playerx', mockCards);

      const page1 = reopened.getTrainerCardsPage('playerx', {
        mode: 'all',
        difficulty: 'intermediate',
        colorFilter: 'both',
        offset: 0,
        limit: 15,
      });
      expect(page1.stats.total).toBe(120);
      expect(page1.cards.length).toBe(15);
      expect(page1.totalMatching).toBe(120);
      // Mistakes prioritized first!
      expect(page1.cards[0].mistakeCount).toBe(2);

      reopened.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('migrates legacy sigma-analyse.sqlite -> sigma-analysis.db and enforces atomic rolling 50 detailed / compact window', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-rolling-test-'));
    try {
      // Seed a legacy DB file first
      const legacyPath = path.join(tmpDir, 'sigma-analyse.sqlite');
      const legacyDb = new LocalDatabase(legacyPath);
      legacyDb.saveSettings({ ...legacyDb.getSettings(), username: 'roller' });
      legacyDb.close();

      // Resolve central DB -> must migrate to sigma-analysis.db and preserve legacy backup!
      const resolved = resolveCentralDbPath(tmpDir);
      expect(path.basename(resolved.dbPath)).toBe('sigma-analysis.db');
      expect(resolved.migratedFrom).toBe(legacyPath);
      expect(fs.existsSync(`${legacyPath}.legacy-backup`)).toBe(true);

      const db = new LocalDatabase(resolved.dbPath, resolved.migratedFrom);
      const games = [];
      for (let i = 0; i < 55; i++) {
        games.push(
          normalizeChessComGame(
            {
              url: `https://www.chess.com/game/live/${5000 + i}`,
              pgn: `[White "roller"]\n[Black "Bot${i}"]\n[Result "1-0"]\n[ECO "C20"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0`,
              end_time: 1710000000 + i * 60,
              rules: 'chess',
              time_class: 'blitz',
              white: { username: 'roller', rating: 1400, result: 'win' },
              black: { username: `Bot${i}`, rating: 1400, result: 'resigned' },
            },
            'roller'
          )!
        );
      }
      db.upsertGames(games);

      // Attach detailed analyses to ALL 55 games
      for (const g of games) {
        const analysis: StoredAnalysis = {
          gameId: g.id,
          profile: 'quick',
          pgnHash: computePgnHash(g.pgn),
          source: 'local_stockfish',
          engineVersion: 'Stockfish 19',
          engineName: 'Stockfish 19',
          intensity: 'fast',
          depth: 10,
          moveTimeMs: 0,
          multiPv: 2,
          analyzedAt: Date.now(),
          moves: [],
          criticalMoments: [],
          whiteSummary: { movesCount: 10, acpl: 25, accuracyEstimate: 88.5, brilliant: 0, best: 5, excellent: 3, good: 2, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
          blackSummary: { movesCount: 10, acpl: 40, accuracyEstimate: 80, brilliant: 0, best: 3, excellent: 2, good: 3, ok: 1, inaccuracy: 1, mistake: 0, blunder: 0 },
          userSummary: { movesCount: 10, acpl: 25, accuracyEstimate: 88.5, brilliant: 1, best: 4, excellent: 3, good: 2, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
          opponentSummary: { movesCount: 10, acpl: 40, accuracyEstimate: 80, brilliant: 0, best: 3, excellent: 2, good: 3, ok: 1, inaccuracy: 1, mistake: 0, blunder: 0 },
          phaseStatsUser: {
            opening: { moves: 4, acpl: 10, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
            middlegame: { moves: 4, acpl: 30, brilliant: 1, inaccuracies: 0, mistakes: 0, blunders: 0 },
            endgame: { moves: 2, acpl: 20, brilliant: 0, inaccuracies: 0, mistakes: 0, blunders: 0 },
          },
        };
        db.saveAnalysis(analysis);
      }

      // Pin the very oldest game manually as an exception!
      const oldest = games[0];
      db.setGamePinnedDetailed(oldest.id, true);

      const res = db.enforceRollingDetailedWindow('roller', 50);
      // 55 total - 50 newest - 1 pinned oldest = 4 demoted!
      expect(res.demotedCount).toBe(4);
      const breakdown = db.getStorageBreakdown('roller');
      expect(breakdown.totalGames).toBe(55);
      expect(breakdown.detailedGames).toBe(51);
      expect(breakdown.pinnedDetailedGames).toBe(1);
      expect(breakdown.compactGames).toBe(4);

      // Verify demoted game preserved real percentages in compact_analyses!
      const demotedGameId = games[1].id;
      expect(db.getAnalysisByGameId(demotedGameId)).toBeNull();
      const compact = db.getCompactAnalysisByGameId(demotedGameId);
      expect(compact).not.toBeNull();
      expect(compact?.confidence).toBe('derived_from_detailed');
      expect(compact?.accuracyEstimate).toBe(88.5);
      expect(compact?.goodOrBetterRate).toBe(100);

      // Verify idempotency key checks PGN hash & engine version!
      const newest = games[54];
      const realHash = computePgnHash(newest.pgn);
      expect(db.isAnalysisCurrent(newest.id, realHash, 'quick', 'Stockfish 19')).toBe(true);
      expect(db.isAnalysisCurrent(newest.id, 'different-hash', 'quick', 'Stockfish 19')).toBe(false);
      expect(db.isAnalysisCurrent(newest.id, realHash, 'quick', 'Stockfish 20')).toBe(false);

      // Verify representative sample selection spreads evenly across game
      const sampleInput = Array.from({ length: 60 }, (_, idx) => ({
        color: idx % 2 === 0 ? ('white' as const) : ('black' as const),
      }));
      const picks = selectRepresentativeUserMoveIndices(sampleInput, 'white', 12);
      expect(picks.length).toBe(12);
      expect(picks[0]).toBe(0);
      expect(picks[picks.length - 1]).toBe(58);

      db.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
