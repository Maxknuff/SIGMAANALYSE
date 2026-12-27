import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalDatabase } from '../electron/database';
import { normalizeChessComGame } from '@/lib/chess/pgnParser';

describe('SQLite LocalDatabase persistence & queue restart recovery', () => {
  it('persists games without duplicates, orders newest-first, recovers running queue items on restart, and backs up cleanly', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-db-test-'));
    const dbPath = path.join(tmpDir, 'test.sqlite');
    const backupPath = path.join(tmpDir, 'backup.sqlite');

    try {
      const db = new LocalDatabase(dbPath);
      db.saveSettings({ ...db.getSettings(), username: 'maxplayer', backfillLimit: 500 });

      const gOld = normalizeChessComGame(
        {
          url: 'https://www.chess.com/game/live/1',
          pgn: '[White "MaxPlayer"]\n[Black "A"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0',
          end_time: 1700000100,
          rules: 'chess',
          time_class: 'blitz',
          white: { username: 'MaxPlayer', rating: 1400, result: 'win' },
          black: { username: 'A', rating: 1400, result: 'resigned' },
        },
        'maxplayer'
      )!;
      const gNew = normalizeChessComGame(
        {
          url: 'https://www.chess.com/game/live/2',
          pgn: '[White "B"]\n[Black "MaxPlayer"]\n[Result "0-1"]\n\n1. d4 d5 2. c4 e6 0-1',
          end_time: 1700000900,
          rules: 'chess',
          time_class: 'rapid',
          white: { username: 'B', rating: 1420, result: 'resigned' },
          black: { username: 'MaxPlayer', rating: 1410, result: 'win' },
        },
        'maxplayer'
      )!;

      const first = db.upsertGames([gOld, gNew]);
      expect(first.inserted).toBe(2);
      expect(first.skipped).toBe(0);

      // Duplicate insert MUST be skipped
      const second = db.upsertGames([gOld, gNew]);
      expect(second.inserted).toBe(0);
      expect(second.skipped).toBe(2);

      // Newest-first queue ordering
      const ids = db.getNewestUnanalyzedGameIds('maxplayer', 500);
      expect(ids).toEqual([gNew.id, gOld.id]);

      const added = db.enqueueGames(ids, { priority: 100, intensity: 'standard', targetDepth: 14 });
      expect(added).toBe(2);

      // Simulate unexpected shutdown while analyzing the newest game
      db.updateQueueItem(gNew.id, { status: 'running', currentPly: 3, totalPlies: 4 });
      db.createBackupCopy(backupPath);
      expect(fs.existsSync(backupPath)).toBe(true);
      db.close();

      // Reopen DB (simulating Windows restart) -> 'running' MUST recover to 'pending'
      const reopened = new LocalDatabase(dbPath);
      const next = reopened.getNextPendingQueueItem();
      expect(next?.gameId).toBe(gNew.id);
      expect(next?.status).toBe('pending');
      expect(reopened.getGameCounts('maxplayer').imported).toBe(2);
      reopened.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
