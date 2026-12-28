import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalDatabase } from '../electron/database';
import {
  importChessComArchiveGames,
  parseMonthlyPgnArchiveToRawGames,
  type FetchLike,
} from '../electron/chesscomClient';
import {
  loadEloSyncState,
  recordStatsAndDetectEloChange,
  selectNewEligibleGamesNewestFirst,
} from '../electron/eloWatcher';
import { normalizeChessComGame, normalizeManualPgnGame } from '@/lib/chess/pgnParser';
import type { ChessComStats } from '@/types/chess';

function makeRawJsonGame(opts: {
  idNum: number;
  white: string;
  black: string;
  whiteRating: number;
  blackRating: number;
  endTime: number;
  timeClass: 'rapid' | 'blitz' | 'bullet';
  timeControl: string;
  pgnMoves: string;
  result?: '1-0' | '0-1' | '1/2-1/2';
}) {
  const res = opts.result ?? '1-0';
  return {
    url: `https://www.chess.com/game/live/${opts.idNum}`,
    pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.27"]\n[White "${opts.white}"]\n[Black "${opts.black}"]\n[Result "${res}"]\n[WhiteElo "${opts.whiteRating}"]\n[BlackElo "${opts.blackRating}"]\n[TimeControl "${opts.timeControl}"]\n\n${opts.pgnMoves} ${res}`,
    end_time: opts.endTime,
    rules: 'chess',
    time_class: opts.timeClass,
    time_control: opts.timeControl,
    rated: true,
    white: {
      username: opts.white,
      rating: opts.whiteRating,
      result: res === '1-0' ? 'win' : res === '0-1' ? 'resigned' : 'agreed',
    },
    black: {
      username: opts.black,
      rating: opts.blackRating,
      result: res === '0-1' ? 'win' : res === '1-0' ? 'resigned' : 'agreed',
    },
  };
}

function makePgnBlock(opts: {
  uuid: string;
  white: string;
  black: string;
  whiteElo: number;
  blackElo: number;
  endDate: string; // YYYY.MM.DD
  endTime: string; // HH:MM:SS
  timeControl: string;
  moves: string;
  result?: '1-0' | '0-1' | '1/2-1/2';
}) {
  const res = opts.result ?? '1-0';
  return `[Event "Live Chess"]
[Site "Chess.com"]
[Date "${opts.endDate}"]
[Round "-"]
[White "${opts.white}"]
[Black "${opts.black}"]
[Result "${res}"]
[UTCDate "${opts.endDate}"]
[UTCTime "${opts.endTime}"]
[WhiteElo "${opts.whiteElo}"]
[BlackElo "${opts.blackElo}"]
[TimeControl "${opts.timeControl}"]
[EndDate "${opts.endDate}"]
[EndTime "${opts.endTime}"]
[Link "https://www.chess.com/game/live/${opts.uuid}"]

${opts.moves} ${res}`;
}

function nowArchiveInfo() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return { y, m, label: `${y}-${m}`, url: `https://api.chess.com/pub/player/withoutmax/games/${y}/${m}` };
}

