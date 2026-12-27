import React, { useState } from 'react';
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

const PROFILE_LABELS: Record<string, string> = {
  quiet: 'Energiesparend',
  balanced: 'Ausgewogen',
  fast: 'Schnell',
  max: 'Maximal',
  custom: 'Manuell',
};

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

  const [loadingMore, setLoadingMore] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  if (!hydrated) return null;
  if (!settings.username) return <DesktopOnboarding />;

  const st = queueStatus;
  const pct =
    st && st.totalPlies > 0 ? Math.min(100, Math.round((st.currentPly / st.totalPlies) * 100)) : 0;

  const phaseText =
    st?.activePhase === 1
      ? 'Priorität 1: Allerneueste Partie (Detailanalyse)'
      : st?.activePhase === 2
      ? 'Priorität 2: Übrige 9 der Top 10 (Detailanalyse)'
      : 'Bereit — Top 10 aktuell';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Analysewarteschlange</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Fokus auf die <strong>10 neuesten Partien</strong> (P1 Neueste → P2 Restliche 9). Ältere Partien bleiben für Statistiken erhalten & können manuell detailliert analysiert werden.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={async () => {
              const added = await window.sigmaApi?.enqueuePendingBackfill();
              await refreshQueueEntries(40, 0);
              pushToast(`${added ?? 0} Top-10-Job(s) eingereiht (Duplikate übersprungen).`, 'info');
            }}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Top 10 prüfen
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Importiert (Standard)</div>
          <div className="mt-1 text-2xl font-bold">{st?.importedCount ?? 0}</div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Detailanalysen gesamt</div>
          <div className="mt-1 text-2xl font-bold text-sky-600">{st?.detailedDoneCount ?? 0}</div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Kompakt-Auswertungen</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">{st?.compactDoneCount ?? 0}</div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Noch offen</div>
          <div className="mt-1 text-2xl font-bold text-amber-600">{st?.pendingCount ?? 0}</div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            {st ? `${st.pendingQuickCount + st.pendingDeepCount} detail · ${st.pendingCompactCount} kompakt` : ''}
          </div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Stockfish-CPU (Gesamt-PC)</div>
          <div className="mt-1 text-2xl font-bold">
            {st ? `${st.engineCpuPercent.toFixed(1)} %` : '0.0 %'}
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            Limit: {st?.cpuLimitPercent ?? 10}% · System: {st?.systemCpuPercent ?? '—'}%
          </div>
        </div>
      </div>

      {/* Controls & Running Job */}
      <section className="glass-panel rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              <Cpu className="h-4 w-4 text-sky-600" />
              <span>{stockfishStatus?.version ?? 'Stockfish wird geprüft…'}</span>
              {st && (
                <span className="rounded-full bg-sky-500/12 px-2.5 py-0.5 text-[11px] text-sky-700 dark:text-sky-300">
                  Profil: {PROFILE_LABELS[st.resourceProfile] ?? st.resourceProfile} ({st.activeThreads} Thread{st.activeThreads > 1 ? 's' : ''}, ≤ {st.cpuLimitPercent}% CPU)
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              {phaseText}
              {st ? ` · ${st.activeHashMb} MB Hash` : ''}
              {st?.throttlePauseMs ? ` · Duty-Cycle-Pause: ${st.throttlePauseMs} ms` : ''}
              {systemResources ? ` · ${systemResources.cpuCores} Kerne erkannt` : ''}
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
              onClick={() => {
                void window.sigmaApi?.cancelCurrentAnalysis();
                setStatusNotice('Aktuelle Analyse wurde abgebrochen.');
              }}
              disabled={!st?.currentGameId}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-rose-500/12 px-3.5 py-2 font-semibold text-rose-700 disabled:opacity-40 dark:text-rose-300"
            >
              <Square className="h-3 w-3" /> Aktuelle abbrechen
            </button>
            <button
              type="button"
              onClick={async () => {
                await window.sigmaApi?.cancelAllAnalyses();
                await refreshQueueEntries(40, 0);
                setStatusNotice('Alle Analysen wurden abgebrochen.');
                pushToast('Alle Analysen abgebrochen. Gespeicherte Ergebnisse bleiben erhalten.', 'info');
              }}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-rose-500/18 px-3.5 py-2 font-semibold text-rose-800 dark:text-rose-200"
            >
              Alle Analysen abbrechen
            </button>
            <button
              type="button"
              onClick={async () => {
                if (
                  window.confirm(
                    'Alle laufenden und ausstehenden Hintergrundaufgaben (Import, Sync & Stockfish) wirklich beenden? Bereits gespeicherte Partien und Analysen bleiben erhalten.'
                  )
                ) {
                  await window.sigmaApi?.cancelAllBackgroundTasks();
                  await refreshQueueEntries(40, 0);
                  setStatusNotice('Alle Hintergrundaufgaben wurden beendet.');
                  pushToast('Alle Hintergrundaufgaben wurden beendet.', 'warning');
                }
              }}
              className="rounded-2xl border border-rose-500/40 bg-rose-600 px-3.5 py-2 font-semibold text-white hover:bg-rose-700"
            >
              Alle Hintergrundaufgaben abbrechen
            </button>
            <button
              type="button"
              onClick={async () => {
                if (window.confirm('Warteschlangen-Einträge zurücksetzen? Bereits fertige Analysen bleiben erhalten.')) {
                  await window.sigmaApi?.resetQueue();
                  await refreshQueueEntries(40, 0);
                  setStatusNotice('Warteschlange zurückgesetzt.');
                }
              }}
              className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 font-semibold text-[var(--text-secondary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Zurücksetzen
            </button>
          </div>
        </div>

        {(statusNotice || st?.autoRestartBlocked) && (
          <div className="rounded-2xl bg-slate-900/5 px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] dark:bg-white/6">
            {statusNotice || st?.syncStatusMessage || 'Automatischer Neustart pausiert — zum Fortfahren auf „Analyse starten“ klicken.'}
          </div>
        )}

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
                {st.activeProfile === 'deep' ? '[Vertiefend]' : '[Schnell]'} vs. {st.currentOpponent} ({st.currentPly}/{st.totalPlies} Halbzüge · Tiefe {st.currentDepth}/{st.targetDepth})
              </Link>
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                {st.currentNps > 0 ? `${Math.round(st.currentNps / 1000)} kN/s · ` : ''}{pct}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-300/60 dark:bg-slate-700">
              <div className="h-full rounded-full bg-[var(--accent)] transition-all duration-300" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex flex-wrap gap-4 text-[11px] text-[var(--text-secondary)]">
              <span>Ausgewertete Stellungen: {st.positionsEvaluated}</span>
              <span>1-Kern-Last (Stockfish): {st.engineSingleCorePercent} %</span>
              <span>
                RAM frei: {Math.round((st.freeRamMb / 1024) * 10) / 10} / {Math.round((st.totalRamMb / 1024) * 10) / 10} GB
              </span>
              <span>
                Letzter Sync: {st.lastChessComSyncAt ? new Date(st.lastChessComSyncAt).toLocaleString('de-DE') : '—'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Paginated Queue List (loads 40 at a time instead of 400!) */}
      <section className="glass-panel overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5 text-sm font-semibold">
          <span>Angezeigte Einträge ({queueEntries.length})</span>
          <span className="text-[11px] font-normal text-[var(--text-secondary)]">
            Sortiert: Phase 1 → Phase 2 → Phase 3
          </span>
        </div>
        {queueEntries.length === 0 ? (
          <p className="p-8 text-center text-xs text-[var(--text-secondary)]">
            Keine Einträge in der Warteschlange.
          </p>
        ) : (
          <div className="max-h-[460px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {queueEntries.map((item) => (
              <div key={`${item.gameId}:${item.profile}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        item.profile === 'compact'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : item.profile === 'deep'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      {item.profile === 'compact' ? 'Kompakt' : item.profile === 'deep' ? 'Tief' : 'Detail'} · P{item.phase}
                    </span>
                    <Link to={`/games/${encodeURIComponent(item.gameId)}`} className="font-semibold hover:text-[var(--accent)]">
                      vs. {item.opponentName ?? item.gameId}
                    </Link>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    {item.dateIso?.slice(0, 10)} · {item.timeClass} · Tiefe {item.targetDepth}
                    {item.rules && item.rules !== 'chess' ? ` · ${item.rules}` : ''}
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
                      onClick={() =>
                        void prioritizeGame(
                          item.gameId,
                          item.status === 'done' || item.status === 'error' || item.status === 'cancelled',
                          undefined,
                          item.profile
                        )
                      }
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

        {queueEntries.length >= 40 && (st?.pendingCount ?? 0) + (st?.quickDoneCount ?? 0) > queueEntries.length && (
          <div className="border-t border-[var(--border-subtle)] p-3 text-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={async () => {
                setLoadingMore(true);
                await refreshQueueEntries(40, queueEntries.length);
                setLoadingMore(false);
              }}
              className="glass-pill rounded-xl px-4 py-1.5 text-xs font-semibold"
            >
              {loadingMore ? 'Lade…' : 'Weitere 40 Einträge laden'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
