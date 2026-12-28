import type {
  ChessComProfile,
  ChessComStats,
  ImportArchiveRecord,
  ImportProgress,
  RatingRecord,
  StoredGame,
  StoredProfileRecord,
} from '@/types/chess';
import {
  extractPgnHeaders,
  normalizeChessComGame,
  splitMultiPgn,
  type ChessComArchiveGameRaw,
} from '@/lib/chess/pgnParser';
import type { LocalDatabase } from './database';
import type { AppLogger } from './logger';

const BASE_URL = 'https://api.chess.com/pub';
const USER_AGENT = 'SIGMA-ANALYSE/2.5.1 (https://github.com/Maxknuff/SIGMAANALYSE; personal desktop chess analyzer)';
const USERNAME_REGEX = /^[a-zA-Z0-9_-]{2,40}$/;
export const IMPORT_BATCH_SIZE = 9;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

interface RawRatingSection {
  last?: { rating?: number; date?: number };
  best?: { rating?: number; date?: number };
  record?: { win?: number; loss?: number; draw?: number };
}

function mapRating(section?: RawRatingSection): RatingRecord | undefined {
  if (!section) return undefined;
  return {
    last: section.last?.rating,
    lastDate: section.last?.date,
    best: section.best?.rating,
    bestDate: section.best?.date,
    wins: section.record?.win ?? 0,
    losses: section.record?.loss ?? 0,
    draws: section.record?.draw ?? 0,
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    if (signal) {
      if (signal.aborted) {
        clearTimeout(t);
        reject(new DOMException('Import abgebrochen', 'AbortError'));
        return;
      }
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          reject(new DOMException('Import abgebrochen', 'AbortError'));
        },
        { once: true }
      );
    }
  });
}

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

async function fetchWithRetry(
  url: string,
  headers: Record<string, string>,
  signal?: AbortSignal,
  timeoutMs = 18000,
  fetchImpl: FetchLike = fetch,
  maxAttempts = 3,
  retryBaseMs = 1000
): Promise<Response> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onExternalAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const res = await fetchImpl(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...headers,
        },
        signal: ctrl.signal,
      });

      if (isRetryableHttpStatus(res.status) && attempt < maxAttempts) {
        const retryAfter = Number(res.headers.get('retry-after') ?? '0');
        const waitMs =
          res.status === 429 && Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(12000, Math.max(retryBaseMs, retryAfter * 1000))
            : Math.min(10000, retryBaseMs * Math.pow(2, attempt - 1));
        await sleep(waitMs, signal);
        continue;
      }
      return res;
    } catch (err) {
      if (signal?.aborted) {
        throw new DOMException('Import abgebrochen', 'AbortError');
      }
      if (attempt >= maxAttempts) throw err;
      await sleep(Math.min(8000, retryBaseMs * attempt), signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }
  throw new Error('Chess.com API nicht erreichbar.');
}

export function validateUsername(raw: string): string {
  const clean = raw.trim();
  if (!USERNAME_REGEX.test(clean)) {
    throw new Error('Ungültiger Chess.com-Benutzername (erlaubt: Buchstaben, Zahlen, _ und -).');
  }
  return clean.toLowerCase();
}

export async function fetchProfile(username: string, fetchImpl: FetchLike = fetch): Promise<ChessComProfile> {
  const clean = validateUsername(username);
  const res = await fetchWithRetry(`${BASE_URL}/player/${encodeURIComponent(clean)}`, {}, undefined, 15000, fetchImpl);
  if (res.status === 404) {
    throw new Error(`Benutzername „${clean}“ wurde auf Chess.com nicht gefunden.`);
  }
  if (res.status === 429) {
    throw new Error('Chess.com Rate-Limit (HTTP 429) erreicht. Bitte einen Moment warten.');
  }
  if (!res.ok) {
    throw new Error(`Chess.com-Profilfehler (HTTP ${res.status}).`);
  }
  const d = (await res.json()) as Record<string, unknown>;
  return {
    username: String(d.username ?? clean),
    playerId: typeof d.player_id === 'number' ? d.player_id : undefined,
    url: typeof d.url === 'string' ? d.url : undefined,
    name: typeof d.name === 'string' ? d.name : undefined,
    avatar: typeof d.avatar === 'string' ? d.avatar : undefined,
    country: typeof d.country === 'string' ? d.country : undefined,
    title: typeof d.title === 'string' ? d.title : undefined,
    followers: typeof d.followers === 'number' ? d.followers : undefined,
    status: typeof d.status === 'string' ? d.status : undefined,
    joined: typeof d.joined === 'number' ? d.joined : undefined,
    lastOnline: typeof d.last_online === 'number' ? d.last_online : undefined,
    league: typeof d.league === 'string' ? d.league : undefined,
  };
}

export async function fetchStats(username: string, fetchImpl: FetchLike = fetch): Promise<ChessComStats | null> {
  const clean = validateUsername(username);
  const res = await fetchWithRetry(`${BASE_URL}/player/${encodeURIComponent(clean)}/stats`, {}, undefined, 15000, fetchImpl);
  if (!res.ok) return null;
  const d = (await res.json()) as Record<string, unknown>;
  const tactics = d.tactics as { highest?: { rating?: number } } | undefined;
  return {
    rapid: mapRating(d.chess_rapid as RawRatingSection | undefined),
    blitz: mapRating(d.chess_blitz as RawRatingSection | undefined),
    bullet: mapRating(d.chess_bullet as RawRatingSection | undefined),
    daily: mapRating(d.chess_daily as RawRatingSection | undefined),
    tacticsHighest: tactics?.highest?.rating,
    fetchedAt: Date.now(),
  };
}

