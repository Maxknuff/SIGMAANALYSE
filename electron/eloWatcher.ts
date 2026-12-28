import type { ChessComStats, RatingRecord, StoredGame } from '@/types/chess';
import { computePgnHash, type LocalDatabase } from './database';

export type TrackedTimeClass = 'rapid' | 'blitz' | 'bullet';

export const TRACKED_TIME_CLASSES: readonly TrackedTimeClass[] = ['rapid', 'blitz', 'bullet'] as const;

export const ELO_SYNC_STATE_KV_KEY = 'elo_sync_state';
export const ELO_POLL_INTERVAL_MS = 60_000; // Lightweight 1-request /stats poll every 60s
export const ELO_RETRY_DELAYS_MS = [30_000, 60_000, 90_000, 120_000, 180_000] as const;
export const ELO_MAX_FAST_RETRIES = 20;

export interface TimeClassRatingSnapshot {
  rating: number | null;
  lastDate: number | null;
  totalGames: number;
}

export interface EloChangeDetail {
  timeClass: TrackedTimeClass;
  previousRating: number | null;
  newRating: number | null;
  delta: number | null;
  previousTotalGames: number;
  newTotalGames: number;
  previousLastDate: number | null;
  newLastDate: number | null;
}

export interface PendingEloSync {
  detectedAt: number;
  changes: EloChangeDetail[];
  affectedTimeClasses: TrackedTimeClass[];
  attempts: number;
  lastAttemptAt: number | null;
  nextRetryAt: number;
  baselineLatestEndTime: number;
  summary: string;
}

export interface PersistedEloSyncState {
  username: string;
  lastKnown: Record<TrackedTimeClass, TimeClassRatingSnapshot>;
  pending: PendingEloSync | null;
  lastCheckedAt: number | null;
}

export interface EloChangeDetectionResult {
  hasChange: boolean;
  changes: EloChangeDetail[];
  affectedTimeClasses: TrackedTimeClass[];
  nextSnapshot: Record<TrackedTimeClass, TimeClassRatingSnapshot>;
}

const TIME_CLASS_LABELS: Record<TrackedTimeClass, string> = {
  rapid: 'Rapid',
  blitz: 'Blitz',
  bullet: 'Bullet',
};

function snapshotFromRecord(rec?: RatingRecord): TimeClassRatingSnapshot {
  const rating = typeof rec?.last === 'number' && Number.isFinite(rec.last) ? rec.last : null;
  const lastDate = typeof rec?.lastDate === 'number' && Number.isFinite(rec.lastDate) ? rec.lastDate : null;
  const wins = typeof rec?.wins === 'number' && Number.isFinite(rec.wins) ? rec.wins : 0;
  const losses = typeof rec?.losses === 'number' && Number.isFinite(rec.losses) ? rec.losses : 0;
  const draws = typeof rec?.draws === 'number' && Number.isFinite(rec.draws) ? rec.draws : 0;
  return {
    rating,
    lastDate,
    totalGames: wins + losses + draws,
  };
}

export function extractRatingSnapshot(stats: ChessComStats | null | undefined): Record<TrackedTimeClass, TimeClassRatingSnapshot> {
  return {
    rapid: snapshotFromRecord(stats?.rapid),
    blitz: snapshotFromRecord(stats?.blitz),
    bullet: snapshotFromRecord(stats?.bullet),
  };
}

export function formatEloChangesSummary(changes: EloChangeDetail[]): string {
  if (changes.length === 0) return '';
  return changes
    .map((c) => {
      const label = TIME_CLASS_LABELS[c.timeClass];
      if (c.previousRating !== null && c.newRating !== null && c.previousRating !== c.newRating) {
        const delta = c.newRating - c.previousRating;
        const sign = delta > 0 ? '+' : '';
        return `${label} ${c.previousRating} → ${c.newRating} (${sign}${delta})`;
      }
      if (c.newRating !== null) {
        return `${label} ${c.newRating} (+${Math.max(1, c.newTotalGames - c.previousTotalGames)} Partie)`;
      }
      return label;
    })
    .join(', ');
}

