import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AppSettings,
  EngineIntensity,
  QueueEntry,
  ResourceProfile,
  StoredAnalysis,
  StoredGame,
  StoredProfileRecord,
  TrainerCard,
} from '@/types/chess';

export function computeRecommendedDefaults(): Pick<
  AppSettings,
  'engineThreads' | 'engineHashMb' | 'engineDepth' | 'engineMoveTimeMs' | 'multiPv'
> {
  const cores = Math.max(1, os.cpus().length || 4);
  const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
  const balancedThreads = Math.max(1, Math.min(cores - 1, Math.floor(cores * 0.5)));
  const balancedHash = Math.max(64, Math.min(1024, Math.floor(totalRamMb / 16 / 64) * 64));
  return {
    engineThreads: balancedThreads,
    engineHashMb: balancedHash || 256,
    engineDepth: 14,
    engineMoveTimeMs: 0,
    multiPv: 3,
  };
}

export function getResourcePreset(
  profile: ResourceProfile,
  cpuCores: number,
  totalRamMb: number
): { threads: number; hashMb: number } {
  const cores = Math.max(1, cpuCores || 4);
  const ram = Math.max(2048, totalRamMb || 8192);
  const clampHash = (mb: number) => Math.max(32, Math.min(4096, Math.round(mb / 32) * 32));

  switch (profile) {
    case 'quiet':
      return {
        threads: 1,
        hashMb: clampHash(Math.min(256, ram * 0.02)),
      };
    case 'balanced':
      return {
        threads: Math.max(1, Math.min(cores - 1, Math.ceil(cores * 0.5))),
        hashMb: clampHash(Math.min(1024, ram * 0.05)),
      };
    case 'fast':
      return {
        threads: Math.max(1, Math.min(cores - 1, Math.floor(cores * 0.75))),
        hashMb: clampHash(Math.min(2048, ram * 0.1)),
      };
    case 'max':
      return {
        threads: cores,
        hashMb: clampHash(Math.min(4096, ram * 0.2)),
      };
    case 'custom':
    default:
      return {
        threads: Math.max(1, Math.min(cores - 1, Math.ceil(cores * 0.5))),
        hashMb: clampHash(Math.min(1024, ram * 0.05)),
      };
  }
}

export function getIntensityParams(intensity: EngineIntensity): {
  depth: number;
  moveTimeMs: number;
  multiPv: number;
} {
  switch (intensity) {
    case 'fast':
      return { depth: 12, moveTimeMs: 0, multiPv: 2 };
    case 'deep':
      return { depth: 18, moveTimeMs: 0, multiPv: 3 };
    case 'standard':
    default:
      return { depth: 15, moveTimeMs: 0, multiPv: 3 };
  }
}

export function createDefaultSettings(): AppSettings {
  const rec = computeRecommendedDefaults();
  return {
    username: '',
    backfillLimit: 500,
    autoMode: 'backfill_then_watch',
    autoCheckNewGames: true,
    autoCheckIntervalMinutes: 15,
    minimizeToTray: true,
    launchAtStartup: false,
    engineIntensity: 'standard',
    resourceProfile: 'balanced',
    engineThreads: rec.engineThreads,
    engineHashMb: rec.engineHashMb,
    engineDepth: rec.engineDepth,
    engineMoveTimeMs: rec.engineMoveTimeMs,
    multiPv: rec.multiPv,
    boardTheme: 'slate',
    showCoordinates: true,
    showEvalBar: true,
    showBestMoveArrow: true,
    includeVariantsByDefault: false,
    theme: 'system',
  };
}

export interface ArchiveCacheRow {
  key: string;
  username: string;
  year: number;
  month: number;
  etag: string | null;
  lastModified: string | null;
  lastFetchedAt: number;
  gameCount: number;
}

