import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalDatabase, getResourcePreset } from '../electron/database';
import { computeThrottlePauseMs } from '../electron/stockfishEngine';
import { normalizeChessComGame } from '@/lib/chess/pgnParser';
import type { TrainerCard } from '@/types/chess';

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
});
