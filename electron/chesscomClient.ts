import type {
  ChessComProfile,
  ChessComStats,
  ImportProgress,
  RatingRecord,
  StoredGame,
  StoredProfileRecord,
} from '@/types/chess';
import {
  normalizeChessComGame,
  type ChessComArchiveGameRaw,
} from '@/lib/chess/pgnParser';
import type { LocalDatabase } from './database';

const BASE_URL = 'https://api.chess.com/pub';
const USER_AGENT = 'SIGMA-ANALYSE/2.2 (https://github.com/Maxknuff/SIGMAANALYSE; personal desktop chess analyzer)';
const USERNAME_REGEX = /^[a-zA-Z0-9_-]{2,40}$/;
export const IMPORT_BATCH_SIZE = 9;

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

async function fetchWithRetry(
  url: string,
  headers: Record<string, string>,
  signal?: AbortSignal,
  timeoutMs = 15000
): Promise<Response> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onExternalAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...headers,
        },
        signal: ctrl.signal,
      });

      if (res.status === 429 && attempt < 3) {
        const retryAfter = Number(res.headers.get('retry-after') ?? '3');
        const waitMs = Math.max(2000, Math.min(12000, (Number.isFinite(retryAfter) ? retryAfter : 3) * 1000 * attempt));
        await sleep(waitMs, signal);
        continue;
      }
      return res;
    } catch (err) {
      if (signal?.aborted) {
        throw new DOMException('Import abgebrochen', 'AbortError');
      }
      if (attempt >= 3) throw err;
      await sleep(1200 * attempt, signal);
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

export async function fetchProfile(username: string): Promise<ChessComProfile> {
  const clean = validateUsername(username);
  const res = await fetchWithRetry(`${BASE_URL}/player/${encodeURIComponent(clean)}`, {});
  if (res.status === 404) {
    throw new Error(`Benutzername „${clean}“ wurde auf Chess.com nicht gefunden.`);
  }
  if (res.status === 429) {
    throw new Error('Chess.com Rate-Limit erreicht. Bitte einen Moment warten.');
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

export async function fetchStats(username: string): Promise<ChessComStats | null> {
  const clean = validateUsername(username);
  const res = await fetchWithRetry(`${BASE_URL}/player/${encodeURIComponent(clean)}/stats`, {});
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

export async function fetchArchives(username: string): Promise<string[]> {
  const clean = validateUsername(username);
  const res = await fetchWithRetry(`${BASE_URL}/player/${encodeURIComponent(clean)}/games/archives`, {});
  if (!res.ok) return [];
  const d = (await res.json()) as { archives?: string[] };
  return Array.isArray(d.archives) ? d.archives : [];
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

export interface DesktopImportOptions {
  db: LocalDatabase;
  username: string;
  /** Default `'all'` — imports ALL available Chess.com games with ZERO 500-game cap! */
  mode: 'backfill' | 'latest' | 'range' | 'all' | 'update';
  /** Optional explicit cap only when caller passes > 0; 0 or undefined = unlimited. */
  limit?: number;
  fromMonth?: string;
  toMonth?: string;
  signal?: AbortSignal;
  onProgress?: (p: ImportProgress) => void;
}

export async function importChessComArchiveGames(opts: DesktopImportOptions): Promise<{
  imported: number;
  skipped: number;
  found: number;
  cancelled: boolean;
  insertedIds: string[];
}> {
  const cleanUser = validateUsername(opts.username);
  const report = (patch: Partial<ImportProgress>) => {
    opts.onProgress?.({
      running: true,
      phase: 'archives',
      archivesTotal: 0,
      archivesDone: 0,
      currentArchive: '',
      gamesFound: 0,
      gamesImported: 0,
      gamesSkipped: 0,
      gamesRemaining: 0,
      message: '',
      ...patch,
    });
  };

  let totalFound = 0;
  let totalImported = 0;
  let totalSkipped = 0;
  const allInsertedIds: string[] = [];

  try {
    report({ phase: 'archives', message: 'Lade verfügbare Chess.com-Monatsarchive…' });
    const archives = await fetchArchives(cleanUser);
    if (archives.length === 0) {
      report({
        running: false,
        phase: 'done',
        message: 'Keine öffentlichen Spielarchive gefunden.',
      });
      return { imported: 0, skipped: 0, found: 0, cancelled: false, insertedIds: [] };
    }

    const parsed = archives
      .map(parseArchiveUrl)
      .filter((a): a is NonNullable<typeof a> => a !== null)
      .sort((a, b) => a.label.localeCompare(b.label));

    let targets = [...parsed].reverse(); // newest archive first!
    if (opts.mode === 'latest') {
      targets = targets.slice(0, 2);
    } else if (opts.mode === 'update') {
      targets = targets.slice(0, 2);
    } else if (opts.mode === 'range') {
      const from = opts.fromMonth || '2007-01';
      const to = opts.toMonth || '2099-12';
      targets = targets.filter((a) => a.label >= from && a.label <= to);
    }

    const effectiveCap =
      opts.mode === 'backfill' && opts.limit && opts.limit > 0 ? opts.limit : Infinity;
    let standardCollected = 0;
    const now = new Date();
    const currentLabel = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

    for (let i = 0; i < targets.length; i++) {
      if (opts.signal?.aborted) {
        report({
          running: false,
          phase: 'cancelled',
          archivesTotal: targets.length,
          archivesDone: i,
          gamesFound: totalFound,
          gamesImported: totalImported,
          gamesSkipped: totalSkipped,
          message: 'Import abgebrochen.',
        });
        return {
          imported: totalImported,
          skipped: totalSkipped,
          found: totalFound,
          cancelled: true,
          insertedIds: allInsertedIds,
        };
      }

      const arch = targets[i];
      const cache = opts.db.getArchiveCache(cleanUser, arch.year, arch.month);

      // On incremental update, skip already-synced past months (unless archive has never been fetched)
      if (opts.mode === 'update' && arch.label !== currentLabel && cache && cache.gameCount > 0) {
        continue;
      }

      report({
        phase: 'fetching',
        archivesTotal: targets.length,
        archivesDone: i,
        currentArchive: arch.label,
        gamesFound: totalFound,
        gamesImported: totalImported,
        gamesSkipped: totalSkipped,
        message: `Lade Archiv ${arch.label} (${i + 1}/${targets.length})…`,
      });

      const headers: Record<string, string> = {};
      if (cache?.etag && (opts.mode === 'update' || arch.label === currentLabel)) {
        headers['If-None-Match'] = cache.etag;
      }
      if (cache?.lastModified && (opts.mode === 'update' || arch.label === currentLabel)) {
        headers['If-Modified-Since'] = cache.lastModified;
      }

      const res = await fetchWithRetry(
        `${BASE_URL}/player/${encodeURIComponent(cleanUser)}/games/${arch.year}/${arch.mm}`,
        headers,
        opts.signal,
        20000
      );

      if (res.status === 304) {
        opts.db.saveArchiveCache({
          key: `${cleanUser}:${arch.year}/${arch.mm}`,
          username: cleanUser,
          year: arch.year,
          month: arch.month,
          etag: res.headers.get('etag') ?? cache?.etag ?? null,
          lastModified: res.headers.get('last-modified') ?? cache?.lastModified ?? null,
          lastFetchedAt: Date.now(),
          gameCount: cache?.gameCount ?? 0,
        });
        continue;
      }

      if (!res.ok) {
        throw new Error(`Fehler beim Abruf von Archiv ${arch.label} (HTTP ${res.status}).`);
      }

      const data = (await res.json()) as { games?: ChessComArchiveGameRaw[] };
      const rawGames = Array.isArray(data.games) ? data.games : [];
      // Reverse inside archive so strictly newest games come first!
      rawGames.sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0));
      totalFound += rawGames.length;

      report({
        phase: 'parsing',
        archivesTotal: targets.length,
        archivesDone: i,
        currentArchive: arch.label,
        gamesFound: totalFound,
        gamesImported: totalImported,
        gamesSkipped: totalSkipped,
        gamesRemaining: rawGames.length,
        message: `Verarbeite ${rawGames.length} Partien aus ${arch.label}…`,
      });

      const normalized: StoredGame[] = [];
      for (const raw of rawGames) {
        try {
          const g = normalizeChessComGame(raw, cleanUser);
          if (!g) continue;
          if (effectiveCap < Infinity) {
            if (g.isStandardVariant) {
              if (standardCollected >= effectiveCap) continue;
              standardCollected++;
            } else if (standardCollected >= effectiveCap) {
              continue;
            }
          }
          normalized.push(g);
        } catch {
          // Single malformed game must NEVER abort the entire import!
        }
      }

      // Persist in 9-game blocks so interrupted imports resume cleanly with zero lost progress!
      const totalBlocks = Math.max(1, Math.ceil(normalized.length / IMPORT_BATCH_SIZE));
      for (let b = 0; b < totalBlocks; b++) {
        if (opts.signal?.aborted) {
          report({
            running: false,
            phase: 'cancelled',
            archivesTotal: targets.length,
            archivesDone: i,
            currentArchive: arch.label,
            currentBlock: b,
            totalBlocks,
            gamesFound: totalFound,
            gamesImported: totalImported,
            gamesSkipped: totalSkipped,
            gamesRemaining: Math.max(0, normalized.length - b * IMPORT_BATCH_SIZE),
            message: 'Import pausiert — bereits gespeicherte Blöcke bleiben erhalten.',
          });
          return {
            imported: totalImported,
            skipped: totalSkipped,
            found: totalFound,
            cancelled: true,
            insertedIds: allInsertedIds,
          };
        }

        const slice = normalized.slice(b * IMPORT_BATCH_SIZE, (b + 1) * IMPORT_BATCH_SIZE);
        if (slice.length === 0) continue;

        const { inserted, skipped, insertedIds } = opts.db.upsertGames(slice);
        totalImported += inserted;
        totalSkipped += skipped;
        allInsertedIds.push(...insertedIds);

        const remainingInMonth = Math.max(0, normalized.length - (b + 1) * IMPORT_BATCH_SIZE);
        report({
          phase: 'saving',
          archivesTotal: targets.length,
          archivesDone: i,
          currentArchive: arch.label,
          currentBlock: b + 1,
          totalBlocks,
          lastSyncAt: Date.now(),
          gamesFound: totalFound,
          gamesImported: totalImported,
          gamesSkipped: totalSkipped,
          gamesRemaining: remainingInMonth,
          message: `Archiv ${arch.label} · Block ${b + 1}/${totalBlocks} gespeichert (${totalImported} neu, ${totalSkipped} vorhanden)…`,
        });
      }

      opts.db.saveArchiveCache({
        key: `${cleanUser}:${arch.year}/${arch.mm}`,
        username: cleanUser,
        year: arch.year,
        month: arch.month,
        etag: res.headers.get('etag') ?? null,
        lastModified: res.headers.get('last-modified') ?? null,
        lastFetchedAt: Date.now(),
        gameCount: rawGames.length,
      });

      if (effectiveCap < Infinity && standardCollected >= effectiveCap) {
        break;
      }

      if (i < targets.length - 1) {
        await sleep(180, opts.signal);
      }
    }

    report({
      running: false,
      phase: 'done',
      archivesTotal: targets.length,
      archivesDone: targets.length,
      lastSyncAt: Date.now(),
      gamesFound: totalFound,
      gamesImported: totalImported,
      gamesSkipped: totalSkipped,
      gamesRemaining: 0,
      message: `Fertig: ${totalImported} neue Partien importiert (${totalSkipped} bereits gespeichert).`,
    });

    return {
      imported: totalImported,
      skipped: totalSkipped,
      found: totalFound,
      cancelled: false,
      insertedIds: allInsertedIds,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      report({
        running: false,
        phase: 'cancelled',
        gamesFound: totalFound,
        gamesImported: totalImported,
        gamesSkipped: totalSkipped,
        message: 'Import abgebrochen.',
      });
      return {
        imported: totalImported,
        skipped: totalSkipped,
        found: totalFound,
        cancelled: true,
        insertedIds: allInsertedIds,
      };
    }
    const msg = err instanceof Error ? err.message : 'Unbekannter Importfehler.';
    report({
      running: false,
      phase: 'error',
      gamesFound: totalFound,
      gamesImported: totalImported,
      gamesSkipped: totalSkipped,
      message: msg,
      error: msg,
    });
    throw err;
  }
}
