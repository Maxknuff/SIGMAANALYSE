'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowRight,
  Cpu,
  Flame,
  Info,
  RefreshCw,
  Trophy,
  Zap,
} from 'lucide-react';
import { useApp } from '@/components/providers/AppProvider';
import { OnboardingCard } from '@/components/onboarding/OnboardingCard';
import {
  buildRatingHistory,
  computeOverallStats,
  computeQualityStats,
} from '@/lib/stats/analytics';
import type { TimeClass } from '@/types/chess';

const TIME_LABELS: Record<TimeClass, string> = {
  rapid: 'Rapid',
  blitz: 'Blitz',
  bullet: 'Bullet',
  daily: 'Täglich',
  other: 'Sonstige',
};

export default function DashboardPage() {
  const {
    hydrated,
    settings,
    profileRecord,
    games,
    analyses,
    importProgress,
    startImport,
    refreshProfileOnly,
  } = useApp();

  const [ratingTimeClass, setRatingTimeClass] = useState<'blitz' | 'rapid' | 'bullet'>('blitz');

  const overall = useMemo(() => computeOverallStats(games, false), [games]);
  const quality = useMemo(() => computeQualityStats(games, analyses), [games, analyses]);
  const ratingHistory = useMemo(
    () => buildRatingHistory(games, ratingTimeClass),
    [games, ratingTimeClass]
  );

  const recentGames = useMemo(() => games.filter((g) => g.isStandardVariant).slice(0, 6), [games]);
  const recentAnalyzed = useMemo(
    () =>
      analyses
        .slice(0, 4)
        .map((a) => ({
          analysis: a,
          game: games.find((g) => g.id === a.gameId),
        }))
        .filter((x) => x.game),
    [analyses, games]
  );

  if (!hydrated) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />
          ))}
        </div>
      </div>
    );
  }

  if (!settings.username) {
    return <OnboardingCard />;
  }

  const stats = profileRecord?.stats;
  const bestRatingEntry = [
    { label: 'Rapid', value: stats?.rapid?.best ?? 0 },
    { label: 'Blitz', value: stats?.blitz?.best ?? 0 },
    { label: 'Bullet', value: stats?.bullet?.best ?? 0 },
  ].sort((a, b) => b.value - a.value)[0];

  const ratingCards = [
    {
      key: 'rapid' as const,
      label: 'Rapid',
      icon: Trophy,
      color: 'text-emerald-600 bg-emerald-500/12',
      data: stats?.rapid,
    },
    {
      key: 'blitz' as const,
      label: 'Blitz',
      icon: Zap,
      color: 'text-amber-600 bg-amber-500/12',
      data: stats?.blitz,
    },
    {
      key: 'bullet' as const,
      label: 'Bullet',
      icon: Flame,
      color: 'text-rose-600 bg-rose-500/12',
      data: stats?.bullet,
    },
    {
      key: 'best' as const,
      label: 'Bestes Rating',
      icon: Activity,
      color: 'text-sky-600 bg-sky-500/12',
      customValue: bestRatingEntry?.value || null,
      customSub: bestRatingEntry?.value ? `${bestRatingEntry.label} (Chess.com)` : 'Keine Angabe',
    },
  ];

  const timeDistData = (['bullet', 'blitz', 'rapid', 'daily'] as TimeClass[])
    .map((k) => ({
      name: TIME_LABELS[k],
      Siege: overall.byTimeClass[k].wins,
      Remis: overall.byTimeClass[k].draws,
      Niederlagen: overall.byTimeClass[k].losses,
    }))
    .filter((d) => d.Siege + d.Remis + d.Niederlagen > 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          {profileRecord?.profile.avatar ? (
            <img
              src={profileRecord.profile.avatar}
              alt={profileRecord.profile.username}
              className="h-12 w-12 rounded-2xl object-cover ring-1 ring-slate-200 dark:ring-slate-700"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-700 text-lg font-bold uppercase text-white">
              {settings.username.slice(0, 2)}
            </div>
          )}
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {profileRecord?.profile.username ?? settings.username}
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {overall.standardCount} Standardpartien lokal gespeichert
              {overall.variantCount > 0 ? ` · ${overall.variantCount} Varianten erkannt` : ''}
              {' · '}
              {quality.analyzedGames} analysiert
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshProfileOnly()}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold transition hover:opacity-85"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Profil aktualisieren
          </button>
          <button
            type="button"
            onClick={() => void startImport('update')}
            disabled={importProgress.running}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${importProgress.running ? 'animate-spin' : ''}`} />
            Neue Partien laden
          </button>
        </div>
      </div>

      {/* Official Chess.com Ratings */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Offizielle Chess.com-Ratings
          </h2>
          {stats?.fetchedAt && (
            <span className="text-[11px] text-[var(--text-secondary)]">
              Stand: {new Date(stats.fetchedAt).toLocaleDateString('de-DE')}
            </span>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ratingCards.map((card) => {
            const Icon = card.icon;
            const value = 'customValue' in card ? card.customValue : card.data?.last;
            const sub =
              'customSub' in card
                ? card.customSub
                : card.data
                ? `Best: ${card.data.best ?? '—'} · ${card.data.wins}S / ${card.data.draws}R / ${card.data.losses}N`
                : 'Noch keine Daten';
            return (
              <div key={card.key} className="glass-panel rounded-3xl p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {card.label}
                  </span>
                  <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${card.color}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-2 text-3xl font-bold tracking-tight">
                  {value ?? '—'}
                </div>
                <div className="mt-1 text-[11px] text-[var(--text-secondary)]">{sub}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Rating Trend + Overall Summary */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="glass-panel rounded-3xl p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Rating-Entwicklung (importierte Partien)</h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Ausschließlich echte Werte aus deinen importierten Partien ({ratingHistory.length} Datenpunkte)
              </p>
            </div>
            <div className="flex gap-1 rounded-full bg-slate-900/5 p-1 dark:bg-white/8">
              {(['rapid', 'blitz', 'bullet'] as const).map((tc) => (
                <button
                  key={tc}
                  type="button"
                  onClick={() => setRatingTimeClass(tc)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    ratingTimeClass === tc
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {TIME_LABELS[tc]}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 h-60 w-full">
            {ratingHistory.length >= 2 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={ratingHistory} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={28}
                  />
                  <YAxis
                    domain={['dataMin - 25', 'dataMax + 25']}
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload;
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="font-semibold">{p.date}</div>
                          <div className="mt-0.5 text-[var(--text-secondary)]">
                            Rating: <strong className="text-[var(--text-primary)]">{p.rating}</strong>
                          </div>
                          <div className="text-[var(--text-secondary)]">vs. {p.opponent}</div>
                        </div>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="rating"
                    stroke="#0071e3"
                    strokeWidth={2.2}
                    dot={ratingHistory.length <= 40 ? { r: 2.5 } : false}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] text-center text-xs text-[var(--text-secondary)] p-6">
                <p>Nicht genug importierte {TIME_LABELS[ratingTimeClass]}-Partien für einen Verlauf.</p>
                <Link href="/settings" className="mt-2 font-semibold text-[var(--accent)] hover:underline">
                  Weitere Monate importieren →
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Own Stats Overview */}
        <div className="glass-panel rounded-3xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold">Auswertung importierter Partien</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Basierend auf {overall.total} Standardpartien
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-emerald-500/10 py-3">
                <div className="text-xl font-bold text-emerald-700 dark:text-emerald-300">
                  {overall.wins}
                </div>
                <div className="text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                  Siege
                </div>
              </div>
              <div className="rounded-2xl bg-slate-500/10 py-3">
                <div className="text-xl font-bold text-[var(--text-primary)]">{overall.draws}</div>
                <div className="text-[10px] font-medium text-[var(--text-secondary)]">Remis</div>
              </div>
              <div className="rounded-2xl bg-rose-500/10 py-3">
                <div className="text-xl font-bold text-rose-700 dark:text-rose-300">
                  {overall.losses}
                </div>
                <div className="text-[10px] font-medium text-rose-700/80 dark:text-rose-300/80">
                  Niederlagen
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Siegquote gesamt</span>
                <span className="font-semibold">{overall.winRate.toFixed(1)} %</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Mit Weiß ({overall.white.total})</span>
                <span className="font-semibold">{overall.white.winRate.toFixed(1)} % Siege</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Mit Schwarz ({overall.black.total})</span>
                <span className="font-semibold">{overall.black.winRate.toFixed(1)} % Siege</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Ø Zuganzahl</span>
                <span className="font-semibold">{overall.avgMoves} Züge</span>
              </div>
            </div>
          </div>

          {timeDistData.length > 0 && (
            <div className="mt-4 h-32 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timeDistData} margin={{ top: 4, right: 0, left: -24, bottom: 0 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="Siege" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Remis" stackId="a" fill="#94a3b8" />
                  <Bar dataKey="Niederlagen" stackId="a" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Improvement / Engine Quality Section */}
      <section className="glass-panel rounded-3xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-sky-600" />
              <h2 className="text-sm font-semibold">Eigene Spielqualität (Stockfish-Kennzahlen)</h2>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <Info className="h-3.5 w-3.5 shrink-0" />
              Unabhängige Berechnung aus deinen lokalen Stockfish-Analysen — nicht identisch mit der Chess.com-Genauigkeit.
            </p>
          </div>
          <Link
            href="/analyses"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            Analysen verwalten <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {quality.analyzedGames === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
            Du hast noch keine Partien mit Stockfish analysiert. Öffne eine Partie unter „Meine Partien“
            oder starte eine Batch-Analyse im Bereich „Analysen“.
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-slate-900/4 p-4 dark:bg-white/5">
              <div className="text-xs text-[var(--text-secondary)]">Ø Genauigkeit (Schätzung)</div>
              <div className="mt-1 text-2xl font-bold">{quality.avgAccuracyEstimate.toFixed(1)} %</div>
              <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                aus {quality.analyzedGames} analysierten Partien
              </div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-4 dark:bg-white/5">
              <div className="text-xs text-[var(--text-secondary)]">Ø Verlust (ACPL)</div>
              <div className="mt-1 text-2xl font-bold">{quality.avgAcpl} cp</div>
              <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                {quality.inaccuracies} ?! · {quality.mistakes} ? · {quality.blunders} ??
              </div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-4 dark:bg-white/5">
              <div className="text-xs text-[var(--text-secondary)]">Mittelspiel</div>
              <div className="mt-1 text-2xl font-bold">{quality.middlegame.avgAcpl} cp</div>
              <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                {quality.middlegame.blunders} schwere Fehler ({quality.middlegame.moves} Züge)
              </div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-4 dark:bg-white/5">
              <div className="text-xs text-[var(--text-secondary)]">Endspiel</div>
              <div className="mt-1 text-2xl font-bold">{quality.endgame.avgAcpl} cp</div>
              <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                {quality.endgame.blunders} schwere Fehler ({quality.endgame.moves} Züge)
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Recent Games & Analyzed Games */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="glass-panel rounded-3xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Letzte Partien</h2>
            <Link href="/games" className="text-xs font-semibold text-[var(--accent)] hover:underline">
              Alle anzeigen →
            </Link>
          </div>
          {recentGames.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
              Noch keine Partien importiert.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {recentGames.map((g) => (
                <Link
                  key={g.id}
                  href={`/games/${encodeURIComponent(g.id)}`}
                  className="flex items-center justify-between gap-3 py-2.5 transition hover:opacity-80"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          g.result === 'win'
                            ? 'bg-emerald-500'
                            : g.result === 'loss'
                            ? 'bg-rose-500'
                            : 'bg-slate-400'
                        }`}
                      />
                      <span className="truncate text-sm font-medium">vs. {g.opponentName}</span>
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        ({g.opponentRating ?? '—'})
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                      {g.dateIso.slice(0, 10)} · {TIME_LABELS[g.timeClass]} ·{' '}
                      {g.userColor === 'white' ? 'Weiß' : 'Schwarz'} · {g.openingName}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        g.result === 'win'
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : g.result === 'loss'
                          ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                          : 'bg-slate-500/12 text-[var(--text-secondary)]'
                      }`}
                    >
                      {g.result === 'win' ? 'Sieg' : g.result === 'loss' ? 'Niederlage' : 'Remis'}
                    </span>
                    {g.analyzed && (
                      <div className="mt-0.5 text-[10px] font-medium text-sky-600">
                        Analysiert
                      </div>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-3xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Zuletzt analysiert</h2>
            <Link href="/analyses" className="text-xs font-semibold text-[var(--accent)] hover:underline">
              Alle Analysen →
            </Link>
          </div>
          {recentAnalyzed.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
              Noch keine gespeicherten Stockfish-Analysen vorhanden.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {recentAnalyzed.map(({ analysis, game }) => (
                <Link
                  key={analysis.gameId}
                  href={`/games/${encodeURIComponent(analysis.gameId)}`}
                  className="flex items-center justify-between gap-3 py-2.5 transition hover:opacity-80"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">
                      vs. {game!.opponentName}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      Tiefe {analysis.depth} · {analysis.userSummary.blunder} ?? ·{' '}
                      {analysis.userSummary.mistake} ? · {analysis.userSummary.inaccuracy} ?!
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-bold text-sky-600">
                      {analysis.userSummary.accuracyEstimate.toFixed(1)} %
                    </div>
                    <div className="text-[10px] text-[var(--text-secondary)]">
                      Ø {analysis.userSummary.acpl} cp
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
