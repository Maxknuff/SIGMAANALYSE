'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnalysisQueueItem,
  AppSettings,
  EngineDownloadProgress,
  EngineTier,
  ImportProgress,
  StoredAnalysis,
  StoredGame,
  StoredProfileRecord,
} from '@/types/chess';
import { DEFAULT_SETTINGS, loadSettings, resetSettings, saveSettings } from '@/lib/storage/settings';
import {
  clearUserData,
  deleteGameById,
  getAllAnalyses,
  getGamesForUser,
  getProfileRecord,
  saveAnalysis,
} from '@/lib/storage/db';
import { importChessComGames, syncProfileAndStats } from '@/lib/chesscom/client';
import { analyzeGameWithStockfish } from '@/lib/engine/gameAnalyzer';

interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

interface AppContextValue {
  hydrated: boolean;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetAppSettings: () => void;
  profileRecord: StoredProfileRecord | null;
  games: StoredGame[];
  analyses: StoredAnalysis[];
  analysesByGameId: Map<string, StoredAnalysis>;
  importProgress: ImportProgress;
  analysisQueue: AnalysisQueueItem[];
  analysisPaused: boolean;
  engineProgress: EngineDownloadProgress | null;
  refreshLocalData: (usernameOverride?: string) => Promise<void>;
  connectAndImportProfile: (username: string, months?: number) => Promise<void>;
  refreshProfileOnly: () => Promise<void>;
  startImport: (mode: 'latest' | 'range' | 'all' | 'update', opts?: { maxLatestMonths?: number; fromMonth?: string; toMonth?: string }) => Promise<void>;
  cancelImport: () => void;
  removeGame: (gameId: string) => Promise<void>;
  clearAllLocalData: (onlyCurrentUser?: boolean) => Promise<void>;
  enqueueAnalysis: (gameIds: string[], opts?: { tier?: EngineTier; depth?: number; multiPv?: number }) => void;
  togglePauseAnalysis: () => void;
  cancelAnalysisQueue: () => void;
  saveCompletedAnalysis: (analysis: StoredAnalysis) => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const IDLE_IMPORT: ImportProgress = {
  running: false,
  phase: 'idle',
  archivesTotal: 0,
  archivesDone: 0,
  currentArchive: '',
  gamesFound: 0,
  gamesImported: 0,
  gamesSkipped: 0,
  gamesRemaining: 0,
  message: '',
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hydrated, setHydrated] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [profileRecord, setProfileRecord] = useState<StoredProfileRecord | null>(null);
  const [games, setGames] = useState<StoredGame[]>([]);
  const [analyses, setAnalyses] = useState<StoredAnalysis[]>([]);
  const [importProgress, setImportProgress] = useState<ImportProgress>(IDLE_IMPORT);
  const [analysisQueue, setAnalysisQueue] = useState<AnalysisQueueItem[]>([]);
  const [analysisPaused, setAnalysisPaused] = useState(false);
  const [engineProgress, setEngineProgress] = useState<EngineDownloadProgress | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const importAbortRef = useRef<AbortController | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const analysisPausedRef = useRef(false);
  const workerLoopRunningRef = useRef(false);
  const pendingJobsRef = useRef<
    Array<{ gameId: string; tier: EngineTier; depth: number; multiPv: number }>
  >([]);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyThemeClass = useCallback((theme: AppSettings['theme']) => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
    root.classList.toggle('dark', isDark);
  }, []);

  const refreshLocalData = useCallback(async (usernameOverride?: string) => {
    const user = (usernameOverride ?? settings.username).trim().toLowerCase();
    if (!user) {
      setProfileRecord(null);
      setGames([]);
      setAnalyses([]);
      return;
    }
    try {
      const [prof, userGames, allAn] = await Promise.all([
        getProfileRecord(user),
        getGamesForUser(user),
        getAllAnalyses(),
      ]);
      const gameIds = new Set(userGames.map((g) => g.id));
      setProfileRecord(prof ?? null);
      setGames(userGames);
      setAnalyses(allAn.filter((a) => gameIds.has(a.gameId)));
    } catch (err) {
      console.error('Fehler beim Laden lokaler Daten:', err);
      pushToast('Lokale Browserdaten konnten nicht vollständig gelesen werden.', 'warning');
    }
  }, [settings.username, pushToast]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const loaded = loadSettings();
      setSettings(loaded);
      applyThemeClass(loaded.theme);
      setHydrated(true);
      if (loaded.username) {
        void refreshLocalData(loaded.username);
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (hydrated) {
      applyThemeClass(settings.theme);
    }
  }, [hydrated, settings.theme, applyThemeClass]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const resetAppSettings = useCallback(() => {
    const next = resetSettings();
    setSettings(next);
    applyThemeClass(next.theme);
    setProfileRecord(null);
    setGames([]);
    setAnalyses([]);
    pushToast('Einstellungen zurückgesetzt.', 'info');
  }, [applyThemeClass, pushToast]);

  const refreshProfileOnly = useCallback(async () => {
    if (!settings.username) return;
    try {
      const record = await syncProfileAndStats(settings.username);
      setProfileRecord(record);
      pushToast('Chess.com-Profil und Ratings aktualisiert.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Profil konnte nicht aktualisiert werden.', 'error');
    }
  }, [settings.username, pushToast]);

  const startImport = useCallback(
    async (
      mode: 'latest' | 'range' | 'all' | 'update',
      opts?: { maxLatestMonths?: number; fromMonth?: string; toMonth?: string }
    ) => {
      if (!settings.username) {
        pushToast('Bitte zuerst einen Chess.com-Benutzernamen verbinden.', 'warning');
        return;
      }
      if (importAbortRef.current) {
        importAbortRef.current.abort();
      }
      const ctrl = new AbortController();
      importAbortRef.current = ctrl;

      try {
        const res = await importChessComGames({
          username: settings.username,
          mode,
          maxLatestMonths: opts?.maxLatestMonths,
          fromMonth: opts?.fromMonth,
          toMonth: opts?.toMonth,
          signal: ctrl.signal,
          onProgress: setImportProgress,
        });
        await refreshLocalData(settings.username);
        if (!res.cancelled) {
          pushToast(
            `Import abgeschlossen: ${res.imported} neue Partien (${res.skipped} bereits vorhanden).`,
            'success'
          );
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Fehler beim Partien-Import.', 'error');
      } finally {
        if (importAbortRef.current === ctrl) {
          importAbortRef.current = null;
        }
      }
    },
    [settings.username, refreshLocalData, pushToast]
  );

  const connectAndImportProfile = useCallback(
    async (rawUsername: string, months = 2) => {
      const clean = rawUsername.trim().toLowerCase();
      if (!clean) {
        throw new Error('Bitte gib einen Chess.com-Benutzernamen ein.');
      }
      const record = await syncProfileAndStats(clean);
      const canonical = record.username.toLowerCase();
      updateSettings({ username: canonical });
      setProfileRecord(record);

      const ctrl = new AbortController();
      importAbortRef.current = ctrl;
      try {
        await importChessComGames({
          username: canonical,
          mode: 'latest',
          maxLatestMonths: months,
          signal: ctrl.signal,
          onProgress: setImportProgress,
        });
      } finally {
        if (importAbortRef.current === ctrl) {
          importAbortRef.current = null;
        }
      }
      await refreshLocalData(canonical);
      pushToast(`Verbunden mit ${record.profile.username}.`, 'success');
    },
    [updateSettings, refreshLocalData, pushToast]
  );

  const cancelImport = useCallback(() => {
    importAbortRef.current?.abort();
  }, []);

  const removeGame = useCallback(
    async (gameId: string) => {
      await deleteGameById(gameId);
      setGames((prev) => prev.filter((g) => g.id !== gameId));
      setAnalyses((prev) => prev.filter((a) => a.gameId !== gameId));
      pushToast('Partie gelöscht.', 'info');
    },
    [pushToast]
  );

  const clearAllLocalData = useCallback(
    async (onlyCurrentUser = true) => {
      await clearUserData(onlyCurrentUser ? settings.username : undefined);
      if (!onlyCurrentUser) {
        const next = resetSettings();
        setSettings(next);
      }
      setProfileRecord(null);
      setGames([]);
      setAnalyses([]);
      pushToast('Lokale Daten wurden gelöscht.', 'info');
    },
    [settings.username, pushToast]
  );

  const saveCompletedAnalysis = useCallback(
    async (analysis: StoredAnalysis) => {
      await saveAnalysis(analysis);
      setAnalyses((prev) => [analysis, ...prev.filter((a) => a.gameId !== analysis.gameId)]);
      setGames((prev) =>
        prev.map((g) =>
          g.id === analysis.gameId
            ? {
                ...g,
                analyzed: true,
                analysisDepth: analysis.depth,
                analysisTier: analysis.engineTier,
                accuracyEstimateUser: analysis.userSummary.accuracyEstimate,
                acplUser: analysis.userSummary.acpl,
                inaccuracyCount: analysis.userSummary.inaccuracy,
                mistakeCount: analysis.userSummary.mistake,
                blunderCount: analysis.userSummary.blunder,
              }
            : g
        )
      );
    },
    []
  );

  const processQueue = useCallback(async () => {
    if (workerLoopRunningRef.current) return;
    workerLoopRunningRef.current = true;

    try {
      while (pendingJobsRef.current.length > 0) {
        const job = pendingJobsRef.current.shift()!;
        const game = games.find((g) => g.id === job.gameId) ?? (await getGamesForUser(settings.username)).find((g) => g.id === job.gameId);
        if (!game) {
          setAnalysisQueue((prev) =>
            prev.map((item) =>
              item.gameId === job.gameId
                ? { ...item, status: 'error', error: 'Partie nicht gefunden.' }
                : item
            )
          );
          continue;
        }

        const ctrl = new AbortController();
        analysisAbortRef.current = ctrl;

        setAnalysisQueue((prev) =>
          prev.map((item) =>
            item.gameId === job.gameId ? { ...item, status: 'running' } : item
          )
        );

        try {
          const result = await analyzeGameWithStockfish({
            game,
            tier: job.tier,
            depth: job.depth,
            multiPv: job.multiPv,
            signal: ctrl.signal,
            isPaused: () => analysisPausedRef.current,
            onEngineProgress: setEngineProgress,
            onProgress: (p) => {
              setAnalysisQueue((prev) =>
                prev.map((item) =>
                  item.gameId === job.gameId
                    ? {
                        ...item,
                        status: analysisPausedRef.current ? 'paused' : 'running',
                        currentPly: p.currentPly,
                        totalPlies: p.totalPlies,
                        currentDepth: p.currentDepth,
                        targetDepth: p.targetDepth,
                      }
                    : item
                )
              );
            },
          });

          await saveCompletedAnalysis(result);
          setAnalysisQueue((prev) =>
            prev.map((item) =>
              item.gameId === job.gameId
                ? { ...item, status: 'done', currentPly: item.totalPlies, currentDepth: job.depth }
                : item
            )
          );
          pushToast(`Analyse abgeschlossen: vs. ${game.opponentName}`, 'success');
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            setAnalysisQueue((prev) =>
              prev.map((item) =>
                item.gameId === job.gameId ? { ...item, status: 'cancelled' } : item
              )
            );
            break;
          }
          const msg = err instanceof Error ? err.message : 'Analyse fehlgeschlagen.';
          setAnalysisQueue((prev) =>
            prev.map((item) =>
              item.gameId === job.gameId ? { ...item, status: 'error', error: msg } : item
            )
          );
          pushToast(msg, 'error');
        } finally {
          if (analysisAbortRef.current === ctrl) {
            analysisAbortRef.current = null;
          }
        }
      }
    } finally {
      workerLoopRunningRef.current = false;
      analysisPausedRef.current = false;
      setAnalysisPaused(false);
    }
  }, [games, settings.username, saveCompletedAnalysis, pushToast]);

  const enqueueAnalysis = useCallback(
    (gameIds: string[], opts?: { tier?: EngineTier; depth?: number; multiPv?: number }) => {
      const tier = opts?.tier ?? settings.defaultEngineTier;
      const depth =
        opts?.depth ?? (tier === 'strong' ? settings.strongDepth : settings.fastDepth);
      const multiPv = opts?.multiPv ?? settings.multiPv;

      const addedItems: AnalysisQueueItem[] = [];
      for (const id of gameIds) {
        const g = games.find((x) => x.id === id);
        if (!g || !g.isStandardVariant) continue;
        if (pendingJobsRef.current.some((j) => j.gameId === id)) continue;

        pendingJobsRef.current.push({ gameId: id, tier, depth, multiPv });
        addedItems.push({
          gameId: id,
          opponentName: g.opponentName,
          dateIso: g.dateIso,
          status: 'queued',
          currentPly: 0,
          totalPlies: g.plyCount,
          currentDepth: 0,
          targetDepth: depth,
          engineTier: tier,
        });
      }

      if (addedItems.length === 0) return;
      setAnalysisQueue((prev) => [
        ...addedItems,
        ...prev.filter((p) => !addedItems.some((a) => a.gameId === p.gameId)),
      ]);
      void processQueue();
    },
    [games, settings.defaultEngineTier, settings.fastDepth, settings.strongDepth, settings.multiPv, processQueue]
  );

  const togglePauseAnalysis = useCallback(() => {
    const next = !analysisPausedRef.current;
    analysisPausedRef.current = next;
    setAnalysisPaused(next);
  }, []);

  const cancelAnalysisQueue = useCallback(() => {
    pendingJobsRef.current = [];
    analysisPausedRef.current = false;
    setAnalysisPaused(false);
    analysisAbortRef.current?.abort();
    setAnalysisQueue((prev) =>
      prev.map((item) =>
        item.status === 'queued' || item.status === 'running' || item.status === 'paused'
          ? { ...item, status: 'cancelled' }
          : item
      )
    );
  }, []);

  const analysesByGameId = useMemo(() => {
    const m = new Map<string, StoredAnalysis>();
    for (const a of analyses) m.set(a.gameId, a);
    return m;
  }, [analyses]);

  const value: AppContextValue = {
    hydrated,
    settings,
    updateSettings,
    resetAppSettings,
    profileRecord,
    games,
    analyses,
    analysesByGameId,
    importProgress,
    analysisQueue,
    analysisPaused,
    engineProgress,
    refreshLocalData,
    connectAndImportProfile,
    refreshProfileOnly,
    startImport,
    cancelImport,
    removeGame,
    clearAllLocalData,
    enqueueAnalysis,
    togglePauseAnalysis,
    cancelAnalysisQueue,
    saveCompletedAnalysis,
    toasts,
    pushToast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp muss innerhalb von AppProvider verwendet werden.');
  return ctx;
}