export async function fetchArchives(
  username: string,
  fetchImpl: FetchLike = fetch,
  signal?: AbortSignal,
  retryBaseMs = 800
): Promise<string[]> {
  const clean = validateUsername(username);
  const res = await fetchWithRetry(
    `${BASE_URL}/player/${encodeURIComponent(clean)}/games/archives`,
    {},
    signal,
    18000,
    fetchImpl,
    3,
    retryBaseMs
  );
  if (!res.ok) {
    throw new Error(`Archivliste konnte nicht geladen werden (HTTP ${res.status}).`);
  }
  const d = (await res.json()) as { archives?: unknown };
  if (!d || !Array.isArray(d.archives)) {
    throw new Error('Ungültige Antwort der Chess.com-Archivliste.');
  }
  return d.archives.filter((u): u is string => typeof u === 'string');
}

export async function syncProfile(db: LocalDatabase, rawUsername: string): Promise<StoredProfileRecord> {
  const profile = await fetchProfile(rawUsername);
  const [stats, archives] = await Promise.all([
    fetchStats(profile.username).catch(() => null),
    fetchArchives(profile.username).catch(() => [] as string[]),
  ]);
  const record: StoredProfileRecord = {
    username: profile.username.toLowerCase(),
    profile,
    stats,
    archives,
    lastSyncAt: Date.now(),
    updatedAt: Date.now(),
  };
  db.saveProfile(record);
  return record;
}

function parseArchiveUrl(url: string): { year: number; month: number; mm: string; label: string } | null {
  const match = url.match(/\/(\d{4})\/(\d{2})$/);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), mm: match[2], label: `${match[1]}-${match[2]}` };
}

export function parseMonthlyPgnArchiveToRawGames(pgnText: string): ChessComArchiveGameRaw[] {
  const blocks = splitMultiPgn(pgnText);
  const out: ChessComArchiveGameRaw[] = [];
  for (const block of blocks) {
    const h = extractPgnHeaders(block);
    const whiteName = h.White?.trim();
    const blackName = h.Black?.trim();
    if (!whiteName || !blackName) continue;

    const parseElo = (val?: string): number | undefined => {
      if (!val) return undefined;
      const n = Number(val);
      return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
    };

    const parseUtc = (dateStr?: string, timeStr?: string): number | undefined => {
      if (!dateStr || !/^\d{4}\.\d{2}\.\d{2}$/.test(dateStr)) return undefined;
      const isoDate = dateStr.replace(/\./g, '-');
      const t = timeStr && /^\d{2}:\d{2}:\d{2}$/.test(timeStr) ? timeStr : '12:00:00';
      const ms = Date.parse(`${isoDate}T${t}Z`);
      return Number.isFinite(ms) ? Math.floor(ms / 1000) : undefined;
    };

    const endTime =
      parseUtc(h.EndDate, h.EndTime) ??
      parseUtc(h.UTCDate, h.UTCTime) ??
      parseUtc(h.Date, h.StartTime);

    out.push({
      url: h.Link?.trim() || undefined,
      pgn: block,
      time_control: h.TimeControl?.trim() || undefined,
      end_time: endTime,
      rated: true,
      rules: (h.Variant ?? 'chess').toLowerCase(),
      eco: h.ECOUrl?.trim() || undefined,
      white: { username: whiteName, rating: parseElo(h.WhiteElo) },
      black: { username: blackName, rating: parseElo(h.BlackElo) },
    });
  }
  return out;
}

export async function fetchMonthlyPgnArchiveGames(
  username: string,
  year: number,
  mm: string,
  opts: {
    fetchImpl?: FetchLike;
    signal?: AbortSignal;
    retryBaseMs?: number;
    forceRefresh?: boolean;
  } = {}
): Promise<{ ok: boolean; status: number; games: ChessComArchiveGameRaw[]; error?: string }> {
  const clean = validateUsername(username);
  const fetchImpl = opts.fetchImpl ?? fetch;
  const url = `${BASE_URL}/player/${encodeURIComponent(clean)}/games/${year}/${mm}/pgn`;
  try {
    const res = await fetchWithRetry(
      url,
      {
        Accept: 'application/x-chess-pgn, text/plain, */*',
        ...(opts.forceRefresh ? { 'Cache-Control': 'no-cache' } : {}),
      },
      opts.signal,
      20000,
      fetchImpl,
      2,
      opts.retryBaseMs ?? 800
    );
    if (!res.ok) {
      return { ok: false, status: res.status, games: [], error: `HTTP ${res.status}` };
    }
    const text = await res.text();
    const games = parseMonthlyPgnArchiveToRawGames(text);
    return { ok: true, status: res.status, games };
  } catch (err) {
    if (opts.signal?.aborted) {
      throw new DOMException('Import abgebrochen', 'AbortError');
    }
    return {
      ok: false,
      status: 0,
      games: [],
      error: err instanceof Error ? err.message : 'PGN-Archivabruf fehlgeschlagen',
    };
  }
}

export interface CheckedArchiveDiagnostic {
  label: string;
  source: 'json' | 'json+pgn' | 'pgn';
  httpStatus: number;
  cacheAgeSeconds?: number | null;
  found: number;
  pgnExtraFound: number;
  imported: number;
  skipped: number;
  errors: number;
  note: string;
}

