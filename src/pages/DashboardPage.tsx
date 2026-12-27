import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';
import { DesktopOnboarding } from '@/components/onboarding/DesktopOnboarding';
import {
  TIMEFRAME_OPTIONS,
  computeOverallStats,
  computeQualityStats,
  computeTimeframeStats,
  formatRatingAxisTick,
  type TimeframeKey,
} from '@/lib/stats/analytics';
import type { TimeClass } from '@/types/chess';

const TIME_LABELS: Record<TimeClass, string> = {
  rapid: 'Rapid',
  blitz: 'Blitz',
  bullet: 'Bullet',
  daily: 'Täglich',
  other: 'Sonstige',
};

export const DashboardPage: React.FC = () => {
  const {
    hydrated,
    settings,
    profileRecord,
    games,
    analyses,
    analysesByGameId,
    queueStatus,
    importProgress,
    importGames,
    refreshProfile,
  } = useDesktop();

  const [ratingTimeClass, setRatingTimeClass] = useState<'rapid' | 'blitz' | 'bullet'>('blitz');
  const [ratingTimeframe, setRatingTimeframe] = useState<TimeframeKey>('all');

  const overall = useMemo(() => computeOverallStats(games, false), [games]);
  const quality = useMemo(() => computeQualityStats(games, analyses), [games, analyses]);
  const tfStats = useMemo(
    () => computeTimeframeStats(games, analysesByGameId, ratingTimeClass, ratingTimeframe),
    [games, analysesByGameId, ratingTimeClass, ratingTimeframe]
  );
  const ratingHistory = tfStats.ratingHistory;

  const recentGames = useMemo(() => games.filter((g) => g.isStandardVariant).slice(0, 6), [games]);
  const recentAnalyzed = useMemo(
    () =>
      analyses
        .slice(0, 5)
        .map((a) => ({ analysis: a, game: games.find((g) => g.id === a.gameId) }))
        .filter((x) => Boolean(x.game)),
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
    return <DesktopOnboarding />;
  }

  const stats = profileRecord?.stats;
  const bestRating = [
    { label: 'Rapid', value: stats?.rapid?.best ?? 0 },
    { label: 'Blitz', value: stats?.blitz?.best ?? 0 },
    { label: 'Bullet', value: stats?.bullet?.best ?? 0 },
  ].sort((a, b) => b.value - a.value)[0];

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
              {overall.standardCount} Standardpartien · {quality.analyzedGames} analysiert ·{' '}
              {overall.unanalyzedStandardCount} noch offen
              {overall.variantCount > 0 ? ` · ${overall.variantCount} Varianten` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshProfile()}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold transition hover:opacity-85"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Profil aktualisieren
          </button>
          <button
            type="button"
            onClick={() => void importGames({ mode: 'update' })}
            disabled={importProgress.running}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${importProgress.running ? 'animate-spin' : ''}`} />
            Neue Partien prüfen
          </button>
        </div>
      </div>

      {/* Live Queue Status Strip */}
      {queueStatus && (queueStatus.running || queueStatus.pendingCount > 0) && (
        <Link
          to="/analyses"
          className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-3xl px-5 py-3.5 border-emerald-500/25 hover:border-emerald-500/45 transition"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-500/14 text-emerald-600 dark:text-emerald-300">
              <Cpu className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-semibold">
                {queueStatus.paused
                  ? 'Hintergrundanalyse pausiert'
                  : queueStatus.currentGameId
                  ? `Stockfish analysiert: vs. ${queueStatus.currentOpponent} (${queueStatus.currentPly}/${queueStatus.totalPlies})`
                  : 'Hintergrundanalyse aktiv'}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {queueStatus.analyzedCount} fertig · {queueStatus.pendingCount} ausstehend ·{' '}
                {queueStatus.activeThreads} Threads · {queueStatus.activeHashMb} MB Hash
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)]">
            Warteschlange öffnen <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      )}

      {/* Official Chess.com Ratings */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Offizielle Chess.com-Ratings
          </h2>
          {stats?.fetchedAt && (
            <span className="text-[11px] text-[var(--text-secondary)]">
              Stand: {new Date(stats.fetchedAt).toLocaleString('de-DE')}
            </span>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Rapid', icon: Trophy, color: 'text-emerald-600 bg-emerald-500/12', data: stats?.rapid },
            { label: 'Blitz', icon: Zap, color: 'text-amber-600 bg-amber-500/12', data: stats?.blitz },
            { label: 'Bullet', icon: Flame, color: 'text-rose-600 bg-rose-500/12', data: stats?.bullet },
          ].map(({ label, icon: Icon, color, data }) => (
            <div key={label} className="glass-panel rounded-3xl p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
                <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${color}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 text-3xl font-bold tracking-tight">{data?.last ?? '—'}</div>
              <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                {data ? `Best: ${data.best ?? '—'} · ${data.wins}S / ${data.draws}R / ${data.losses}N` : 'Keine Daten'}
              </div>
            </div>
          ))}
          <div className="glass-panel rounded-3xl p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Bestes Rating</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-3xl font-bold tracking-tight">{bestRating?.value || '—'}</div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {bestRating?.value ? `${bestRating.label} (Chess.com)` : 'Keine Angabe'}
            </div>
          </div>
        </div>
      </section>

      {/* Rating History + Game Stats */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="glass-panel rounded-3xl p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Rating-Entwicklung (importierte Partien)</h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {tfStats.eloDelta !== null && (
                  <strong className={tfStats.eloDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                    {tfStats.eloDelta >= 0 ? `+${tfStats.eloDelta}` : tfStats.eloDelta} Elo ·{' '}
                  </strong>
                )}
                {tfStats.winRate.toFixed(1)} % Siege ({tfStats.totalGames} Partien)
                {tfStats.avgAccuracyEstimate !== null
                  ? ` · Genauigkeit: ${tfStats.avgAccuracyEstimate.toFixed(1)} % (${tfStats.analyzedGames}/${tfStats.totalGames} analysiert)`
                  : ` · ${ratingHistory.length} Datenpunkte`}
              </p>
            </div>
            <div className="flex gap-1 rounded-full bg-slate-900/6 p-1 dark:bg-white/10">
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

          <div className="mt-2.5 flex flex-wrap gap-1">
            {TIMEFRAME_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRatingTimeframe(opt.key)}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition ${
                  ratingTimeframe === opt.key
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-slate-900/5 text-[var(--text-secondary)] hover:bg-slate-900/10 dark:bg-white/8'
                }`}
              >
                {opt.short}
              </button>
            ))}
          </div>

          <div className="mt-3 h-56 w-full">
            {ratingHistory.length >= 2 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={ratingHistory} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <XAxis
                    dataKey="timestampMs"
                    type="number"
                    scale="time"
                    domain={['dataMin', 'dataMax']}
                    tickFormatter={(v: number) =>
                      formatRatingAxisTick(v, ratingTimeframe, tfStats.hasMultipleGamesSameDay)
                    }
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={34}
                  />
                  <YAxis domain={['dataMin - 25', 'dataMax + 25']} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload;
                      const deltaStr =
                        typeof p.ratingDelta === 'number'
                          ? p.ratingDelta > 0
                            ? `+${p.ratingDelta}`
                            : `${p.ratingDelta}`
                          : null;
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900/95 space-y-0.5">
                          <div className="font-semibold">{p.date}</div>
                          <div className="text-[var(--text-secondary)]">
                            Rating: <strong className="text-[var(--text-primary)]">{p.rating}</strong>
                            {deltaStr && (
                              <span className={`ml-1.5 font-mono font-bold ${p.ratingDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                ({deltaStr})
                              </span>
                            )}
                          </div>
                          {typeof p.previousRating === 'number' && (
                            <div className="text-[10px] text-[var(--text-secondary)]">
                              Vorherige Partie: {p.previousRating}
                            </div>
                          )}
                          <div className="text-[var(--text-secondary)]">
                            vs. {p.opponent} ({p.result === 'win' ? 'Sieg' : p.result === 'loss' ? 'Niederlage' : 'Remis'})
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Line type="monotone" dataKey="rating" stroke="#0071e3" strokeWidth={2.2} dot={ratingHistory.length <= 45 ? { r: 2.5 } : false} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                Nicht genug {TIME_LABELS[ratingTimeClass]}-Partien für einen Verlauf.
              </div>
            )}
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold">Partiestatistiken</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">{overall.total} Standardpartien</p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-emerald-500/10 py-3">
                <div className="text-xl font-bold text-emerald-700 dark:text-emerald-300">{overall.wins}</div>
                <div className="text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80">Siege</div>
              </div>
              <div className="rounded-2xl bg-slate-500/10 py-3">
                <div className="text-xl font-bold">{overall.draws}</div>
                <div className="text-[10px] font-medium text-[var(--text-secondary)]">Remis</div>
              </div>
              <div className="rounded-2xl bg-rose-500/10 py-3">
                <div className="text-xl font-bold text-rose-700 dark:text-rose-300">{overall.losses}</div>
                <div className="text-[10px] font-medium text-rose-700/80 dark:text-rose-300/80">Niederlagen</div>
              </div>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Siegquote</span>
                <span className="font-semibold">{overall.winRate.toFixed(1)} %</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Mit Weiß ({overall.white.total})</span>
                <span className="font-semibold">{overall.white.winRate.toFixed(1)} % Siege</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Mit Schwarz ({overall.black.total})</span>
                <span className="font-semibold">{overall.black.winRate.toFixed(1)} % Siege</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Ø Zuganzahl</span>
                <span className="font-semibold">{overall.avgMoves} Züge</span>
              </div>
            </div>
          </div>

          {timeDistData.length > 0 && (
            <div className="mt-4 h-28 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timeDistData} margin={{ top: 4, right: 0, left: -24, bottom: 0 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="Siege" stackId="a" fill="#10b981" />
                  <Bar dataKey="Remis" stackId="a" fill="#94a3b8" />
                  <Bar dataKey="Niederlagen" stackId="a" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Engine Quality Summary (8 categories including Brilliant & Okay!) */}
      <section className="glass-panel rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-cyan-600" />
              <h2 className="text-sm font-semibold">Eigene Analyse-Statistiken (Lokales Stockfish)</h2>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <Info className="h-3.5 w-3.5 shrink-0" />
              Unabhängige SIGMA-ANALYSE-Einstufung (nicht identisch mit Chess.com) ·{' '}
              {quality.analyzedGames} analysierte Partien · {overall.unanalyzedStandardCount} noch offen
            </p>
          </div>
          <Link to="/analyses" className="text-xs font-semibold text-[var(--accent)] hover:underline">
            Warteschlange verwalten →
          </Link>
        </div>

        {quality.analyzedGames === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
            Noch keine lokalen Stockfish-Analysen vorhanden. Starte die automatische Analyse unter „Analysewarteschlange“.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
            <div className="rounded-2xl bg-cyan-500/12 p-3.5 ring-1 ring-cyan-500/20">
              <div className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-200">Brilliant</div>
              <div className="mt-1 text-2xl font-bold text-cyan-700 dark:text-cyan-300">{quality.brilliant}</div>
            </div>
            <div className="rounded-2xl bg-emerald-500/10 p-3.5">
              <div className="text-[11px] font-medium text-emerald-800 dark:text-emerald-200">Bester Zug</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-300">{quality.best}</div>
            </div>
            <div className="rounded-2xl bg-teal-500/10 p-3.5">
              <div className="text-[11px] font-medium text-teal-800 dark:text-teal-200">Sehr gut</div>
              <div className="mt-1 text-2xl font-bold text-teal-700 dark:text-teal-300">{quality.excellent}</div>
            </div>
            <div className="rounded-2xl bg-sky-500/10 p-3.5">
              <div className="text-[11px] font-medium text-sky-800 dark:text-sky-200">Guter Zug</div>
              <div className="mt-1 text-2xl font-bold text-sky-700 dark:text-sky-300">{quality.good}</div>
            </div>
            <div className="rounded-2xl bg-slate-500/10 p-3.5">
              <div className="text-[11px] font-medium text-[var(--text-secondary)]">Okay</div>
              <div className="mt-1 text-2xl font-bold">{quality.ok}</div>
            </div>
            <div className="rounded-2xl bg-amber-500/10 p-3.5">
              <div className="text-[11px] font-medium text-amber-800 dark:text-amber-200">Ungenauigkeiten</div>
              <div className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-300">{quality.inaccuracies}</div>
            </div>
            <div className="rounded-2xl bg-orange-500/10 p-3.5">
              <div className="text-[11px] font-medium text-orange-800 dark:text-orange-200">Fehler</div>
              <div className="mt-1 text-2xl font-bold text-orange-700 dark:text-orange-300">{quality.mistakes}</div>
            </div>
            <div className="rounded-2xl bg-rose-500/10 p-3.5">
              <div className="text-[11px] font-medium text-rose-800 dark:text-rose-200">Blunder</div>
              <div className="mt-1 text-2xl font-bold text-rose-700 dark:text-rose-300">{quality.blunders}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/5 p-3.5 dark:bg-white/6">
              <div className="text-[11px] text-[var(--text-secondary)]">Ø Genauigkeit (Schätzung)</div>
              <div className="mt-1 text-2xl font-bold">{quality.avgAccuracyEstimate.toFixed(1)} %</div>
              <div className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                Eigenständige Prozent-Kennzahl ({quality.analyzedGames} Partien)
              </div>
            </div>
            <div
              className="rounded-2xl bg-slate-900/5 p-3.5 dark:bg-white/6"
              title="ACPL steht für Average Centipawn Loss. Der Wert beschreibt den durchschnittlichen Bewertungsverlust deiner eigenen Züge gegenüber der Engine-Referenz. 100 CP entsprechen ungefähr einem Bauernwert."
            >
              <div className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                <span>Ø Bewertungsverlust (ACPL)</span>
                <Info className="h-3 w-3 shrink-0 opacity-70" />
              </div>
              <div className="mt-1 text-2xl font-bold">{quality.avgAcpl} CP</div>
              <div className="mt-0.5 text-[10px] text-[var(--text-secondary)] leading-snug">
                ≈ {(quality.avgAcpl / 100).toFixed(2).replace('.', ',')} Bauernwerte Verlust/Zug · {quality.totalMovesAnalyzed} eigene Züge
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Recent Games & Recent Analyses */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="glass-panel rounded-3xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Letzte Partien</h2>
            <Link to="/games" className="text-xs font-semibold text-[var(--accent)] hover:underline">
              Alle anzeigen →
            </Link>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {recentGames.map((g) => (
              <Link
                key={g.id}
                to={`/games/${encodeURIComponent(g.id)}`}
                className="flex items-center justify-between gap-3 py-2.5 transition hover:opacity-80"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        g.result === 'win' ? 'bg-emerald-500' : g.result === 'loss' ? 'bg-rose-500' : 'bg-slate-400'
                      }`}
                    />
                    <span className="truncate text-sm font-medium">vs. {g.opponentName}</span>
                    {Boolean(g.brilliantCount && g.brilliantCount > 0) && (
                      <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
                        {g.brilliantCount}× Brilliant
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                    {g.dateIso.slice(0, 10)} · {TIME_LABELS[g.timeClass]} · {g.openingName}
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
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Zuletzt analysiert</h2>
            <Link to="/analyses" className="text-xs font-semibold text-[var(--accent)] hover:underline">
              Alle Analysen →
            </Link>
          </div>
          {recentAnalyzed.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
              Noch keine abgeschlossenen Analysen.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {recentAnalyzed.map(({ analysis, game }) => (
                <Link
                  key={analysis.gameId}
                  to={`/games/${encodeURIComponent(analysis.gameId)}`}
                  className="flex items-center justify-between gap-3 py-2.5 transition hover:opacity-80"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">vs. {game!.opponentName}</span>
                      {analysis.userSummary.brilliant > 0 && (
                        <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
                          {analysis.userSummary.brilliant}× Brilliant
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {analysis.engineVersion} · T{analysis.depth} · {analysis.userSummary.blunder} Blunder ·{' '}
                      {analysis.userSummary.mistake} Fehler
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-bold text-sky-600">
                      {analysis.userSummary.accuracyEstimate.toFixed(1)} %
                    </div>
                    <div className="text-[10px] text-[var(--text-secondary)]" title="Durchschnittlicher Centipawn-Verlust pro eigenem Zug (100 CP ≈ 1 Bauer)">
                      Ø {analysis.userSummary.acpl} CP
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
};
