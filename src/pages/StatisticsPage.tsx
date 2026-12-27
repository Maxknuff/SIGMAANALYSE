import React, { useMemo, useState } from 'react';
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Flame, Info, Trophy, Zap } from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';
import { DesktopOnboarding } from '@/components/onboarding/DesktopOnboarding';
import {
  TIMEFRAME_OPTIONS,
  computeTimeframeStats,
  formatRatingAxisTick,
  type TimeframeKey,
} from '@/lib/stats/analytics';

const TC_META = [
  { key: 'rapid' as const, label: 'Rapid', icon: Trophy, color: 'text-emerald-600' },
  { key: 'blitz' as const, label: 'Blitz', icon: Zap, color: 'text-amber-600' },
  { key: 'bullet' as const, label: 'Bullet', icon: Flame, color: 'text-rose-600' },
];

export const StatisticsPage: React.FC = () => {
  const { hydrated, settings, games, analysesByGameId } = useDesktop();
  const [timeClass, setTimeClass] = useState<'rapid' | 'blitz' | 'bullet'>('rapid');
  const [timeframe, setTimeframe] = useState<TimeframeKey>('all');

  const stats = useMemo(
    () => computeTimeframeStats(games, analysesByGameId, timeClass, timeframe),
    [games, analysesByGameId, timeClass, timeframe]
  );

  if (!hydrated) return null;
  if (!settings.username) return <DesktopOnboarding />;

  const deltaLabel =
    stats.eloDelta === null
      ? '—'
      : stats.eloDelta > 0
      ? `+${stats.eloDelta}`
      : `${stats.eloDelta}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <BarChart3 className="h-6 w-6 text-sky-600" /> Statistiken & Rating-Entwicklung
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Vollständige Historie aus allen importierten Partien · getrennt nach Zeitkontrolle & lokalem Zeitraum.
          </p>
        </div>

        {/* Time control tabs */}
        <div className="flex gap-1 rounded-full bg-slate-900/6 p-1 dark:bg-white/10">
          {TC_META.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTimeClass(key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                timeClass === key
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Timeframe selector pills */}
      <div className="flex flex-wrap gap-1.5">
        {TIMEFRAME_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => setTimeframe(opt.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              timeframe === opt.key
                ? 'bg-[var(--accent)] text-white shadow-sm'
                : 'glass-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Start- → End-Rating</div>
          <div className="mt-1 text-xl font-bold">
            {stats.startRating ?? '—'} → {stats.endRating ?? '—'}
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            Bestes im Zeitraum: {stats.bestRating ?? '—'}
          </div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Elo-Zuwachs</div>
          <div
            className={`mt-1 text-2xl font-bold ${
              stats.eloDelta === null
                ? ''
                : stats.eloDelta >= 0
                ? 'text-emerald-600'
                : 'text-rose-600'
            }`}
          >
            {deltaLabel}
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">Differenz erste → letzte Partie</div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Gewinnquote</div>
          <div className="mt-1 text-2xl font-bold">{stats.winRate.toFixed(1)} %</div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            {stats.wins}S / {stats.draws}R / {stats.losses}N ({stats.totalGames} Partien)
          </div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Weiß vs. Schwarz</div>
          <div className="mt-1 text-sm font-bold">
            W: {stats.white.winRate.toFixed(1)} % · S: {stats.black.winRate.toFixed(1)} %
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            W ({stats.white.total}): {stats.white.wins}S/{stats.white.draws}R/{stats.white.losses}N
          </div>
        </div>
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Genauigkeit (Schätzung)</div>
          <div className="mt-1 text-2xl font-bold text-sky-600">
            {stats.avgAccuracyEstimate !== null ? `${stats.avgAccuracyEstimate.toFixed(1)} %` : '—'}
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            {stats.analyzedGames > 0
              ? `Basis: ${stats.analyzedGames} von ${stats.totalGames} Partien`
              : 'Keine analysierten Partien'}
          </div>
        </div>
        <div
          className="glass-panel rounded-3xl p-4"
          title="ACPL steht für Average Centipawn Loss. Der Wert beschreibt den durchschnittlichen Bewertungsverlust deiner eigenen Züge gegenüber der Engine-Referenz. 100 CP entsprechen ungefähr einem Bauernwert."
        >
          <div className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
            <span>Ø Verlust (ACPL)</span>
            <Info className="h-3 w-3 shrink-0 opacity-70" />
          </div>
          <div className="mt-1 text-2xl font-bold">
            {stats.avgAcpl !== null ? `${stats.avgAcpl} CP` : '—'}
          </div>
          <div className="text-[10px] text-[var(--text-secondary)] leading-snug">
            {stats.avgAcpl !== null
              ? `≈ ${(stats.avgAcpl / 100).toFixed(2).replace('.', ',')} Bauern/Zug${stats.totalEvaluatedMoves > 0 ? ` (${stats.totalEvaluatedMoves} Züge)` : ''}`
              : 'Keine CP-Daten im Zeitraum'}
          </div>
        </div>
      </div>

      {/* Rating Chart */}
      <div className="glass-panel rounded-3xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            {TC_META.find((t) => t.key === timeClass)?.label}-Rating-Verlauf ({TIMEFRAME_OPTIONS.find((o) => o.key === timeframe)?.label})
          </h2>
          <span className="text-[11px] text-[var(--text-secondary)]">
            {stats.ratingHistory.length} reale Datenpunkte
          </span>
        </div>

        <div className="h-72 w-full">
          {stats.ratingHistory.length >= 2 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stats.ratingHistory} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <XAxis
                  dataKey="timestampMs"
                  type="number"
                  scale="time"
                  domain={['dataMin', 'dataMax']}
                  tickFormatter={(v: number) =>
                    formatRatingAxisTick(v, timeframe, stats.hasMultipleGamesSameDay)
                  }
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={34}
                />
                <YAxis domain={['dataMin - 20', 'dataMax + 20']} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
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
                <Line
                  type="monotone"
                  dataKey="rating"
                  stroke="#0071e3"
                  strokeWidth={2.3}
                  dot={stats.ratingHistory.length <= 50 ? { r: 2.5 } : false}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              Nicht genügend Partien im gewählten Zeitraum ({stats.ratingHistory.length} vorhanden).
            </div>
          )}
        </div>

        <p className="flex items-start gap-1.5 text-[11px] text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Elo-Zuwachs basiert ausschließlich auf den real gespeicherten Chess.com-Partieratings (erste bis letzte Partie im Zeitraum). „Letzte 24 Stunden“ ist ein gleitender Zeitraum bis exakt 24 Stunden zurück. ACPL (Centipawn Loss) ist ein Bewertungsverlust (100 CP ≈ 1 Bauernwert) und niemals eine Prozentzahl — die Genauigkeit (%) ist eine separate Stockfish-Schätzung über ausschließlich analysierte Partien.
        </p>
      </div>
    </div>
  );
};
