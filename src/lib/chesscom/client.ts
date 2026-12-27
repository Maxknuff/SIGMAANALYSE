import type {
  ChessComProfile,
  ChessComStats,
  ImportProgress,
  RatingRecord,
  StoredGame,
} from '@/types/chess';
import {
  normalizeChessComGame,
  type ChessComArchiveGameRaw,
} from '@/lib/chess/pgnParser';
import {
  getArchiveCache,
  saveArchiveCache,
  saveProfileRecord,
  upsertGames,
} from '@/lib/storage/db';

interface RawRatingSection {
  last?: { rating?: number; date?: number };
  best?: { rating?: number; date?: number };
  record?: { win?: number; loss?: number; draw?: number };
}

function mapRatingSection(section?: RawRatingSection): RatingRecord | undefined {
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

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (data?.error) return data.error;
  } catch {
    // ignore JSON error
  }
  return fallback;
}

export async function fetchChessComProfile(username: string): Promise<ChessComProfile> {
  const clean = username.trim().toLowerCase();
  const res = await fetch(`/api/chesscom/player/${encodeURIComponent(clean)}`);
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Profil „${clean}“ konnte nicht geladen werden (${res.status}).`));
  }
  const data = (await res.json()) as Record<string, unknown>;
  return {
    username: String(data.username ?? clean),
    playerId: typeof data.player_id === 'number' ? data.player_id : undefined,
    url: typeof data.url === 'string' ? data.url : undefined,
    name: typeof data.name === 'string' ? data.name : undefined,
    avatar: typeof data.avatar === 'string' ? data.avatar : undefined,
    country: typeof data.country === 'string' ? data.country : undefined,
    title: typeof data.title === 'string' ? data.title : undefined,
    followers: typeof data.followers === 'number' ? data.followers : undefined,
    status: typeof data.status === 'string' ? data.status : undefined,
    joined: typeof data.joined === 'number' ? data.joined : undefined,
    lastOnline: typeof data.last_online === 'number' ? data.last_online : undefined,
    league: typeof data.league === 'string' ? data.league : undefined,
  };
}

export async function fetchChessComStats(username: string): Promise<ChessComStats> {
  const clean = username.trim().toLowerCase();
  const res = await fetch(`/api/chesscom/player/${encodeURIComponent(clean)}/stats`);
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Statistiken konnten nicht geladen werden (${res.status}).`));
  }
  const data = (await res.json()) as Record<string, unknown>;
  const tactics = data.tactics as { highest?: { rating?: number } } | undefined;
  return {
    rapid: mapRatingSection(data.chess_rapid as RawRatingSection | undefined),
    blitz: mapRatingSection(data.chess_blitz as RawRatingSection | undefined),
    bullet: mapRatingSection(data.chess_bullet as RawRatingSection | undefined),
    daily: mapRatingSection(data.chess_daily as RawRatingSection | undefined),
    tacticsHighest: tactics?.highest?.rating,
    fetchedAt: Date.now(),
  };
}

