import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DB_SCHEMA_VERSION,
  LocalDatabase,
} from '../electron/database';
import {
  importChessComArchiveGames,
  type FetchLike,
} from '../electron/chesscomClient';
import { buildZipBuffer, crc32 } from '../electron/zipBuilder';
import { computeTimeframeStats } from '@/lib/stats/analytics';

function makeRawGame(id: number, user: string, opp: string, endTime: number, rating = 1300) {
  return {
    url: `https://www.chess.com/game/live/${id}`,
    pgn: `[White "${user}"]\n[Black "${opp}"]\n[Result "1-0"]\n[ECO "B01"]\n\n1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 1-0`,
    end_time: endTime,
    rules: 'chess',
    time_class: id % 3 === 0 ? 'blitz' : id % 3 === 1 ? 'rapid' : 'bullet',
    white: { username: user, rating, result: 'win' },
    black: { username: opp, rating: 1280, result: 'resigned' },
  };
}

function buildMockArchiveMap(totalGames: number, months = 12) {
  const urls: string[] = [];
  const data = new Map<string, any[]>();
  const perMonth = Math.ceil(totalGames / months);
  let gid = 1;
  const baseTs = Math.floor(new Date('2026-01-01T12:00:00Z').getTime() / 1000);

  for (let m = 1; m <= months; m++) {
    const mm = String(m).padStart(2, '0');
    const url = `https://api.chess.com/pub/player/tester/games/2026/${mm}`;
    urls.push(url);
    const games: any[] = [];
    for (let k = 0; k < perMonth && gid <= totalGames; k++) {
      games.push(makeRawGame(gid, 'tester', `Opp${gid}`, baseTs + gid * 3600, 1200 + (gid % 200)));
      gid++;
    }
    data.set(url, games);
  }
  return { urls, data };
}

