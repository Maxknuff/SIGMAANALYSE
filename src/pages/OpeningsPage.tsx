import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  Star,
  X,
} from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';
import { DesktopOnboarding } from '@/components/onboarding/DesktopOnboarding';
import { ChessBoard } from '@/components/chess/ChessBoard';
import type { OpeningStatRow } from '@/lib/stats/analytics';
import { findEncyclopediaEntry, OPENING_ENCYCLOPEDIA } from '@/lib/openings/openingEncyclopedia';
import type { OpeningDetailSummary, PlayerColor } from '@/types/chess';

const COMPACT_LIMIT = 8;

interface ExampleStep {
  ply: number;
  san: string;
  fen: string;
  lastMove: { from: string; to: string } | null;
}

function buildExampleSteps(moves: string[]): ExampleStep[] {
  const chess = new Chess();
  const steps: ExampleStep[] = [
    { ply: 0, san: 'Ausgangsstellung', fen: chess.fen(), lastMove: null },
  ];
  for (let i = 0; i < moves.length; i++) {
    try {
      const applied = chess.move(moves[i]);
      if (!applied) break;
      steps.push({
        ply: i + 1,
        san: applied.san,
        fen: chess.fen(),
        lastMove: { from: applied.from, to: applied.to },
      });
    } catch {
      break;
    }
  }
  return steps;
}

function explainMoveFallback(ply: number, san: string): string {
  const moveNum = Math.ceil(ply / 2);
  const colorLabel = ply % 2 === 1 ? 'Weiß' : 'Schwarz';
  if (san === 'O-O' || san === 'O-O-O') {
    return `${moveNum}. ${colorLabel} spielt ${san}: bringt den König in Sicherheit und aktiviert den Turm.`;
  }
  if (/^[NBRQ]/.test(san)) {
    return `${moveNum}. ${colorLabel} entwickelt/bewegt ${san} aktiv ins Zentrum bzw. auf ein wirksames Feld.`;
  }
  if (san.includes('x')) {
    return `${moveNum}. ${colorLabel} schlägt mit ${san} und verändert die Bauernstruktur bzw. öffnet Linien.`;
  }
  return `${moveNum}. ${colorLabel} spielt ${san}: beansprucht Raum im Zentrum oder öffnet Entwicklungslinien.`;
}

