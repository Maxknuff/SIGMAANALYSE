import React from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Cpu,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Zap,
} from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';
import { DesktopOnboarding } from '@/components/onboarding/DesktopOnboarding';

export const QueuePage: React.FC = () => {
  const {
    hydrated,
    settings,
    queueStatus,
    queueEntries,
    stockfishStatus,
    systemResources,
    refreshQueueEntries,
    prioritizeGame,
    ensureStockfish,
    pushToast,
  } = useDesktop();

  if (!hydrated) return null;
  if (!settings.username) return <DesktopOnboarding />;

  const st = queueStatus;
  const pct =
    st && st.totalPlies > 0 ? Math.min(100, Math.round((st.currentPly / st.totalPlies) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Analysewarteschlange</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Persistente Hintergrundanalyse in SQLite — läuft auch minimiert im System-Tray weiter und setzt nach Windows-Neustarts fort.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={async () => {
              const added = await window.sigmaApi?.enqueuePendingBackfill(settings.backfillLimit);
              await refreshQueueEntries();
              pushToast(`${added ?? 0} offene Partien eingereiht (Limit: ${settings.backfillLimit}).`, 'info');
            }}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Letzte {settings.backfillLimit} einreihen
          </button>
          <button
            type="button"
            onClick={async () => {
              const added = await window.sigmaApi?.enqueueAllUnanalyzed();
              await refreshQueueEntries();
              pushToast(`${added ?? 0} unanalysierte Partien eingereiht.`, 'info');
            }}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 font-semibold"
          >
            Alle offenen einreihen
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Importierte Partien</div>
          <div className="mt-1 text-2xl font-bold">{st?.importedCount ?? 0}</div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Analysiert</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">{st?.analyzedCount ?? 0}</div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Noch offen (Warteschlange)</div>
          <div className="mt-1 text-2xl font-bold text-sky-600">{st?.pendingCount ?? 0}</div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Systemressourcen (live)</div>
          <div className="mt-1 text-lg font-bold">
            {st?.cpuPercent !== null && st?.cpuPercent !== undefined ? `${st.cpuPercent} % CPU` : '—'}
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            {st ? `${Math.round(st.freeRamMb / 1024 * 10) / 10} / ${Math.round(st.totalRamMb / 1024 * 10) / 10} GB RAM frei` : ''}
          </div>
        </div>
      </div>

      {/* Controls & Current Running Job */}
      <section className="glass-panel rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Cpu className="h-4 w-4 text-sky-600" />
              <span>
                {stockfishStatus?.version ?? 'Stockfish wird geprüft…'}
                {st ? ` · ${st.activeThreads} Threads · ${st.activeHashMb} MB Hash · Tiefe ${st.targetDepth}` : ''}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              {systemResources ? `${systemResources.cpuCores} CPU-Threads erkannt · ${st?.syncStatusMessage ?? ''}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {!st?.running ? (
              <button
                type="button"
                onClick={() => void window.sigmaApi?.resumeQueue()}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2 font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                <Play className="h-3.5 w-3.5" />
                {st?.paused ? 'Fortsetzen' : 'Analyse starten'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void window.sigmaApi?.pauseQueue()}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-500/15 px-4 py-2 font-semibold text-amber-700 dark:text-amber-300"
              >
                <Pause className="h-3.5 w-3.5" /> Pausieren
              </button>
            )}
            <button
              type="button"
              onClick={() => void window.sigmaApi?.cancelCurrentAnalysis()}
              disabled={!st?.currentGameId}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-rose-500/12 px-3.5 py-2 font-semibold text-rose-700 disabled:opacity-40 dark:text-rose-300"
            >
              <Square className="h-3 w-3" /> Aktuelle abbrechen
            </button>
            <button
              type="button"
              onClick={async () => {
                if (window.confirm('Warteschlangen-Einträge zurücksetzen? Bereits fertige Analysen bleiben erhalten.')) {
                  await window.sigmaApi?.resetQueue();
                  await refreshQueueEntries();
                }
              }}
              className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 font-semibold text-[var(--text-secondary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Zurücksetzen
            </button>
          </div>
        </div>

        {!stockfishStatus?.installed && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>{stockfishStatus?.installMessage || 'Native Stockfish-Engine ist noch nicht installiert.'}</span>
            <button
              type="button"
              onClick={() => void ensureStockfish(false)}
              className="rounded-xl bg-[var(--accent)] px-3 py-1.5 font-semibold text-white"
            >
              Jetzt einrichten
            </button>
          </div>
        )}

        {st?.currentGameId && (
          <div className="rounded-2xl bg-slate-900/4 p-4 space-y-2 dark:bg-white/6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <Link to={`/games/${encodeURIComponent(st.currentGameId)}`} className="font-semibold hover:text-[var(--accent)]">
                Aktuell: vs. {st.currentOpponent} ({st.currentPly}/{st.totalPlies} Halbzüge · Tiefe {st.currentDepth}/{st.targetDepth})
              </Link>
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                {st.currentNps > 0 ? `${Math.round(st.currentNps / 1000)} kN/s · ` : ''}{pct}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-300/60 dark:bg-slate-700">
              <div className="h-full rounded-full bg-[var(--accent)] transition-all duration-200" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex flex-wrap gap-4 text-[11px] text-[var(--text-secondary)]">
              <span>Ausgewertete Stellungen (Sitzung): {st.positionsEvaluated}</span>
              <span>
                Letzter Chess.com-Sync:{' '}
                {st.lastChessComSyncAt ? new Date(st.lastChessComSyncAt).toLocaleString('de-DE') : 'Noch keiner'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Queue List */}
      <section className="glass-panel overflow-hidden rounded-3xl">
        <div className="border-b border-[var(--border-subtle)] px-5 py-3.5 text-sm font-semibold">
          Einträge ({queueEntries.length})
        </div>
        {queueEntries.length === 0 ? (
          <p className="p-8 text-center text-xs text-[var(--text-secondary)]">
            Warteschlange ist leer. Klicke oben auf „Letzte {settings.backfillLimit} einreihen“, um automatisch zu starten.
          </p>
        ) : (
          <div className="max-h-[460px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {queueEntries.map((item) => (
              <div key={item.gameId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
                <div className="min-w-0">
                  <Link to={`/games/${encodeURIComponent(item.gameId)}`} className="font-semibold hover:text-[var(--accent)]">
                    vs. {item.opponentName ?? item.gameId}
                  </Link>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {item.dateIso?.slice(0, 10)} · {item.timeClass} · Tiefe {item.targetDepth}
                    {item.engineVersion ? ` · ${item.engineVersion}` : ''}
                    {item.error ? ` · Fehler: ${item.error}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {item.status === 'done' ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Fertig
                    </span>
                  ) : item.status === 'running' ? (
                    <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-semibold text-sky-700 dark:text-sky-300">
                      Läuft ({item.currentPly}/{item.totalPlies})
                    </span>
                  ) : item.status === 'pending' ? (
                    <span className="rounded-full bg-slate-500/12 px-2.5 py-0.5 font-medium text-[var(--text-secondary)]">
                      Ausstehend
                    </span>
                  ) : item.status === 'error' ? (
                    <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 font-semibold text-rose-700 dark:text-rose-300">
                      Fehler
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                      {item.status}
                    </span>
                  )}

                  {item.status !== 'running' && (
                    <button
                      type="button"
                      onClick={() => void prioritizeGame(item.gameId, item.status === 'done' || item.status === 'error' || item.status === 'cancelled')}
                      className="glass-pill inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-semibold"
                    >
                      <Zap className="h-3 w-3" />
                      {item.status === 'done' ? 'Neu' : 'Vorziehen'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