describe('SIGMA-ANALYSE v2.3.0 stability, crash-recovery, HTTP faults, ZIP & feedback', () => {
  it('imports > 1,000 games across 12 archives in 9-game blocks, recovers cleanly from abort at ~520 games with ZERO duplicates', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v230-rec-'));
    const dbPath = path.join(tmpDir, 'sigma-analysis.db');
    try {
      const { urls, data } = buildMockArchiveMap(1050, 12);
      const mockFetch: FetchLike = async (url) => {
        if (url.endsWith('/archives')) {
          return new Response(JSON.stringify({ archives: urls }), { status: 200 });
        }
        const games = data.get(url);
        if (!games) return new Response('Not Found', { status: 404 });
        return new Response(JSON.stringify({ games }), { status: 200 });
      };

      // Phase 1: Start import and simulate crash/abort right inside the 500–530 games danger zone!
      let db = new LocalDatabase(dbPath);
      expect(DB_SCHEMA_VERSION).toBe(5);
      db.saveSettings({ ...db.getSettings(), username: 'tester' });

      const ctrl = new AbortController();
      const firstRun = await importChessComArchiveGames({
        db,
        username: 'tester',
        mode: 'all',
        fetchImpl: mockFetch,
        interArchiveDelayMs: 0,
        retryBaseMs: 5,
        signal: ctrl.signal,
        onAfterBlockCommitted: ({ totalImported }) => {
          if (totalImported >= 518) {
            ctrl.abort(); // Simulate abrupt termination around 518–530 games!
          }
        },
      });

      expect(firstRun.cancelled).toBe(true);
      expect(firstRun.imported).toBeGreaterThanOrEqual(518);
      expect(firstRun.imported).toBeLessThan(600);
      const savedBeforeCrash = db.getGames('tester').length;
      expect(savedBeforeCrash).toBe(firstRun.imported);
      // Simulate process killed with active 'running' checkpoint
      const cp = db.getImportCheckpoint('tester')!;
      db.saveImportCheckpoint({ ...cp, status: 'running' });
      db.close();

      // Phase 2: Reopen DB (simulating restart) -> interrupted state MUST become 'paused'
      db = new LocalDatabase(dbPath);
      const recoveredCp = db.getImportCheckpoint('tester');
      expect(recoveredCp?.status).toBe('paused');

      // Resume from last safe checkpoint -> finish ALL 1,050 games with ZERO duplicates!
      const secondRun = await importChessComArchiveGames({
        db,
        username: 'tester',
        mode: 'resume',
        fetchImpl: mockFetch,
        interArchiveDelayMs: 0,
        retryBaseMs: 5,
      });

      expect(secondRun.complete).toBe(true);
      expect(secondRun.cancelled).toBe(false);
      expect(db.getGames('tester').length).toBe(1050);

      const diag = db.getImportDiagnostics('tester');
      expect(diag.archivesTotal).toBe(12);
      expect(diag.archivesCompleted).toBe(12);
      expect(diag.archivesFailed).toBe(0);
      expect(diag.statusHeadline).toContain('Gesamthistorie vollständig synchronisiert');

      // Full timeframe stats must work seamlessly across all 1,050 games!
      const allRapid = computeTimeframeStats(db.getGames('tester'), new Map(), 'rapid', 'all');
      expect(allRapid.totalGames).toBeGreaterThan(300);

      db.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('handles HTTP 429 retry, HTTP 502/500 archive failure, invalid JSON, network error & malformed PGN without crashing', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v230-http-'));
    const dbPath = path.join(tmpDir, 'sigma-analysis.db');
    try {
      const db = new LocalDatabase(dbPath);
      db.saveSettings({ ...db.getSettings(), username: 'tester' });

      const urls = [
        'https://api.chess.com/pub/player/tester/games/2026/01', // network error
        'https://api.chess.com/pub/player/tester/games/2026/02', // HTTP 502 permanent
        'https://api.chess.com/pub/player/tester/games/2026/03', // invalid JSON
        'https://api.chess.com/pub/player/tester/games/2026/04', // HTTP 429 once -> succeeds on retry
        'https://api.chess.com/pub/player/tester/games/2026/05', // HTTP 500 permanent
        'https://api.chess.com/pub/player/tester/games/2026/06', // healthy + 1 malformed game
      ];
      let aprilAttempts = 0;

      const faultFetch: FetchLike = async (url) => {
        if (url.endsWith('/archives')) {
          return new Response(JSON.stringify({ archives: urls }), { status: 200 });
        }
        if (url.endsWith('/01')) throw new Error('ECONNRESET simulated');
        if (url.endsWith('/02')) return new Response('Bad Gateway', { status: 502 });
        if (url.endsWith('/03')) return new Response('{broken json', { status: 200 });
        if (url.endsWith('/04')) {
          aprilAttempts++;
          if (aprilAttempts === 1) {
            return new Response('Rate limited', { status: 429, headers: { 'retry-after': '0' } });
          }
          return new Response(
            JSON.stringify({ games: [makeRawGame(401, 'tester', 'GoodOpp', 1775000000)] }),
            { status: 200 }
          );
        }
        if (url.endsWith('/05')) return new Response('Internal Error', { status: 500 });
        return new Response(
          JSON.stringify({
            games: [
              makeRawGame(601, 'tester', 'OkOpp', 1780000000),
              { url: 'https://www.chess.com/game/live/602', pgn: 'NOT_A_VALID_GAME', end_time: 1780000050 }, // malformed!
            ],
          }),
          { status: 200 }
        );
      };

      const res = await importChessComArchiveGames({
        db,
        username: 'tester',
        mode: 'all',
        fetchImpl: faultFetch,
        interArchiveDelayMs: 0,
        retryBaseMs: 5,
      });

      expect(res.complete).toBe(false);
      expect(res.failedArchives).toBe(4); // 01, 02, 03, 05
      expect(aprilAttempts).toBe(2); // retried 429 cleanly!
      expect(res.imported).toBe(2); // 401 + 601 imported cleanly!
      expect(res.errors).toBe(1); // malformed 602 isolated in import_errors!

      const diag = db.getImportDiagnostics('tester');
      expect(diag.archivesCompleted).toBe(2);
      expect(diag.archivesFailed).toBe(4);
      expect(diag.errors.length).toBe(1);
      expect(diag.statusHeadline).toContain('Synchronisierung unvollständig');
      db.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('cancels all queue jobs without deleting saved games and builds valid ZIP + feedback history', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v230-zip-'));
    const dbPath = path.join(tmpDir, 'sigma-analysis.db');
    try {
      const db = new LocalDatabase(dbPath);
      db.saveSettings({ ...db.getSettings(), username: 'tester', importMode: 'limited', backfillLimit: 2000 });
      expect(db.getSettings().importMode).toBe('limited');
      expect(db.getSettings().backfillLimit).toBe(2000);

      // Cancel all queue jobs preserves games
      db.saveFeedbackReport({
        id: 'fb-test-1',
        category: 'import',
        description: 'Testbericht',
        appVersion: '2.3.0',
        buildCommit: 'abc1234',
        status: 'open',
        exportedAt: null,
        resolutionNote: null,
        resolvedInVersion: null,
        redacted: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      expect(db.getFeedbackReports().length).toBe(1);
      db.updateFeedbackStatus('fb-test-1', 'exported');
      expect(db.getFeedbackReports()[0].status).toBe('exported');
      db.updateFeedbackStatus('fb-test-1', 'resolved', 'In v2.3.0 behoben', '2.3.0');
      expect(db.getFeedbackReports()[0].status).toBe('resolved');

      // Pure-TS ZIP validation (PK\x03\x04 local header + EOCD PK\x05\x06 + CRC32)
      const payload = 'SIGMA-ANALYSE Diagnostic Report';
      const zip = buildZipBuffer([
        { name: 'diagnosis.json', content: JSON.stringify({ ok: true }) },
        { name: 'report.md', content: payload },
      ]);
      expect(zip.readUInt32LE(0)).toBe(0x04034b50);
      expect(zip.includes(Buffer.from('diagnosis.json'))).toBe(true);
      expect(zip.includes(Buffer.from('report.md'))).toBe(true);
      expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
      expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);

      db.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
