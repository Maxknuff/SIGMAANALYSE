'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Cpu,
  Download,
  FileUp,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '@/components/providers/AppProvider';
import { OnboardingCard } from '@/components/onboarding/OnboardingCard';
import { normalizeManualPgnGame, splitMultiPgn } from '@/lib/chess/pgnParser';
import { upsertGames } from '@/lib/storage/db';
import type { GameResult, PlayerColor, TimeClass } from '@/types/chess';

const TIME_LABELS: Record<TimeClass, string> = {
  rapid: 'Rapid',
  blitz: 'Blitz',
  bullet: 'Bullet',
  daily: 'Täglich',
  other: 'Sonstige',
};

export default function GamesPage() {
  const {
    hydrated,
    settings,
    games,
    removeGame,
    enqueueAnalysis,
    refreshLocalData,
    pushToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const [timeFilter, setTimeFilter] = useState<'all' | TimeClass>('all');
  const [resultFilter, setResultFilter] = useState<'all' | GameResult>('all');
  const [colorFilter, setColorFilter] = useState<'all' | PlayerColor>('all');
  const [analyzedFilter, setAnalyzedFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [includeVariants, setIncludeVariants] = useState(false);
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'rating_desc' | 'moves_desc'>('date_desc');
  const [page, setPage] = useState(1);

  const [pgnModalOpen, setPgnModalOpen] = useState(false);
  const [pgnText, setPgnText] = useState('');
  const [pgnError, setPgnError] = useState<string | null>(null);

  const pageSize = 25;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = games.filter((g) => {
      if (!includeVariants && !g.isStandardVariant) return false;
      if (timeFilter !== 'all' && g.timeClass !== timeFilter) return false;
      if (resultFilter !== 'all' && g.result !== resultFilter) return false;
      if (colorFilter !== 'all' && g.userColor !== colorFilter) return false;
      if (analyzedFilter === 'yes' && !g.analyzed) return false;
      if (analyzedFilter === 'no' && g.analyzed) return false;
      if (q) {
        const hay = `${g.opponentName} ${g.openingName} ${g.eco} ${g.whiteName} ${g.blackName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'date_asc') return a.endTime - b.endTime;
      if (sortBy === 'rating_desc') return (b.opponentRating ?? 0) - (a.opponentRating ?? 0);
      if (sortBy === 'moves_desc') return b.moveCount - a.moveCount;
      return b.endTime - a.endTime;
    });

    return list;
  }, [games, query, timeFilter, resultFilter, colorFilter, analyzedFilter, includeVariants, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleManualPgnImport = async () => {
    setPgnError(null);
    const chunks = splitMultiPgn(pgnText);
    if (chunks.length === 0) {
      setPgnError('Bitte füge mindestens eine gültige PGN-Partie ein.');
      return;
    }

    const valid = [];
    const errors: string[] = [];
    for (const chunk of chunks) {
      const { game, error } = normalizeManualPgnGame(chunk, settings.username || 'local');
      if (game) valid.push(game);
      else if (error) errors.push(error);
    }

    if (valid.length === 0) {
      setPgnError(errors[0] || 'Keine gültige Partie erkannt.');
      return;
    }

    const { inserted, skipped } = await upsertGames(valid);
    await refreshLocalData(settings.username);
    pushToast(
      `PGN-Import: ${inserted} hinzugefügt, ${skipped} Duplikate übersprungen${errors.length > 0 ? ` (${errors.length} ungültig)` : ''}.`,
      'success'
    );
    setPgnText('');
    setPgnModalOpen(false);
  };

  const handleExportFilteredPgn = () => {
    const content = filtered.map((g) => g.pgn).filter(Boolean).join('\n\n');
    if (!content) {
      pushToast('Keine PGN-Daten zum Exportieren gefunden.', 'warning');
      return;
    }
    const blob = new Blob([content], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sigmaanalyse-${settings.username || 'partien'}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!hydrated) return null;
  if (!settings.username) return <OnboardingCard />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Meine Partien</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {filtered.length} von {games.length} gespeicherten Partien angezeigt
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPgnModalOpen(true)}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold transition hover:opacity-85"
          >
            <FileUp className="h-3.5 w-3.5" />
            PGN importieren
          </button>
          <button
            type="button"
            onClick={handleExportFilteredPgn}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold transition hover:opacity-85"
          >
            <Download className="h-3.5 w-3.5" />
            PGN exportieren
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-panel rounded-3xl p-4 space-y-3">
        <div className="flex flex-col gap-2.5 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Nach Gegner, Eröffnung oder ECO suchen…"
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-white/75 py-2 pl-10 pr-4 text-xs outline-none focus:border-[var(--accent)] dark:bg-slate-900/60"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={timeFilter}
              onChange={(e) => {
                setTimeFilter(e.target.value as 'all' | TimeClass);
                setPage(1);
              }}
              className="rounded-2xl border border-[var(--border-subtle)] bg-white/75 px-3 py-2 text-xs font-medium dark:bg-slate-900/60"
            >
              <option value="all">Alle Modi</option>
              <option value="rapid">Rapid</option>
              <option value="blitz">Blitz</option>
              <option value="bullet">Bullet</option>
              <option value="daily">Täglich</option>
            </select>
            <select
              value={resultFilter}
              onChange={(e) => {
                setResultFilter(e.target.value as 'all' | GameResult);
                setPage(1);
              }}
              className="rounded-2xl border border-[var(--border-subtle)] bg-white/75 px-3 py-2 text-xs font-medium dark:bg-slate-900/60"
            >
              <option value="all">Alle Ergebnisse</option>
              <option value="win">Siege</option>
              <option value="draw">Remis</option>
              <option value="loss">Niederlagen</option>
            </select>
            <select
              value={colorFilter}
              onChange={(e) => {
                setColorFilter(e.target.value as 'all' | PlayerColor);
                setPage(1);
              }}
              className="rounded-2xl border border-[var(--border-subtle)] bg-white/75 px-3 py-2 text-xs font-medium dark:bg-slate-900/60"
            >
              <option value="all">Beide Farben</option>
              <option value="white">Weiß</option>
              <option value="black">Schwarz</option>
            </select>
            <select
              value={analyzedFilter}
              onChange={(e) => {
                setAnalyzedFilter(e.target.value as 'all' | 'yes' | 'no');
                setPage(1);
              }}
              className="rounded-2xl border border-[var(--border-subtle)] bg-white/75 px-3 py-2 text-xs font-medium dark:bg-slate-900/60"
            >
              <option value="all">Analyse: Alle</option>
              <option value="yes">Nur analysiert</option>
              <option value="no">Nicht analysiert</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="rounded-2xl border border-[var(--border-subtle)] bg-white/75 px-3 py-2 text-xs font-medium dark:bg-slate-900/60"
            >
              <option value="date_desc">Neueste zuerst</option>
              <option value="date_asc">Älteste zuerst</option>
              <option value="rating_desc">Stärkster Gegner</option>
              <option value="moves_desc">Längste Partien</option>
            </select>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={includeVariants}
            onChange={(e) => setIncludeVariants(e.target.checked)}
            className="rounded"
          />
          Nicht unterstützte Varianten (z. B. Chess960) anzeigen
        </label>
      </div>

      {/* Games List */}
      <div className="glass-panel overflow-hidden rounded-3xl">
        {paged.length === 0 ? (
          <div className="p-10 text-center text-sm text-[var(--text-secondary)]">
            Keine Partien entsprechen deiner aktuellen Auswahl.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-slate-900/3 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)] dark:bg-white/4">
                <tr>
                  <th className="px-4 py-3">Datum</th>
                  <th className="px-4 py-3">Gegner</th>
                  <th className="px-4 py-3">Ratings</th>
                  <th className="px-4 py-3">Farbe</th>
                  <th className="px-4 py-3">Ergebnis</th>
                  <th className="px-4 py-3">Modus</th>
                  <th className="px-4 py-3">Eröffnung</th>
                  <th className="px-4 py-3">Züge</th>
                  <th className="px-4 py-3">Analyse</th>
                  <th className="px-4 py-3 text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {paged.map((g) => (
                  <tr
                    key={g.id}
                    className="transition hover:bg-slate-900/3 dark:hover:bg-white/4"
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--text-secondary)]">
                      {g.dateIso.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/games/${encodeURIComponent(g.id)}`}
                        className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent)]"
                      >
                        {g.opponentName}
                      </Link>
                      {!g.isStandardVariant && (
                        <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          {g.rules}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-[var(--text-secondary)]">
                      {g.userRating ?? '—'} vs. {g.opponentRating ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={`h-3 w-3 rounded-full border ${
                            g.userColor === 'white'
                              ? 'border-slate-300 bg-white'
                              : 'border-slate-600 bg-slate-900'
                          }`}
                        />
                        {g.userColor === 'white' ? 'Weiß' : 'Schwarz'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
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
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      {TIME_LABELS[g.timeClass]}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3" title={`${g.eco} ${g.openingName}`}>
                      <span className="mr-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
                        {g.eco !== '—' ? g.eco : ''}
                      </span>
                      {g.openingName}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{g.moveCount}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {g.analyzed ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                          {g.accuracyEstimateUser?.toFixed(1)}% · T{g.analysisDepth}
                        </span>
                      ) : (
                        <span className="text-[11px] text-[var(--text-secondary)]">Offen</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {g.isStandardVariant && (
                          <button
                            type="button"
                            onClick={() => enqueueAnalysis([g.id])}
                            title="In Analyse-Warteschlange einreihen"
                            className="rounded-xl p-1.5 text-[var(--text-secondary)] transition hover:bg-sky-500/12 hover:text-sky-600"
                          >
                            <Cpu className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <Link
                          href={`/games/${encodeURIComponent(g.id)}`}
                          className="rounded-xl bg-slate-900/5 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-900/10 dark:bg-white/10"
                        >
                          Öffnen
                        </Link>
                        <button
                          type="button"
                          onClick={() => void removeGame(g.id)}
                          title="Partie löschen"
                          className="rounded-xl p-1.5 text-[var(--text-secondary)] transition hover:bg-rose-500/12 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-3 text-xs">
            <span className="text-[var(--text-secondary)]">
              Seite {safePage} von {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-xl border border-[var(--border-subtle)] px-3 py-1 font-medium disabled:opacity-40"
              >
                Zurück
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-xl border border-[var(--border-subtle)] px-3 py-1 font-medium disabled:opacity-40"
              >
                Weiter
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Manual PGN Import Modal */}
      {pgnModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-xl rounded-3xl p-6 bg-white/95 dark:bg-slate-900/95">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">PGN-Datei(en) manuell importieren</h2>
              <button
                type="button"
                onClick={() => setPgnModalOpen(false)}
                className="rounded-xl p-1 text-[var(--text-secondary)] hover:bg-slate-900/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Unterstützt Einzel- und Multi-PGN-Dateien. Duplikate werden automatisch erkannt.
            </p>
            <input
              type="file"
              accept=".pgn,text/plain"
              className="mt-3 block w-full text-xs text-[var(--text-secondary)] file:mr-3 file:rounded-xl file:border-0 file:bg-sky-500/12 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-sky-700"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const text = await file.text();
                setPgnText(text);
              }}
            />
            <textarea
              value={pgnText}
              onChange={(e) => setPgnText(e.target.value)}
              rows={8}
              placeholder='[Event "Live Chess"]&#10;[White "..."]&#10;[Black "..."]&#10;1. e4 e5 ...'
              className="mt-3 w-full rounded-2xl border border-[var(--border-subtle)] bg-slate-50 p-3 font-mono text-[11px] outline-none focus:border-[var(--accent)] dark:bg-slate-950"
            />
            {pgnError && (
              <p className="mt-2 text-xs font-medium text-rose-600">{pgnError}</p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPgnModalOpen(false)}
                className="rounded-2xl px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-slate-900/5"
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={() => void handleManualPgnImport()}
                className="rounded-2xl bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
              >
                Importieren
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