describe('SIGMA-ANALYSE v2.5.1 critical Chess.com game detection bugfix', () => {
  it('reproduces live JSON-lag vs /pgn endpoint (even on HTTP 304) and bypasses stale ETag on forceRefresh', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v251-pgnlag-'));
    const db = new LocalDatabase(path.join(tmpDir, 'sigma-analysis.db'));
    const arch = nowArchiveInfo();

    try {
      const baseEnd = Math.floor(Date.now() / 1000) - 3600;
      const oldGameJson = makeRawJsonGame({
        idNum: 191005196386,
        white: 'withoutMax',
        black: 'schachtechnik',
        whiteRating: 895,
        blackRating: 888,
        endTime: baseEnd,
        timeClass: 'blitz',
        timeControl: '180',
        pgnMoves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6',
      });

      const oldIso = new Date(baseEnd * 1000);
      const pad = (n: number) => String(n).padStart(2, '0');
      const dStr = (d: Date) => `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
      const tStr = (d: Date) => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
      const newDate = new Date((baseEnd + 1200) * 1000);

      // Simulate exact live Chess.com bug: JSON has ONLY 1 game (oldGameJson), PGN ALREADY has 2 games (incl. tymon301017)!
      const pgnTextWithNewGame = [
        makePgnBlock({
          uuid: '94b37aee-0231-11f2-abce-4e823d01000f',
          white: 'withoutMax',
          black: 'tymon301017',
          whiteElo: 903,
          blackElo: 875,
          endDate: dStr(newDate),
          endTime: tStr(newDate),
          timeControl: '180',
          moves: '1. d4 e5 2. Nf3 exd4 3. Nxd4 d5',
        }),
        makePgnBlock({
          uuid: 'aaaa1111-0231-11f2-abce-4e823d01000f',
          white: 'withoutMax',
          black: 'schachtechnik',
          whiteElo: 895,
          blackElo: 888,
          endDate: dStr(oldIso),
          endTime: tStr(oldIso),
          timeControl: '180',
          moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6',
        }),
      ].join('\n\n');

      // Seed DB with old game AND stale ETag
      const seededOld = normalizeChessComGame(oldGameJson, 'withoutmax')!;
      db.upsertGames([seededOld]);
      db.saveArchiveCache({
        key: `withoutmax:${arch.y}/${arch.m}`,
        username: 'withoutmax',
        year: arch.y,
        month: Number(arch.m),
        etag: 'W/"stale-etag"',
        lastModified: 'Sunday, 27-Dec-2026 19:51:12 GMT+0000',
        lastFetchedAt: Date.now() - 600_000,
        gameCount: 1,
      });
      db.saveImportArchive({
        key: `withoutmax:${arch.y}/${arch.m}`,
        username: 'withoutmax',
        year: arch.y,
        month: Number(arch.m),
        label: arch.label,
        status: 'completed',
        httpStatus: 200,
        gamesInArchive: 1,
        processedCount: 1,
        importedCount: 1,
        skippedCount: 0,
        errorCount: 0,
        lastError: null,
        lastBlockIndex: 1,
        totalBlocks: 1,
        etag: 'W/"stale-etag"',
        lastModified: 'Sunday, 27-Dec-2026 19:51:12 GMT+0000',
        lastFetchedAt: Date.now() - 600_000,
        updatedAt: Date.now() - 600_000,
      });

      const seenConditionalHeaders: boolean[] = [];
      const mockFetch: FetchLike = async (url, init) => {
        const hdrs = (init?.headers ?? {}) as Record<string, string>;
        if (url.endsWith('/games/archives')) {
          return new Response(JSON.stringify({ archives: [arch.url] }), { status: 200 });
        }
        if (url === arch.url) {
          const hasCond = Boolean(hdrs['If-None-Match'] || hdrs['If-Modified-Since']);
          seenConditionalHeaders.push(hasCond);
          if (hasCond) {
            return new Response(null, { status: 304, headers: { etag: 'W/"stale-etag"' } });
          }
          return new Response(JSON.stringify({ games: [oldGameJson] }), {
            status: 200,
            headers: { etag: 'W/"stale-etag"' },
          });
        }
        if (url === `${arch.url}/pgn`) {
          return new Response(pgnTextWithNewGame, { status: 200 });
        }
        return new Response('not found', { status: 404 });
      };

      // Case A: Background update receives HTTP 304 from JSON, YET cross-checks /pgn and FINDS tymon301017!
      const res304 = await importChessComArchiveGames({
        db,
        username: 'withoutmax',
        mode: 'update',
        forceRefresh: false,
        fetchImpl: mockFetch,
        interArchiveDelayMs: 0,
        retryBaseMs: 1,
      });
      expect(seenConditionalHeaders[0]).toBe(true);
      expect(res304.imported).toBe(1);
      expect(res304.insertedIds[0]).toBe('cc:https://www.chess.com/game/live/94b37aee-0231-11f2-abce-4e823d01000f');
      expect(db.getGames('withoutmax').length).toBe(2);

      // Case B: Manual forceRefresh bypasses conditional ETag headers -> JSON returns 200, /pgn cross-checked -> 0 duplicates!
      const resForce = await importChessComArchiveGames({
        db,
        username: 'withoutmax',
        mode: 'update',
        forceRefresh: true,
        fetchImpl: mockFetch,
        interArchiveDelayMs: 0,
        retryBaseMs: 1,
      });
      expect(seenConditionalHeaders[1]).toBe(false);
      expect(resForce.imported).toBe(0);
      expect(resForce.statusReason).toBe('up_to_date');
      expect(db.getGames('withoutmax').length).toBe(2);
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('prevents duplicates across JSON numeric URL, /pgn UUID Link, and manual PGN paste', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v251-dedup-'));
    const db = new LocalDatabase(path.join(tmpDir, 'sigma-analysis.db'));
    try {
      const endTs = Math.floor(Date.parse('2026-12-27T20:14:06Z') / 1000);
      const moves = '1. d4 e5 2. Nf3 exd4 3. Nxd4 Nc6 4. Nxc6 bxc6';

      // 1. Manually pasted PGN saved as pgn:<hash>
      const manualRes = normalizeManualPgnGame(
        `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.27"]\n[White "withoutMax"]\n[Black "tymon301017"]\n[Result "1-0"]\n[UTCDate "2026.12.27"]\n[UTCTime "20:14:06"]\n[WhiteElo "903"]\n[BlackElo "875"]\n[TimeControl "180"]\n\n${moves} 1-0`,
        'withoutmax'
      );
      expect(manualRes.game).not.toBeNull();
      expect(db.upsertGames([manualRes.game!]).inserted).toBe(1);

      // 2. Same game arrives from /pgn archive with UUID Link -> MUST be skipped as duplicate!
      const pgnRaw = parseMonthlyPgnArchiveToRawGames(
        makePgnBlock({
          uuid: '94b37aee-0231-11f2-abce-4e823d01000f',
          white: 'withoutMax',
          black: 'tymon301017',
          whiteElo: 903,
          blackElo: 875,
          endDate: '2026.12.27',
          endTime: '20:14:06',
          timeControl: '180',
          moves,
        })
      )[0];
      const pgnGame = normalizeChessComGame(pgnRaw, 'withoutmax')!;
      expect(db.upsertGames([pgnGame]).inserted).toBe(0);

      // 3. Same game arrives later from JSON with numeric URL -> MUST be skipped as duplicate!
      const jsonGame = normalizeChessComGame(
        makeRawJsonGame({
          idNum: 191099999999,
          white: 'withoutMax',
          black: 'tymon301017',
          whiteRating: 903,
          blackRating: 875,
          endTime: endTs,
          timeClass: 'blitz',
          timeControl: '180',
          pgnMoves: moves,
        }),
        'withoutmax'
      )!;
      expect(db.upsertGames([jsonGame]).inserted).toBe(0);

      // 4. DIFFERENT game vs same opponent 15 minutes later -> MUST be imported!
      const rematchGame = normalizeChessComGame(
        makeRawJsonGame({
          idNum: 191100000123,
          white: 'tymon301017',
          black: 'withoutMax',
          whiteRating: 875,
          blackRating: 903,
          endTime: endTs + 900,
          timeClass: 'blitz',
          timeControl: '180',
          pgnMoves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4',
          result: '0-1',
        }),
        'withoutmax'
      )!;
      expect(db.upsertGames([rematchGame]).inserted).toBe(1);
      expect(db.getGames('withoutmax').length).toBe(2);
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('detects multiple new games of different colors & time classes independently of Elo changes, and keeps pending Elo retry', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v251-eloindep-'));
    const db = new LocalDatabase(path.join(tmpDir, 'sigma-analysis.db'));
    const arch = nowArchiveInfo();

    try {
      const t0 = Math.floor(Date.now() / 1000) - 3600;
      const gRapidWhite = makeRawJsonGame({
        idNum: 500001,
        white: 'withoutMax',
        black: 'RapidOpp',
        whiteRating: 838, // UNCHANGED rating!
        blackRating: 840,
        endTime: t0 + 300,
        timeClass: 'rapid',
        timeControl: '600',
        pgnMoves: '1. e4 e5 2. Bc4 Nf6',
        result: '1/2-1/2',
      });
      const gBulletBlack = makeRawJsonGame({
        idNum: 500002,
        white: 'BulletOpp',
        black: 'withoutMax',
        whiteRating: 660,
        blackRating: 664, // UNCHANGED rating!
        endTime: t0 + 600,
        timeClass: 'bullet',
        timeControl: '60',
        pgnMoves: '1. d4 d5 2. c4 e6',
        result: '1/2-1/2',
      });

      // Seed baseline Elo stats where rating does NOT change
      const unchangedStats: ChessComStats = {
        rapid: { last: 838, lastDate: t0, wins: 10, losses: 5, draws: 1 },
        blitz: { last: 895, lastDate: t0, wins: 20, losses: 10, draws: 0 },
        bullet: { last: 664, lastDate: t0, wins: 5, losses: 5, draws: 0 },
        fetchedAt: Date.now(),
      };
      const det0 = recordStatsAndDetectEloChange(db, 'withoutmax', unchangedStats, 1000);
      expect(det0.detection.hasChange).toBe(false);

      // Simulate API returning 2 new games even with identical Elo
      const mockFetch: FetchLike = async (url) => {
        if (url.endsWith('/games/archives')) {
          return new Response(JSON.stringify({ archives: [arch.url] }), { status: 200 });
        }
        if (url === arch.url) {
          return new Response(JSON.stringify({ games: [gRapidWhite, gBulletBlack] }), { status: 200 });
        }
        return new Response('', { status: 404 });
      };

      const res = await importChessComArchiveGames({
        db,
        username: 'withoutmax',
        mode: 'update',
        forceRefresh: true,
        fetchImpl: mockFetch,
        interArchiveDelayMs: 0,
        retryBaseMs: 1,
      });

      expect(res.imported).toBe(2);
      expect(res.statusReason).toBe('new_games');
      const eligible = selectNewEligibleGamesNewestFirst(db, res.insertedIds, 'Stockfish 19');
      expect(eligible.map((g) => g.id)).toEqual([
        'cc:https://www.chess.com/game/live/500002', // newest (bullet, black)
        'cc:https://www.chess.com/game/live/500001', // older (rapid, white)
      ]);
      expect(eligible[0].userColor).toBe('black');
      expect(eligible[0].timeClass).toBe('bullet');
      expect(eligible[1].userColor).toBe('white');
      expect(eligible[1].timeClass).toBe('rapid');

      // Re-fetching the exact same 2 games -> 0 imported, 2 skipped, zero duplicates
      const resAgain = await importChessComArchiveGames({
        db,
        username: 'withoutmax',
        mode: 'update',
        forceRefresh: true,
        fetchImpl: mockFetch,
        interArchiveDelayMs: 0,
        retryBaseMs: 1,
      });
      expect(resAgain.imported).toBe(0);
      expect(resAgain.skipped).toBe(2);
      expect(resAgain.statusReason).toBe('up_to_date');

      // Rating changed, game not published yet -> pending state persists cleanly
      const changedStats: ChessComStats = {
        ...unchangedStats,
        blitz: { last: 903, lastDate: t0 + 900, wins: 21, losses: 10, draws: 0 },
      };
      const det1 = recordStatsAndDetectEloChange(db, 'withoutmax', changedStats, 5000);
      expect(det1.detection.hasChange).toBe(true);
      expect(loadEloSyncState(db, 'withoutmax')?.pending?.affectedTimeClasses).toEqual(['blitz']);
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('surfaces Cloudflare Age header honestly and catches newer /pgn game even when JSON & PGN counts match', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-v252-age-'));
    const db = new LocalDatabase(path.join(tmpDir, 'sigma-analysis.db'));
    const arch = nowArchiveInfo();

    try {
      const t0 = Math.floor(Date.now() / 1000) - 3600;
      const oldJson = makeRawJsonGame({
        idNum: 700001,
        white: 'withoutMax',
        black: 'OlderOpp',
        whiteRating: 900,
        blackRating: 890,
        endTime: t0,
        timeClass: 'blitz',
        timeControl: '180',
        pgnMoves: '1. e4 e5 2. Nf3 Nc6',
      });
      const pad = (n: number) => String(n).padStart(2, '0');
      const dNew = new Date((t0 + 1800) * 1000);
      const dStr = `${dNew.getUTCFullYear()}.${pad(dNew.getUTCMonth() + 1)}.${pad(dNew.getUTCDate())}`;
      const tStr = `${pad(dNew.getUTCHours())}:${pad(dNew.getUTCMinutes())}:${pad(dNew.getUTCSeconds())}`;

      // Same count (1 vs 1), BUT /pgn has a NEWER game than stale Cloudflare-cached JSON!
      const fresherPgn = makePgnBlock({
        uuid: 'bbbb2222-0231-11f2-abce-4e823d01000f',
        white: 'withoutMax',
        black: 'FreshPgnOpp',
        whiteElo: 908,
        blackElo: 895,
        endDate: dStr,
        endTime: tStr,
        timeControl: '180',
        moves: '1. d4 d5 2. c4 e6 3. Nc3 Nf6',
      });

      const mockFetch: FetchLike = async (url) => {
        if (url.endsWith('/games/archives')) {
          return new Response(JSON.stringify({ archives: [arch.url] }), { status: 200 });
        }
        if (url === arch.url) {
          return new Response(JSON.stringify({ games: [oldJson] }), {
            status: 200,
            headers: { age: '1472', 'cf-cache-status': 'HIT' },
          });
        }
        if (url === `${arch.url}/pgn`) {
          return new Response(fresherPgn, { status: 200, headers: { age: '5' } });
        }
        return new Response('', { status: 404 });
      };

      const res = await importChessComArchiveGames({
        db,
        username: 'withoutmax',
        mode: 'update',
        forceRefresh: true,
        fetchImpl: mockFetch,
        interArchiveDelayMs: 0,
        retryBaseMs: 1,
      });

      expect(res.apiCacheAgeSeconds).toBe(1472);
      expect(res.imported).toBe(2);
      expect(res.insertedIds).toContain('cc:https://www.chess.com/game/live/bbbb2222-0231-11f2-abce-4e823d01000f');

      // Second run with stale Age header & 0 new games MUST mention the ~25 Min. cache age honestly!
      const resCached = await importChessComArchiveGames({
        db,
        username: 'withoutmax',
        mode: 'update',
        forceRefresh: true,
        fetchImpl: mockFetch,
        interArchiveDelayMs: 0,
        retryBaseMs: 1,
      });
      expect(resCached.imported).toBe(0);
      expect(resCached.diagnosticMessage).toContain('25 Min.');
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