/**
 * Pure comparison of previous vs. newly fetched Chess.com stats per time control.
 * - Evaluates Rapid, Blitz, and Bullet strictly independently.
 * - When `previous` is null (first run), records the baseline without raising a false change.
 * - Detects rating changes as well as draws where totalGames or lastDate advanced without Elo delta.
 */
export function detectEloChanges(
  previous: Record<TrackedTimeClass, TimeClassRatingSnapshot> | null,
  nextStats: ChessComStats | null | undefined
): EloChangeDetectionResult {
  const nextSnapshot = extractRatingSnapshot(nextStats);
  if (!previous) {
    return {
      hasChange: false,
      changes: [],
      affectedTimeClasses: [],
      nextSnapshot,
    };
  }

  const changes: EloChangeDetail[] = [];
  for (const tc of TRACKED_TIME_CLASSES) {
    const prev = previous[tc];
    const next = nextSnapshot[tc];

    const ratingChanged =
      next.rating !== null && prev.rating !== null && next.rating !== prev.rating;
    const firstRatingRecorded = prev.rating === null && next.rating !== null;
    const recordAdvanced = next.totalGames > prev.totalGames;
    const lastDateAdvanced =
      next.lastDate !== null && prev.lastDate !== null && next.lastDate > prev.lastDate;

    if (ratingChanged || firstRatingRecorded || recordAdvanced || lastDateAdvanced) {
      changes.push({
        timeClass: tc,
        previousRating: prev.rating,
        newRating: next.rating,
        delta: prev.rating !== null && next.rating !== null ? next.rating - prev.rating : null,
        previousTotalGames: prev.totalGames,
        newTotalGames: next.totalGames,
        previousLastDate: prev.lastDate,
        newLastDate: next.lastDate,
      });
    }
  }

  return {
    hasChange: changes.length > 0,
    changes,
    affectedTimeClasses: changes.map((c) => c.timeClass),
    nextSnapshot,
  };
}

export function computeNextEloRetryDelayMs(attempts: number): number {
  const idx = Math.max(0, Math.min(ELO_RETRY_DELAYS_MS.length - 1, attempts - 1));
  return ELO_RETRY_DELAYS_MS[idx];
}

export function mergeEloChanges(
  existing: EloChangeDetail[],
  incoming: EloChangeDetail[]
): EloChangeDetail[] {
  const map = new Map<TrackedTimeClass, EloChangeDetail>();
  for (const c of existing) map.set(c.timeClass, c);
  for (const inc of incoming) {
    const prev = map.get(inc.timeClass);
    if (!prev) {
      map.set(inc.timeClass, inc);
      continue;
    }
    const baseRating = prev.previousRating ?? inc.previousRating;
    const latestRating = inc.newRating ?? prev.newRating;
    map.set(inc.timeClass, {
      timeClass: inc.timeClass,
      previousRating: baseRating,
      newRating: latestRating,
      delta: baseRating !== null && latestRating !== null ? latestRating - baseRating : null,
      previousTotalGames: Math.min(prev.previousTotalGames, inc.previousTotalGames),
      newTotalGames: Math.max(prev.newTotalGames, inc.newTotalGames),
      previousLastDate: prev.previousLastDate ?? inc.previousLastDate,
      newLastDate: inc.newLastDate ?? prev.newLastDate,
    });
  }
  return Array.from(map.values());
}

export function loadEloSyncState(db: LocalDatabase, username: string): PersistedEloSyncState | null {
  const clean = username.trim().toLowerCase();
  const state = db.getKv<PersistedEloSyncState>(ELO_SYNC_STATE_KV_KEY);
  if (!state || state.username !== clean) return null;
  return state;
}

export function saveEloSyncState(db: LocalDatabase, state: PersistedEloSyncState): void {
  db.setKv(ELO_SYNC_STATE_KV_KEY, state);
}