export class LocalDatabase {
  public readonly dbPath: string;
  private db: DatabaseSync;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS kv_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS profiles (
        username TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY,
        owner_username TEXT NOT NULL,
        end_time INTEGER NOT NULL,
        time_class TEXT NOT NULL,
        result TEXT NOT NULL,
        user_color TEXT NOT NULL,
        eco TEXT NOT NULL,
        is_standard_variant INTEGER NOT NULL DEFAULT 1,
        analyzed INTEGER NOT NULL DEFAULT 0,
        archive_key TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_games_owner_time ON games(owner_username, end_time DESC);
      CREATE INDEX IF NOT EXISTS idx_games_analyzed ON games(owner_username, is_standard_variant, analyzed, end_time DESC);

      CREATE TABLE IF NOT EXISTS analyses (
        game_id TEXT PRIMARY KEY,
        engine_version TEXT NOT NULL,
        intensity TEXT NOT NULL,
        depth INTEGER NOT NULL,
        analyzed_at INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS archive_cache (
        key TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        year INTEGER NOT NULL,
        month INTEGER NOT NULL,
        etag TEXT,
        last_modified TEXT,
        last_fetched_at INTEGER NOT NULL,
        game_count INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS analysis_queue (
        game_id TEXT PRIMARY KEY,
        priority INTEGER NOT NULL DEFAULT 100,
        status TEXT NOT NULL DEFAULT 'pending',
        current_ply INTEGER NOT NULL DEFAULT 0,
        total_plies INTEGER NOT NULL DEFAULT 0,
        current_depth INTEGER NOT NULL DEFAULT 0,
        target_depth INTEGER NOT NULL DEFAULT 14,
        engine_version TEXT,
        intensity TEXT NOT NULL DEFAULT 'standard',
        error TEXT,
        added_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_queue_status_prio ON analysis_queue(status, priority DESC, added_at ASC);

      CREATE TABLE IF NOT EXISTS trainer_cards (
        id TEXT PRIMARY KEY,
        owner_username TEXT NOT NULL,
        kind TEXT NOT NULL,
        eco TEXT NOT NULL,
        user_color TEXT NOT NULL,
        next_due_at INTEGER NOT NULL,
        mistake_count INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_trainer_owner ON trainer_cards(owner_username, kind, next_due_at);
    `);

    // Recover any interrupted 'running' queue items from an unexpected exit / Windows restart
    this.db
      .prepare(`UPDATE analysis_queue SET status = 'pending', updated_at = ? WHERE status = 'running'`)
      .run(Date.now());
  }

  // ---- Settings ----
  getSettings(): AppSettings {
    const defaults = createDefaultSettings();
    const row = this.db
      .prepare(`SELECT value_json FROM kv_settings WHERE key = 'app_settings'`)
      .get() as { value_json: string } | undefined;
    if (!row) return defaults;
    try {
      const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
      return { ...defaults, ...parsed };
    } catch {
      return defaults;
    }
  }

  saveSettings(next: AppSettings): AppSettings {
    const clean: AppSettings = {
      ...next,
      username: (next.username ?? '').trim().toLowerCase(),
      backfillLimit: Math.max(10, Math.min(2000, Math.round(next.backfillLimit || 500))),
      engineThreads: Math.max(1, Math.min(64, Math.round(next.engineThreads || 1))),
      engineHashMb: Math.max(16, Math.min(16384, Math.round(next.engineHashMb || 256))),
      engineDepth: Math.max(6, Math.min(26, Math.round(next.engineDepth || 14))),
      engineMoveTimeMs: Math.max(0, Math.min(60000, Math.round(next.engineMoveTimeMs || 0))),
      multiPv: Math.max(1, Math.min(5, Math.round(next.multiPv || 3))),
      autoCheckIntervalMinutes: Math.max(5, Math.min(240, Math.round(next.autoCheckIntervalMinutes || 15))),
    };
    this.db
      .prepare(
        `INSERT INTO kv_settings (key, value_json, updated_at)
         VALUES ('app_settings', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(clean), Date.now());
    return clean;
  }

  resetSettings(): AppSettings {
    this.db.prepare(`DELETE FROM kv_settings WHERE key = 'app_settings'`).run();
    return createDefaultSettings();
  }

  getKv<T>(key: string): T | null {
    const row = this.db
      .prepare(`SELECT value_json FROM kv_settings WHERE key = ?`)
      .get(key) as { value_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.value_json) as T;
    } catch {
      return null;
    }
  }

  setKv(key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO kv_settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(key, JSON.stringify(value), Date.now());
  }

  // ---- Profiles ----
  saveProfile(record: StoredProfileRecord): void {
    const username = record.username.trim().toLowerCase();
    this.db
      .prepare(
        `INSERT INTO profiles (username, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(username) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
      )
      .run(username, JSON.stringify({ ...record, username }), Date.now());
  }

  getProfile(username: string): StoredProfileRecord | null {
    if (!username) return null;
    const row = this.db
      .prepare(`SELECT payload_json FROM profiles WHERE username = ?`)
      .get(username.trim().toLowerCase()) as { payload_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.payload_json) as StoredProfileRecord;
    } catch {
      return null;
    }
  }

  // ---- Archive Cache ----
  getArchiveCache(username: string, year: number, month: number): ArchiveCacheRow | null {
    const key = `${username.toLowerCase()}:${year}/${String(month).padStart(2, '0')}`;
    const row = this.db
      .prepare(
        `SELECT key, username, year, month, etag, last_modified as lastModified,
                last_fetched_at as lastFetchedAt, game_count as gameCount
         FROM archive_cache WHERE key = ?`
      )
      .get(key) as ArchiveCacheRow | undefined;
    return row ?? null;
  }

  saveArchiveCache(entry: ArchiveCacheRow): void {
    this.db
      .prepare(
        `INSERT INTO archive_cache (key, username, year, month, etag, last_modified, last_fetched_at, game_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           etag = excluded.etag,
           last_modified = excluded.last_modified,
           last_fetched_at = excluded.last_fetched_at,
           game_count = excluded.game_count`
      )
      .run(
        entry.key,
        entry.username.toLowerCase(),
        entry.year,
        entry.month,
        entry.etag,
        entry.lastModified,
        entry.lastFetchedAt,
        entry.gameCount
      );
  }

  // ---- Games ----
  upsertGames(games: StoredGame[]): { inserted: number; skipped: number; insertedIds: string[] } {
    if (games.length === 0) return { inserted: 0, skipped: 0, insertedIds: [] };
    const existsStmt = this.db.prepare(`SELECT 1 FROM games WHERE id = ?`);
    const insertStmt = this.db.prepare(`
      INSERT INTO games (
        id, owner_username, end_time, time_class, result, user_color, eco,
        is_standard_variant, analyzed, archive_key, payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let inserted = 0;
    let skipped = 0;
    const insertedIds: string[] = [];

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (const g of games) {
        const exists = existsStmt.get(g.id);
        if (exists) {
          skipped++;
          continue;
        }
        insertStmt.run(
          g.id,
          g.ownerUsername.toLowerCase(),
          g.endTime,
          g.timeClass,
          g.result,
          g.userColor,
          g.eco,
          g.isStandardVariant ? 1 : 0,
          g.analyzed ? 1 : 0,
          g.archiveKey,
          JSON.stringify(g),
          g.createdAt || Date.now()
        );
        inserted++;
        insertedIds.push(g.id);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { inserted, skipped, insertedIds };
  }

  getGames(username?: string): StoredGame[] {
    const rows = username
      ? (this.db
          .prepare(`SELECT payload_json FROM games WHERE owner_username = ? ORDER BY end_time DESC`)
          .all(username.trim().toLowerCase()) as Array<{ payload_json: string }>)
      : (this.db
          .prepare(`SELECT payload_json FROM games ORDER BY end_time DESC`)
          .all() as Array<{ payload_json: string }>);

    const out: StoredGame[] = [];
    for (const r of rows) {
      try {
        out.push(JSON.parse(r.payload_json) as StoredGame);
      } catch {
        // skip corrupted row gracefully
      }
    }
    return out;
  }

  getGameById(id: string): StoredGame | null {
    const row = this.db
      .prepare(`SELECT payload_json FROM games WHERE id = ?`)
      .get(id) as { payload_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.payload_json) as StoredGame;
    } catch {
      return null;
    }
  }

  getNewestUnanalyzedGameIds(username: string, limit = 500): string[] {
    const rows = this.db
      .prepare(
        `SELECT id FROM games
         WHERE owner_username = ? AND is_standard_variant = 1 AND analyzed = 0
         ORDER BY end_time DESC
         LIMIT ?`
      )
      .all(username.trim().toLowerCase(), Math.max(1, limit)) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }

  getGameCounts(username: string): { imported: number; analyzed: number; standard: number } {
    const lower = username.trim().toLowerCase();
    const row = this.db
      .prepare(
        `SELECT
           COUNT(*) as imported,
           SUM(CASE WHEN is_standard_variant = 1 THEN 1 ELSE 0 END) as standard,
           SUM(CASE WHEN analyzed = 1 THEN 1 ELSE 0 END) as analyzed
         FROM games WHERE owner_username = ?`
      )
      .get(lower) as { imported: number; standard: number | null; analyzed: number | null };
    return {
      imported: Number(row?.imported ?? 0),
      standard: Number(row?.standard ?? 0),
      analyzed: Number(row?.analyzed ?? 0),
    };
  }

  deleteGame(id: string): void {
    this.db.prepare(`DELETE FROM games WHERE id = ?`).run(id);
  }

  // ---- Analyses ----
  saveAnalysis(analysis: StoredAnalysis): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO analyses (game_id, engine_version, intensity, depth, analyzed_at, payload_json)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(game_id) DO UPDATE SET
             engine_version = excluded.engine_version,
             intensity = excluded.intensity,
             depth = excluded.depth,
             analyzed_at = excluded.analyzed_at,
             payload_json = excluded.payload_json`
        )
        .run(
          analysis.gameId,
          analysis.engineVersion,
          analysis.intensity,
          analysis.depth,
          analysis.analyzedAt,
          JSON.stringify(analysis)
        );

      const game = this.getGameById(analysis.gameId);
      if (game) {
        const updated: StoredGame = {
          ...game,
          analyzed: true,
          analysisSource: analysis.source,
          analysisEngineVersion: analysis.engineVersion,
          analysisDepth: analysis.depth,
          analysisIntensity: analysis.intensity,
          accuracyEstimateUser: analysis.userSummary.accuracyEstimate,
          acplUser: analysis.userSummary.acpl,
          brilliantCount: analysis.userSummary.brilliant,
          bestCount: analysis.userSummary.best,
          goodCount: analysis.userSummary.good,
          okCount: analysis.userSummary.ok,
          inaccuracyCount: analysis.userSummary.inaccuracy,
          mistakeCount: analysis.userSummary.mistake,
          blunderCount: analysis.userSummary.blunder,
        };
        this.db
          .prepare(`UPDATE games SET analyzed = 1, payload_json = ? WHERE id = ?`)
          .run(JSON.stringify(updated), analysis.gameId);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  getAnalysisByGameId(gameId: string): StoredAnalysis | null {
    const row = this.db
      .prepare(`SELECT payload_json FROM analyses WHERE game_id = ?`)
      .get(gameId) as { payload_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.payload_json) as StoredAnalysis;
    } catch {
      return null;
    }
  }

  getAnalyses(): StoredAnalysis[] {
    const rows = this.db
      .prepare(`SELECT payload_json FROM analyses ORDER BY analyzed_at DESC`)
      .all() as Array<{ payload_json: string }>;
    const out: StoredAnalysis[] = [];
    for (const r of rows) {
      try {
        out.push(JSON.parse(r.payload_json) as StoredAnalysis);
      } catch {
        // skip
      }
    }
    return out;
  }

  // ---- Persistent Queue ----
  enqueueGames(
    gameIds: string[],
    opts: { priority?: number; intensity?: EngineIntensity; targetDepth?: number; forceRequeue?: boolean } = {}
  ): number {
    if (gameIds.length === 0) return 0;
    const now = Date.now();
    const intensity = opts.intensity ?? 'standard';
    const targetDepth = opts.targetDepth ?? 14;
    const basePriority = opts.priority ?? 100;

    const getGameStmt = this.db.prepare(`SELECT payload_json, end_time, analyzed, is_standard_variant FROM games WHERE id = ?`);
    const getQueueStmt = this.db.prepare(`SELECT status, priority FROM analysis_queue WHERE game_id = ?`);
    const upsertStmt = this.db.prepare(`
      INSERT INTO analysis_queue (
        game_id, priority, status, current_ply, total_plies, current_depth, target_depth,
        engine_version, intensity, error, added_at, updated_at
      ) VALUES (?, ?, 'pending', 0, ?, 0, ?, NULL, ?, NULL, ?, ?)
      ON CONFLICT(game_id) DO UPDATE SET
        priority = MAX(analysis_queue.priority, excluded.priority),
        status = CASE WHEN excluded.status = 'pending' THEN 'pending' ELSE analysis_queue.status END,
        intensity = excluded.intensity,
        target_depth = excluded.target_depth,
        error = NULL,
        updated_at = excluded.updated_at
    `);

    let added = 0;
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (let i = 0; i < gameIds.length; i++) {
        const id = gameIds[i];
        const gRow = getGameStmt.get(id) as
          | { payload_json: string; end_time: number; analyzed: number; is_standard_variant: number }
          | undefined;
        if (!gRow || gRow.is_standard_variant !== 1) continue;
        if (gRow.analyzed === 1 && !opts.forceRequeue) continue;

        const qRow = getQueueStmt.get(id) as { status: string; priority: number } | undefined;
        if (qRow && (qRow.status === 'pending' || qRow.status === 'running') && !opts.forceRequeue) {
          continue;
        }
        if (qRow && qRow.status === 'done' && !opts.forceRequeue) continue;

        let totalPlies = 0;
        try {
          const g = JSON.parse(gRow.payload_json) as StoredGame;
          totalPlies = g.plyCount || 0;
        } catch {
          totalPlies = 0;
        }

        // Preserve newest-first order by offsetting priority with end_time scaled rank or index
        const prio = basePriority - i * 0.001;
        upsertStmt.run(id, Math.round(prio * 1000) / 1000, totalPlies, targetDepth, intensity, now, now);
        added++;
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return added;
  }

  getNextPendingQueueItem(): QueueEntry | null {
    const row = this.db
      .prepare(
        `SELECT q.*, g.end_time, g.payload_json
         FROM analysis_queue q
         JOIN games g ON g.id = q.game_id
         WHERE q.status = 'pending'
         ORDER BY q.priority DESC, g.end_time DESC
         LIMIT 1`
      )
      .get() as Record<string, any> | undefined;
    if (!row) return null;
    return this.mapQueueRow(row);
  }

  getQueueEntries(limit = 300): QueueEntry[] {
    const rows = this.db
      .prepare(
        `SELECT q.*, g.end_time, g.payload_json
         FROM analysis_queue q
         JOIN games g ON g.id = q.game_id
         ORDER BY
           CASE q.status WHEN 'running' THEN 0 WHEN 'pending' THEN 1 WHEN 'paused' THEN 2 WHEN 'error' THEN 3 WHEN 'cancelled' THEN 4 ELSE 5 END,
           q.priority DESC,
           g.end_time DESC
         LIMIT ?`
      )
      .all(limit) as Array<Record<string, any>>;
    return rows.map((r) => this.mapQueueRow(r));
  }

  private mapQueueRow(row: Record<string, any>): QueueEntry {
    let opponentName: string | undefined;
    let dateIso: string | undefined;
    let userColor: QueueEntry['userColor'];
    let timeClass: QueueEntry['timeClass'];
    let moveCount: number | undefined;
    try {
      const g = JSON.parse(row.payload_json) as StoredGame;
      opponentName = g.opponentName;
      dateIso = g.dateIso;
      userColor = g.userColor;
      timeClass = g.timeClass;
      moveCount = g.moveCount;
    } catch {
      // ignore
    }
    return {
      gameId: row.game_id,
      priority: Number(row.priority),
      status: row.status,
      currentPly: Number(row.current_ply),
      totalPlies: Number(row.total_plies),
      currentDepth: Number(row.current_depth),
      targetDepth: Number(row.target_depth),
      engineVersion: row.engine_version ?? undefined,
      intensity: row.intensity,
      error: row.error ?? undefined,
      addedAt: Number(row.added_at),
      updatedAt: Number(row.updated_at),
      opponentName,
      dateIso,
      userColor,
      timeClass,
      moveCount,
    };
  }

  updateQueueItem(
    gameId: string,
    patch: Partial<{
      status: QueueEntry['status'];
      currentPly: number;
      totalPlies: number;
      currentDepth: number;
      targetDepth: number;
      engineVersion: string | null;
      error: string | null;
      priority: number;
    }>
  ): void {
    const sets: string[] = ['updated_at = ?'];
    const params: any[] = [Date.now()];
    if (patch.status !== undefined) {
      sets.push('status = ?');
      params.push(patch.status);
    }
    if (patch.currentPly !== undefined) {
      sets.push('current_ply = ?');
      params.push(patch.currentPly);
    }
    if (patch.totalPlies !== undefined) {
      sets.push('total_plies = ?');
      params.push(patch.totalPlies);
    }
    if (patch.currentDepth !== undefined) {
      sets.push('current_depth = ?');
      params.push(patch.currentDepth);
    }
    if (patch.targetDepth !== undefined) {
      sets.push('target_depth = ?');
      params.push(patch.targetDepth);
    }
    if (patch.engineVersion !== undefined) {
      sets.push('engine_version = ?');
      params.push(patch.engineVersion);
    }
    if (patch.error !== undefined) {
      sets.push('error = ?');
      params.push(patch.error);
    }
    if (patch.priority !== undefined) {
      sets.push('priority = ?');
      params.push(patch.priority);
    }
    params.push(gameId);
    this.db.prepare(`UPDATE analysis_queue SET ${sets.join(', ')} WHERE game_id = ?`).run(...params);
  }

  getQueueCounts(): { pending: number; running: number; done: number; error: number } {
    const rows = this.db
      .prepare(`SELECT status, COUNT(*) as cnt FROM analysis_queue GROUP BY status`)
      .all() as Array<{ status: string; cnt: number }>;
    const res = { pending: 0, running: 0, done: 0, error: 0 };
    for (const r of rows) {
      if (r.status === 'pending' || r.status === 'paused') res.pending += Number(r.cnt);
      else if (r.status === 'running') res.running += Number(r.cnt);
      else if (r.status === 'done') res.done += Number(r.cnt);
      else if (r.status === 'error') res.error += Number(r.cnt);
    }
    return res;
  }

  resetQueue(): void {
    this.db.prepare(`DELETE FROM analysis_queue`).run();
  }

  // ---- Trainer Cards ----
  replaceTrainerCards(ownerUsername: string, cards: TrainerCard[]): void {
    const lower = ownerUsername.trim().toLowerCase();
    const stmt = this.db.prepare(`
      INSERT INTO trainer_cards (id, owner_username, kind, eco, user_color, next_due_at, mistake_count, payload_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare(`DELETE FROM trainer_cards WHERE owner_username = ?`).run(lower);
      for (const c of cards) {
        stmt.run(
          c.id,
          lower,
          c.kind,
          c.eco,
          c.userColor,
          c.nextDueAt,
          c.mistakeCount,
          JSON.stringify(c),
          c.updatedAt || Date.now()
        );
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  saveTrainerCard(card: TrainerCard): void {
    this.db
      .prepare(
        `INSERT INTO trainer_cards (id, owner_username, kind, eco, user_color, next_due_at, mistake_count, payload_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           next_due_at = excluded.next_due_at,
           mistake_count = excluded.mistake_count,
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`
      )
      .run(
        card.id,
        card.ownerUsername.toLowerCase(),
        card.kind,
        card.eco,
        card.userColor,
        card.nextDueAt,
        card.mistakeCount,
        JSON.stringify(card),
        Date.now()
      );
  }

  getTrainerCards(ownerUsername: string): TrainerCard[] {
    const rows = this.db
      .prepare(`SELECT payload_json FROM trainer_cards WHERE owner_username = ? ORDER BY mistake_count DESC, next_due_at ASC`)
      .all(ownerUsername.trim().toLowerCase()) as Array<{ payload_json: string }>;
    const out: TrainerCard[] = [];
    for (const r of rows) {
      try {
        out.push(JSON.parse(r.payload_json) as TrainerCard);
      } catch {
        // skip
      }
    }
    return out;
  }

  // ---- Maintenance & Backups ----
  clearUserData(username?: string): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (!username) {
        this.db.exec(`
          DELETE FROM analysis_queue;
          DELETE FROM analyses;
          DELETE FROM trainer_cards;
          DELETE FROM archive_cache;
          DELETE FROM games;
          DELETE FROM profiles;
        `);
      } else {
        const lower = username.trim().toLowerCase();
        this.db.prepare(`DELETE FROM games WHERE owner_username = ?`).run(lower);
        this.db.prepare(`DELETE FROM profiles WHERE username = ?`).run(lower);
        this.db.prepare(`DELETE FROM archive_cache WHERE username = ?`).run(lower);
        this.db.prepare(`DELETE FROM trainer_cards WHERE owner_username = ?`).run(lower);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  createBackupCopy(destFilePath: string): void {
    // Checkpoint WAL first so the copy is fully consistent
    this.db.exec('PRAGMA wal_checkpoint(FULL);');
    fs.copyFileSync(this.dbPath, destFilePath);
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      // ignore
    }
  }
}
