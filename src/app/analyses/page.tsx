'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Cpu,
  Pause,
  Play,
  Square,
} from 'lucide-react';
import { useApp } from '@/components/providers/AppProvider';
import { OnboardingCard } from '@/components/onboarding/OnboardingCard';
import type { EngineTier } from '@/types/chess';

export default function AnalysesPage() {
  const {
    hydrated,
    settings,
    games,
    analyses,
    analysisQueue,
    analysisPaused,
    engineProgress,
    enqueueAnalysis,
    togglePauseAnalysis,
    cancelAnalysisQueue,
  } = useApp();

  const [tier, setTier] = useState<EngineTier>(settings.defaultEngineTier);
  const [depth, setDepth] = useState<number>(
    settings.defaultEngineTier === 'strong' ? settings.strongDepth : settings.fastDepth
  );

  const unanalyzedGames = useMemo(
    () => games.filter((g) => g.isStandardVariant && !g.analyzed),
    [games]
  );

  const analyzedList = useMemo(
    () =>
      analyses
        .map((a) => ({ analysis: a, game: games.find((g) => g.id === a.gameId) }))
        .filter((x) => Boolean(x.game)),
    [analyses, games]
  );

  const isRunning = analysisQueue.some((i) => i.status === 'running' || i.status === 'queued' || i.status === 'paused');

  if (!hydrated) return null;
  if (!settings.username) return <OnboardingCard />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Analysen</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {analyzedList.length} analysiert · {unanalyzedGames.length} Standardpartien offen
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={tier}
            onChange={(e) => {
              const t = e.target.value as EngineTier;
              setTier(t);
              setDepth(t === 'strong' ? settings.strongDepth : settings.fastDepth);
            }}
            className="glass-pill rounded-2xl px-3 py-2 font-medium"
          >
            <option value="fast">Schnelle Analyse (Lite)</option>
            <option value="strong">Starke Analyse (Voll-WASM)</option>
          </select>
          <select
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            className="glass-pill rounded-2xl px-3 py-2 font-medium"
          >
            {[10, 12, 14, 16].map((d) => (
              <option key={d} value={d}>
                Tiefe {d}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={unanalyzedGames.length === 0}
            onClick={() =>
              enqueueAnalysis(
                unanalyzedGames.slice(0, 5).map((g) => g.id),
                { tier, depth }
              )
            }
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)] disabled:opacity-45"
          >
            <Cpu className="h-3.5 w-3.5" />
            Letzte 5 analysieren
          </button>
        </div>
      </div>

      {/* Engine Download Banner */}
      {engineProgress && engineProgress.stage === 'downloading' && (
        <div className="glass-panel rounded-3xl p-4 border-sky-500/25">
          <div className="flex justify-between text-xs font-semibold text-sky-700 dark:text-sky-300">
            <span>
              Stockfish-WASM wird heruntergeladen ({engineProgress.tier === 'strong' ? 'Stark' : 'Schnell'})…
            </span>
            <span>{engineProgress.percent}%</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-sky-500/15">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all"
              style={{ width: `${engineProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Active Queue */}
      {analysisQueue.length > 0 && (
        <section className="glass-panel rounded-3xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Analyse-Warteschlange</h2>
            {isRunning && (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={togglePauseAnalysis}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-700 dark:text-amber-300"
                >
                  {analysisPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  {analysisPaused ? 'Fortsetzen' : 'Pause'}
                </button>
                <button
                  type="button"
                  onClick={cancelAnalysisQueue}
                  className="inline-flex items-center gap-1 rounded-xl bg-rose-500/15 px-3 py-1.5 font-semibold text-rose-700 dark:text-rose-300"
                >
                  <Square className="h-3 w-3" />
                  Abbrechen
                </button>
              </div>
            )}
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {analysisQueue.map((item) => {
              const pct =
                item.totalPlies > 0
                  ? Math.min(100, Math.round((item.currentPly / item.totalPlies) * 100))
                  : 0;
              return (
                <div key={item.gameId} className="py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/games/${encodeURIComponent(item.gameId)}`}
                      className="font-semibold hover:text-[var(--accent)]"
                    >
                      vs. {item.opponentName} ({item.dateIso.slice(0, 10)})
                    </Link>
                    <span className="font-medium text-[var(--text-secondary)]">
                      {item.status === 'done' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Fertig
                        </span>
                      ) : item.status === 'running' ? (
                        `Stellung ${item.currentPly}/${item.totalPlies} · T${item.currentDepth}`
                      ) : item.status === 'paused' ? (
                        'Pausiert'
                      ) : item.status === 'queued' ? (
                        'Wartet…'
                      ) : item.status === 'cancelled' ? (
                        'Abgebrochen'
                      ) : (
                        <span className="text-rose-600">{item.error || 'Fehler'}</span>
                      )}
                    </span>
                  </div>
                  {(item.status === 'running' || item.status === 'paused') && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-300/60 dark:bg-slate-700">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Finished Analyses */}
      <section className="glass-panel rounded-3xl p-5">
        <h2 className="mb-3 text-sm font-semibold">Bereits analysierte Partien</h2>
        {analyzedList.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--text-secondary)]">
            Noch keine abgeschlossenen Analysen vorhanden. Klicke oben auf „Letzte 5 analysieren“
            oder öffne eine einzelne Partie.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2.5 pr-4">Partie</th>
                  <th className="py-2.5 pr-4">Datum</th>
                  <th className="py-2.5 pr-4">Engine / Tiefe</th>
                  <th className="py-2.5 pr-4">Genauigkeit (Schätzung)</th>
                  <th className="py-2.5 pr-4">Ø Verlust</th>
                  <th className="py-2.5 pr-4">Fehler</th>
                  <th className="py-2.5 text-right">Öffnen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {analyzedList.map(({ analysis, game }) => (
                  <tr key={analysis.gameId}>
                    <td className="py-3 pr-4 font-semibold">vs. {game!.opponentName}</td>
                    <td className="py-3 pr-4 text-[var(--text-secondary)]">
                      {game!.dateIso.slice(0, 10)}
                    </td>
                    <td className="py-3 pr-4 text-[var(--text-secondary)]">
                      {analysis.engineName} · T{analysis.depth}
                    </td>
                    <td className="py-3 pr-4 font-bold text-sky-600">
                      {analysis.userSummary.accuracyEstimate.toFixed(1)} %
                    </td>
                    <td className="py-3 pr-4 font-mono">{analysis.userSummary.acpl} cp</td>
                    <td className="py-3 pr-4 text-[var(--text-secondary)]">
                      {analysis.userSummary.inaccuracy} ?! · {analysis.userSummary.mistake} ? ·{' '}
                      {analysis.userSummary.blunder} ??
                    </td>
                    <td className="py-3 text-right">
                      <Link
                        href={`/games/${encodeURIComponent(analysis.gameId)}`}
                        className="rounded-xl bg-slate-900/6 px-3 py-1.5 font-semibold hover:bg-slate-900/10 dark:bg-white/10"
                      >
                        Ansehen
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