export const OpeningsPage: React.FC = () => {
  const { hydrated, settings, updateSettings, games } = useDesktop();
  const [viewTab, setViewTab] = useState<'frequent' | 'white' | 'black' | 'recent' | 'favorites'>('frequent');
  const [showAll, setShowAll] = useState(false);
  const [showTheoryShelf, setShowTheoryShelf] = useState(false);
  const [rows, setRows] = useState<OpeningStatRow[]>([]);
  const [loadingRows, setLoadingRows] = useState(false);

  const [selectedRow, setSelectedRow] = useState<OpeningStatRow | null>(null);
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<OpeningDetailSummary | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [examplePly, setExamplePly] = useState<number>(0);

  const colorFilter: 'both' | PlayerColor =
    viewTab === 'white' ? 'white' : viewTab === 'black' ? 'black' : 'both';

  const favoriteKeys = useMemo(
    () => new Set(settings.favoriteOpenings ?? []),
    [settings.favoriteOpenings]
  );

  const toggleFavorite = (key: string, evt: React.MouseEvent) => {
    evt.stopPropagation();
    const next = new Set(favoriteKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    void updateSettings({ favoriteOpenings: Array.from(next) });
  };

  // Precompute latest played timestamp per opening key for "Kürzlich" sorting
  const latestPlayedMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of games) {
      if (!g.isStandardVariant) continue;
      const key = `${g.eco}|${g.openingName || 'Unbekannte Eröffnung'}`;
      const prev = map.get(key) ?? 0;
      if (g.endTime > prev) map.set(key, g.endTime);
    }
    return map;
  }, [games]);

  // Fast persistent SQLite-cached opening statistics
  useEffect(() => {
    if (!window.sigmaApi || !settings.username) return;
    let active = true;
    setLoadingRows(true);
    void window.sigmaApi
      .getOpeningStatsCached(colorFilter)
      .then((res) => {
        if (active) setRows(res);
      })
      .finally(() => {
        if (active) setLoadingRows(false);
      });
    return () => {
      active = false;
    };
  }, [settings.username, colorFilter]);

  const sortedRows = useMemo(() => {
    let list = [...rows];
    if (viewTab === 'favorites') {
      list = list.filter((r) => favoriteKeys.has(r.key));
    } else if (viewTab === 'recent') {
      list.sort((a, b) => (latestPlayedMap.get(b.key) ?? 0) - (latestPlayedMap.get(a.key) ?? 0));
    } else {
      list.sort((a, b) => b.games - a.games || b.scoreRate - a.scoreRate);
    }
    return list;
  }, [rows, viewTab, favoriteKeys, latestPlayedMap]);

  const displayedRows = useMemo(
    () => (showAll || viewTab === 'favorites' ? sortedRows : sortedRows.slice(0, COMPACT_LIMIT)),
    [sortedRows, showAll, viewTab]
  );

  const activeEntry = useMemo(() => {
    if (selectedLibraryId) {
      return OPENING_ENCYCLOPEDIA.find((e) => e.id === selectedLibraryId) ?? null;
    }
    if (selectedRow) {
      return findEncyclopediaEntry(selectedRow.eco, selectedRow.openingName);
    }
    return null;
  }, [selectedRow, selectedLibraryId]);

  const exampleSteps = useMemo(() => {
    if (!activeEntry) return [];
    return buildExampleSteps(activeEntry.movesSan);
  }, [activeEntry]);

  // Set default view to the end of the theory opening when opening a modal, then allow stepping!
  useEffect(() => {
    if (exampleSteps.length > 0) {
      setExamplePly(exampleSteps.length - 1);
    } else {
      setExamplePly(0);
    }
  }, [exampleSteps]);

  // Fast SQLite-indexed detail loader (ZERO 5.3s PGN re-parsing!)
  useEffect(() => {
    if (!selectedRow || !window.sigmaApi) {
      setDetailData(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    void window.sigmaApi
      .getOpeningDetail(selectedRow.eco, selectedRow.openingName, colorFilter)
      .then((d) => {
        if (active) setDetailData(d);
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedRow, colorFilter]);

  const activeStep = exampleSteps[examplePly] ?? exampleSteps[0] ?? null;

  if (!hydrated) return null;
  if (!settings.username) return <DesktopOnboarding />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Meine Eröffnungen</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Kompakter Lernbereich für deine tatsächlich gespielten Eröffnungen — klicke eine Eröffnung für Erklärung & Beispielzüge.
          </p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-full bg-slate-900/6 p-1 text-xs dark:bg-white/10">
          {[
            { val: 'frequent' as const, label: 'Häufigste' },
            { val: 'white' as const, label: 'Weiß' },
            { val: 'black' as const, label: 'Schwarz' },
            { val: 'recent' as const, label: 'Kürzlich' },
            { val: 'favorites' as const, label: `Favoriten (${favoriteKeys.size})` },
          ].map((o) => (
            <button
              key={o.val}
              type="button"
              onClick={() => {
                setViewTab(o.val);
                setShowAll(false);
              }}
              className={`rounded-full px-3 py-1.5 font-semibold transition ${
                viewTab === o.val
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {/* Compact Personal Openings List */}
      <div className="glass-panel overflow-hidden rounded-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <BookOpen className="h-4 w-4 text-sky-600" />
            <span>
              {viewTab === 'favorites'
                ? 'Deine Favoriten'
                : showAll
                ? `Alle deine Eröffnungen (${sortedRows.length})`
                : `Top ${Math.min(COMPACT_LIMIT, sortedRows.length)} von ${sortedRows.length} gespielten Eröffnungen`}
            </span>
          </div>
          <Link to="/training" className="text-xs font-semibold text-[var(--accent)] hover:underline">
            Im Training üben →
          </Link>
        </div>

        {loadingRows && rows.length === 0 ? (
          <p className="p-8 text-center text-xs text-[var(--text-secondary)]">Lade deine Eröffnungen…</p>
        ) : displayedRows.length === 0 ? (
          <p className="p-8 text-center text-xs text-[var(--text-secondary)]">
            {viewTab === 'favorites'
              ? 'Noch keine Favoriten markiert — klicke auf das Stern-Symbol neben einer Eröffnung.'
              : 'Keine gespielten Eröffnungen in dieser Ansicht gefunden.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/3 text-[11px] font-semibold uppercase text-[var(--text-secondary)] dark:bg-white/4">
                <tr>
                  <th className="w-10 px-3 py-3 text-center">★</th>
                  <th className="px-4 py-3">Eröffnung</th>
                  <th className="px-4 py-3">Farbe</th>
                  <th className="px-4 py-3">Partien</th>
                  <th className="px-4 py-3">Gewinnquote</th>
                  <th className="px-4 py-3" title="Durchschnittlicher Centipawn-Verlust pro eigenem Zug (100 CP ≈ 1 Bauer)">Ø ACPL (CP)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {displayedRows.map((r) => {
                  const hasGuide = Boolean(findEncyclopediaEntry(r.eco, r.openingName));
                  const isFav = favoriteKeys.has(r.key);
                  return (
                    <tr
                      key={r.key}
                      onClick={() => { setSelectedLibraryId(null); setSelectedRow(r); }}
                      className="cursor-pointer hover:bg-sky-500/6 transition"
                    >
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={(e) => toggleFavorite(r.key, e)}
                          title={isFav ? 'Aus Favoriten entfernen' : 'Als Favorit merken'}
                          className={`rounded-lg p-1 transition ${
                            isFav ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold hover:text-[var(--accent)]">{r.openingName}</span>
                          <span className="font-mono text-[10px] text-[var(--text-secondary)]">{r.eco}</span>
                          {hasGuide && (
                            <span className="rounded-full bg-sky-500/12 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                              Guide
                            </span>
                          )}
                          {r.smallSample && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] text-amber-700 dark:text-amber-300">
                              <AlertCircle className="h-2.5 w-2.5" /> Wenige Partien
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                        {colorFilter === 'white' ? 'Weiß' : colorFilter === 'black' ? 'Schwarz' : 'Beide'}
                      </td>
                      <td className="px-4 py-2.5 font-semibold">
                        {r.games} <span className="font-normal text-[10px] text-[var(--text-secondary)]">({r.wins}S/{r.draws}R/{r.losses}N)</span>
                      </td>
                      <td className="px-4 py-2.5 font-semibold">{r.scoreRate.toFixed(1)} %</td>
                      <td className="px-4 py-2.5 font-mono text-[var(--text-secondary)]">
                        {r.avgAcpl !== null ? `${r.avgAcpl} CP` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {viewTab !== 'favorites' && sortedRows.length > COMPACT_LIMIT && (
          <div className="border-t border-[var(--border-subtle)] p-3 text-center">
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-1.5 text-xs font-semibold"
            >
              {showAll ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" /> Kompakte Ansicht (Top {COMPACT_LIMIT})
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" /> Alle meine Eröffnungen anzeigen ({sortedRows.length})
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Collapsible Theory Reference Shelf (secondary, never dominates!) */}
      <section className="glass-panel rounded-3xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowTheoryShelf((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-3.5 text-left text-xs font-semibold hover:bg-slate-900/3 dark:hover:bg-white/4"
        >
          <span>Theorie-Beispielbibliothek anzeigen ({OPENING_ENCYCLOPEDIA.length} Grundlagen-Eröffnungen)</span>
          {showTheoryShelf ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {showTheoryShelf && (
          <div className="grid gap-2.5 border-t border-[var(--border-subtle)] p-5 sm:grid-cols-2 lg:grid-cols-4">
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
        )}
      </section>

      {/* Detail Modal with Interactive Step-by-Step Board */}
      {(selectedRow || selectedLibraryId) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="glass-panel flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white/95 dark:bg-slate-900/95">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
              <div>
                <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                  {selectedRow
                    ? `${selectedRow.eco} · Eigene Bilanz: ${selectedRow.games} Partien (${selectedRow.scoreRate.toFixed(1)}%)`
                    : 'Allgemeines Theoriebeispiel'}
                </div>
                <h2 className="text-lg font-bold">{activeEntry?.title ?? selectedRow?.openingName}</h2>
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
              {activeEntry && activeStep ? (
                <div className="grid gap-6 md:grid-cols-[270px_1fr]">
                  <div className="space-y-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-600">
                      Theoriebeispiel (Schritt für Schritt)
                    </div>
                    <ChessBoard
                      fen={activeStep.fen}
                      lastMove={activeStep.lastMove}
                      showCoordinates={true}
                      theme={settings.boardTheme}
                    />
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/5 px-2 py-1.5 dark:bg-white/8">
                      <button
                        type="button"
                        disabled={examplePly <= 0}
                        onClick={() => setExamplePly(0)}
                        className="rounded-lg p-1.5 hover:bg-slate-900/8 disabled:opacity-30"
                        title="Start"
                      >
                        <ChevronsLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={examplePly <= 0}
                        onClick={() => setExamplePly((p) => Math.max(0, p - 1))}
                        className="rounded-lg p-1.5 hover:bg-slate-900/8 disabled:opacity-30"
                        title="Zurück"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-mono text-[11px] font-semibold">
                        {examplePly} / {exampleSteps.length - 1}
                      </span>
                      <button
                        type="button"
                        disabled={examplePly >= exampleSteps.length - 1}
                        onClick={() => setExamplePly((p) => Math.min(exampleSteps.length - 1, p + 1))}
                        className="rounded-lg p-1.5 hover:bg-slate-900/8 disabled:opacity-30"
                        title="Vorwärts"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={examplePly >= exampleSteps.length - 1}
                        onClick={() => setExamplePly(exampleSteps.length - 1)}
                        className="rounded-lg p-1.5 hover:bg-slate-900/8 disabled:opacity-30"
                        title="Ende"
                      >
                        <ChevronsRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="rounded-xl bg-sky-500/8 p-2.5 text-[11px] text-[var(--text-primary)]">
                      {examplePly === 0
                        ? 'Ausgangsstellung — klicke auf Vorwärts, um jeden Eröffnungszug einzeln zu verfolgen.'
                        : explainMoveFallback(examplePly, activeStep.san)}
                    </div>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {exampleSteps.slice(1).map((s) => (
                        <button
                          key={s.ply}
                          type="button"
                          onClick={() => setExamplePly(s.ply)}
                          className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] transition ${
                            examplePly === s.ply
                              ? 'bg-[var(--accent)] text-white font-bold'
                              : 'bg-slate-900/5 hover:bg-slate-900/12 dark:bg-white/8'
                          }`}
                        >
                          {s.ply % 2 === 1 ? `${Math.ceil(s.ply / 2)}.` : ''}
                          {s.san}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-bold">1. Was ist das für eine Eröffnung?</h3>
                      <p className="mt-1 text-[var(--text-secondary)]">{activeEntry.whatIsIt}</p>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">2. Strategische Ziele</h3>
                      <ul className="mt-1 list-disc pl-4 space-y-1 text-[var(--text-secondary)]">
                        {activeEntry.goals.map((g, i) => <li key={i}>{g}</li>)}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">3. Spielweise & Entwicklungspläne</h3>
                      <ul className="mt-1 list-disc pl-4 space-y-1 text-[var(--text-secondary)]">
                        {activeEntry.howToPlay.map((h, i) => <li key={i}>{h}</li>)}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">4. Häufige Fehler & Motive</h3>
                      <ul className="mt-1 list-disc pl-4 space-y-1 text-[var(--text-secondary)]">
                        {activeEntry.commonMistakes.map((m, i) => <li key={i}>{m}</li>)}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">5. Typische Varianten</h3>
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
                  Für diese spezifische Untervariante ist noch kein eigener Lexikonartikel hinterlegt — wir erfinden keine Theorietexte. Deine eigenen realen Partiedaten stehen direkt darunter.
                </p>
              )}

              {selectedRow && (
                <div className="border-t border-[var(--border-subtle)] pt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold">Deine eigenen real gespielten Partien</h3>
                    {loadingDetail && <span className="text-[11px] text-[var(--text-secondary)]">Lade…</span>}
                  </div>

                  {detailData && (
                    <>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
                          <div className="text-[11px] text-[var(--text-secondary)]">Bilanz</div>
                          <div className="mt-1 text-base font-bold">
                            {detailData.wins}S · {detailData.draws}R · {detailData.losses}N
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            {detailData.scoreRate.toFixed(1)}% Punktequote
                            {selectedRow.smallSample ? ' (kleine Stichprobe)' : ''}
                          </div>
                        </div>
                        <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
                          <div className="text-[11px] text-[var(--text-secondary)]">Eröffnungsfehler (analysiert)</div>
                          <div className="mt-1 text-base font-bold text-rose-600">
                            {detailData.openingMistakes} Fehler · {detailData.openingBlunders} Blunder
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            aus {detailData.analyzedGames} analysierten Partien
                          </div>
                        </div>
                        <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
                          <div className="text-[11px] text-[var(--text-secondary)]">Ø eigenes Rating</div>
                          <div className="mt-1 text-base font-bold">{detailData.avgUserRating ?? '—'}</div>
                        </div>
                      </div>

                      {detailData.topSequences.length > 0 && (
                        <div>
                          <div className="font-semibold mb-1">Deine häufigsten Zugfolgen:</div>
                          <div className="space-y-1">
                            {detailData.topSequences.map((seq) => (
                              <div
                                key={seq.sequence}
                                className="flex justify-between rounded-xl bg-slate-900/4 px-3 py-1.5 font-mono text-[11px] dark:bg-white/6"
                              >
                                <span>{seq.sequence}</span>
                                <span className="font-sans font-semibold">{seq.count}×</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {detailData.goodGames.length > 0 && (
                        <div>
                          <div className="font-semibold mb-1">Konkrete eigene Partien zum Nachspielen:</div>
                          <div className="flex flex-wrap gap-2">
                            {detailData.goodGames.map((g) => (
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
                    </>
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