export interface DesktopImportOptions {
  db: LocalDatabase;
  username: string;
  /** `'all'` = all archives (default), `'backfill'` = explicit limit, `'update'` = incremental recent check, `'resume'` = finish partial/failed/pending archives. */
  mode: 'backfill' | 'latest' | 'range' | 'all' | 'update' | 'resume';
  /** When true (manual checks), bypass conditional ETag/304 headers on recent archives and cross-check official /pgn endpoint. */
  forceRefresh?: boolean;
  /** Optional explicit cap only when mode === 'backfill' and limit > 0. */
  limit?: number;
  fromMonth?: string;
  toMonth?: string;
  signal?: AbortSignal;
  logger?: AppLogger;
  fetchImpl?: FetchLike;
  interArchiveDelayMs?: number;
  retryBaseMs?: number;
  onProgress?: (p: ImportProgress) => void;
  /** Test hook invoked after each committed 9-game block. */
  onAfterBlockCommitted?: (info: { archiveLabel: string; blockIndex: number; totalImported: number }) => void;
}

export interface DesktopImportResult {
  imported: number;
  skipped: number;
  found: number;
  errors: number;
  failedArchives: number;
  complete: boolean;
  cancelled: boolean;
  insertedIds: string[];
  checkedUsername: string;
  checkedArchives: CheckedArchiveDiagnostic[];
  lastApiSuccessAt: number | null;
  apiCacheAgeSeconds: number | null;
  statusReason: 'new_games' | 'up_to_date' | 'unchanged_304' | 'api_error' | 'import_error' | 'cancelled';
  diagnosticMessage: string;
}

