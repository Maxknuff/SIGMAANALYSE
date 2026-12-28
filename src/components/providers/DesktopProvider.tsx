import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AnalysisProfile,
  AppNotification,
  AppSettings,
  BackgroundQueueStatus,
  EngineIntensity,
  ImportProgress,
  QueueEntry,
  StockfishStatus,
  StoredAnalysis,
  StoredGame,
  StoredProfileRecord,
  SystemResources,
} from '@/types/chess';

const FALLBACK_SETTINGS: AppSettings = {
  username: '',
  backfillLimit: 0,
  autoMode: 'backfill_then_watch',
  autoCheckNewGames: true,
  autoCheckIntervalMinutes: 15,
  minimizeToTray: false,
  launchAtStartup: false,
  desktopNotifications: false,
  sidebarCollapsed: false,
  enableDeepPass: false,
  engineIntensity: 'standard',
  resourceProfile: 'balanced',
  cpuLimitPercent: 10,
  engineThreads: 1,
  engineHashMb: 128,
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

interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

interface DesktopContextValue {
  hydrated: boolean;
  isDesktop: boolean;
  settings: AppSettings;
  systemResources: SystemResources | null;
  stockfishStatus: StockfishStatus | null;
  queueStatus: BackgroundQueueStatus | null;
  queueEntries: QueueEntry[];
  profileRecord: StoredProfileRecord | null;
  games: StoredGame[];
  analyses: StoredAnalysis[];
  analysesByGameId: Map<string, StoredAnalysis>;
  notifications: AppNotification[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  disconnectProfile: () => Promise<void>;
  importProgress: ImportProgress;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  resetSettings: () => Promise<void>;
  connectProfile: (username: string, backfillLimit?: number) => Promise<void>;
  refreshProfile: () => Promise<void>;
  importGames: (opts: {
    mode: 'backfill' | 'latest' | 'range' | 'all' | 'update' | 'resume';
    limit?: number;
    fromMonth?: string;
    toMonth?: string;
  }) => Promise<void>;
  cancelImport: () => Promise<void>;
  deleteGame: (gameId: string) => Promise<void>;
  clearAllData: (onlyCurrentUser?: boolean) => Promise<void>;
  refreshAllData: () => Promise<void>;
  refreshQueueEntries: (limit?: number, offset?: number) => Promise<void>;
  prioritizeGame: (
    gameId: string,
    force?: boolean,
    intensity?: EngineIntensity,
    profile?: AnalysisProfile
  ) => Promise<void>;
  ensureStockfish: (force?: boolean) => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const DesktopContext = createContext<DesktopContextValue | null>(null);

function applyThemeClass(theme: AppSettings['theme']): void {
  if (typeof document === 'undefined') return;
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
}

export const DesktopProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isDesktop = typeof window !== 'undefined' && Boolean(window.sigmaApi);
  const [hydrated, setHydrated] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);
  const [systemResources, setSystemResources] = useState<SystemResources | null>(null);
  const [stockfishStatus, setStockfishStatus] = useState<StockfishStatus | null>(null);
  const [queueStatus, setQueueStatus] = useState<BackgroundQueueStatus | null>(null);
  const [queueEntries, setQueueEntries] = useState<QueueEntry[]>([]);
  const [profileRecord, setProfileRecord] = useState<StoredProfileRecord | null>(null);
  const [games, setGames] = useState<StoredGame[]>([]);
  const [analyses, setAnalyses] = useState<StoredAnalysis[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [importProgress, setImportProgress] = useState<ImportProgress>(IDLE_IMPORT);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const refreshNotifications = useCallback(async () => {
    if (!window.sigmaApi) return;
    const list = await window.sigmaApi.getNotifications(60);
    setNotifications(list);
  }, []);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-4), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load ONLY a small page of queue entries by default (40 instead of 400!)
  const refreshQueueEntries = useCallback(async (limit = 40, offset = 0) => {
    if (!window.sigmaApi) return;
    const entries = await window.sigmaApi.getQueueEntries({ limit, offset });
    if (offset === 0) {
      setQueueEntries(entries);
    } else {
      setQueueEntries((prev) => {
        const seen = new Set(prev.map((p) => `${p.gameId}:${p.profile}`));
        return [...prev, ...entries.filter((e) => !seen.has(`${e.gameId}:${e.profile}`))];
      });
    }
  }, []);

  const refreshAllData = useCallback(async () => {
    if (!window.sigmaApi) return;
    const [s, prof, gList, aList, qSt, qEntries, sf, notifs] = await Promise.all([
      window.sigmaApi.getSettings(),
      window.sigmaApi.getProfile(),
      window.sigmaApi.getGames(),
      window.sigmaApi.getAnalyses(),
      window.sigmaApi.getQueueStatus(),
      window.sigmaApi.getQueueEntries({ limit: 40, offset: 0 }),
      window.sigmaApi.getStockfishStatus(),
      window.sigmaApi.getNotifications(60),
    ]);
    setSettings(s);
    applyThemeClass(s.theme);
    setProfileRecord(prof);
    setGames(gList);
    setAnalyses(aList);
    setQueueStatus(qSt);
    setQueueEntries(qEntries);
    setStockfishStatus(sf);
    setNotifications(notifs);
  }, []);

  useEffect(() => {
    const api = window.sigmaApi;
    if (!api) {
      queueMicrotask(() => setHydrated(true));
      return;
    }

    void (async () => {
      try {
        const sys = await api.getSystemResources();
        setSystemResources(sys);
        await refreshAllData();
      } catch (err) {
        console.error('Init error:', err);
      } finally {
        setHydrated(true);
      }
    })();

    const offImp = api.onImportProgress(setImportProgress);
    const offQ = api.onQueueStatus(setQueueStatus);
    const offSf = api.onStockfishStatus(setStockfishStatus);
    const offNotif = api.onNotificationsChanged(() => {
      void refreshNotifications();
    });
    // Scoped reload: don't blindly re-read every table on every background analysis completion!
    const offData = api.onDataChanged((reason) => {
      if (reason === 'profile') {
        void api.getProfile().then(setProfileRecord);
        return;
      }
      if (reason === 'analysis') {
        void Promise.all([api.getAnalyses(), api.getGames()]).then(([aList, gList]) => {
          setAnalyses(aList);
          setGames(gList);
        });
        return;
      }
      void refreshAllData();
    });

    return () => {
      offImp();
      offQ();
      offSf();
      offNotif();
      offData();
    };
  }, [refreshAllData, refreshNotifications]);

  useEffect(() => {
    applyThemeClass(settings.theme);
    if (settings.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyThemeClass('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [settings.theme]);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    if (!window.sigmaApi) return;
    const saved = await window.sigmaApi.updateSettings(patch);
    setSettings(saved);
    applyThemeClass(saved.theme);
  }, []);

  const resetSettings = useCallback(async () => {
    if (!window.sigmaApi) return;
    const saved = await window.sigmaApi.resetSettings();
    setSettings(saved);
    applyThemeClass(saved.theme);
    pushToast('Einstellungen auf ressourcenschonende Standardwerte zurückgesetzt.', 'info');
  }, [pushToast]);

  const connectProfile = useCallback(
    async (username: string, backfillLimit = 0) => {
      if (!window.sigmaApi) throw new Error('Desktop-API nicht verfügbar.');
      await window.sigmaApi.connectProfile(username, backfillLimit);
      await refreshAllData();
      pushToast(
        `Verbunden mit ${username} — alle Partien werden importiert, die neuesten 10 detailliert analysiert.`,
        'success'
      );
    },
    [refreshAllData, pushToast]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    await window.sigmaApi?.markNotificationRead(id);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await window.sigmaApi?.markAllNotificationsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const deleteNotification = useCallback(async (id: string) => {
    await window.sigmaApi?.deleteNotification(id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const disconnectProfile = useCallback(async () => {
    await window.sigmaApi?.disconnectProfile();
    await refreshAllData();
    pushToast('Profil getrennt (lokale Partien bleiben gespeichert).', 'info');
  }, [refreshAllData, pushToast]);

  const unreadCount = useMemo(
    () => notifications.reduce((acc, n) => acc + (n.read ? 0 : 1), 0),
    [notifications]
  );

  const refreshProfile = useCallback(async () => {
    if (!window.sigmaApi) return;
    try {
      const res = await window.sigmaApi.refreshProfile();
      await refreshAllData();
      const sync = res?.sync;
      if (sync?.diagnosticMessage) {
        pushToast(
          sync.diagnosticMessage,
          sync.imported > 0 ? 'success' : sync.failedArchives > 0 ? 'warning' : 'info'
        );
      } else {
        pushToast('Profil, Ratings und neueste Partien geprüft.', 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Profilabruf fehlgeschlagen.', 'error');
    }
  }, [refreshAllData, pushToast]);

  const importGames = useCallback(
    async (opts: {
      mode: 'backfill' | 'latest' | 'range' | 'all' | 'update' | 'resume';
      limit?: number;
      fromMonth?: string;
      toMonth?: string;
    }) => {
      if (!window.sigmaApi) return;
      try {
        const res = await window.sigmaApi.importGames(opts);
        await refreshAllData();
        if (res.cancelled) {
          pushToast('Import pausiert — alle gespeicherten 9er-Blöcke bleiben erhalten.', 'warning');
        } else if (!res.complete && res.failedArchives > 0) {
          pushToast(
            res.diagnosticMessage ||
              `Synchronisierung unvollständig – ${res.failedArchives} Archiv(e) konnten nicht geladen werden (${res.imported} neu, ${res.skipped} vorhanden).`,
            'warning'
          );
        } else if (res.diagnosticMessage) {
          pushToast(res.diagnosticMessage, res.imported > 0 ? 'success' : 'info');
        } else {
          pushToast(
            `Import abgeschlossen: ${res.imported} neu, ${res.skipped} bereits gespeichert${res.errors > 0 ? `, ${res.errors} fehlerhaft übersprungen` : ''}.`,
            'success'
          );
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Import fehlgeschlagen.', 'error');
      }
    },
    [refreshAllData, pushToast]
  );

  const cancelImport = useCallback(async () => {
    await window.sigmaApi?.cancelImport();
  }, []);

  const deleteGame = useCallback(
    async (gameId: string) => {
      if (!window.sigmaApi) return;
      await window.sigmaApi.deleteGame(gameId);
      setGames((prev) => prev.filter((g) => g.id !== gameId));
      setAnalyses((prev) => prev.filter((a) => a.gameId !== gameId));
      pushToast('Partie gelöscht.', 'info');
    },
    [pushToast]
  );

  const clearAllData = useCallback(
    async (onlyCurrentUser = true) => {
      if (!window.sigmaApi) return;
      await window.sigmaApi.clearAllData(onlyCurrentUser);
      await refreshAllData();
      pushToast('Lokale Daten gelöscht.', 'info');
    },
    [refreshAllData, pushToast]
  );

  const prioritizeGame = useCallback(
    async (
      gameId: string,
      force = false,
      intensity?: EngineIntensity,
      profile?: AnalysisProfile
    ) => {
      if (!window.sigmaApi) return;
      await window.sigmaApi.prioritizeGame(gameId, force, intensity, profile);
      await refreshQueueEntries(40, 0);
      pushToast(
        profile === 'deep'
          ? 'Vertiefende Analyse priorisiert eingereiht.'
          : force
          ? 'Neu-Analyse priorisiert gestartet.'
          : 'Partie nach vorne in die Warteschlange gesetzt.',
        'success'
      );
    },
    [refreshQueueEntries, pushToast]
  );

  const ensureStockfish = useCallback(
    async (force = false) => {
      if (!window.sigmaApi) return;
      const st = await window.sigmaApi.ensureStockfishInstalled(force);
      setStockfishStatus(st);
      if (st.error) pushToast(st.error, 'error');
      else if (st.installed) pushToast(`${st.version ?? 'Stockfish'} ist einsatzbereit.`, 'success');
    },
    [pushToast]
  );

  const analysesByGameId = useMemo(() => {
    const m = new Map<string, StoredAnalysis>();
    for (const a of analyses) m.set(a.gameId, a);
    return m;
  }, [analyses]);

  return (
    <DesktopContext.Provider
      value={{
        hydrated,
        isDesktop,
        settings,
        systemResources,
        stockfishStatus,
        queueStatus,
        queueEntries,
        profileRecord,
        games,
        analyses,
        analysesByGameId,
        notifications,
        unreadCount,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        deleteNotification,
        disconnectProfile,
        importProgress,
        updateSettings,
        resetSettings,
        connectProfile,
        refreshProfile,
        importGames,
        cancelImport,
        deleteGame,
        clearAllData,
        refreshAllData,
        refreshQueueEntries,
        prioritizeGame,
        ensureStockfish,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </DesktopContext.Provider>
  );
};

export function useDesktop(): DesktopContextValue {
  const ctx = useContext(DesktopContext);
  if (!ctx) throw new Error('useDesktop muss innerhalb von DesktopProvider verwendet werden.');
  return ctx;
}
