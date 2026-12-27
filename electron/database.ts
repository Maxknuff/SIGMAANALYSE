import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AnalysisProfile,
  AppNotification,
  AppSettings,
  CompactAnalysis,
  EngineIntensity,
  FeedbackCategory,
  FeedbackReport,
  FeedbackStatus,
  GameSearchHit,
  ImportArchiveRecord,
  ImportArchiveStatus,
  ImportCheckpointState,
  ImportDiagnosticsSummary,
  ImportErrorRecord,
  OpeningDetailSummary,
  PlayerColor,
  QueueEntry,
  ResourceProfile,
  StorageBreakdown,
  StoredAnalysis,
  StoredGame,
  StoredProfileRecord,
  TrainerCard,
  TrainerPageResult,
  TrainerStatsSummary,
  TrainingDiagnostics,
} from '@/types/chess';
import { computeOpeningStats, type OpeningStatRow } from '@/lib/stats/analytics';

export const DB_SCHEMA_VERSION = 5;
export const DETAILED_WINDOW_LIMIT = 10; // Newest 10 games auto-analyzed in full detail!
export const CENTRAL_DB_FILENAME = 'sigma-analysis.db';
export const LEGACY_DB_FILENAME = 'sigma-analyse.sqlite';

export function computePgnHash(pgn?: string): string {
  const normalized = (pgn ?? '').replace(/\r\n/g, '\n').trim();
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

/**
 * Resolves the permanent Windows AppData database path (`sigma-analysis.db`).
 * Safely and losslessly migrates from legacy `sigma-analyse.sqlite` if needed,
 * leaving a backup copy of the legacy file untouched.
 */
export function resolveCentralDbPath(userDataDir: string): {
  dbPath: string;
  migratedFrom: string | null;
} {
  fs.mkdirSync(userDataDir, { recursive: true });
  const targetPath = path.join(userDataDir, CENTRAL_DB_FILENAME);
  const legacyPath = path.join(userDataDir, LEGACY_DB_FILENAME);

  if (!fs.existsSync(targetPath) && fs.existsSync(legacyPath)) {
    try {
      // Checkpoint WAL safely if legacy DB is readable
      const legacyDb = new DatabaseSync(legacyPath);
      try {
        legacyDb.exec('PRAGMA wal_checkpoint(FULL);');
      } catch {
        // ignore if locked
      } finally {
        legacyDb.close();
      }
    } catch {
      // Fall back to direct file copy below
    }

    fs.copyFileSync(legacyPath, targetPath);
    // If WAL existed & wasn't checkpointed, copy it too so zero recent writes are lost
    const legacyWal = `${legacyPath}-wal`;
    if (fs.existsSync(legacyWal) && fs.statSync(legacyWal).size > 0) {
      try {
        fs.copyFileSync(legacyWal, `${targetPath}-wal`);
      } catch {
        // ignore
      }
    }

    // Keep an explicit untouched legacy backup
    const bakPath = `${legacyPath}.legacy-backup`;
    if (!fs.existsSync(bakPath)) {
      try {
        fs.copyFileSync(legacyPath, bakPath);
      } catch {
        // ignore
      }
    }
    return { dbPath: targetPath, migratedFrom: legacyPath };
  }

  return { dbPath: targetPath, migratedFrom: null };
}

/**
 * Conservative, background-friendly resource presets.
 * `cpuLimitPercent` targets % of TOTAL logical PC CPU capacity across all cores.
 * Default (`balanced`) uses 1 thread and caps Stockfish to ~10% of total CPU capacity!
 */
export function getResourcePreset(
  profile: ResourceProfile,
  cpuCores: number,
  totalRamMb: number
): { threads: number; hashMb: number; cpuLimitPercent: number } {
  const cores = Math.max(1, cpuCores || 4);
  const ram = Math.max(2048, totalRamMb || 8192);
  const clampHash = (mb: number) => Math.max(32, Math.min(2048, Math.round(mb / 32) * 32));

  switch (profile) {
    case 'quiet': // Energiesparend: 1 thread, 5% total PC CPU
      return {
        threads: 1,
        hashMb: clampHash(Math.min(64, ram * 0.008)),
        cpuLimitPercent: 5,
      };
    case 'balanced': // Ausgewogen (Standard): 1 thread, 10% total PC CPU
      return {
        threads: 1,
        hashMb: clampHash(Math.min(128, ram * 0.015)),
        cpuLimitPercent: 10,
      };
    case 'fast': // Schnell: up to 2 threads, 25% total PC CPU
      return {
        threads: Math.max(1, Math.min(2, Math.floor(cores * 0.25) || 1)),
        hashMb: clampHash(Math.min(256, ram * 0.025)),
        cpuLimitPercent: 25,
      };
    case 'max': // Maximal: explicit opt-in only!
      return {
        threads: Math.max(1, cores - (cores >= 4 ? 1 : 0)),
        hashMb: clampHash(Math.min(1024, ram * 0.08)),
        cpuLimitPercent: 100,
      };
    case 'custom':
    default:
      return {
        threads: 1,
        hashMb: 128,
        cpuLimitPercent: 10,
      };
  }
}

export function getProfileEngineParams(profile: AnalysisProfile, settings?: Partial<AppSettings>): {
  depth: number;
  multiPv: number;
  intensity: EngineIntensity;
  moveTimeMs: number;
} {
  if (profile === 'compact') {
    return {
      depth: 9,
      multiPv: 1,
      intensity: 'fast',
      moveTimeMs: 0,
    };
  }
  if (profile === 'quick') {
    return {
      depth: Math.max(8, Math.min(13, settings?.quickDepth ?? 10)),
      multiPv: 2, // MultiPV 2 enables objective Brilliant edge comparison on the newest 50 games
      intensity: 'fast',
      moveTimeMs: 0,
    };
  }
  return {
    depth: Math.max(12, Math.min(22, settings?.engineDepth ?? 15)),
    multiPv: Math.max(2, Math.min(4, settings?.multiPv ?? 3)),
    intensity: 'deep',
    moveTimeMs: settings?.engineMoveTimeMs ?? 0,
  };
}

export function getIntensityParams(intensity: EngineIntensity): {
  depth: number;
  moveTimeMs: number;
  multiPv: number;
} {
  switch (intensity) {
    case 'fast':
      return { depth: 10, moveTimeMs: 0, multiPv: 1 };
    case 'deep':
      return { depth: 16, moveTimeMs: 0, multiPv: 3 };
    case 'standard':
    default:
      return { depth: 14, moveTimeMs: 0, multiPv: 2 };
  }
}

export function createDefaultSettings(): AppSettings {
  const cores = Math.max(1, os.cpus().length || 4);
  const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
  const preset = getResourcePreset('balanced', cores, totalRamMb);
  return {
    username: '',
    importMode: 'all', // Default: import ALL available Chess.com games!
    backfillLimit: 0, // 0 = unlimited when importMode === 'all'
    autoMode: 'backfill_then_watch',
    autoCheckNewGames: true,
    autoCheckIntervalMinutes: 15,
    minimizeToTray: false, // v2.4.0: X button completely closes the app by default!
    launchAtStartup: false,
    desktopNotifications: false,
    sidebarCollapsed: false,
    enableDeepPass: false, // Top 10 already run at solid quality depth 14 / MultiPV 2!
    engineIntensity: 'standard',
    resourceProfile: 'balanced',
    cpuLimitPercent: preset.cpuLimitPercent, // 10%!
    engineThreads: preset.threads, // 1 thread!
    engineHashMb: preset.hashMb, // conservative 128 MB!
    engineDepth: 14,
    quickDepth: 14,
    engineMoveTimeMs: 0,
    multiPv: 2,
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
  public readonly legacyMigratedFrom: string | null;
  private db: DatabaseSync;
  private openingStatsMemCache = new Map<string, OpeningStatRow[]>();

  constructor(dbPath: string, legacyMigratedFrom: string | null = null) {
    this.dbPath = dbPath;
    this.legacyMigratedFrom = legacyMigratedFrom;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private tableHasColumn(table: string, col: string): boolean {
    const rows = this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    return rows.some((r) => r.name === col);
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
      CREATE INDEX IF NOT EXISTS idx_games_opening ON games(owner_username, eco, user_color);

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

      CREATE TABLE IF NOT EXISTS opening_stats_cache (
        cache_key TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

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
    `);

    // ---- Lossless migration for `analyses` -> composite PK (game_id, profile) ----
    const analysesExists = Boolean(
      this.db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='analyses'`).get()
    );
    if (!analysesExists) {
      this.db.exec(`
        CREATE TABLE analyses (
          game_id TEXT NOT NULL,
          profile TEXT NOT NULL DEFAULT 'quick',
          engine_version TEXT NOT NULL,
          intensity TEXT NOT NULL,
          depth INTEGER NOT NULL,
          analyzed_at INTEGER NOT NULL,
          payload_json TEXT NOT NULL,
          PRIMARY KEY (game_id, profile),
          FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_analyses_profile ON analyses(profile, analyzed_at DESC);
      `);
    } else if (!this.tableHasColumn('analyses', 'profile')) {
      this.db.exec('BEGIN IMMEDIATE;');
      try {
        this.db.exec(`ALTER TABLE analyses RENAME TO analyses_legacy;`);
        this.db.exec(`
          CREATE TABLE analyses (
            game_id TEXT NOT NULL,
            profile TEXT NOT NULL DEFAULT 'quick',
            engine_version TEXT NOT NULL,
            intensity TEXT NOT NULL,
            depth INTEGER NOT NULL,
            analyzed_at INTEGER NOT NULL,
            payload_json TEXT NOT NULL,
            PRIMARY KEY (game_id, profile),
            FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
          );
          INSERT OR IGNORE INTO analyses (game_id, profile, engine_version, intensity, depth, analyzed_at, payload_json)
          SELECT
            game_id,
            CASE WHEN depth >= 14 THEN 'deep' ELSE 'quick' END,
            engine_version, intensity, depth, analyzed_at, payload_json
          FROM analyses_legacy;
          DROP TABLE analyses_legacy;
          CREATE INDEX IF NOT EXISTS idx_analyses_profile ON analyses(profile, analyzed_at DESC);
        `);
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
    }

    // ---- Lossless migration for `analysis_queue` -> add profile, phase & unique (game_id, profile) ----
    const queueExists = Boolean(
      this.db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='analysis_queue'`).get()
    );
    if (!queueExists) {
      this.db.exec(`
        CREATE TABLE analysis_queue (
          game_id TEXT NOT NULL,
          profile TEXT NOT NULL DEFAULT 'quick',
          phase INTEGER NOT NULL DEFAULT 2,
          priority REAL NOT NULL DEFAULT 100,
          status TEXT NOT NULL DEFAULT 'pending',
          current_ply INTEGER NOT NULL DEFAULT 0,
          total_plies INTEGER NOT NULL DEFAULT 0,
          current_depth INTEGER NOT NULL DEFAULT 0,
          target_depth INTEGER NOT NULL DEFAULT 10,
          engine_version TEXT,
          intensity TEXT NOT NULL DEFAULT 'fast',
          error TEXT,
          added_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (game_id, profile),
          FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_queue_status_prio ON analysis_queue(status, phase ASC, priority DESC, added_at ASC);
      `);
    } else if (!this.tableHasColumn('analysis_queue', 'profile')) {
      this.db.exec('BEGIN IMMEDIATE;');
      try {
        this.db.exec(`ALTER TABLE analysis_queue RENAME TO analysis_queue_legacy;`);
        this.db.exec(`
          CREATE TABLE analysis_queue (
            game_id TEXT NOT NULL,
            profile TEXT NOT NULL DEFAULT 'quick',
            phase INTEGER NOT NULL DEFAULT 2,
            priority REAL NOT NULL DEFAULT 100,
            status TEXT NOT NULL DEFAULT 'pending',
            current_ply INTEGER NOT NULL DEFAULT 0,
            total_plies INTEGER NOT NULL DEFAULT 0,
            current_depth INTEGER NOT NULL DEFAULT 0,
            target_depth INTEGER NOT NULL DEFAULT 10,
            engine_version TEXT,
            intensity TEXT NOT NULL DEFAULT 'fast',
            error TEXT,
            added_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (game_id, profile),
            FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
          );
          INSERT OR IGNORE INTO analysis_queue (
            game_id, profile, phase, priority, status, current_ply, total_plies,
            current_depth, target_depth, engine_version, intensity, error, added_at, updated_at
          )
          SELECT
            game_id, 'quick', 2, priority,
            CASE WHEN status = 'running' THEN 'pending' ELSE status END,
            current_ply, total_plies, current_depth,
            CASE WHEN target_depth > 11 THEN 10 ELSE target_depth END,
            engine_version, 'fast', error, added_at, updated_at
          FROM analysis_queue_legacy;
          DROP TABLE analysis_queue_legacy;
          CREATE INDEX IF NOT EXISTS idx_queue_status_prio ON analysis_queue(status, phase ASC, priority DESC, added_at ASC);
        `);
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
    }

    // ---- Add fast composite columns & indexes on `trainer_cards` (preserving ALL 2,340+ rows!) ----
    if (!this.tableHasColumn('trainer_cards', 'ply')) {
      this.db.exec(`ALTER TABLE trainer_cards ADD COLUMN ply INTEGER NOT NULL DEFAULT 0;`);
      this.db.exec(`ALTER TABLE trainer_cards ADD COLUMN cp_loss INTEGER NOT NULL DEFAULT 0;`);
      this.db.exec(`ALTER TABLE trainer_cards ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;`);
      this.db.exec(`ALTER TABLE trainer_cards ADD COLUMN successes INTEGER NOT NULL DEFAULT 0;`);
      // Backfill scalar columns from existing JSON in one fast SQL update
      this.db.exec(`
        UPDATE trainer_cards SET
          ply = COALESCE(json_extract(payload_json, '$.ply'), 0),
          cp_loss = COALESCE(json_extract(payload_json, '$.cpLoss'), 0),
          attempts = COALESCE(json_extract(payload_json, '$.attempts'), 0),
          successes = COALESCE(json_extract(payload_json, '$.successes'), 0);
      `);
    }
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_trainer_owner_due ON trainer_cards(owner_username, next_due_at, mistake_count DESC);
      CREATE INDEX IF NOT EXISTS idx_trainer_owner_kind ON trainer_cards(owner_username, kind, mistake_count DESC, cp_loss DESC);
      CREATE INDEX IF NOT EXISTS idx_trainer_owner_color ON trainer_cards(owner_username, user_color, kind, ply);
      CREATE INDEX IF NOT EXISTS idx_trainer_owner_eco ON trainer_cards(owner_username, eco);
    `);

    // Add precomputed `opening_seq` column on games (fast instant opening details)
    if (!this.tableHasColumn('games', 'opening_seq')) {
      this.db.exec(`ALTER TABLE games ADD COLUMN opening_seq TEXT;`);
    }

    // ---- v2.1.0 Schema: `pgn_hash`, `pinned_detailed`, `compact_analyses`, `schema_meta` ----
    if (!this.tableHasColumn('games', 'pgn_hash')) {
      this.db.exec(`ALTER TABLE games ADD COLUMN pgn_hash TEXT;`);
    }
    if (!this.tableHasColumn('games', 'pinned_detailed')) {
      this.db.exec(`ALTER TABLE games ADD COLUMN pinned_detailed INTEGER NOT NULL DEFAULT 0;`);
    }
    if (!this.tableHasColumn('analyses', 'pgn_hash')) {
      this.db.exec(`ALTER TABLE analyses ADD COLUMN pgn_hash TEXT;`);
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS compact_analyses (
        game_id TEXT PRIMARY KEY,
        pgn_hash TEXT NOT NULL,
        engine_version TEXT NOT NULL,
        depth INTEGER NOT NULL,
        confidence TEXT NOT NULL DEFAULT 'compact_estimate',
        analyzed_at INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_compact_analyzed_at ON compact_analyses(analyzed_at DESC);

      CREATE TABLE IF NOT EXISTS schema_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    // ---- v2.2.0 Schema v4: automatic pre-migration backup, `notifications`, `opponent_name` index ----
    const prevSchemaRow = this.db
      .prepare(`SELECT value FROM schema_meta WHERE key = 'schema_version'`)
      .get() as { value: string } | undefined;
    const prevSchemaVer = Number(prevSchemaRow?.value ?? '0');
    if (prevSchemaVer > 0 && prevSchemaVer < DB_SCHEMA_VERSION) {
      const bakPath = `${this.dbPath}.pre-v${DB_SCHEMA_VERSION}.bak`;
      if (!fs.existsSync(bakPath)) {
        try {
          this.db.exec('PRAGMA wal_checkpoint(FULL);');
          fs.copyFileSync(this.dbPath, bakPath);
        } catch {
          // ignore if backup fails
        }
      }
    }

    if (!this.tableHasColumn('games', 'opponent_name')) {
      this.db.exec(`ALTER TABLE games ADD COLUMN opponent_name TEXT NOT NULL DEFAULT '';`);
      this.db.exec(`
        UPDATE games SET opponent_name = COALESCE(json_extract(payload_json, '$.opponentName'), '');
      `);
    }
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_games_opponent ON games(owner_username, opponent_name COLLATE NOCASE);`);

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        game_id TEXT,
        ply INTEGER,
        move_label TEXT,
        opponent_name TEXT,
        date_iso TEXT,
        read INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(read, created_at DESC);

      -- v2.3.0 (Schema v5): crash-safe import archive tracking, single-game errors, checkpoints & feedback history
      CREATE TABLE IF NOT EXISTS import_archives (
        key TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        year INTEGER NOT NULL,
        month INTEGER NOT NULL,
        label TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        http_status INTEGER,
        games_in_archive INTEGER NOT NULL DEFAULT 0,
        processed_count INTEGER NOT NULL DEFAULT 0,
        imported_count INTEGER NOT NULL DEFAULT 0,
        skipped_count INTEGER NOT NULL DEFAULT 0,
        error_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        last_block_index INTEGER NOT NULL DEFAULT 0,
        total_blocks INTEGER NOT NULL DEFAULT 0,
        etag TEXT,
        last_modified TEXT,
        last_fetched_at INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_import_archives_user ON import_archives(username, label DESC);

      CREATE TABLE IF NOT EXISTS import_errors (
        id TEXT PRIMARY KEY,
        game_id TEXT NOT NULL,
        archive_key TEXT NOT NULL,
        date_iso TEXT,
        reason TEXT NOT NULL,
        raw_payload TEXT,
        retries INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_import_errors_archive ON import_errors(archive_key, updated_at DESC);

      CREATE TABLE IF NOT EXISTS import_state (
        username TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS feedback_reports (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        app_version TEXT NOT NULL,
        build_commit TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        exported_at INTEGER,
        resolution_note TEXT,
        resolved_in_version TEXT,
        redacted INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback_reports(created_at DESC);
    `);

    // Recover any interrupted 'running' import checkpoint cleanly as 'paused' on startup
    const runningImports = this.db
      .prepare(`SELECT username, payload_json FROM import_state`)
      .all() as Array<{ username: string; payload_json: string }>;
    for (const row of runningImports) {
      try {
        const st = JSON.parse(row.payload_json) as ImportCheckpointState;
        if (st.status === 'running') {
          st.status = 'paused';
          st.message = 'Import wurde unterbrochen und kann ab dem letzten Checkpoint fortgesetzt werden.';
          st.updatedAt = Date.now();
          this.db
            .prepare(`UPDATE import_state SET payload_json = ?, updated_at = ? WHERE username = ?`)
            .run(JSON.stringify(st), st.updatedAt, row.username);
        }
      } catch {
        // ignore corrupt state row
      }
    }

    const nowTs = Date.now();
    this.db
      .prepare(
        `INSERT INTO schema_meta (key, value, updated_at) VALUES ('schema_version', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(String(DB_SCHEMA_VERSION), nowTs);

    if (this.legacyMigratedFrom) {
      this.db
        .prepare(
          `INSERT INTO schema_meta (key, value, updated_at) VALUES ('legacy_migrated_from', ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
        )
        .run(this.legacyMigratedFrom, nowTs);
    }

    // Recover any interrupted 'running' queue items on startup
    this.db
      .prepare(`UPDATE analysis_queue SET status = 'pending', updated_at = ? WHERE status = 'running'`)
      .run(Date.now());

    // One-time safe migration of old aggressive defaults (4 threads / 1024 MB / no cpuLimitPercent)
    // AND v2.4.0 close behavior migration (X closes app completely instead of hiding to tray!)
    const rawSettings = this.db
      .prepare(`SELECT value_json FROM kv_settings WHERE key = 'app_settings'`)
      .get() as { value_json: string } | undefined;
    if (rawSettings) {
      try {
        const parsed = JSON.parse(rawSettings.value_json) as Partial<AppSettings>;
        if (parsed.cpuLimitPercent === undefined) {
          const migrated: AppSettings = {
            ...createDefaultSettings(),
            ...parsed,
            cpuLimitPercent: 10,
            engineThreads: parsed.resourceProfile === 'max' ? Math.max(1, os.cpus().length - 1) : 1,
            engineHashMb: parsed.resourceProfile === 'max' ? 512 : 128,
            quickDepth: 10,
            enableDeepPass: true,
            minimizeToTray: false,
          };
          this.saveSettings(migrated);
        }
      } catch {
        // ignore corrupt row
      }
    }

    const closeMig = this.db
      .prepare(`SELECT value FROM schema_meta WHERE key = 'close_behavior_v240'`)
      .get() as { value: string } | undefined;
    if (!closeMig) {
      if (rawSettings) {
        try {
          const current = this.getSettings();
          if (current.minimizeToTray) {
            this.saveSettings({ ...current, minimizeToTray: false });
          }
        } catch {
          // ignore
        }
      }
      this.db
        .prepare(
          `INSERT INTO schema_meta (key, value, updated_at) VALUES ('close_behavior_v240', '1', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
        )
        .run(Date.now());
    }
  }

  private invalidateOpeningCaches(): void {
    this.openingStatsMemCache.clear();
    try {
      this.db.prepare(`DELETE FROM opening_stats_cache`).run();
    } catch {
      // ignore
    }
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
      importMode: next.importMode === 'limited' ? 'limited' : 'all',
      backfillLimit:
        next.importMode === 'limited'
          ? Math.max(1, Math.min(100000, Math.round(next.backfillLimit || 0)))
          : 0,
      cpuLimitPercent: Math.max(3, Math.min(100, Math.round(next.cpuLimitPercent || 10))),
      engineThreads: Math.max(1, Math.min(64, Math.round(next.engineThreads || 1))),
      engineHashMb: Math.max(16, Math.min(8192, Math.round(next.engineHashMb || 128))),
      engineDepth: Math.max(8, Math.min(24, Math.round(next.engineDepth || 14))),
      quickDepth: Math.max(7, Math.min(20, Math.round(next.quickDepth || 14))),
      engineMoveTimeMs: Math.max(0, Math.min(60000, Math.round(next.engineMoveTimeMs || 0))),
      multiPv: Math.max(1, Math.min(5, Math.round(next.multiPv || 2))),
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
  private extractMovesFingerprint(pgn: string): string {
    if (!pgn) return '';
    // Strip headers, comments, variations, move numbers, NAGs, results and whitespace
    let body = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ');
    let prev = '';
    while (prev !== body) {
      prev = body;
      body = body.replace(/\([^()]*\)/g, ' ');
    }
    body = body
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/\$\d+/g, ' ')
      .replace(/\d+\.+/g, ' ')
      .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return body ? computePgnHash(body) : '';
  }

  private findMatchingDuplicateGameId(g: StoredGame): string | null {
    // 1. Exact ID match
    if (this.db.prepare(`SELECT 1 FROM games WHERE id = ?`).get(g.id)) {
      return g.id;
    }

    // 2. Match games around the same timestamp (+/- 360s) with same owner & time class
    //    to prevent duplicates across Chess.com JSON (numeric URL), Chess.com /pgn (UUID Link),
    //    and manually pasted PGN (pgn:<hash>).
    const candidates = this.db
      .prepare(
        `SELECT id, payload_json, end_time FROM games
         WHERE owner_username = ? AND time_class = ? AND end_time BETWEEN ? AND ?`
      )
      .all(
        g.ownerUsername.toLowerCase(),
        g.timeClass,
        g.endTime - 360,
        g.endTime + 360
      ) as Array<{ id: string; payload_json: string; end_time: number }>;

    if (candidates.length === 0) return null;

    const gUrl = g.url?.trim().toLowerCase() || '';
    const gWhite = g.whiteName.trim().toLowerCase();
    const gBlack = g.blackName.trim().toLowerCase();
    const gMovesFp = g.plyCount > 0 ? this.extractMovesFingerprint(g.pgn) : '';

    for (const c of candidates) {
      let existing: StoredGame;
      try {
        existing = JSON.parse(c.payload_json) as StoredGame;
      } catch {
        continue;
      }
      if (gUrl && existing.url && existing.url.trim().toLowerCase() === gUrl) {
        return c.id;
      }
      const samePlayers =
        existing.whiteName.trim().toLowerCase() === gWhite &&
        existing.blackName.trim().toLowerCase() === gBlack;
      if (!samePlayers) continue;

      if (g.plyCount > 0 && existing.plyCount === g.plyCount && gMovesFp) {
        const eMovesFp = this.extractMovesFingerprint(existing.pgn);
        if (eMovesFp && eMovesFp === gMovesFp) {
          return c.id;
        }
      } else if (Math.abs(existing.endTime - g.endTime) <= 5 && existing.plyCount === g.plyCount) {
        return c.id;
      }
    }
    return null;
  }

  upsertGames(games: StoredGame[]): { inserted: number; skipped: number; insertedIds: string[] } {
    if (games.length === 0) return { inserted: 0, skipped: 0, insertedIds: [] };
    const insertStmt = this.db.prepare(`
      INSERT INTO games (
        id, owner_username, end_time, time_class, result, user_color, eco,
        is_standard_variant, analyzed, archive_key, opening_seq, pgn_hash, pinned_detailed, opponent_name, payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
    `);

    let inserted = 0;
    let skipped = 0;
    const insertedIds: string[] = [];

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (const g of games) {
        if (this.findMatchingDuplicateGameId(g)) {
          skipped++;
          continue;
        }
        const pgnHash = g.pgnHash || computePgnHash(g.pgn);
        const enriched: StoredGame = { ...g, pgnHash };
        insertStmt.run(
          enriched.id,
          enriched.ownerUsername.toLowerCase(),
          enriched.endTime,
          enriched.timeClass,
          enriched.result,
          enriched.userColor,
          enriched.eco,
          enriched.isStandardVariant ? 1 : 0,
          enriched.analyzed ? 1 : 0,
          enriched.archiveKey,
          enriched.openingSeq ?? null,
          pgnHash,
          enriched.opponentName ?? '',
          JSON.stringify(enriched),
          enriched.createdAt || Date.now()
        );
        inserted++;
        insertedIds.push(enriched.id);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    if (inserted > 0) this.invalidateOpeningCaches();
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

  /**
   * Fast SQLite global search across opponent name, date, result, opening, ECO, and time class.
   * Never loads the full games table into frontend memory!
   */
  searchGames(username: string, rawQuery: string, limit = 15): GameSearchHit[] {
    const lower = (username || '').trim().toLowerCase();
    const q = (rawQuery || '').trim().toLowerCase();
    if (!lower || !q) return [];

    // Support German result keywords
    const resultMatch =
      q === 'sieg' || q === 'win' || q === 'gewonnen'
        ? 'win'
        : q === 'niederlage' || q === 'loss' || q === 'verloren'
        ? 'loss'
        : q === 'remis' || q === 'draw'
        ? 'draw'
        : null;

    const pattern = `%${q}%`;
    const rows = resultMatch
      ? (this.db
          .prepare(
            `SELECT payload_json FROM games
             WHERE owner_username = ?
               AND (result = ? OR LOWER(opponent_name) LIKE ? OR LOWER(json_extract(payload_json, '$.openingName')) LIKE ?)
             ORDER BY end_time DESC LIMIT ?`
          )
          .all(lower, resultMatch, pattern, pattern, Math.max(1, Math.min(50, limit))) as Array<{
          payload_json: string;
        }>)
      : (this.db
          .prepare(
            `SELECT payload_json FROM games
             WHERE owner_username = ?
               AND (
                 LOWER(opponent_name) LIKE ?
                 OR LOWER(eco) LIKE ?
                 OR LOWER(time_class) LIKE ?
                 OR LOWER(json_extract(payload_json, '$.openingName')) LIKE ?
                 OR LOWER(json_extract(payload_json, '$.dateIso')) LIKE ?
                 OR LOWER(json_extract(payload_json, '$.whiteName')) LIKE ?
                 OR LOWER(json_extract(payload_json, '$.blackName')) LIKE ?
               )
             ORDER BY end_time DESC LIMIT ?`
          )
          .all(
            lower,
            pattern,
            pattern,
            pattern,
            pattern,
            pattern,
            pattern,
            pattern,
            Math.max(1, Math.min(50, limit))
          ) as Array<{ payload_json: string }>);

    const hits: GameSearchHit[] = [];
    for (const r of rows) {
      try {
        const g = JSON.parse(r.payload_json) as StoredGame;
        hits.push({
          id: g.id,
          opponentName: g.opponentName,
          dateIso: g.dateIso,
          result: g.result,
          userColor: g.userColor,
          timeClass: g.timeClass,
          eco: g.eco,
          openingName: g.openingName,
          userRating: g.userRating,
          opponentRating: g.opponentRating,
          analyzed: g.analyzed,
          brilliantCount: g.brilliantCount,
        });
      } catch {
        // skip
      }
    }
    return hits;
  }

  // ---- Persistent Deduplicated Notifications ----
  addNotification(input: Omit<AppNotification, 'read'> & { read?: boolean }): boolean {
    const res = this.db
      .prepare(
        `INSERT OR IGNORE INTO notifications (
          id, kind, title, body, game_id, ply, move_label, opponent_name, date_iso, read, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.id,
        input.kind,
        input.title,
        input.body,
        input.gameId ?? null,
        input.ply ?? null,
        input.moveLabel ?? null,
        input.opponentName ?? null,
        input.dateIso ?? null,
        input.read ? 1 : 0,
        input.createdAt || Date.now()
      );
    return Number(res.changes) > 0;
  }

  getNotifications(limit = 50): AppNotification[] {
    const rows = this.db
      .prepare(
        `SELECT id, kind, title, body, game_id, ply, move_label, opponent_name, date_iso, read, created_at
         FROM notifications ORDER BY created_at DESC LIMIT ?`
      )
      .all(Math.max(1, Math.min(200, limit))) as Array<Record<string, any>>;

    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      gameId: r.game_id ?? undefined,
      ply: typeof r.ply === 'number' ? r.ply : undefined,
      moveLabel: r.move_label ?? undefined,
      opponentName: r.opponent_name ?? undefined,
      dateIso: r.date_iso ?? undefined,
      read: r.read === 1,
      createdAt: Number(r.created_at),
    }));
  }

  markNotificationRead(id: string): void {
    this.db.prepare(`UPDATE notifications SET read = 1 WHERE id = ?`).run(id);
  }

  markAllNotificationsRead(): void {
    this.db.prepare(`UPDATE notifications SET read = 1 WHERE read = 0`).run();
  }

  deleteNotification(id: string): void {
    this.db.prepare(`DELETE FROM notifications WHERE id = ?`).run(id);
  }

  // ---- Crash-Safe Import Archives, Checkpoints & Single-Game Errors (v2.3.0) ----
  saveImportArchive(entry: ImportArchiveRecord): void {
    this.db
      .prepare(
        `INSERT INTO import_archives (
          key, username, year, month, label, status, http_status,
          games_in_archive, processed_count, imported_count, skipped_count, error_count,
          last_error, last_block_index, total_blocks, etag, last_modified, last_fetched_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           status = excluded.status,
           http_status = excluded.http_status,
           games_in_archive = excluded.games_in_archive,
           processed_count = excluded.processed_count,
           imported_count = excluded.imported_count,
           skipped_count = excluded.skipped_count,
           error_count = excluded.error_count,
           last_error = excluded.last_error,
           last_block_index = excluded.last_block_index,
           total_blocks = excluded.total_blocks,
           etag = COALESCE(excluded.etag, import_archives.etag),
           last_modified = COALESCE(excluded.last_modified, import_archives.last_modified),
           last_fetched_at = excluded.last_fetched_at,
           updated_at = excluded.updated_at`
      )
      .run(
        entry.key,
        entry.username.toLowerCase(),
        entry.year,
        entry.month,
        entry.label,
        entry.status,
        entry.httpStatus,
        entry.gamesInArchive,
        entry.processedCount,
        entry.importedCount,
        entry.skippedCount,
        entry.errorCount,
        entry.lastError,
        entry.lastBlockIndex,
        entry.totalBlocks,
        entry.etag,
        entry.lastModified,
        entry.lastFetchedAt,
        entry.updatedAt || Date.now()
      );
  }

  getImportArchive(username: string, year: number, month: number): ImportArchiveRecord | null {
    const key = `${username.toLowerCase()}:${year}/${String(month).padStart(2, '0')}`;
    const r = this.db
      .prepare(`SELECT * FROM import_archives WHERE key = ?`)
      .get(key) as Record<string, any> | undefined;
    return r ? this.mapImportArchiveRow(r) : null;
  }

  getImportArchives(username: string): ImportArchiveRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM import_archives WHERE username = ? ORDER BY label DESC`)
      .all(username.toLowerCase()) as Array<Record<string, any>>;
    return rows.map((r) => this.mapImportArchiveRow(r));
  }

  private mapImportArchiveRow(r: Record<string, any>): ImportArchiveRecord {
    return {
      key: String(r.key),
      username: String(r.username),
      year: Number(r.year),
      month: Number(r.month),
      label: String(r.label),
      status: r.status as ImportArchiveStatus,
      httpStatus: typeof r.http_status === 'number' ? r.http_status : null,
      gamesInArchive: Number(r.games_in_archive ?? 0),
      processedCount: Number(r.processed_count ?? 0),
      importedCount: Number(r.imported_count ?? 0),
      skippedCount: Number(r.skipped_count ?? 0),
      errorCount: Number(r.error_count ?? 0),
      lastError: r.last_error ?? null,
      lastBlockIndex: Number(r.last_block_index ?? 0),
      totalBlocks: Number(r.total_blocks ?? 0),
      etag: r.etag ?? null,
      lastModified: r.last_modified ?? null,
      lastFetchedAt: Number(r.last_fetched_at ?? 0),
      updatedAt: Number(r.updated_at ?? 0),
    };
  }

  saveImportCheckpoint(state: ImportCheckpointState): void {
    const clean: ImportCheckpointState = {
      ...state,
      username: state.username.toLowerCase(),
      updatedAt: Date.now(),
    };
    this.db
      .prepare(
        `INSERT INTO import_state (username, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(username) DO UPDATE SET
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`
      )
      .run(clean.username, JSON.stringify(clean), clean.updatedAt);
  }

  getImportCheckpoint(username: string): ImportCheckpointState | null {
    const row = this.db
      .prepare(`SELECT payload_json FROM import_state WHERE username = ?`)
      .get(username.toLowerCase()) as { payload_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.payload_json) as ImportCheckpointState;
    } catch {
      return null;
    }
  }

  recordImportError(err: {
    id: string;
    gameId: string;
    archiveKey: string;
    dateIso: string | null;
    reason: string;
    rawPayload?: string;
  }): void {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO import_errors (
          id, game_id, archive_key, date_iso, reason, raw_payload, retries, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           reason = excluded.reason,
           retries = import_errors.retries + 1,
           updated_at = excluded.updated_at`
      )
      .run(
        err.id,
        err.gameId,
        err.archiveKey,
        err.dateIso,
        err.reason.slice(0, 600),
        err.rawPayload ? err.rawPayload.slice(0, 12000) : null,
        now,
        now
      );
  }

  getImportErrors(limit = 100): ImportErrorRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM import_errors ORDER BY updated_at DESC LIMIT ?`)
      .all(Math.max(1, Math.min(500, limit))) as Array<Record<string, any>>;
    return rows.map((r) => ({
      id: String(r.id),
      gameId: String(r.game_id),
      archiveKey: String(r.archive_key),
      dateIso: r.date_iso ?? null,
      reason: String(r.reason),
      rawPayload: r.raw_payload ?? undefined,
      retries: Number(r.retries ?? 0),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
    }));
  }

  getImportErrorById(id: string): ImportErrorRecord | null {
    const r = this.db
      .prepare(`SELECT * FROM import_errors WHERE id = ?`)
      .get(id) as Record<string, any> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      gameId: String(r.game_id),
      archiveKey: String(r.archive_key),
      dateIso: r.date_iso ?? null,
      reason: String(r.reason),
      rawPayload: r.raw_payload ?? undefined,
      retries: Number(r.retries ?? 0),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
    };
  }

  deleteImportError(id: string): void {
    this.db.prepare(`DELETE FROM import_errors WHERE id = ?`).run(id);
  }

  clearImportErrors(): void {
    this.db.prepare(`DELETE FROM import_errors`).run();
  }

  getImportDiagnostics(username: string): ImportDiagnosticsSummary {
    const lower = (username || '').trim().toLowerCase();
    const checkpoint = lower ? this.getImportCheckpoint(lower) : null;
    const archives = lower ? this.getImportArchives(lower) : [];
    const errors = this.getImportErrors(100);
    const totalStoredGames = lower ? this.getGameCounts(lower).imported : 0;
    const lastFullSyncAt = this.getKv<number>('last_full_archive_sync_at');
    const lastIncrementalSyncAt = this.getKv<number>('last_chesscom_sync_at');

    const archivesCompleted = archives.filter((a) => a.status === 'completed').length;
    const archivesPartial = archives.filter((a) => a.status === 'partial').length;
    const archivesFailed = archives.filter((a) => a.status === 'failed').length;
    const archivesPending = archives.filter((a) => a.status === 'pending').length;

    const hasIncompleteImport =
      archivesPartial > 0 ||
      archivesFailed > 0 ||
      archivesPending > 0 ||
      checkpoint?.status === 'paused' ||
      checkpoint?.status === 'incomplete' ||
      checkpoint?.status === 'cancelled';

    let statusHeadline = 'Noch keine Synchronisierung durchgeführt.';
    if (checkpoint?.status === 'running') {
      statusHeadline = checkpoint.message || 'Synchronisierung läuft…';
    } else if (archivesFailed > 0) {
      statusHeadline = `Synchronisierung unvollständig – ${archivesFailed} Archiv(e) konnten nicht geladen werden.`;
    } else if (archivesPartial > 0 || archivesPending > 0) {
      statusHeadline = `Synchronisierung unvollständig – ${archivesPartial + archivesPending} Archiv(e) noch offen.`;
    } else if (archives.length > 0 && archivesCompleted === archives.length) {
      statusHeadline = `Gesamthistorie vollständig synchronisiert (${archivesCompleted} Archive, ${totalStoredGames} Partien gespeichert).`;
    } else if (totalStoredGames > 0) {
      statusHeadline = `${totalStoredGames} Partien lokal gespeichert — Archivstatus noch nicht vollständig geprüft.`;
    }

    return {
      checkpoint,
      archives,
      archivesTotal: archives.length,
      archivesCompleted,
      archivesPartial,
      archivesFailed,
      archivesPending,
      errors,
      totalStoredGames,
      lastFullSyncAt,
      lastIncrementalSyncAt,
      hasIncompleteImport,
      statusHeadline,
    };
  }

  // ---- Local Feedback & Diagnostics History (v2.3.0) ----
  saveFeedbackReport(report: FeedbackReport): void {
    this.db
      .prepare(
        `INSERT INTO feedback_reports (
          id, category, description, app_version, build_commit, status,
          exported_at, resolution_note, resolved_in_version, redacted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           exported_at = COALESCE(excluded.exported_at, feedback_reports.exported_at),
           resolution_note = COALESCE(excluded.resolution_note, feedback_reports.resolution_note),
           resolved_in_version = COALESCE(excluded.resolved_in_version, feedback_reports.resolved_in_version),
           updated_at = excluded.updated_at`
      )
      .run(
        report.id,
        report.category,
        report.description,
        report.appVersion,
        report.buildCommit,
        report.status,
        report.exportedAt,
        report.resolutionNote,
        report.resolvedInVersion,
        report.redacted ? 1 : 0,
        report.createdAt,
        report.updatedAt || Date.now()
      );
  }

  getFeedbackReports(limit = 100): FeedbackReport[] {
    const rows = this.db
      .prepare(`SELECT * FROM feedback_reports ORDER BY created_at DESC LIMIT ?`)
      .all(Math.max(1, Math.min(300, limit))) as Array<Record<string, any>>;
    return rows.map((r) => ({
      id: String(r.id),
      category: r.category as FeedbackCategory,
      description: String(r.description),
      appVersion: String(r.app_version),
      buildCommit: String(r.build_commit),
      status: r.status as FeedbackStatus,
      exportedAt: typeof r.exported_at === 'number' ? r.exported_at : null,
      resolutionNote: r.resolution_note ?? null,
      resolvedInVersion: r.resolved_in_version ?? null,
      redacted: r.redacted === 1,
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
    }));
  }

  updateFeedbackStatus(
    id: string,
    status: FeedbackStatus,
    resolutionNote?: string,
    resolvedInVersion?: string
  ): void {
    const now = Date.now();
    this.db
      .prepare(
        `UPDATE feedback_reports
         SET status = ?,
             exported_at = CASE WHEN ? = 'exported' THEN COALESCE(exported_at, ?) ELSE exported_at END,
             resolution_note = COALESCE(?, resolution_note),
             resolved_in_version = COALESCE(?, resolved_in_version),
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        status,
        status,
        now,
        resolutionNote ?? null,
        resolvedInVersion ?? null,
        now,
        id
      );
  }

  deleteFeedbackReport(id: string): void {
    this.db.prepare(`DELETE FROM feedback_reports WHERE id = ?`).run(id);
  }

  cancelAllQueueJobs(): number {
    const res = this.db
      .prepare(
        `UPDATE analysis_queue SET status = 'cancelled', updated_at = ?
         WHERE status IN ('pending', 'running', 'paused')`
      )
      .run(Date.now());
    return Number(res.changes ?? 0);
  }

  /**
   * Returns newest eligible (standard/chess960) games without ANY valid analysis yet,
   * ordered strictly newest-first.
   */
  getNewestUnanalyzedGameIds(
    username: string,
    limit = 500,
    profile: AnalysisProfile = 'quick'
  ): string[] {
    if (profile === 'compact') {
      const rows = this.db
        .prepare(
          `SELECT g.id FROM games g
           WHERE g.owner_username = ?
             AND g.is_standard_variant = 1
             AND NOT EXISTS (SELECT 1 FROM compact_analyses c WHERE c.game_id = g.id)
             AND NOT EXISTS (SELECT 1 FROM analyses a WHERE a.game_id = g.id)
           ORDER BY g.end_time DESC
           LIMIT ?`
        )
        .all(username.trim().toLowerCase(), Math.max(1, limit)) as Array<{ id: string }>;
      return rows.map((r) => r.id);
    }

    const rows = this.db
      .prepare(
        `SELECT g.id FROM games g
         WHERE g.owner_username = ?
           AND g.is_standard_variant = 1
           AND NOT EXISTS (
             SELECT 1 FROM analyses a WHERE a.game_id = g.id AND a.profile = ?
           )
         ORDER BY g.end_time DESC
         LIMIT ?`
      )
      .all(username.trim().toLowerCase(), profile, Math.max(1, limit)) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }

  /**
   * Returns the IDs of the rolling top N (default 50) newest eligible games.
   */
  getTopEligibleGameIds(username: string, windowSize = DETAILED_WINDOW_LIMIT): string[] {
    const rows = this.db
      .prepare(
        `SELECT id FROM games
         WHERE owner_username = ? AND is_standard_variant = 1
         ORDER BY end_time DESC
         LIMIT ?`
      )
      .all(username.trim().toLowerCase(), Math.max(1, windowSize)) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }

  /**
   * Returns IDs beyond the rolling top 50 (up to `backfillLimit`, default 500)
   * that have NEITHER a compact analysis NOR a detailed analysis yet.
   */
  getCompactCandidateGameIds(
    username: string,
    backfillLimit = 500,
    detailedWindow = DETAILED_WINDOW_LIMIT
  ): string[] {
    const lower = username.trim().toLowerCase();
    const rows = this.db
      .prepare(
        `SELECT g.id FROM games g
         WHERE g.owner_username = ? AND g.is_standard_variant = 1
           AND NOT EXISTS (SELECT 1 FROM compact_analyses c WHERE c.game_id = g.id)
           AND NOT EXISTS (SELECT 1 FROM analyses a WHERE a.game_id = g.id)
         ORDER BY g.end_time DESC
         LIMIT ? OFFSET ?`
      )
      .all(lower, Math.max(0, backfillLimit - detailedWindow), Math.max(0, detailedWindow)) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }

  setGamePinnedDetailed(gameId: string, pinned: boolean): void {
    const g = this.getGameById(gameId);
    if (!g) return;
    const updated: StoredGame = { ...g, pinnedDetailed: pinned };
    this.db
      .prepare(`UPDATE games SET pinned_detailed = ?, payload_json = ? WHERE id = ?`)
      .run(pinned ? 1 : 0, JSON.stringify(updated), gameId);
  }

  getGameCounts(username: string): {
    imported: number;
    analyzed: number;
    standard: number;
    quickDone: number;
    deepDone: number;
    detailedDone: number;
    compactDone: number;
  } {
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

    const quickRow = this.db
      .prepare(
        `SELECT COUNT(*) as c FROM analyses a
         JOIN games g ON g.id = a.game_id
         WHERE g.owner_username = ? AND a.profile = 'quick'`
      )
      .get(lower) as { c: number };
    const deepRow = this.db
      .prepare(
        `SELECT COUNT(*) as c FROM analyses a
         JOIN games g ON g.id = a.game_id
         WHERE g.owner_username = ? AND a.profile = 'deep'`
      )
      .get(lower) as { c: number };
    const detailedRow = this.db
      .prepare(
        `SELECT COUNT(DISTINCT a.game_id) as c FROM analyses a
         JOIN games g ON g.id = a.game_id
         WHERE g.owner_username = ?`
      )
      .get(lower) as { c: number };
    const compactRow = this.db
      .prepare(
        `SELECT COUNT(*) as c FROM compact_analyses c
         JOIN games g ON g.id = c.game_id
         WHERE g.owner_username = ?`
      )
      .get(lower) as { c: number };

    return {
      imported: Number(row?.imported ?? 0),
      standard: Number(row?.standard ?? 0),
      analyzed: Number(row?.analyzed ?? 0),
      quickDone: Number(quickRow?.c ?? 0),
      deepDone: Number(deepRow?.c ?? 0),
      detailedDone: Number(detailedRow?.c ?? 0),
      compactDone: Number(compactRow?.c ?? 0),
    };
  }

  getStorageBreakdown(username: string): StorageBreakdown {
    const lower = (username || '').trim().toLowerCase();
    let dbSizeBytes = 0;
    try {
      if (fs.existsSync(this.dbPath)) dbSizeBytes += fs.statSync(this.dbPath).size;
      const walPath = `${this.dbPath}-wal`;
      if (fs.existsSync(walPath)) dbSizeBytes += fs.statSync(walPath).size;
    } catch {
      // ignore
    }

    const legacyMeta = this.db
      .prepare(`SELECT value FROM schema_meta WHERE key = 'legacy_migrated_from'`)
      .get() as { value: string } | undefined;

    if (!lower) {
      return {
        dbPath: this.dbPath,
        dbSizeBytes,
        schemaVersion: DB_SCHEMA_VERSION,
        legacyMigratedFrom: legacyMeta?.value ?? this.legacyMigratedFrom,
        detailedWindowLimit: DETAILED_WINDOW_LIMIT,
        totalGames: 0,
        standardGames: 0,
        variantGames: 0,
        detailedGames: 0,
        pinnedDetailedGames: 0,
        compactGames: 0,
        unanalyzedGames: 0,
        trainerCardsCount: 0,
      };
    }

    const counts = this.getGameCounts(lower);
    const pinnedRow = this.db
      .prepare(`SELECT COUNT(*) as c FROM games WHERE owner_username = ? AND pinned_detailed = 1`)
      .get(lower) as { c: number };
    const trainerRow = this.db
      .prepare(`SELECT COUNT(*) as c FROM trainer_cards WHERE owner_username = ?`)
      .get(lower) as { c: number };
    const unanalyzedRow = this.db
      .prepare(
        `SELECT COUNT(*) as c FROM games g
         WHERE g.owner_username = ? AND g.is_standard_variant = 1
           AND NOT EXISTS (SELECT 1 FROM analyses a WHERE a.game_id = g.id)
           AND NOT EXISTS (SELECT 1 FROM compact_analyses c WHERE c.game_id = g.id)`
      )
      .get(lower) as { c: number };

    return {
      dbPath: this.dbPath,
      dbSizeBytes,
      schemaVersion: DB_SCHEMA_VERSION,
      legacyMigratedFrom: legacyMeta?.value ?? this.legacyMigratedFrom,
      detailedWindowLimit: DETAILED_WINDOW_LIMIT,
      totalGames: counts.imported,
      standardGames: counts.standard,
      variantGames: Math.max(0, counts.imported - counts.standard),
      detailedGames: counts.detailedDone,
      pinnedDetailedGames: Number(pinnedRow?.c ?? 0),
      compactGames: counts.compactDone,
      unanalyzedGames: Number(unanalyzedRow?.c ?? 0),
      trainerCardsCount: Number(trainerRow?.c ?? 0),
    };
  }

  updateGameOpeningSeq(gameId: string, openingSeq: string): void {
    this.db.prepare(`UPDATE games SET opening_seq = ? WHERE id = ?`).run(openingSeq, gameId);
  }

  deleteGame(id: string): void {
    this.db.prepare(`DELETE FROM games WHERE id = ?`).run(id);
    this.invalidateOpeningCaches();
  }

  // ---- Analyses (profile-aware: 'quick' | 'deep' | 'compact' + rolling 50 window) ----
  hasCompletedAnalysis(gameId: string, profile: AnalysisProfile): boolean {
    if (profile === 'compact') {
      return Boolean(
        this.db.prepare(`SELECT 1 FROM compact_analyses WHERE game_id = ?`).get(gameId) ||
          this.db.prepare(`SELECT 1 FROM analyses WHERE game_id = ?`).get(gameId)
      );
    }
    const row = this.db
      .prepare(`SELECT 1 FROM analyses WHERE game_id = ? AND profile = ?`)
      .get(gameId, profile);
    return Boolean(row);
  }

  /**
   * Checks whether an already-stored valid analysis matches gameId + pgnHash + profile + engineVersion.
   */
  isAnalysisCurrent(
    gameId: string,
    pgnHash: string,
    profile: AnalysisProfile,
    engineVersion?: string | null
  ): boolean {
    if (profile === 'compact') {
      const c = this.db
        .prepare(`SELECT pgn_hash, engine_version FROM compact_analyses WHERE game_id = ?`)
        .get(gameId) as { pgn_hash: string; engine_version: string } | undefined;
      if (c && (!c.pgn_hash || c.pgn_hash === pgnHash)) {
        return !engineVersion || !c.engine_version || c.engine_version === engineVersion;
      }
      // If a detailed analysis exists for the same pgnHash, no compact analysis is needed either!
      const d = this.db
        .prepare(`SELECT pgn_hash FROM analyses WHERE game_id = ? LIMIT 1`)
        .get(gameId) as { pgn_hash: string | null } | undefined;
      return Boolean(d && (!d.pgn_hash || d.pgn_hash === pgnHash));
    }

    const row = this.db
      .prepare(`SELECT pgn_hash, engine_version FROM analyses WHERE game_id = ? AND profile = ?`)
      .get(gameId, profile) as { pgn_hash: string | null; engine_version: string } | undefined;
    if (!row) return false;
    if (row.pgn_hash && row.pgn_hash !== pgnHash) return false;
    if (engineVersion && row.engine_version && row.engine_version !== engineVersion) return false;
    return true;
  }

  saveAnalysis(analysis: StoredAnalysis): void {
    const profile: AnalysisProfile =
      analysis.profile === 'deep' || analysis.profile === 'quick'
        ? analysis.profile
        : analysis.depth >= 14
        ? 'deep'
        : 'quick';
    const game = this.getGameById(analysis.gameId);
    const pgnHash = analysis.pgnHash || game?.pgnHash || computePgnHash(game?.pgn);
    const normalizedAnalysis: StoredAnalysis = { ...analysis, profile, pgnHash };

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO analyses (game_id, profile, pgn_hash, engine_version, intensity, depth, analyzed_at, payload_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(game_id, profile) DO UPDATE SET
             pgn_hash = excluded.pgn_hash,
             engine_version = excluded.engine_version,
             intensity = excluded.intensity,
             depth = excluded.depth,
             analyzed_at = excluded.analyzed_at,
             payload_json = excluded.payload_json`
        )
        .run(
          normalizedAnalysis.gameId,
          profile,
          pgnHash,
          normalizedAnalysis.engineVersion,
          normalizedAnalysis.intensity,
          normalizedAnalysis.depth,
          normalizedAnalysis.analyzedAt,
          JSON.stringify(normalizedAnalysis)
        );

      const hasQuick = this.hasCompletedAnalysis(normalizedAnalysis.gameId, 'quick');
      const hasDeep = this.hasCompletedAnalysis(normalizedAnalysis.gameId, 'deep');

      if (game) {
        // Keep game's summary metrics tied to the HIGHEST quality analysis available (deep beats quick!)
        const isBestQuality = profile === 'deep' || !hasDeep;
        const updated: StoredGame = {
          ...game,
          pgnHash,
          analyzed: true,
          analysisTier: 'detailed',
          brilliantChecked: true,
          hasQuickAnalysis: hasQuick || profile === 'quick',
          hasDeepAnalysis: hasDeep || profile === 'deep',
          ...(isBestQuality
            ? {
                analysisProfile: profile,
                analysisSource: normalizedAnalysis.source,
                analysisEngineVersion: normalizedAnalysis.engineVersion,
                analysisDepth: normalizedAnalysis.depth,
                analysisIntensity: normalizedAnalysis.intensity,
                accuracyEstimateUser: normalizedAnalysis.userSummary.accuracyEstimate,
                acplUser: normalizedAnalysis.userSummary.acpl,
                brilliantCount: normalizedAnalysis.userSummary.brilliant,
                bestCount: normalizedAnalysis.userSummary.best,
                goodCount: normalizedAnalysis.userSummary.good,
                okCount: normalizedAnalysis.userSummary.ok,
                inaccuracyCount: normalizedAnalysis.userSummary.inaccuracy,
                mistakeCount: normalizedAnalysis.userSummary.mistake,
                blunderCount: normalizedAnalysis.userSummary.blunder,
              }
            : {}),
        };
        this.db
          .prepare(`UPDATE games SET analyzed = 1, pgn_hash = ?, payload_json = ? WHERE id = ?`)
          .run(pgnHash, JSON.stringify(updated), normalizedAnalysis.gameId);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    this.invalidateOpeningCaches();
  }

  saveCompactAnalysis(compact: CompactAnalysis): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO compact_analyses (game_id, pgn_hash, engine_version, depth, confidence, analyzed_at, payload_json)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(game_id) DO UPDATE SET
             pgn_hash = excluded.pgn_hash,
             engine_version = excluded.engine_version,
             depth = excluded.depth,
             confidence = excluded.confidence,
             analyzed_at = excluded.analyzed_at,
             payload_json = excluded.payload_json`
        )
        .run(
          compact.gameId,
          compact.pgnHash,
          compact.engineVersion,
          compact.depth,
          compact.confidence,
          compact.analyzedAt,
          JSON.stringify(compact)
        );

      const hasDetailed = Boolean(
        this.db.prepare(`SELECT 1 FROM analyses WHERE game_id = ?`).get(compact.gameId)
      );
      const game = this.getGameById(compact.gameId);
      if (game && !hasDetailed) {
        const updated: StoredGame = {
          ...game,
          pgnHash: compact.pgnHash,
          analyzed: true,
          analysisTier: 'compact',
          hasCompactAnalysis: true,
          brilliantChecked: compact.brilliantChecked,
          analysisProfile: 'compact',
          analysisSource: compact.source,
          analysisEngineVersion: compact.engineVersion,
          analysisDepth: compact.depth,
          accuracyEstimateUser: compact.accuracyEstimate,
          acplUser: compact.acpl,
          brilliantCount: compact.brilliantChecked ? compact.brilliantCount : undefined,
        };
        this.db
          .prepare(`UPDATE games SET analyzed = 1, pgn_hash = ?, payload_json = ? WHERE id = ?`)
          .run(compact.pgnHash, JSON.stringify(updated), compact.gameId);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    this.invalidateOpeningCaches();
  }

  getCompactAnalysisByGameId(gameId: string): CompactAnalysis | null {
    const row = this.db
      .prepare(`SELECT payload_json FROM compact_analyses WHERE game_id = ?`)
      .get(gameId) as { payload_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.payload_json) as CompactAnalysis;
    } catch {
      return null;
    }
  }

  /**
   * ATOMIC rolling 50-game detailed window:
   * Any game with detailed rows in `analyses` that falls OUTSIDE the newest `windowSize` (50)
   * eligible games AND is NOT manually pinned (`pinned_detailed = 1`) is:
   * 1. Summarized into `compact_analyses` (preserving all real percentages & ACPL).
   * 2. Marked as `analysisTier = 'compact'` on `games` (never deleted!).
   * 3. Pruned from `analyses` (removing bulky move-by-move JSON safely).
   */
  enforceRollingDetailedWindow(
    username: string,
    windowSize = DETAILED_WINDOW_LIMIT
  ): { demotedCount: number; demotedIds: string[] } {
    const lower = username.trim().toLowerCase();
    if (!lower) return { demotedCount: 0, demotedIds: [] };

    const topIds = new Set(this.getTopEligibleGameIds(lower, windowSize));
    const detailedRows = this.db
      .prepare(
        `SELECT DISTINCT g.id, g.pinned_detailed, g.pgn_hash, g.payload_json
         FROM games g
         JOIN analyses a ON a.game_id = g.id
         WHERE g.owner_username = ?`
      )
      .all(lower) as Array<{
      id: string;
      pinned_detailed: number;
      pgn_hash: string | null;
      payload_json: string;
    }>;

    const toDemote = detailedRows.filter(
      (r) => !topIds.has(r.id) && r.pinned_detailed !== 1
    );
    if (toDemote.length === 0) return { demotedCount: 0, demotedIds: [] };

    const demotedIds: string[] = [];
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (const row of toDemote) {
        const bestRow = this.db
          .prepare(
            `SELECT payload_json FROM analyses WHERE game_id = ?
             ORDER BY CASE profile WHEN 'deep' THEN 0 ELSE 1 END, analyzed_at DESC
             LIMIT 1`
          )
          .get(row.id) as { payload_json: string } | undefined;

        if (!bestRow) continue;
        let analysis: StoredAnalysis;
        let game: StoredGame;
        try {
          analysis = JSON.parse(bestRow.payload_json) as StoredAnalysis;
          game = JSON.parse(row.payload_json) as StoredGame;
        } catch {
          continue;
        }

        const u = analysis.userSummary;
        const total = Math.max(1, u.movesCount || 1);
        const pgnHash = row.pgn_hash || analysis.pgnHash || computePgnHash(game.pgn);

        const compact: CompactAnalysis = {
          gameId: game.id,
          pgnHash,
          profile: 'compact',
          source: analysis.source,
          confidence: 'derived_from_detailed',
          engineVersion: analysis.engineVersion,
          depth: analysis.depth,
          analyzedAt: analysis.analyzedAt,
          totalUserMoves: u.movesCount,
          sampledMoves: u.movesCount,
          accuracyEstimate: u.accuracyEstimate,
          acpl: u.acpl,
          goodOrBetterRate:
            Math.round(((u.brilliant + u.best + u.excellent + u.good) / total) * 1000) / 10,
          okRate: Math.round((u.ok / total) * 1000) / 10,
          inaccuracyRate: Math.round((u.inaccuracy / total) * 1000) / 10,
          mistakeRate: Math.round((u.mistake / total) * 1000) / 10,
          blunderRate: Math.round((u.blunder / total) * 1000) / 10,
          // Keep derived brilliantCount since it came from a real full scan,
          // while noting detail moves are archived.
          brilliantChecked: true,
          brilliantCount: u.brilliant,
          result: game.result,
          eco: game.eco,
          openingName: game.openingName,
          moveCount: game.moveCount,
        };

        this.db
          .prepare(
            `INSERT INTO compact_analyses (game_id, pgn_hash, engine_version, depth, confidence, analyzed_at, payload_json)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(game_id) DO UPDATE SET
               pgn_hash = excluded.pgn_hash,
               engine_version = excluded.engine_version,
               depth = excluded.depth,
               confidence = excluded.confidence,
               analyzed_at = excluded.analyzed_at,
               payload_json = excluded.payload_json`
          )
          .run(
            compact.gameId,
            compact.pgnHash,
            compact.engineVersion,
            compact.depth,
            compact.confidence,
            compact.analyzedAt,
            JSON.stringify(compact)
          );

        const updatedGame: StoredGame = {
          ...game,
          pgnHash,
          analyzed: true,
          analysisTier: 'compact',
          hasCompactAnalysis: true,
          hasQuickAnalysis: false,
          hasDeepAnalysis: false,
          analysisProfile: 'compact',
          accuracyEstimateUser: u.accuracyEstimate,
          acplUser: u.acpl,
          brilliantChecked: true,
          brilliantCount: u.brilliant,
          bestCount: u.best,
          goodCount: u.good,
          okCount: u.ok,
          inaccuracyCount: u.inaccuracy,
          mistakeCount: u.mistake,
          blunderCount: u.blunder,
        };
        this.db
          .prepare(`UPDATE games SET analyzed = 1, pgn_hash = ?, payload_json = ? WHERE id = ?`)
          .run(pgnHash, JSON.stringify(updatedGame), game.id);

        // Delete bulky detailed move JSON AFTER summary is safely persisted!
        this.db.prepare(`DELETE FROM analyses WHERE game_id = ?`).run(game.id);
        demotedIds.push(game.id);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    if (demotedIds.length > 0) this.invalidateOpeningCaches();
    return { demotedCount: demotedIds.length, demotedIds };
  }

  getAnalysisByGameId(gameId: string, preferredProfile?: AnalysisProfile): StoredAnalysis | null {
    if (preferredProfile) {
      const exact = this.db
        .prepare(`SELECT payload_json FROM analyses WHERE game_id = ? AND profile = ?`)
        .get(gameId, preferredProfile) as { payload_json: string } | undefined;
      if (exact) {
        try {
          return JSON.parse(exact.payload_json) as StoredAnalysis;
        } catch {
          return null;
        }
      }
    }
    // Prefer 'deep' over 'quick' when no specific profile is requested
    const row = this.db
      .prepare(
        `SELECT payload_json FROM analyses WHERE game_id = ?
         ORDER BY CASE profile WHEN 'deep' THEN 0 ELSE 1 END, analyzed_at DESC
         LIMIT 1`
      )
      .get(gameId) as { payload_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.payload_json) as StoredAnalysis;
    } catch {
      return null;
    }
  }

  /**
   * Returns latest best analysis per game (never duplicates a game across quick & deep!).
   */
  getAnalyses(): StoredAnalysis[] {
    const rows = this.db
      .prepare(
        `SELECT a.payload_json FROM analyses a
         WHERE a.profile = 'deep' OR NOT EXISTS (
           SELECT 1 FROM analyses d WHERE d.game_id = a.game_id AND d.profile = 'deep'
         )
         ORDER BY a.analyzed_at DESC`
      )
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

  // ---- Persistent Deduplicated 4-Priority Queue ----
  enqueueGames(
    gameIds: string[],
    opts: {
      profile?: AnalysisProfile;
      phase?: 1 | 2 | 3 | 4;
      priority?: number;
      intensity?: EngineIntensity;
      targetDepth?: number;
      engineVersion?: string | null;
      forceRequeue?: boolean;
    } = {}
  ): number {
    if (gameIds.length === 0) return 0;
    const now = Date.now();
    const profile: AnalysisProfile = opts.profile ?? 'quick';
    const phase: 1 | 2 | 3 | 4 =
      opts.phase ?? (profile === 'compact' ? 4 : profile === 'deep' ? 3 : 2);
    const intensity: EngineIntensity = opts.intensity ?? (profile === 'deep' ? 'deep' : 'fast');
    const targetDepth = opts.targetDepth ?? (profile === 'compact' ? 9 : profile === 'deep' ? 15 : 10);
    const basePriority =
      opts.priority ?? (phase === 1 ? 3000 : phase === 2 ? 2000 : phase === 3 ? 1000 : 100);

    const getGameStmt = this.db.prepare(
      `SELECT payload_json, pgn_hash, is_standard_variant FROM games WHERE id = ?`
    );
    const getQueueStmt = this.db.prepare(
      `SELECT status FROM analysis_queue WHERE game_id = ? AND profile = ?`
    );
    const upsertStmt = this.db.prepare(`
      INSERT INTO analysis_queue (
        game_id, profile, phase, priority, status, current_ply, total_plies,
        current_depth, target_depth, engine_version, intensity, error, added_at, updated_at
      ) VALUES (?, ?, ?, ?, 'pending', 0, ?, 0, ?, NULL, ?, NULL, ?, ?)
      ON CONFLICT(game_id, profile) DO UPDATE SET
        phase = MIN(analysis_queue.phase, excluded.phase),
        priority = MAX(analysis_queue.priority, excluded.priority),
        status = 'pending',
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
        // Rule 1: Does game exist and support standard/chess960 analysis?
        const gRow = getGameStmt.get(id) as
          | { payload_json: string; pgn_hash: string | null; is_standard_variant: number }
          | undefined;
        if (!gRow || gRow.is_standard_variant !== 1) continue;

        let totalPlies = 0;
        let pgnHash = gRow.pgn_hash || '';
        try {
          const g = JSON.parse(gRow.payload_json) as StoredGame;
          totalPlies = g.plyCount || 0;
          if (!pgnHash) pgnHash = g.pgnHash || computePgnHash(g.pgn);
        } catch {
          totalPlies = 0;
        }

        // Rule 2 & 3: Already has valid matching analysis (gameId + pgnHash + profile + engineVersion)?
        if (!opts.forceRequeue && this.isAnalysisCurrent(id, pgnHash, profile, opts.engineVersion)) {
          continue;
        }

        // Rule 4 & 5: Already pending or running in queue for THIS profile?
        const qRow = getQueueStmt.get(id, profile) as { status: string } | undefined;
        if (qRow && !opts.forceRequeue) {
          if (qRow.status === 'pending' || qRow.status === 'running' || qRow.status === 'done') {
            continue;
          }
        }

        const prio = Math.round((basePriority - i * 0.001) * 1000) / 1000;
        upsertStmt.run(id, profile, phase, prio, totalPlies, targetDepth, intensity, now, now);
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
         ORDER BY q.phase ASC, q.priority DESC, g.end_time DESC
         LIMIT 1`
      )
      .get() as Record<string, any> | undefined;
    if (!row) return null;
    return this.mapQueueRow(row);
  }

  getQueueEntries(limit = 40, offset = 0): QueueEntry[] {
    const rows = this.db
      .prepare(
        `SELECT q.*, g.end_time, g.payload_json
         FROM analysis_queue q
         JOIN games g ON g.id = q.game_id
         ORDER BY
           CASE q.status WHEN 'running' THEN 0 WHEN 'pending' THEN 1 WHEN 'paused' THEN 2 WHEN 'error' THEN 3 WHEN 'cancelled' THEN 4 ELSE 5 END,
           q.phase ASC,
           q.priority DESC,
           g.end_time DESC
         LIMIT ? OFFSET ?`
      )
      .all(Math.max(1, Math.min(200, limit)), Math.max(0, offset)) as Array<Record<string, any>>;
    return rows.map((r) => this.mapQueueRow(r));
  }

  private mapQueueRow(row: Record<string, any>): QueueEntry {
    let opponentName: string | undefined;
    let dateIso: string | undefined;
    let userColor: QueueEntry['userColor'];
    let timeClass: QueueEntry['timeClass'];
    let moveCount: number | undefined;
    let rules: string | undefined;
    try {
      const g = JSON.parse(row.payload_json) as StoredGame;
      opponentName = g.opponentName;
      dateIso = g.dateIso;
      userColor = g.userColor;
      timeClass = g.timeClass;
      moveCount = g.moveCount;
      rules = g.rules;
    } catch {
      // ignore
    }
    return {
      gameId: row.game_id,
      profile: (row.profile as AnalysisProfile) ?? 'quick',
      phase: (Number(row.phase) as 1 | 2 | 3 | 4) || 3,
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
      rules,
    };
  }

  updateQueueItem(
    gameId: string,
    profile: AnalysisProfile,
    patch: Partial<{
      status: QueueEntry['status'];
      currentPly: number;
      totalPlies: number;
      currentDepth: number;
      targetDepth: number;
      engineVersion: string | null;
      error: string | null;
      priority: number;
      phase: 1 | 2 | 3 | 4;
    }>
  ): void {
    const sets: string[] = ['updated_at = ?'];
    const params: any[] = [Date.now()];
    if (patch.status !== undefined) { sets.push('status = ?'); params.push(patch.status); }
    if (patch.currentPly !== undefined) { sets.push('current_ply = ?'); params.push(patch.currentPly); }
    if (patch.totalPlies !== undefined) { sets.push('total_plies = ?'); params.push(patch.totalPlies); }
    if (patch.currentDepth !== undefined) { sets.push('current_depth = ?'); params.push(patch.currentDepth); }
    if (patch.targetDepth !== undefined) { sets.push('target_depth = ?'); params.push(patch.targetDepth); }
    if (patch.engineVersion !== undefined) { sets.push('engine_version = ?'); params.push(patch.engineVersion); }
    if (patch.error !== undefined) { sets.push('error = ?'); params.push(patch.error); }
    if (patch.priority !== undefined) { sets.push('priority = ?'); params.push(patch.priority); }
    if (patch.phase !== undefined) { sets.push('phase = ?'); params.push(patch.phase); }
    params.push(gameId, profile);
    this.db
      .prepare(`UPDATE analysis_queue SET ${sets.join(', ')} WHERE game_id = ? AND profile = ?`)
      .run(...params);
  }

  getQueueCounts(): {
    pending: number;
    pendingQuick: number;
    pendingDeep: number;
    pendingCompact: number;
    running: number;
    done: number;
    error: number;
  } {
    const rows = this.db
      .prepare(`SELECT status, profile, COUNT(*) as cnt FROM analysis_queue GROUP BY status, profile`)
      .all() as Array<{ status: string; profile: string; cnt: number }>;
    const res = { pending: 0, pendingQuick: 0, pendingDeep: 0, pendingCompact: 0, running: 0, done: 0, error: 0 };
    for (const r of rows) {
      const c = Number(r.cnt);
      if (r.status === 'pending' || r.status === 'paused' || r.status === 'running') {
        res.pending += c;
        if (r.profile === 'deep') res.pendingDeep += c;
        else if (r.profile === 'compact') res.pendingCompact += c;
        else res.pendingQuick += c;
        if (r.status === 'running') res.running += c;
      } else if (r.status === 'done') {
        res.done += c;
      } else if (r.status === 'error') {
        res.error += c;
      }
    }
    return res;
  }

  resetQueue(): void {
    this.db.prepare(`DELETE FROM analysis_queue`).run();
  }

  // ---- Cached Opening Stats & Instant Opening Details ----
  getOpeningStatsCached(username: string, colorFilter: PlayerColor | 'both' = 'both'): OpeningStatRow[] {
    const lower = username.trim().toLowerCase();
    const cacheKey = `${lower}|${colorFilter}`;
    const mem = this.openingStatsMemCache.get(cacheKey);
    if (mem) return mem;

    const row = this.db
      .prepare(`SELECT payload_json FROM opening_stats_cache WHERE cache_key = ?`)
      .get(cacheKey) as { payload_json: string } | undefined;
    if (row) {
      try {
        const parsed = JSON.parse(row.payload_json) as OpeningStatRow[];
        this.openingStatsMemCache.set(cacheKey, parsed);
        return parsed;
      } catch {
        // recompute below
      }
    }

    const games = this.getGames(lower);
    const analyses = this.getAnalyses();
    const aMap = new Map(analyses.map((a) => [a.gameId, a]));
    const computed = computeOpeningStats(games, aMap, colorFilter, 5);
    this.openingStatsMemCache.set(cacheKey, computed);
    this.db
      .prepare(
        `INSERT INTO opening_stats_cache (cache_key, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
      )
      .run(cacheKey, JSON.stringify(computed), Date.now());
    return computed;
  }

  /**
   * Instant opening detail lookup using precomputed `opening_seq` + indexed SQLite query.
   * Zero full-game PGN re-parsing during UI click!
   */
  getOpeningDetail(
    username: string,
    eco: string,
    openingName: string,
    colorFilter: PlayerColor | 'both' = 'both'
  ): OpeningDetailSummary {
    const lower = username.trim().toLowerCase();
    const colorClause = colorFilter === 'both' ? '' : 'AND g.user_color = ?';
    const params: any[] = [lower, eco];
    if (colorFilter !== 'both') params.push(colorFilter);

    const rows = this.db
      .prepare(
        `SELECT g.id, g.opening_seq, g.payload_json,
                (SELECT a.payload_json FROM analyses a WHERE a.game_id = g.id ORDER BY CASE a.profile WHEN 'deep' THEN 0 ELSE 1 END LIMIT 1) as analysis_json
         FROM games g
         WHERE g.owner_username = ? AND g.is_standard_variant = 1 AND g.eco = ? ${colorClause}
         ORDER BY g.end_time DESC`
      )
      .all(...params) as Array<{
      id: string;
      opening_seq: string | null;
      payload_json: string;
      analysis_json: string | null;
    }>;

    let gamesCount = 0;
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let ratingSum = 0;
    let ratingCnt = 0;
    let analyzedGames = 0;
    let openingMistakes = 0;
    let openingBlunders = 0;
    const seqCounts = new Map<string, number>();
    const goodGames: OpeningDetailSummary['goodGames'] = [];
    const recentGames: OpeningDetailSummary['recentGames'] = [];

    for (const r of rows) {
      let g: StoredGame;
      try {
        g = JSON.parse(r.payload_json) as StoredGame;
      } catch {
        continue;
      }
      if ((g.openingName || 'Unbekannte Eröffnung') !== openingName) continue;
      gamesCount++;
      if (g.result === 'win') {
        wins++;
        if (goodGames.length < 4) {
          goodGames.push({ id: g.id, opponentName: g.opponentName, dateIso: g.dateIso, result: g.result });
        }
      } else if (g.result === 'draw') {
        draws++;
      } else {
        losses++;
      }
      if (recentGames.length < 4) {
        recentGames.push({ id: g.id, opponentName: g.opponentName, dateIso: g.dateIso, result: g.result });
      }
      if (typeof g.userRating === 'number' && g.userRating > 0) {
        ratingSum += g.userRating;
        ratingCnt++;
      }

      // Use precomputed sequence (or lightweight regex fallback without chess.js!)
      const seq = r.opening_seq || g.openingSeq || extractFastOpeningMoves(g.pgn);
      if (seq) {
        seqCounts.set(seq, (seqCounts.get(seq) ?? 0) + 1);
      }

      if (r.analysis_json) {
        try {
          const an = JSON.parse(r.analysis_json) as StoredAnalysis;
          analyzedGames++;
          openingMistakes += an.phaseStatsUser.opening.mistakes;
          openingBlunders += an.phaseStatsUser.opening.blunders;
        } catch {
          // ignore
        }
      }
    }

    const topSequences = Array.from(seqCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([sequence, count]) => ({ sequence, count }));

    return {
      eco,
      openingName,
      gamesCount,
      wins,
      draws,
      losses,
      scoreRate: gamesCount > 0 ? Math.round(((wins + draws * 0.5) / gamesCount) * 1000) / 10 : 0,
      avgUserRating: ratingCnt > 0 ? Math.round(ratingSum / ratingCnt) : null,
      analyzedGames,
      openingMistakes,
      openingBlunders,
      topSequences,
      goodGames,
      recentGames,
    };
  }

  // ---- Paginated & Indexed Trainer Cards (ZERO full-table load!) ----
  getTrainerStats(username: string, nowTs = Date.now()): TrainerStatsSummary {
    const lower = username.trim().toLowerCase();
    const row = this.db
      .prepare(
        `SELECT
           COUNT(*) as total,
           SUM(CASE WHEN next_due_at <= ? THEN 1 ELSE 0 END) as due,
           SUM(CASE WHEN kind IN ('mistake_tactic', 'defense') THEN 1 ELSE 0 END) as mistakes,
           SUM(CASE WHEN kind = 'opening' THEN 1 ELSE 0 END) as openings,
           SUM(CASE WHEN kind = 'endgame' THEN 1 ELSE 0 END) as endgames,
           SUM(COALESCE(attempts, 0)) as total_attempts,
           SUM(COALESCE(successes, 0)) as total_successes
         FROM trainer_cards WHERE owner_username = ?`
      )
      .get(nowTs, lower) as Record<string, number | null>;

    const totalAttempts = Number(row?.total_attempts ?? 0);
    const totalSuccesses = Number(row?.total_successes ?? 0);
    return {
      total: Number(row?.total ?? 0),
      due: Number(row?.due ?? 0),
      mistakes: Number(row?.mistakes ?? 0),
      openings: Number(row?.openings ?? 0),
      endgames: Number(row?.endgames ?? 0),
      totalAttempts,
      totalSuccesses,
      hitRate: totalAttempts > 0 ? Math.round((totalSuccesses / totalAttempts) * 100) : 0,
    };
  }

  getTrainerCardsPage(
    username: string,
    opts: {
      mode: 'all' | 'mistakes' | 'opening' | 'endgame';
      difficulty: 'beginner' | 'intermediate' | 'advanced';
      colorFilter: PlayerColor | 'both';
      offset?: number;
      limit?: number;
      nowTs?: number;
    }
  ): TrainerPageResult {
    const lower = username.trim().toLowerCase();
    const nowTs = opts.nowTs ?? Date.now();
    const limit = Math.max(1, Math.min(50, opts.limit ?? 20));
    const offset = Math.max(0, opts.offset ?? 0);

    const whereParts: string[] = ['owner_username = ?'];
    const params: any[] = [lower];

    if (opts.colorFilter !== 'both') {
      whereParts.push('user_color = ?');
      params.push(opts.colorFilter);
    }

    if (opts.mode === 'opening') {
      whereParts.push(`kind = 'opening'`);
    } else if (opts.mode === 'mistakes') {
      whereParts.push(`(kind IN ('mistake_tactic', 'defense') OR mistake_count > 0)`);
    } else if (opts.mode === 'endgame') {
      whereParts.push(`kind = 'endgame'`);
    }

    const diffClause =
      opts.difficulty === 'beginner'
        ? `(ply <= 8 OR mistake_count > 0)`
        : opts.difficulty === 'intermediate'
        ? `(ply >= 3 OR kind != 'opening')`
        : `(ply >= 5 OR mistake_count > 0 OR kind != 'opening')`;

    const whereWithDiff = `${whereParts.join(' AND ')} AND ${diffClause}`;
    let countRow = this.db
      .prepare(`SELECT COUNT(*) as c FROM trainer_cards WHERE ${whereWithDiff}`)
      .get(...params) as { c: number };
    let activeWhere = whereWithDiff;

    if (Number(countRow.c) === 0) {
      // Fallback to broader pool without difficulty restriction if empty
      activeWhere = whereParts.join(' AND ');
      countRow = this.db
        .prepare(`SELECT COUNT(*) as c FROM trainer_cards WHERE ${activeWhere}`)
        .get(...params) as { c: number };
    }

    const rows = this.db
      .prepare(
        `SELECT payload_json FROM trainer_cards
         WHERE ${activeWhere}
         ORDER BY
           CASE WHEN next_due_at <= ? THEN 0 ELSE 1 END,
           mistake_count DESC,
           cp_loss DESC,
           next_due_at ASC
         LIMIT ? OFFSET ?`
      )
      .all(...params, nowTs, limit, offset) as Array<{ payload_json: string }>;

    const cards: TrainerCard[] = [];
    for (const r of rows) {
      try {
        cards.push(JSON.parse(r.payload_json) as TrainerCard);
      } catch {
        // skip corrupted single card without crashing training!
      }
    }

    return {
      cards,
      totalMatching: Number(countRow.c),
      offset,
      limit,
      stats: this.getTrainerStats(lower, nowTs),
    };
  }

  replaceTrainerCards(ownerUsername: string, cards: TrainerCard[]): void {
    const lower = ownerUsername.trim().toLowerCase();
    const stmt = this.db.prepare(`
      INSERT INTO trainer_cards (
        id, owner_username, kind, eco, user_color, next_due_at, mistake_count,
        ply, cp_loss, attempts, successes, payload_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
          c.ply,
          c.cpLoss ?? 0,
          c.attempts ?? 0,
          c.successes ?? 0,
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
        `INSERT INTO trainer_cards (
          id, owner_username, kind, eco, user_color, next_due_at, mistake_count,
          ply, cp_loss, attempts, successes, payload_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           next_due_at = excluded.next_due_at,
           mistake_count = excluded.mistake_count,
           attempts = excluded.attempts,
           successes = excluded.successes,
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
        card.ply,
        card.cpLoss ?? 0,
        card.attempts ?? 0,
        card.successes ?? 0,
        JSON.stringify(card),
        Date.now()
      );
  }

  getTrainerCards(ownerUsername: string, limit = 5000): TrainerCard[] {
    const rows = this.db
      .prepare(
        `SELECT payload_json FROM trainer_cards WHERE owner_username = ?
         ORDER BY mistake_count DESC, next_due_at ASC LIMIT ?`
      )
      .all(ownerUsername.trim().toLowerCase(), limit) as Array<{ payload_json: string }>;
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

  saveTrainingDiagnostics(username: string, diagnostics: TrainingDiagnostics): void {
    this.setKv(`training_diag_${username.trim().toLowerCase()}`, {
      ...diagnostics,
      computedAt: Date.now(),
    });
  }

  getTrainingDiagnosticsCached(username: string): TrainingDiagnostics | null {
    return this.getKv<TrainingDiagnostics>(`training_diag_${username.trim().toLowerCase()}`);
  }

  // ---- Maintenance & Backups ----
  clearUserData(username?: string): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (!username) {
        this.db.exec(`
          DELETE FROM analysis_queue;
          DELETE FROM analyses;
          DELETE FROM compact_analyses;
          DELETE FROM notifications;
          DELETE FROM trainer_cards;
          DELETE FROM archive_cache;
          DELETE FROM opening_stats_cache;
          DELETE FROM games;
          DELETE FROM profiles;
        `);
      } else {
        const lower = username.trim().toLowerCase();
        this.db.prepare(`DELETE FROM games WHERE owner_username = ?`).run(lower);
        this.db.prepare(`DELETE FROM profiles WHERE username = ?`).run(lower);
        this.db.prepare(`DELETE FROM archive_cache WHERE username = ?`).run(lower);
        this.db.prepare(`DELETE FROM trainer_cards WHERE owner_username = ?`).run(lower);
        this.db.prepare(`DELETE FROM kv_settings WHERE key = ?`).run(`training_diag_${lower}`);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    this.invalidateOpeningCaches();
  }

  createBackupCopy(destFilePath: string): void {
    this.db.exec('PRAGMA wal_checkpoint(FULL);');
    fs.copyFileSync(this.dbPath, destFilePath);
  }

  checkpointWal(): void {
    try {
      this.db.exec('PRAGMA wal_checkpoint(PASSIVE);');
    } catch {
      // ignore if closing/busy
    }
  }

  close(): void {
    this.checkpointWal();
    try {
      this.db.close();
    } catch {
      // ignore
    }
  }
}

/**
 * Ultra-fast regex extraction of the first 6 SAN moves directly from PGN movetext
 * (avoids instantiating chess.js just to read opening sequences).
 */
function extractFastOpeningMoves(pgn?: string): string {
  if (!pgn) return '';
  const body = pgn
    .replace(/^\s*\[[^\]]*\]\s*$/gm, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^()]*\)/g, ' ')
    .trim();
  const tokens = body.split(/\s+/);
  const moves: string[] = [];
  for (const t of tokens) {
    if (!t || /^\d+\.+$/.test(t) || /^\$\d+$/.test(t) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) continue;
    moves.push(t);
    if (moves.length >= 6) break;
  }
  return moves.join(' ');
}