export async function importChessComArchiveGames(
  opts: DesktopImportOptions
): Promise<DesktopImportResult> {
  const cleanUser = validateUsername(opts.username);
  const fetchImpl = opts.fetchImpl ?? fetch;
  const delayMs = opts.interArchiveDelayMs ?? 180;
  const retryBaseMs = opts.retryBaseMs ?? 1000;

  const report = (patch: Partial<ImportProgress>) => {
    opts.onProgress?.({
      running: true,
      phase: 'archives',
      archivesTotal: 0,
      archivesDone: 0,
      archivesFailed: 0,
      currentArchive: '',
      gamesFound: 0,
      gamesImported: 0,
      gamesSkipped: 0,
      gamesErrors: 0,
      gamesRemaining: 0,
      message: '',
      ...patch,
    });
  };

  let totalFound = 0;
  let totalImported = 0;
  let totalSkipped = 0;
  let totalErrors = 0;
  let failedArchives = 0;
  let completedArchives = 0;
  let unchanged304Count = 0;
  let lastApiSuccessAt: number | null = null;
  let maxApiCacheAgeSeconds: number | null = null;
  const allInsertedIds: string[] = [];
  const checkedArchives: CheckedArchiveDiagnostic[] = [];

  const readCacheAge = (response: Response): number | null => {
    const rawAge = response.headers.get('age');
    if (!rawAge) return null;
    const n = Number(rawAge);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
  };
  const trackCacheAge = (age: number | null) => {
    if (age !== null) {
      maxApiCacheAgeSeconds = maxApiCacheAgeSeconds === null ? age : Math.max(maxApiCacheAgeSeconds, age);
    }
  };

  const cpMode =
    opts.mode === 'backfill'
      ? 'limited'
      : opts.mode === 'update'
      ? 'update'
      : opts.mode === 'resume'
      ? 'resume'
      : opts.mode === 'range'
      ? 'range'
      : 'all';
  const effectiveCap =
    opts.mode === 'backfill' && opts.limit && opts.limit > 0 ? opts.limit : Infinity;
  let standardCollected = 0;

  const saveCheckpoint = (
    status: 'running' | 'paused' | 'cancelled' | 'complete' | 'incomplete' | 'error',
    activeArchive: string | null,
    blockIndex: number,
    totalBlocks: number,
    processedInArchive: number,
    lastGameId: string | null,
    archivesTotal: number,
    message: string
  ) => {
    opts.db.saveImportCheckpoint({
      username: cleanUser,
      mode: cpMode,
      limit: effectiveCap < Infinity ? effectiveCap : 0,
      status,
      activeArchive,
      blockIndex,
      totalBlocks,
      processedInArchive,
      lastGameId,
      archivesTotal,
      archivesCompleted: completedArchives,
      archivesFailed: failedArchives,
      totalImported,
      totalSkipped,
      totalErrors,
      message,
      updatedAt: Date.now(),
    });
  };

  try {
    report({ phase: 'archives', message: 'Lade verfügbare Chess.com-Monatsarchive…' });
    const archives = await fetchArchives(cleanUser, fetchImpl, opts.signal, retryBaseMs);
    if (archives.length === 0) {
      saveCheckpoint('complete', null, 0, 0, 0, null, 0, 'Keine öffentlichen Spielarchive gefunden.');
      report({
        running: false,
        phase: 'done',
        message: 'Keine öffentlichen Spielarchive gefunden.',
      });
      return {
        imported: 0,
        skipped: 0,
        found: 0,
        errors: 0,
        failedArchives: 0,
        complete: true,
        cancelled: false,
        insertedIds: [],
        checkedUsername: cleanUser,
        checkedArchives: [],
        lastApiSuccessAt: Date.now(),
        apiCacheAgeSeconds: null,
        statusReason: 'up_to_date',
        diagnosticMessage: 'Keine öffentlichen Spielarchive gefunden.',
      };
    }

    const parsed = archives
      .map(parseArchiveUrl)
      .filter((a): a is NonNullable<typeof a> => a !== null)
      .sort((a, b) => a.label.localeCompare(b.label));

    const now = new Date();
    const currentLabel = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

    // Register every discovered archive in SQLite immediately so diagnostics know exact total!
    for (const arch of parsed) {
      const existing = opts.db.getImportArchive(cleanUser, arch.year, arch.month);
      if (!existing) {
        const rec: ImportArchiveRecord = {
          key: `${cleanUser}:${arch.year}/${arch.mm}`,
          username: cleanUser,
          year: arch.year,
          month: arch.month,
          label: arch.label,
          status: 'pending',
          httpStatus: null,
          gamesInArchive: 0,
          processedCount: 0,
          importedCount: 0,
          skippedCount: 0,
          errorCount: 0,
          lastError: null,
          lastBlockIndex: 0,
          totalBlocks: 0,
          etag: null,
          lastModified: null,
          lastFetchedAt: 0,
          updatedAt: Date.now(),
        };
        opts.db.saveImportArchive(rec);
      }
    }

    let targets = [...parsed].reverse(); // newest archive first!
    if (opts.mode === 'latest' || opts.mode === 'update') {
      targets = targets.slice(0, 2);
    } else if (opts.mode === 'range') {
      const from = opts.fromMonth || '2007-01';
      const to = opts.toMonth || '2099-12';
      targets = targets.filter((a) => a.label >= from && a.label <= to);
    } else if (opts.mode === 'resume') {
      targets = targets.filter((a) => {
        const rec = opts.db.getImportArchive(cleanUser, a.year, a.month);
        return !rec || rec.status !== 'completed' || a.label === currentLabel;
      });
    }

    opts.logger?.info('import', `Starte Chess.com-Import (${opts.mode}) für ${targets.length} Archiv(e), Limit=${effectiveCap < Infinity ? effectiveCap : 'unbegrenzt'}`);
    saveCheckpoint('running', targets[0]?.label ?? null, 0, 0, 0, null, targets.length, 'Import gestartet…');

    for (let i = 0; i < targets.length; i++) {
      if (opts.signal?.aborted) {
        const msg = 'Import abgebrochen — alle gespeicherten 9er-Blöcke bleiben erhalten.';
        saveCheckpoint('cancelled', targets[i].label, 0, 0, 0, null, targets.length, msg);
        report({
          running: false,
          phase: 'cancelled',
          archivesTotal: targets.length,
          archivesDone: completedArchives,
          archivesFailed: failedArchives,
          gamesFound: totalFound,
          gamesImported: totalImported,
          gamesSkipped: totalSkipped,
          gamesErrors: totalErrors,
          message: msg,
        });
        return {
          imported: totalImported,
          skipped: totalSkipped,
          found: totalFound,
          errors: totalErrors,
          failedArchives,
          complete: false,
          cancelled: true,
          insertedIds: allInsertedIds,
          checkedUsername: cleanUser,
          checkedArchives,
          lastApiSuccessAt,
          apiCacheAgeSeconds: maxApiCacheAgeSeconds,
          statusReason: 'cancelled',
          diagnosticMessage: msg,
        };
      }

      const arch = targets[i];
      const archKey = `${cleanUser}:${arch.year}/${arch.mm}`;
      const existingArch = opts.db.getImportArchive(cleanUser, arch.year, arch.month);
      const cache = opts.db.getArchiveCache(cleanUser, arch.year, arch.month);

      // On incremental update, skip already-COMPLETED past months (never skip partial/failed!)
      if (
        opts.mode === 'update' &&
        arch.label !== currentLabel &&
        existingArch?.status === 'completed'
      ) {
        completedArchives++;
        continue;
      }

      report({
        phase: 'fetching',
        archivesTotal: targets.length,
        archivesDone: i,
        archivesFailed: failedArchives,
        currentArchive: arch.label,
        gamesFound: totalFound,
        gamesImported: totalImported,
        gamesSkipped: totalSkipped,
        gamesErrors: totalErrors,
        message: `Lade Archiv ${arch.label} (${i + 1}/${targets.length})…`,
      });

      const headers: Record<string, string> = {};
      const shouldBypassConditionalCache =
        Boolean(opts.forceRefresh) && (arch.label === currentLabel || i === 0);
      if (
        !shouldBypassConditionalCache &&
        existingArch?.status === 'completed' &&
        (opts.mode === 'update' || arch.label === currentLabel)
      ) {
        if (cache?.etag) headers['If-None-Match'] = cache.etag;
        if (cache?.lastModified) headers['If-Modified-Since'] = cache.lastModified;
      } else if (shouldBypassConditionalCache) {
        headers['Cache-Control'] = 'no-cache';
      }

      let res: Response;
      try {
        res = await fetchWithRetry(
          `${BASE_URL}/player/${encodeURIComponent(cleanUser)}/games/${arch.year}/${arch.mm}`,
          headers,
          opts.signal,
          20000,
          fetchImpl,
          3,
          retryBaseMs
        );
      } catch (err) {
        if (opts.signal?.aborted) {
          const msg = 'Import abgebrochen — alle gespeicherten 9er-Blöcke bleiben erhalten.';
          saveCheckpoint('cancelled', arch.label, existingArch?.lastBlockIndex ?? 0, existingArch?.totalBlocks ?? 0, existingArch?.processedCount ?? 0, null, targets.length, msg);
          return {
            imported: totalImported,
            skipped: totalSkipped,
            found: totalFound,
            errors: totalErrors,
            failedArchives,
            complete: false,
            cancelled: true,
            insertedIds: allInsertedIds,
            checkedUsername: cleanUser,
            checkedArchives,
            lastApiSuccessAt,
            apiCacheAgeSeconds: maxApiCacheAgeSeconds,
            statusReason: 'cancelled',
            diagnosticMessage: msg,
          };
        }
        failedArchives++;
        const reason = err instanceof Error ? err.message : 'Netzwerkfehler';
        opts.logger?.error('import', `Archiv ${arch.label} fehlgeschlagen (Netzwerk)`, err);
        opts.db.saveImportArchive({
          ...(existingArch ?? {
            key: archKey,
            username: cleanUser,
            year: arch.year,
            month: arch.month,
            label: arch.label,
            gamesInArchive: 0,
            processedCount: 0,
            importedCount: 0,
            skippedCount: 0,
            errorCount: 0,
            lastBlockIndex: 0,
            totalBlocks: 0,
            etag: null,
            lastModified: null,
            lastFetchedAt: 0,
          }),
          status: 'failed',
          httpStatus: null,
          lastError: reason,
          updatedAt: Date.now(),
        });
        continue; // NEVER abort entire import because ONE archive failed!
      }

      if (res.status === 304) {
        const respAge = readCacheAge(res);
        trackCacheAge(respAge);
        lastApiSuccessAt = Date.now();
        unchanged304Count++;
        completedArchives++;
        const cachedCount = cache?.gameCount ?? existingArch?.gamesInArchive ?? 0;
        let pgnExtraImported = 0;
        let pgnExtraSkipped = 0;
        let pgnExtraFound = 0;
        let pgnExtraErrors = 0;
        let pgnNote = `Unverändert laut ETag (HTTP 304, zuletzt ${cachedCount} Partien)`;
        let archSource: CheckedArchiveDiagnostic['source'] = 'json';

        // Critical bugfix v2.5.1: Chess.com JSON archive can lag behind the official /pgn endpoint!
        // On update checks for the newest archive, cross-check /pgn even when JSON returned 304!
        if ((opts.mode === 'update' || opts.mode === 'latest') && (arch.label === currentLabel || i === 0)) {
          const pgnRes = await fetchMonthlyPgnArchiveGames(cleanUser, arch.year, arch.mm, {
            fetchImpl,
            signal: opts.signal,
            retryBaseMs,
            forceRefresh: opts.forceRefresh,
          });
          if (pgnRes.ok && pgnRes.games.length > 0) {
            archSource = 'json+pgn';
            if (pgnRes.games.length > cachedCount) {
              pgnExtraFound = pgnRes.games.length - cachedCount;
            }
            const parsedPgn: StoredGame[] = [];
            for (const raw of pgnRes.games.slice(0, Math.max(15, pgnExtraFound + 5))) {
              try {
                const g = normalizeChessComGame(raw, cleanUser);
                if (g) parsedPgn.push(g);
              } catch {
                pgnExtraErrors++;
              }
            }
            if (parsedPgn.length > 0) {
              const up = opts.db.upsertGames(parsedPgn);
              pgnExtraImported = up.inserted;
              pgnExtraSkipped = up.skipped;
              totalFound += parsedPgn.length;
              totalImported += up.inserted;
              totalSkipped += up.skipped;
              totalErrors += pgnExtraErrors;
              allInsertedIds.push(...up.insertedIds);
              if (up.inserted > 0) {
                pgnNote = `JSON 304, aber ${up.inserted} neue Partie(n) über offizielles PGN-Archiv gefunden!`;
                opts.logger?.info('import', `${arch.label}: ${pgnNote}`);
              } else {
                pgnNote = `HTTP 304 (JSON) + PGN-Abgleich (${pgnRes.games.length} Partien, keine neuen IDs)`;
              }
            }
          }
        }

        checkedArchives.push({
          label: arch.label,
          source: archSource,
          httpStatus: 304,
          cacheAgeSeconds: respAge,
          found: cachedCount,
          pgnExtraFound,
          imported: pgnExtraImported,
          skipped: pgnExtraSkipped,
          errors: pgnExtraErrors,
          note: pgnNote,
        });

        opts.db.saveArchiveCache({
          key: archKey,
          username: cleanUser,
          year: arch.year,
          month: arch.month,
          etag: res.headers.get('etag') ?? cache?.etag ?? null,
          lastModified: res.headers.get('last-modified') ?? cache?.lastModified ?? null,
          lastFetchedAt: Date.now(),
          gameCount: Math.max(cachedCount, cachedCount + pgnExtraFound),
        });
        opts.db.saveImportArchive({
          ...(existingArch ?? {
            key: archKey,
            username: cleanUser,
            year: arch.year,
            month: arch.month,
            label: arch.label,
            gamesInArchive: cachedCount,
            processedCount: cachedCount,
            importedCount: 0,
            skippedCount: 0,
            errorCount: 0,
            lastBlockIndex: 0,
            totalBlocks: 0,
            etag: null,
            lastModified: null,
            lastFetchedAt: 0,
          }),
          status: 'completed',
          httpStatus: 304,
          lastError: null,
          lastFetchedAt: Date.now(),
          updatedAt: Date.now(),
        });
        continue;
      }

      if (!res.ok) {
        failedArchives++;
        const msg = `HTTP ${res.status} beim Abruf von Archiv ${arch.label}`;
        opts.logger?.warn('import', msg);
        opts.db.saveImportArchive({
          ...(existingArch ?? {
            key: archKey,
            username: cleanUser,
            year: arch.year,
            month: arch.month,
            label: arch.label,
            gamesInArchive: 0,
            processedCount: 0,
            importedCount: 0,
            skippedCount: 0,
            errorCount: 0,
            lastBlockIndex: 0,
            totalBlocks: 0,
            etag: null,
            lastModified: null,
            lastFetchedAt: 0,
          }),
          status: 'failed',
          httpStatus: res.status,
          lastError: msg,
          lastFetchedAt: Date.now(),
          updatedAt: Date.now(),
        });
        continue; // Keep importing all other archives!
      }

      let rawGames: ChessComArchiveGameRaw[] = [];
      try {
        const data = (await res.json()) as { games?: unknown };
        if (!data || !Array.isArray(data.games)) {
          throw new Error(`Ungültiges JSON-Format in Archiv ${arch.label} (Feld "games" fehlt).`);
        }
        rawGames = data.games as ChessComArchiveGameRaw[];
      } catch (err) {
        failedArchives++;
        const reason = err instanceof Error ? err.message : 'Ungültige API-Antwort';
        opts.logger?.error('import', `JSON-Fehler in Archiv ${arch.label}`, err);
        opts.db.saveImportArchive({
          ...(existingArch ?? {
            key: archKey,
            username: cleanUser,
            year: arch.year,
            month: arch.month,
            label: arch.label,
            gamesInArchive: 0,
            processedCount: 0,
            importedCount: 0,
            skippedCount: 0,
            errorCount: 0,
            lastBlockIndex: 0,
            totalBlocks: 0,
            etag: null,
            lastModified: null,
            lastFetchedAt: 0,
          }),
          status: 'failed',
          httpStatus: res.status,
          lastError: reason,
          lastFetchedAt: Date.now(),
          updatedAt: Date.now(),
        });
        continue;
      }

      // Newest first inside each month
      const respAge = readCacheAge(res);
      trackCacheAge(respAge);
      lastApiSuccessAt = Date.now();
      const jsonCount = rawGames.length;
      let pgnExtraFound = 0;
      let archSource: CheckedArchiveDiagnostic['source'] = 'json';

      // Critical bugfix v2.5.1/v2.5.2: Chess.com's JSON monthly archive endpoint can lag behind
      // (or be Cloudflare-cached behind!) the official /games/YYYY/MM/pgn endpoint.
      // Always inspect the newest 20 games of /pgn on update/latest checks — even when counts match!
      if ((opts.mode === 'update' || opts.mode === 'latest') && (arch.label === currentLabel || i === 0)) {
        const pgnRes = await fetchMonthlyPgnArchiveGames(cleanUser, arch.year, arch.mm, {
          fetchImpl,
          signal: opts.signal,
          retryBaseMs,
          forceRefresh: opts.forceRefresh,
        });
        if (pgnRes.ok && pgnRes.games.length > 0) {
          const jsonLatestEnd = rawGames.reduce((max, g) => Math.max(max, g.end_time ?? 0), 0);
          const jsonUrls = new Set(
            rawGames.map((jg) => jg.url?.trim().toLowerCase()).filter((u): u is string => Boolean(u))
          );
          const diffCount = Math.max(0, pgnRes.games.length - jsonCount);
          const topPgn = pgnRes.games.slice(0, Math.max(20, diffCount + 5));
          const extrasToMerge = topPgn.filter((pg) => {
            const normUrl = pg.url?.trim().toLowerCase();
            if (normUrl && jsonUrls.has(normUrl)) return false;
            return (pg.end_time ?? 0) >= jsonLatestEnd - 600 || pgnRes.games.length > jsonCount;
          });
          if (extrasToMerge.length > 0) {
            archSource = 'json+pgn';
            rawGames = [...rawGames, ...extrasToMerge];
            pgnExtraFound = extrasToMerge.length;
            opts.logger?.info(
              'import',
              `${arch.label}: PGN-Abgleich liefert ${extrasToMerge.length} zusätzliche/neuere Partie(n) (PGN=${pgnRes.games.length}, JSON=${jsonCount}).`
            );
          }
        }
      }

      rawGames.sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0));
      totalFound += rawGames.length;

      const totalBlocks = Math.max(1, Math.ceil(rawGames.length / IMPORT_BATCH_SIZE));
      // Resume safely from last saved block ONLY if same archive was partial and not current mutable month
      const startBlock =
        opts.mode === 'resume' &&
        existingArch?.status === 'partial' &&
        arch.label !== currentLabel &&
        existingArch.gamesInArchive === rawGames.length &&
        existingArch.lastBlockIndex > 0 &&
        existingArch.lastBlockIndex < totalBlocks
          ? existingArch.lastBlockIndex
          : 0;

      let archImported = startBlock > 0 ? existingArch?.importedCount ?? 0 : 0;
      let archSkipped = startBlock > 0 ? existingArch?.skippedCount ?? 0 : 0;
      let archErrors = startBlock > 0 ? existingArch?.errorCount ?? 0 : 0;
      let archProcessed = startBlock * IMPORT_BATCH_SIZE;
      let hitExplicitCap = false;

      for (let b = startBlock; b < totalBlocks; b++) {
        if (opts.signal?.aborted) {
          const msg = `Import pausiert bei ${arch.label} (Block ${b}/${totalBlocks}) — Checkpoint gespeichert.`;
          opts.db.saveImportArchive({
            key: archKey,
            username: cleanUser,
            year: arch.year,
            month: arch.month,
            label: arch.label,
            status: 'partial',
            httpStatus: res.status,
            gamesInArchive: rawGames.length,
            processedCount: archProcessed,
            importedCount: archImported,
            skippedCount: archSkipped,
            errorCount: archErrors,
            lastError: null,
            lastBlockIndex: b,
            totalBlocks,
            etag: null,
            lastModified: null,
            lastFetchedAt: Date.now(),
            updatedAt: Date.now(),
          });
          saveCheckpoint('cancelled', arch.label, b, totalBlocks, archProcessed, null, targets.length, msg);
          report({
            running: false,
            phase: 'cancelled',
            archivesTotal: targets.length,
            archivesDone: completedArchives,
            archivesFailed: failedArchives,
            currentArchive: arch.label,
            currentBlock: b,
            totalBlocks,
            gamesFound: totalFound,
            gamesImported: totalImported,
            gamesSkipped: totalSkipped,
            gamesErrors: totalErrors,
            gamesRemaining: Math.max(0, rawGames.length - archProcessed),
            message: msg,
          });
          return {
            imported: totalImported,
            skipped: totalSkipped,
            found: totalFound,
            errors: totalErrors,
            failedArchives,
            complete: false,
            cancelled: true,
            insertedIds: allInsertedIds,
            checkedUsername: cleanUser,
            checkedArchives,
            lastApiSuccessAt,
            apiCacheAgeSeconds: maxApiCacheAgeSeconds,
            statusReason: 'cancelled',
            diagnosticMessage: msg,
          };
        }

        const rawSlice = rawGames.slice(b * IMPORT_BATCH_SIZE, (b + 1) * IMPORT_BATCH_SIZE);
        const blockGames: StoredGame[] = [];
        let lastGameIdInBlock: string | null = null;

        for (let idx = 0; idx < rawSlice.length; idx++) {
          const raw = rawSlice[idx];
          const fallbackId = String(raw?.url || (raw as { uuid?: string })?.uuid || `${archKey}:${b}:${idx}`);
          try {
            const g = normalizeChessComGame(raw, cleanUser);
            if (!g) {
              archErrors++;
              totalErrors++;
              opts.db.recordImportError({
                id: `err:${fallbackId}`,
                gameId: fallbackId,
                archiveKey: arch.label,
                dateIso: raw?.end_time ? new Date(raw.end_time * 1000).toISOString() : null,
                reason: 'Partie konnte nicht geparst werden (ungültige/fehlende PGN oder Spielerdaten).',
                rawPayload: JSON.stringify(raw),
              });
              continue;
            }

            if (effectiveCap < Infinity) {
              if (g.isStandardVariant && standardCollected >= effectiveCap) {
                hitExplicitCap = true;
                break;
              }
              if (g.isStandardVariant) standardCollected++;
            }
            blockGames.push(g);
            lastGameIdInBlock = g.id;
          } catch (err) {
            archErrors++;
            totalErrors++;
            opts.db.recordImportError({
              id: `err:${fallbackId}`,
              gameId: fallbackId,
              archiveKey: arch.label,
              dateIso: raw?.end_time ? new Date(raw.end_time * 1000).toISOString() : null,
              reason: err instanceof Error ? err.message : 'Unbekannter Parserfehler.',
              rawPayload: JSON.stringify(raw),
            });
          }
        }

        // 1. Save 9-game block atomically in SQLite
        if (blockGames.length > 0) {
          const { inserted, skipped, insertedIds } = opts.db.upsertGames(blockGames);
          archImported += inserted;
          archSkipped += skipped;
          totalImported += inserted;
          totalSkipped += skipped;
          allInsertedIds.push(...insertedIds);
        }
        archProcessed = Math.min(rawGames.length, archProcessed + rawSlice.length);

        // 2. Persist block checkpoint so crashes never restart from zero!
        const blockDoneCount = b + 1;
        opts.db.saveImportArchive({
          key: archKey,
          username: cleanUser,
          year: arch.year,
          month: arch.month,
          label: arch.label,
          status: blockDoneCount >= totalBlocks ? 'completed' : 'partial',
          httpStatus: res.status,
          gamesInArchive: rawGames.length,
          processedCount: archProcessed,
          importedCount: archImported,
          skippedCount: archSkipped,
          errorCount: archErrors,
          lastError: null,
          lastBlockIndex: blockDoneCount,
          totalBlocks,
          etag: blockDoneCount >= totalBlocks ? res.headers.get('etag') : null,
          lastModified: blockDoneCount >= totalBlocks ? res.headers.get('last-modified') : null,
          lastFetchedAt: Date.now(),
          updatedAt: Date.now(),
        });

        const msg = `Archiv ${arch.label} · Block ${blockDoneCount}/${totalBlocks} gespeichert (${totalImported} neu, ${totalSkipped} vorhanden${totalErrors > 0 ? `, ${totalErrors} Fehler` : ''})`;
        saveCheckpoint(
          'running',
          arch.label,
          blockDoneCount,
          totalBlocks,
          archProcessed,
          lastGameIdInBlock,
          targets.length,
          msg
        );

        report({
          phase: 'saving',
          archivesTotal: targets.length,
          archivesDone: i,
          archivesFailed: failedArchives,
          currentArchive: arch.label,
          currentBlock: blockDoneCount,
          totalBlocks,
          lastSyncAt: Date.now(),
          gamesFound: totalFound,
          gamesImported: totalImported,
          gamesSkipped: totalSkipped,
          gamesErrors: totalErrors,
          gamesRemaining: Math.max(0, rawGames.length - archProcessed),
          message: msg,
        });

        opts.onAfterBlockCommitted?.({
          archiveLabel: arch.label,
          blockIndex: blockDoneCount,
          totalImported,
        });

        // 3. Yield to event loop between blocks so UI stays responsive & memory releases!
        await yieldEventLoop();

        if (hitExplicitCap) break;
      }

      // Mark archive completed only when every block finished (not when hitExplicitCap stopped early)
      checkedArchives.push({
        label: arch.label,
        source: archSource,
        httpStatus: res.status,
        cacheAgeSeconds: respAge,
        found: jsonCount,
        pgnExtraFound,
        imported: archImported,
        skipped: archSkipped,
        errors: archErrors,
        note:
          pgnExtraFound > 0
            ? `JSON (${jsonCount}) + PGN-Ergänzung (+${pgnExtraFound} geprüft)`
            : `HTTP ${res.status} (${jsonCount} Partien geprüft)`,
      });

      if (!hitExplicitCap) {
        completedArchives++;
        opts.db.saveArchiveCache({
          key: archKey,
          username: cleanUser,
          year: arch.year,
          month: arch.month,
          etag: res.headers.get('etag') ?? null,
          lastModified: res.headers.get('last-modified') ?? null,
          lastFetchedAt: Date.now(),
          gameCount: rawGames.length,
        });
      }

      // Release rawGames array before moving to next archive
      rawGames = [];

      if (hitExplicitCap) break;
      if (i < targets.length - 1 && delayMs > 0) {
        await sleep(delayMs, opts.signal);
      }
    }

    const complete = failedArchives === 0 && !(effectiveCap < Infinity && standardCollected >= effectiveCap);
    const statusReason: DesktopImportResult['statusReason'] =
      failedArchives > 0
        ? 'api_error'
        : totalImported > 0
        ? 'new_games'
        : totalErrors > 0
        ? 'import_error'
        : unchanged304Count > 0 && totalFound === 0
        ? 'unchanged_304'
        : 'up_to_date';

    const archiveSummary = checkedArchives
      .map((a) => `${a.label} [${a.httpStatus}${a.pgnExtraFound > 0 ? '+PGN' : ''}: ${a.imported} neu / ${a.skipped} vorh.]`)
      .join(', ');

    const cacheAgeNote =
      maxApiCacheAgeSeconds !== null && maxApiCacheAgeSeconds >= 60
        ? ` · Chess.com-API-Cache: ~${Math.round(maxApiCacheAgeSeconds / 60)} Min. alt`
        : '';

    const finalMsg =
      failedArchives > 0
        ? `Synchronisierung unvollständig – ${failedArchives} Archiv(e) konnten nicht geladen werden (${totalImported} neu, ${totalSkipped} vorhanden).`
        : effectiveCap < Infinity && standardCollected >= effectiveCap
        ? `Begrenzter Import abgeschlossen: ${totalImported} neu (${totalSkipped} vorhanden, Limit ${effectiveCap}).`
        : opts.mode === 'update' || opts.mode === 'latest'
        ? totalImported > 0
          ? `${totalImported} neue Partie(n) erkannt und importiert (${totalSkipped} bereits gespeichert${archiveSummary ? ` · ${archiveSummary}` : ''}).`
          : unchanged304Count > 0 && totalFound === 0
          ? `Keine neue Partie veröffentlicht (Archiv unverändert, HTTP 304${cacheAgeNote}${archiveSummary ? ` · ${archiveSummary}` : ''}).`
          : `Keine neue Partie gefunden (${totalFound} geprüft, ${totalSkipped} bereits gespeichert${cacheAgeNote}${archiveSummary ? ` · ${archiveSummary}` : ''}).`
        : `Gesamthistorie vollständig synchronisiert (${completedArchives} Archive, ${totalImported} neu, ${totalSkipped} vorhanden${totalErrors > 0 ? `, ${totalErrors} übersprungen` : ''}).`;

    opts.logger?.info('import', finalMsg);
    saveCheckpoint(
      failedArchives > 0 ? 'incomplete' : 'complete',
      null,
      0,
      0,
      0,
      null,
      targets.length,
      finalMsg
    );

    report({
      running: false,
      phase: failedArchives > 0 ? 'incomplete' : 'done',
      archivesTotal: targets.length,
      archivesDone: completedArchives,
      archivesFailed: failedArchives,
      lastSyncAt: Date.now(),
      gamesFound: totalFound,
      gamesImported: totalImported,
      gamesSkipped: totalSkipped,
      gamesErrors: totalErrors,
      gamesRemaining: 0,
      message: finalMsg,
    });

    return {
      imported: totalImported,
      skipped: totalSkipped,
      found: totalFound,
      errors: totalErrors,
      failedArchives,
      complete,
      cancelled: false,
      insertedIds: allInsertedIds,
      checkedUsername: cleanUser,
      checkedArchives,
      lastApiSuccessAt,
      apiCacheAgeSeconds: maxApiCacheAgeSeconds,
      statusReason,
      diagnosticMessage: finalMsg,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      const msg = 'Import abgebrochen — alle gespeicherten 9er-Blöcke bleiben erhalten.';
      saveCheckpoint('cancelled', null, 0, 0, 0, null, 0, msg);
      report({
        running: false,
        phase: 'cancelled',
        gamesFound: totalFound,
        gamesImported: totalImported,
        gamesSkipped: totalSkipped,
        gamesErrors: totalErrors,
        message: msg,
      });
      return {
        imported: totalImported,
        skipped: totalSkipped,
        found: totalFound,
        errors: totalErrors,
        failedArchives,
        complete: false,
        cancelled: true,
        insertedIds: allInsertedIds,
        checkedUsername: cleanUser,
        checkedArchives,
        lastApiSuccessAt,
        apiCacheAgeSeconds: maxApiCacheAgeSeconds,
        statusReason: 'cancelled',
        diagnosticMessage: msg,
      };
    }
    const msg = err instanceof Error ? err.message : 'Unbekannter Importfehler.';
    opts.logger?.error('import', 'Import abgebrochen mit Fehler', err);
    saveCheckpoint('error', null, 0, 0, 0, null, 0, msg);
    report({
      running: false,
      phase: 'error',
      gamesFound: totalFound,
      gamesImported: totalImported,
      gamesSkipped: totalSkipped,
      gamesErrors: totalErrors,
      message: msg,
      error: msg,
    });
    throw err;
  }
}
