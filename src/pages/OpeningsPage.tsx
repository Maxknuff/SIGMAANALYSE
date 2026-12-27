import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  X,
} from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';
import { DesktopOnboarding } from '@/components/onboarding/DesktopOnboarding';
import { ChessBoard } from '@/components/chess/ChessBoard';
import { computeOpeningStats, type OpeningStatRow } from '@/lib/stats/analytics';
import { findEncyclopediaEntry, OPENING_ENCYCLOPEDIA } from '@/lib/openings/openingEncyclopedia';
import { parsePgnMoves } from '@/lib/chess/pgnParser';
import type { PlayerColor } from '@/types/chess';

const MIN_SAMPLE = 5;

function fenAfterSanMoves(moves: string[]): { fen: string; lastMove: { from: string; to: string } | null } {
  const chess = new Chess();
  let last: { from: string; to: string } | null = null;
  for (const m of moves) {
    try {
      const applied = chess.move(m);
      if (applied) last = { from: applied.from, to: applied.to };
    } catch {
      break;
    }
  }
  return { fen: chess.fen(), lastMove: last };
}

export const OpeningsPage: React.FC = () => {
  const { hydrated, settings, games, analysesByGameId } = useDesktop();
  const [colorFilter, setColorFilter] = useState<'both' | PlayerColor>('both');
  const [selectedRow, setSelectedRow] = useState<OpeningStatRow | null>(null);
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | null>(null);

  const rows = useMemo(
    () => computeOpeningStats(games, analysesByGameId, colorFilter, MIN_SAMPLE),
    [games, analysesByGameId, colorFilter]
  );

  const ranked = useMemo(() => rows.filter((r) => !r.smallSample), [rows]);
  const best = useMemo(() => [...ranked].sort((a, b) => b.scoreRate - a.scoreRate).slice(0, 3), [ranked]);
  const tough = useMemo(() => [...ranked].sort((a, b) => a.scoreRate - b.scoreRate).slice(0, 3), [ranked]);

  const activeEntry = useMemo(() => {
    if (selectedLibraryId) {
      return OPENING_ENCYCLOPEDIA.find((e) => e.id === selectedLibraryId) ?? null;
    }
    if (selectedRow) {
      return findEncyclopediaEntry(selectedRow.eco, selectedRow.openingName);
    }
    return null;
  }, [selectedRow, selectedLibraryId]);

  const activeBoard = useMemo(() => {
    if (!activeEntry) return null;
    return fenAfterSanMoves(activeEntry.movesSan);
  }, [activeEntry]);

  // Personal games matching the currently opened opening row/entry
  const personalStatsForSelected = useMemo(() => {
    if (!selectedRow) return null;
    const matching = games.filter(
      (g) =>
        g.isStandardVariant &&
        g.eco === selectedRow.eco &&
        g.openingName === selectedRow.openingName &&
        (colorFilter === 'both' || g.userColor === colorFilter)
    );
    const seqCounts = new Map<string, number>();
    let mistakes = 0;
    let blunders = 0;
    for (const g of matching) {
      const p = parsePgnMoves(g.pgn);
      if (p.sanList.length >= 4) {
        const seq = p.sanList.slice(0, 6).join(' ');
        seqCounts.set(seq, (seqCounts.get(seq) ?? 0) + 1);
      }
      const an = analysesByGameId.get(g.id);
      if (an) {
        mistakes += an.phaseStatsUser.opening.mistakes;
        blunders += an.phaseStatsUser.opening.blunders;
      }
    }
    const topSequences = Array.from(seqCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    const goodGames = matching.filter((g) => g.result === 'win').slice(0, 3);
    return { matching, topSequences, mistakes, blunders, goodGames };
  }, [selectedRow, games, colorFilter, analysesByGameId]);

  if (!hydrated) return null;
  if (!settings.username) return <DesktopOnboarding />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Eröffnungen & Lexikon</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Klicke auf jede Eröffnung für eine ausführliche deutsche Erklärung, Ideen, Varianten und deine eigenen Partien.
          </p>
        </div>
        <div className="flex gap-1 rounded-full bg-slate-900/6 p-1 text-xs dark:bg-white/10">
          {[
            { val: 'both' as const, label: 'Beide' },
            { val: 'white' as const, label: 'Weiß' },
            { val: 'black' as const, label: 'Schwarz' },
          ].map((o) => (
            <button
              key={o.val}
              type="button"
              onClick={() => setColorFilter(o.val)}
              className={`rounded-full px-3.5 py-1.5 font-semibold ${
                colorFilter === o.val ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white' : 'text-[var(--text-secondary)]'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {/* Best & Tough */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="glass-panel rounded-3xl p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <ArrowUpRight className="h-4 w-4 text-emerald-600" />
            Stärkste Eröffnungen (≥ {MIN_SAMPLE} Partien)
          </div>
          {best.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Noch keine Eröffnung mit ≥ {MIN_SAMPLE} Partien — kleine Stichproben werden ehrlich gekennzeichnet.
            </p>
          ) : (
            <div className="space-y-2">
              {best.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => { setSelectedLibraryId(null); setSelectedRow(o); }}
                  className="flex w-full items-center justify-between rounded-2xl bg-emerald-500/8 px-3.5 py-2.5 text-left text-xs hover:bg-emerald-500/14"
                >
                  <div className="min-w-0 pr-3">
                    <div className="truncate font-semibold">{o.openingName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {o.eco} · {o.games} Partien · Ø Rating {o.avgUserRating ?? '—'}
                    </div>
                  </div>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">{o.scoreRate.toFixed(1)}%</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="glass-panel rounded-3xl p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <ArrowDownRight className="h-4 w-4 text-rose-600" />
            Schwierige Eröffnungen (≥ {MIN_SAMPLE} Partien)
          </div>
          {tough.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">Keine ausreichende Stichprobe vorhanden.</p>
          ) : (
            <div className="space-y-2">
              {tough.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => { setSelectedLibraryId(null); setSelectedRow(o); }}
                  className="flex w-full items-center justify-between rounded-2xl bg-rose-500/8 px-3.5 py-2.5 text-left text-xs hover:bg-rose-500/14"
                >
                  <div className="min-w-0 pr-3">
                    <div className="truncate font-semibold">{o.openingName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {o.eco} · {o.games} Partien · {o.commonMistakeCount} Eröffnungsfehler
                    </div>
                  </div>
                  <span className="font-bold text-rose-700 dark:text-rose-300">{o.scoreRate.toFixed(1)}%</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Personal Openings Table */}
      <div className="glass-panel overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <BookOpen className="h-4 w-4 text-sky-600" />
            Deine gespielten Eröffnungen ({rows.length})
          </div>
          <Link to="/training" className="text-xs font-semibold text-[var(--accent)] hover:underline">
            Im Training üben →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/3 text-[11px] font-semibold uppercase text-[var(--text-secondary)] dark:bg-white/4">
              <tr>
                <th className="px-4 py-3">ECO</th>
                <th className="px-4 py-3">Eröffnung (klicken für Erklärung)</th>
                <th className="px-4 py-3">Partien</th>
                <th className="px-4 py-3">Bilanz</th>
                <th className="px-4 py-3">Punktequote</th>
                <th className="px-4 py-3">Ø Rating</th>
                <th className="px-4 py-3">Ø ACPL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {rows.map((r) => {
                const hasGuide = Boolean(findEncyclopediaEntry(r.eco, r.openingName));
                return (
                  <tr
                    key={r.key}
                    onClick={() => { setSelectedLibraryId(null); setSelectedRow(r); }}
                    className="cursor-pointer hover:bg-sky-500/6 transition"
                  >
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-secondary)]">{r.eco}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold hover:text-[var(--accent)]">{r.openingName}</span>
                        {hasGuide && (
                          <span className="rounded-full bg-sky-500/12 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                            Erklärung
                          </span>
                        )}
                        {r.smallSample && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] text-amber-700 dark:text-amber-300">
                            <AlertCircle className="h-2.5 w-2.5" /> Kleine Stichprobe
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{r.games}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{r.wins}S · {r.draws}R · {r.losses}N</td>
                    <td className="px-4 py-3 font-semibold">{r.scoreRate.toFixed(1)}%</td>
                    <td className="px-4 py-3 font-mono text-[var(--text-secondary)]">{r.avgUserRating ?? '—'}</td>
                    <td className="px-4 py-3 font-mono text-[var(--text-secondary)]">{r.avgAcpl !== null ? `${r.avgAcpl} cp` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quick Encyclopedia Shelf */}
      <section className="glass-panel rounded-3xl p-5 space-y-3">
        <h2 className="text-sm font-semibold">Eröffnungslexikon (Nachschlagewerk)</h2>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {OPENING_ENCYCLOPEDIA.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => { setSelectedRow(null); setSelectedLibraryId(entry.id); }}
              className="rounded-2xl border border-[var(--border-subtle)] bg-white/55 p-3 text-left text-xs transition hover:border-sky-400/55 dark:bg-slate-900/50"
            >
              <div className="font-semibold">{entry.title}</div>
              <div className="mt-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                {entry.movesSan.join(' ')}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Detail Explanation Modal (All 7 Mandatory Sections) */}
      {(selectedRow || selectedLibraryId) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="glass-panel flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white/95 dark:bg-slate-900/95">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
              <div>
                <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                  {selectedRow ? `${selectedRow.eco} · Eigene Bilanz: ${selectedRow.games} Partien (${selectedRow.scoreRate.toFixed(1)}%)` : 'Eröffnungslexikon'}
                </div>
                <h2 className="text-lg font-bold">
                  {activeEntry?.title ?? selectedRow?.openingName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => { setSelectedRow(null); setSelectedLibraryId(null); }}
                className="rounded-xl p-1.5 hover:bg-slate-900/6 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-5 text-xs leading-relaxed">
              {activeEntry && activeBoard ? (
                <div className="grid gap-6 md:grid-cols-[240px_1fr]">
                  <div>
                    <ChessBoard
                      fen={activeBoard.fen}
                      lastMove={activeBoard.lastMove}
                      showCoordinates={true}
                      theme={settings.boardTheme}
                    />
                    <div className="mt-2 rounded-xl bg-slate-900/5 px-3 py-2 font-mono text-[11px] dark:bg-white/8">
                      <strong>2. Typische Züge:</strong><br />
                      {activeEntry.movesSan.map((s, i) => (
                        <span key={i} className="mr-1">{i % 2 === 0 ? `${i / 2 + 1}. ` : ''}{s}</span>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-bold">1. Was ist das für eine Eröffnung?</h3>
                      <p className="mt-1 text-[var(--text-secondary)]">{activeEntry.whatIsIt}</p>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">3. Was möchte man damit erreichen?</h3>
                      <ul className="mt-1 list-disc pl-4 space-y-1 text-[var(--text-secondary)]">
                        {activeEntry.goals.map((g, i) => <li key={i}>{g}</li>)}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">4. Wie spielt man diese Eröffnung?</h3>
                      <ul className="mt-1 list-disc pl-4 space-y-1 text-[var(--text-secondary)]">
                        {activeEntry.howToPlay.map((h, i) => <li key={i}>{h}</li>)}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">5. Worauf muss man achten? (Häufige Fehler)</h3>
                      <ul className="mt-1 list-disc pl-4 space-y-1 text-[var(--text-secondary)]">
                        {activeEntry.commonMistakes.map((m, i) => <li key={i}>{m}</li>)}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">6. Typische Varianten</h3>
                      <div className="mt-1.5 space-y-1.5">
                        {activeEntry.variants.map((v, i) => (
                          <div key={i} className="rounded-xl bg-slate-900/4 px-3 py-2 dark:bg-white/6">
                            <span className="font-semibold">{v.name}</span>{' '}
                            <span className="font-mono text-[10px] text-[var(--text-secondary)]">({v.moves})</span>
                            <div className="text-[11px] text-[var(--text-secondary)]">{v.idea}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-[var(--text-secondary)]">
                  Für diese spezifische Untervariante ist noch kein eigener Lexikonartikel hinterlegt — wir erfinden keine Erklärungen. Deine realen Partiedaten findest du direkt darunter.
                </p>
              )}

              {selectedRow && personalStatsForSelected && (
                <div className="border-t border-[var(--border-subtle)] pt-4 space-y-3">
                  <h3 className="text-sm font-bold">7. Wie hast du selbst diese Eröffnung gespielt?</h3>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
                      <div className="text-[11px] text-[var(--text-secondary)]">Bilanz</div>
                      <div className="mt-1 text-base font-bold">
                        {selectedRow.wins}S · {selectedRow.draws}R · {selectedRow.losses}N
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {selectedRow.scoreRate.toFixed(1)}% Punktequote
                        {selectedRow.smallSample ? ' (kleine Stichprobe)' : ''}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
                      <div className="text-[11px] text-[var(--text-secondary)]">Eröffnungsfehler (analysiert)</div>
                      <div className="mt-1 text-base font-bold text-rose-600">
                        {personalStatsForSelected.mistakes} Fehler · {personalStatsForSelected.blunders} Blunder
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        aus {selectedRow.analyzedGames} analysierten Partien
                      </div>
                    </div>
                    <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
                      <div className="text-[11px] text-[var(--text-secondary)]">Ø eigenes Rating</div>
                      <div className="mt-1 text-base font-bold">{selectedRow.avgUserRating ?? '—'}</div>
                    </div>
                  </div>

                  {personalStatsForSelected.topSequences.length > 0 && (
                    <div>
                      <div className="font-semibold mb-1">Deine häufigsten Zugfolgen:</div>
                      <div className="space-y-1">
                        {personalStatsForSelected.topSequences.map(([seq, cnt]) => (
                          <div key={seq} className="flex justify-between rounded-xl bg-slate-900/4 px-3 py-1.5 font-mono text-[11px] dark:bg-white/6">
                            <span>{seq}</span>
                            <span className="font-sans font-semibold">{cnt}×</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {personalStatsForSelected.goodGames.length > 0 && (
                    <div>
                      <div className="font-semibold mb-1">Gute eigene Partien zum Nachspielen:</div>
                      <div className="flex flex-wrap gap-2">
                        {personalStatsForSelected.goodGames.map((g) => (
                          <Link
                            key={g.id}
                            to={`/games/${encodeURIComponent(g.id)}`}
                            className="glass-pill rounded-xl px-3 py-1.5 text-[11px] font-semibold hover:text-[var(--accent)]"
                          >
                            vs. {g.opponentName} ({g.dateIso.slice(0, 10)}) →
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
