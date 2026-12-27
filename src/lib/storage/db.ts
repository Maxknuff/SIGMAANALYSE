import Dexie, { type Table } from 'dexie';
import type {
  ArchiveCacheEntry,
  StoredAnalysis,
  StoredGame,
  StoredProfileRecord,
  TrainerCard,
} from '@/types/chess';

class SigmaAnalyseDb extends Dexie {
  games!: Table<StoredGame, string>;
  analyses!: Table<StoredAnalysis, string>;
  profiles!: Table<StoredProfileRecord, string>;
  archiveCache!: Table<ArchiveCacheEntry, string>;
  trainerCards!: Table<TrainerCard, string>;

  constructor() {
    super('sigmaanalyse_db_v1');
    this.version(1).stores({
      games: 'id, ownerUsername, endTime, timeClass, result, userColor, analyzed, archiveKey, eco, isStandardVariant',
      analyses: 'gameId, analyzedAt, engineTier',
      profiles: 'username, updatedAt',
      archiveCache: 'key, username, lastFetchedAt',
      trainerCards: 'id, ownerUsername, userColor, eco, nextDueAt, mistakeCount',
    });
  }
}

let dbInstance: SigmaAnalyseDb | null = null;

export function getDb(): SigmaAnalyseDb {
  if (typeof window === 'undefined') {
    throw new Error('IndexedDB ist nur im Browser verfügbar.');
  }
  if (!dbInstance) {
    dbInstance = new SigmaAnalyseDb();
  }
  return dbInstance;
}

export async function saveProfileRecord(record: StoredProfileRecord): Promise<void> {
  const db = getDb();
  await db.profiles.put({
    ...record,
    username: record.username.toLowerCase(),
  });
}

export async function getProfileRecord(username: string): Promise<StoredProfileRecord | undefined> {
  if (!username) return undefined;
  const db = getDb();
  return db.profiles.get(username.toLowerCase());
}

export async function upsertGames(games: StoredGame[]): Promise<{ inserted: number; skipped: number }> {
  if (games.length === 0) return { inserted: 0, skipped: 0 };
  const db = getDb();
  const ids = games.map((g) => g.id);
  const existing = await db.games.bulkGet(ids);
  const toInsert: StoredGame[] = [];
  let skipped = 0;

  for (let i = 0; i < games.length; i++) {
    if (existing[i]) {
      skipped++;
    } else {
      toInsert.push(games[i]);
    }
  }

  if (toInsert.length > 0) {
    await db.games.bulkPut(toInsert);
  }
  return { inserted: toInsert.length, skipped };
}

export async function getGamesForUser(username: string): Promise<StoredGame[]> {
  const db = getDb();
  const lower = username.trim().toLowerCase();
  const list = await db.games.where('ownerUsername').equals(lower).toArray();
  list.sort((a, b) => b.endTime - a.endTime);
  return list;
}

export async function getGameById(id: string): Promise<StoredGame | undefined> {
  const db = getDb();
  return db.games.get(id);
}

export async function deleteGameById(id: string): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.games, db.analyses, async () => {
    await db.games.delete(id);
    await db.analyses.delete(id);
  });
}

export async function saveAnalysis(analysis: StoredAnalysis): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.analyses, db.games, async () => {
    await db.analyses.put(analysis);
    const game = await db.games.get(analysis.gameId);
    if (game) {
      await db.games.put({
        ...game,
        analyzed: true,
        analysisDepth: analysis.depth,
        analysisTier: analysis.engineTier,
        accuracyEstimateUser: analysis.userSummary.accuracyEstimate,
        acplUser: analysis.userSummary.acpl,
        inaccuracyCount: analysis.userSummary.inaccuracy,
        mistakeCount: analysis.userSummary.mistake,
        blunderCount: analysis.userSummary.blunder,
      });
    }
  });
}

export async function getAnalysisByGameId(gameId: string): Promise<StoredAnalysis | undefined> {
  const db = getDb();
  return db.analyses.get(gameId);
}

export async function getAllAnalyses(): Promise<StoredAnalysis[]> {
  const db = getDb();
  const list = await db.analyses.toArray();
  list.sort((a, b) => b.analyzedAt - a.analyzedAt);
  return list;
}

export async function getArchiveCache(username: string, year: number, month: number): Promise<ArchiveCacheEntry | undefined> {
  const db = getDb();
  const key = `${username.toLowerCase()}:${year}/${String(month).padStart(2, '0')}`;
  return db.archiveCache.get(key);
}

export async function saveArchiveCache(entry: ArchiveCacheEntry): Promise<void> {
  const db = getDb();
  await db.archiveCache.put(entry);
}

export async function saveTrainerCards(cards: TrainerCard[]): Promise<void> {
  if (cards.length === 0) return;
  const db = getDb();
  await db.trainerCards.bulkPut(cards);
}

export async function getTrainerCardsForUser(username: string): Promise<TrainerCard[]> {
  const db = getDb();
  const lower = username.trim().toLowerCase();
  return db.trainerCards.where('ownerUsername').equals(lower).toArray();
}

export async function updateTrainerCard(card: TrainerCard): Promise<void> {
  const db = getDb();
  await db.trainerCards.put(card);
}

export async function clearUserData(username?: string): Promise<void> {
  const db = getDb();
  if (!username) {
    await db.transaction('rw', db.games, db.analyses, db.profiles, db.archiveCache, db.trainerCards, async () => {
      await db.games.clear();
      await db.analyses.clear();
      await db.profiles.clear();
      await db.archiveCache.clear();
      await db.trainerCards.clear();
    });
    return;
  }
  const lower = username.trim().toLowerCase();
  await db.transaction('rw', db.games, db.analyses, db.profiles, db.archiveCache, db.trainerCards, async () => {
    const games = await db.games.where('ownerUsername').equals(lower).toArray();
    const gameIds = games.map((g) => g.id);
    await db.analyses.bulkDelete(gameIds);
    await db.games.where('ownerUsername').equals(lower).delete();
    await db.profiles.delete(lower);
    await db.archiveCache.where('username').equals(lower).delete();
    await db.trainerCards.where('ownerUsername').equals(lower).delete();
  });
}

export async function exportAllDataAsJson(username: string): Promise<string> {
  const db = getDb();
  const lower = username.trim().toLowerCase();
  const profile = await db.profiles.get(lower);
  const games = await getGamesForUser(lower);
  const gameIds = new Set(games.map((g) => g.id));
  const analyses = (await db.analyses.toArray()).filter((a) => gameIds.has(a.gameId));
  const trainerCards = await getTrainerCardsForUser(lower);

  return JSON.stringify(
    {
      app: 'SIGMAANALYSE',
      exportedAt: new Date().toISOString(),
      note: 'Lokaler Browser-Export (kein serverseitiges Konto).',
      profile,
      games,
      analyses,
      trainerCards,
    },
    null,
    2
  );
}