export async function fetchChessComArchives(username: string): Promise<string[]> {
  const clean = username.trim().toLowerCase();
  const res = await fetch(`/api/chesscom/player/${encodeURIComponent(clean)}/archives`);
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Spielarchive konnten nicht geladen werden (${res.status}).`));
  }
  const data = (await res.json()) as { archives?: string[] };
  return Array.isArray(data.archives) ? data.archives : [];
}

export function parseArchiveUrl(url: string): { year: number; month: number; mm: string; label: string } | null {
  const match = url.match(/\/(\d{4})\/(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
  return { year, month, mm: match[2], label: `${year}-${match[2]}` };
}

export async function syncProfileAndStats(username: string) {
  const profile = await fetchChessComProfile(username);
  const [stats, archives] = await Promise.all([
    fetchChessComStats(profile.username).catch(() => null),
    fetchChessComArchives(profile.username).catch(() => [] as string[]),
  ]);
  const record = {
    username: profile.username.toLowerCase(),
    profile,
    stats,
    archives,
    updatedAt: Date.now(),
  };
  await saveProfileRecord(record);
  return record;
}

export interface ImportOptions {
  username: string;
  mode: 'latest' | 'range' | 'all' | 'update';
  maxLatestMonths?: number;
  fromMonth?: string; // YYYY-MM
  toMonth?: string; // YYYY-MM
  signal?: AbortSignal;
  onProgress?: (progress: ImportProgress) => void;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        reject(new DOMException('Import abgebrochen', 'AbortError'));
        return;
      }
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new DOMException('Import abgebrochen', 'AbortError'));
        },
        { once: true }
      );
    }
  });
}

/**
 * Sequential Chess.com archive importer with ETag/304 caching, 429 retry backoff,
 * duplicate prevention, cancellation support, and detailed live progress reporting.
 */
export async function importChessComGames(options: ImportOptions): Promise<{
  imported: number;
  skipped: number;
  found: number;
  cancelled: boolean;
}> {
  const cleanUser = options.username.trim().toLowerCase();
  const report = (patch: Partial<ImportProgress>) => {
    if (!options.onProgress) return;
    options.onProgress({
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

  try {
    report({ phase: 'archives', message: 'Lade verfügbare Monatsarchive von Chess.com…' });
    const archives = await fetchChessComArchives(cleanUser);
    if (archives.length === 0) {
      report({
        running: false,
        phase: 'done',
        message: 'Keine öffentlichen Spielarchive für diesen Benutzernamen gefunden.',
      });
      return { imported: 0, skipped: 0, found: 0, cancelled: false };
    }

    const parsedArchives = archives
      .map(parseArchiveUrl)
      .filter((a): a is NonNullable<typeof a> => a !== null)
      .sort((a, b) => a.label.localeCompare(b.label));

    let targetArchives = parsedArchives;
    if (options.mode === 'latest') {
      const count = options.maxLatestMonths ?? 2;
      targetArchives = parsedArchives.slice(-count).reverse();
    } else if (options.mode === 'update') {
      targetArchives = parsedArchives.slice(-3).reverse();
    } else if (options.mode === 'range') {
      const from = options.fromMonth || '2007-01';
      const to = options.toMonth || '2099-12';
      targetArchives = parsedArchives
        .filter((a) => a.label >= from && a.label <= to)
        .reverse();
    } else {
      targetArchives = [...parsedArchives].reverse();
    }

    const now = new Date();
    const currentLabel = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

    for (let i = 0; i < targetArchives.length; i++) {
      if (options.signal?.aborted) {
        report({
          running: false,
          phase: 'cancelled',
          archivesTotal: targetArchives.length,
          archivesDone: i,
          gamesFound: totalFound,
          gamesImported: totalImported,
          gamesSkipped: totalSkipped,
          gamesRemaining: 0,
          message: 'Import durch Benutzer abgebrochen.',
        });
        return { imported: totalImported, skipped: totalSkipped, found: totalFound, cancelled: true };
      }

      const arch = targetArchives[i];
      report({
        phase: 'fetching',
        archivesTotal: targetArchives.length,
        archivesDone: i,
        currentArchive: arch.label,
        gamesFound: totalFound,
        gamesImported: totalImported,
        gamesSkipped: totalSkipped,
        message: `Lade Archiv ${arch.label} (${i + 1}/${targetArchives.length})…`,
      });

      const cache = await getArchiveCache(cleanUser, arch.year, arch.month);
      const headers: Record<string, string> = {};
      if (cache?.etag && (options.mode === 'update' || arch.label === currentLabel)) {
        headers['If-None-Match'] = cache.etag;
      }

      // Skip already-fetched past months during incremental updates
      if (options.mode === 'update' && arch.label !== currentLabel && cache && cache.gameCount >= 0) {
        continue;
      }

      let res: Response | null = null;
      let attempts = 0;
      while (attempts < 3) {
        attempts++;
        res = await fetch(
          `/api/chesscom/player/${encodeURIComponent(cleanUser)}/games/${arch.year}/${arch.mm}`,
          { headers, signal: options.signal }
        );
        if (res.status === 429 && attempts < 3) {
          const retryAfter = Number(res.headers.get('retry-after') ?? '2');
          const waitMs = Math.max(1500, Math.min(8000, (Number.isFinite(retryAfter) ? retryAfter : 2) * 1000 * attempts));
          report({
            phase: 'fetching',
            archivesTotal: targetArchives.length,
            archivesDone: i,
            currentArchive: arch.label,
            gamesFound: totalFound,
            gamesImported: totalImported,
            gamesSkipped: totalSkipped,
            message: `Rate-Limit erreicht — warte ${Math.round(waitMs / 1000)} s…`,
          });
          await sleep(waitMs, options.signal);
          continue;
        }
        break;
      }

      if (!res) continue;

      if (res.status === 304) {
        await saveArchiveCache({
          key: `${cleanUser}:${arch.year}/${arch.mm}`,
          username: cleanUser,
          year: arch.year,
          month: arch.month,
          etag: res.headers.get('etag') ?? cache?.etag,
          lastFetchedAt: Date.now(),
          gameCount: cache?.gameCount ?? 0,
        });
        continue;
      }

      if (!res.ok) {
        const msg = await readErrorMessage(res, `Archiv ${arch.label} fehlgeschlagen (${res.status}).`);
        throw new Error(msg);
      }

      const payload = (await res.json()) as { games?: ChessComArchiveGameRaw[] };
      const rawGames = Array.isArray(payload.games) ? payload.games : [];
      totalFound += rawGames.length;

      report({
        phase: 'parsing',
        archivesTotal: targetArchives.length,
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
        const game = normalizeChessComGame(raw, cleanUser);
        if (game) normalized.push(game);
      }

      // Yield briefly to UI between archive saves
      report({
        phase: 'saving',
        archivesTotal: targetArchives.length,
        archivesDone: i,
        currentArchive: arch.label,
        gamesFound: totalFound,
        gamesImported: totalImported,
        gamesSkipped: totalSkipped,
        gamesRemaining: normalized.length,
        message: `Speichere Partien aus ${arch.label} lokal…`,
      });

      const { inserted, skipped } = await upsertGames(normalized);
      totalImported += inserted;
      totalSkipped += skipped;

      await saveArchiveCache({
        key: `${cleanUser}:${arch.year}/${arch.mm}`,
        username: cleanUser,
        year: arch.year,
        month: arch.month,
        etag: res.headers.get('etag') ?? undefined,
        lastFetchedAt: Date.now(),
        gameCount: rawGames.length,
      });

      // Gentle sequential pacing to respect Chess.com fair-use rate limits
      if (i < targetArchives.length - 1) {
        await sleep(180, options.signal);
      }
    }

    report({
      running: false,
      phase: 'done',
      archivesTotal: targetArchives.length,
      archivesDone: targetArchives.length,
      currentArchive: '',
      gamesFound: totalFound,
      gamesImported: totalImported,
      gamesSkipped: totalSkipped,
      gamesRemaining: 0,
      message: `Fertig: ${totalImported} neue Partien importiert, ${totalSkipped} bereits vorhanden.`,
    });

    return {
      imported: totalImported,
      skipped: totalSkipped,
      found: totalFound,
      cancelled: false,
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
      return { imported: totalImported, skipped: totalSkipped, found: totalFound, cancelled: true };
    }
    const message = err instanceof Error ? err.message : 'Unbekannter Fehler beim Import.';
    report({
      running: false,
      phase: 'error',
      gamesFound: totalFound,
      gamesImported: totalImported,
      gamesSkipped: totalSkipped,
      message,
      error: message,
    });
    throw err;
  }
}

export function getMonthlyPgnDownloadUrl(username: string, year: number, month: number): string {
  const mm = String(month).padStart(2, '0');
  return `/api/chesscom/player/${encodeURIComponent(username.trim().toLowerCase())}/games/${year}/${mm}?format=pgn`;
}