export function getLatestEligibleEndTime(db: LocalDatabase, username: string): number {
  const top1 = db.getTopEligibleGameIds(username, 1);
  if (top1.length === 0) return 0;
  return db.getGameById(top1[0])?.endTime ?? 0;
}

/**
 * Evaluates newly fetched Chess.com stats against persisted baseline & profile snapshot.
 * Immediately persists updated ratings AND any pending Elo-change trigger to SQLite so
 * a crash or delayed Chess.com archive response can NEVER lose the detected game.
 */
export function recordStatsAndDetectEloChange(
  db: LocalDatabase,
  username: string,
  newStats: ChessComStats | null,
  nowMs = Date.now()
): { state: PersistedEloSyncState; detection: EloChangeDetectionResult; newlyPending: boolean } {
  const clean = username.trim().toLowerCase();
  const storedState = loadEloSyncState(db, clean);

  // If no state exists yet, seed baseline from existing stored profile stats (if available)
  // so an Elo change occurring while the app was closed is caught on the very first check!
  const storedProfileStats = db.getProfile(clean)?.stats ?? null;
  const baselineSnapshot = storedState
    ? storedState.lastKnown
    : storedProfileStats
    ? extractRatingSnapshot(storedProfileStats)
    : null;

  if (!newStats) {
    const fallback: PersistedEloSyncState = storedState ?? {
      username: clean,
      lastKnown: baselineSnapshot ?? extractRatingSnapshot(null),
      pending: null,
      lastCheckedAt: nowMs,
    };
    fallback.lastCheckedAt = nowMs;
    saveEloSyncState(db, fallback);
    return {
      state: fallback,
      detection: {
        hasChange: false,
        changes: [],
        affectedTimeClasses: [],
        nextSnapshot: fallback.lastKnown,
      },
      newlyPending: false,
    };
  }

  const detection = detectEloChanges(baselineSnapshot, newStats);
  let pending = storedState?.pending ?? null;
  let newlyPending = false;

  if (detection.hasChange) {
    const baselineLatestEndTime = pending?.baselineLatestEndTime ?? getLatestEligibleEndTime(db, clean);
    const mergedChanges = pending
      ? mergeEloChanges(pending.changes, detection.changes)
      : detection.changes;
    pending = {
      detectedAt: pending?.detectedAt ?? nowMs,
      changes: mergedChanges,
      affectedTimeClasses: mergedChanges.map((c) => c.timeClass),
      attempts: pending?.attempts ?? 0,
      lastAttemptAt: pending?.lastAttemptAt ?? null,
      nextRetryAt: nowMs,
      baselineLatestEndTime,
      summary: formatEloChangesSummary(mergedChanges),
    };
    newlyPending = true;
  }

  const nextState: PersistedEloSyncState = {
    username: clean,
    lastKnown: detection.nextSnapshot,
    pending,
    lastCheckedAt: nowMs,
  };
  saveEloSyncState(db, nextState);

  return { state: nextState, detection, newlyPending };
}

/**
 * Selects strictly newly imported, eligible, valid-PGN games ordered newest-first,
 * so the latest game always gets the highest Stockfish priority.
 */
export function selectNewEligibleGamesNewestFirst(
  db: LocalDatabase,
  insertedIds: string[],
  engineVersion?: string | null
): StoredGame[] {
  const uniqueIds = Array.from(new Set(insertedIds));
  const eligible: StoredGame[] = [];

  for (const id of uniqueIds) {
    const g = db.getGameById(id);
    if (!g) continue;
    // Never analyze variants unsupported by standard Stockfish or games without real PGN
    if (!g.isStandardVariant || !g.pgn || !g.pgn.trim()) continue;
    // Never re-analyze games that already have a valid current detailed analysis
    const pgnHash = g.pgnHash || computePgnHash(g.pgn);
    if (db.isAnalysisCurrent(g.id, pgnHash, 'deep', engineVersion)) continue;
    eligible.push(g);
  }

  eligible.sort((a, b) => b.endTime - a.endTime);
  return eligible;
}
