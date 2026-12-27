'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ArrowDownRight, ArrowUpRight, BookOpen } from 'lucide-react';
import { useApp } from '@/components/providers/AppProvider';
import { OnboardingCard } from '@/components/onboarding/OnboardingCard';
import { computeOpeningStats } from '@/lib/stats/analytics';
import type { PlayerColor } from '@/types/chess';

const MIN_SAMPLE_FOR_RANKING = 5;

export default function OpeningsPage() {
  const { hydrated, settings, games, analysesByGameId } = useApp();
  const [colorFilter, setColorFilter] = useState<'both' | PlayerColor>('both');

  const rows = useMemo(
    () => computeOpeningStats(games, analysesByGameId, colorFilter, MIN_SAMPLE_FOR_RANKING),
    [games, analysesByGameId, colorFilter]
  );

  const ranked = useMemo(() => rows.filter((r) => !r.smallSample), [rows]);
  const bestOpenings = useMemo(
    () => [...ranked].sort((a, b) => b.scoreRate - a.scoreRate).slice(0, 3),
    [ranked]
  );
  const toughOpenings = useMemo(
    () => [...ranked].sort((a, b) => a.scoreRate - b.scoreRate).slice(0, 3),
    [ranked]
  );

  const topChartData = useMemo(
    () =>
      rows.slice(0, 8).map((r) => ({
        name: r.openingName.length > 22 ? `${r.openingName.slice(0, 20)}…` : r.openingName,
        Siege: r.wins,
        Remis: r.draws,
        Niederlagen: r.losses,
      })),
    [rows]
  );

  if (!hydrated) return null;
  if (!settings.username) return <OnboardingCard />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Eröffnungen</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Auswertung ausschließlich deiner eigenen importierten Standardpartien
          </p>
        </div>

        <div className="flex gap-1 rounded-full bg-slate-900/5 p-1 dark:bg-white/8 text-xs">
          {[
            { val: 'both' as const, label: 'Alle Farben' },
            { val: 'white' as const, label: 'Mit Weiß' },
            { val: 'black' as const, label: 'Mit Schwarz' },
          ].map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => setColorFilter(opt.val)}
              className={`rounded-full px-3.5 py-1.5 font-semibold transition ${
                colorFilter === opt.val
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Best & Tough Openings (respects sample size!) */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="glass-panel rounded-3xl p-5">
          <div className="mb-3 flex items-center gap-2">
            <ArrowUpRight className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold">Stärkste Eröffnungen (≥ {MIN_SAMPLE_FOR_RANKING} Partien)</h2>
          </div>
          {bestOpenings.length === 0 ? (
            <p className="py-4 text-xs text-[var(--text-secondary)]">
              Noch keine Eröffnung mit mindestens {MIN_SAMPLE_FOR_RANKING} Partien vorhanden.
              Kleine Stichproben werden bewusst nicht als „beste Eröffnung“ eingestuft.
            </p>
          ) : (
            <div className="space-y-2.5">
              {bestOpenings.map((o) => (
                <div key={o.key} className="flex items-center justify-between rounded-2xl bg-emerald-500/8 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0 pr-3">
                    <div className="truncate font-semibold">{o.openingName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {o.eco !== '—' ? `${o.eco} · ` : ''}{o.games} Partien ({o.wins}S/{o.draws}R/{o.losses}N)
                    </div>
                  </div>
                  <div className="shrink-0 font-bold text-emerald-700 dark:text-emerald-300">
                    {o.scoreRate.toFixed(1)} % Punkte
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-3xl p-5">
          <div className="mb-3 flex items-center gap-2">
            <ArrowDownRight className="h-4 w-4 text-rose-600" />
            <h2 className="text-sm font-semibold">Schwierige Eröffnungen (≥ {MIN_SAMPLE_FOR_RANKING} Partien)</h2>
          </div>
          {toughOpenings.length === 0 ? (
            <p className="py-4 text-xs text-[var(--text-secondary)]">
              Importiere weitere Partien, um verlässliche Muster zu erkennen.
            </p>
          ) : (
            <div className="space-y-2.5">
              {toughOpenings.map((o) => (
                <div key={o.key} className="flex items-center justify-between rounded-2xl bg-rose-500/8 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0 pr-3">
                    <div className="truncate font-semibold">{o.openingName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {o.eco !== '—' ? `${o.eco} · ` : ''}{o.games} Partien
                      {o.commonMistakeCount > 0 ? ` · ${o.commonMistakeCount} Eröffnungsfehler` : ''}
                    </div>
                  </div>
                  <div className="shrink-0 font-bold text-rose-700 dark:text-rose-300">
                    {o.scoreRate.toFixed(1)} % Punkte
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Distribution Chart */}
      {topChartData.length > 0 && (
        <div className="glass-panel rounded-3xl p-5">
          <h2 className="mb-3 text-sm font-semibold">Häufigste Eröffnungen</h2>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topChartData} layout="vertical" margin={{ top: 0, right: 20, left: 20, bottom: 0 }}>
                <XAxis type="number" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={150}
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip />
                <Bar dataKey="Siege" stackId="a" fill="#10b981" />
                <Bar dataKey="Remis" stackId="a" fill="#94a3b8" />
                <Bar dataKey="Niederlagen" stackId="a" fill="#f43f5e" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Full Table */}
      <div className="glass-panel overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <BookOpen className="h-4 w-4 text-sky-600" />
            <span>Alle gespielten Eröffnungen ({rows.length})</span>
          </div>
          <Link href="/training" className="text-xs font-semibold text-[var(--accent)] hover:underline">
            Im Opening Trainer üben →
          </Link>
        </div>

        {rows.length === 0 ? (
          <p className="p-8 text-center text-xs text-[var(--text-secondary)]">
            Noch keine Eröffnungsdaten vorhanden.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/3 text-[11px] font-semibold uppercase text-[var(--text-secondary)] dark:bg-white/4">
                <tr>
                  <th className="px-4 py-3">ECO</th>
                  <th className="px-4 py-3">Eröffnung</th>
                  <th className="px-4 py-3">Partien</th>
                  <th className="px-4 py-3">Bilanz</th>
                  <th className="px-4 py-3">Punktequote</th>
                  <th className="px-4 py-3">Ø ACPL</th>
                  <th className="px-4 py-3">Trend</th>
                  <th className="px-4 py-3">Beispiel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {rows.map((r) => (
                  <tr key={r.key} className="hover:bg-slate-900/3 dark:hover:bg-white/4">
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-secondary)]">
                      {r.eco}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{r.openingName}</span>
                        {r.smallSample && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                            title={`Nur ${r.games} Partie(n) — kleine Stichprobe`}
                          >
                            <AlertCircle className="h-2.5 w-2.5" />
                            Kleine Stichprobe
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{r.games}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      {r.wins}S · {r.draws}R · {r.losses}N
                    </td>
                    <td className="px-4 py-3 font-semibold">{r.scoreRate.toFixed(1)} %</td>
                    <td className="px-4 py-3 font-mono text-[var(--text-secondary)]">
                      {r.avgAcpl !== null ? `${r.avgAcpl} cp` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {r.trendDelta === null ? (
                        <span className="text-[var(--text-secondary)]">—</span>
                      ) : r.trendDelta >= 0 ? (
                        <span className="font-semibold text-emerald-600">
                          +{r.trendDelta.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="font-semibold text-rose-600">
                          {r.trendDelta.toFixed(1)}%
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {r.sampleGameIds[0] && (
                        <Link
                          href={`/games/${encodeURIComponent(r.sampleGameIds[0])}`}
                          className="font-semibold text-[var(--accent)] hover:underline"
                        >
                          Partie
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
