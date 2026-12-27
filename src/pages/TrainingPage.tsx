import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  CheckCircle2,
  Cpu,
  GraduationCap,
  Info,
  RefreshCw,
  SkipForward,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';
import { DesktopOnboarding } from '@/components/onboarding/DesktopOnboarding';
import { ChessBoard, type BoardArrow } from '@/components/chess/ChessBoard';
import { applyTrainerReview, type TrainerDifficulty } from '@/lib/openings/trainerBuilder';
import { formatScore } from '@/lib/chess/evalMath';
import type {
  EngineScore,
  PlayerColor,
  TrainerCard,
  TrainerStatsSummary,
  TrainingDiagnostics,
} from '@/types/chess';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PAGE_SIZE = 15; // Never load all 2,340+ positions into React state at once!

const EMPTY_STATS: TrainerStatsSummary = {
  total: 0,
  due: 0,
  mistakes: 0,
  openings: 0,
  endgames: 0,
  totalAttempts: 0,
  totalSuccesses: 0,
  hitRate: 0,
};

export const TrainingPage: React.FC = () => {
  const { hydrated, settings, pushToast } = useDesktop();

  // Only holds a tiny active window (<= 15 cards) in memory!
  const [pageCards, setPageCards] = useState<TrainerCard[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [pageOffset, setPageOffset] = useState(0);
  const [localIdx, setLocalIdx] = useState(0);
  const [stats, setStats] = useState<TrainerStatsSummary>(EMPTY_STATS);
  const [diagnostics, setDiagnostics] = useState<TrainingDiagnostics | null>(null);

  const [loadingPage, setLoadingPage] = useState(false);
  const [building, setBuilding] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mode, setMode] = useState<'all' | 'mistakes' | 'opening' | 'endgame'>('all');
  const [difficulty, setDifficulty] = useState<TrainerDifficulty>('intermediate');
  const [colorFilter, setColorFilter] = useState<'both' | PlayerColor>('both');
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const [feedback, setFeedback] = useState<{
    status: 'correct' | 'suboptimal' | 'wrong';
    title: string;
    detail: string;
  } | null>(null);

  const [hintLoading, setHintLoading] = useState(false);
  const [engineHint, setEngineHint] = useState<{
    bestUci: string | null;
    bestSan: string | null;
    score: EngineScore;
    depth: number;
  } | null>(null);

  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void window.sigmaApi?.stopLiveEval();
    };
  }, []);

  const loadPage = useCallback(
    async (
      offset: number,
      nextMode: typeof mode,
      nextDifficulty: TrainerDifficulty,
      nextColor: typeof colorFilter
    ) => {
      if (!window.sigmaApi || !settings.username) return;
      setLoadingPage(true);
      setLoadError(null);
      try {
        const res = await window.sigmaApi.getTrainerCardsPage({
          mode: nextMode,
          difficulty: nextDifficulty,
          colorFilter: nextColor,
          offset,
          limit: PAGE_SIZE,
        });
        if (!mountedRef.current) return;
        setPageCards(res.cards);
        setTotalMatching(res.totalMatching);
        setPageOffset(offset);
        setLocalIdx(0);
        setStats(res.stats);
        setFeedback(null);
        setEngineHint(null);
      } catch (err) {
        if (!mountedRef.current) return;
        setLoadError(err instanceof Error ? err.message : 'Trainingspositionen konnten nicht geladen werden.');
      } finally {
        if (mountedRef.current) setLoadingPage(false);
      }
    },
    [settings.username]
  );

  // Fast initial mount: fetches 1 small page (15 cards) + instant cached SQL counts (< 5 ms!)
  useEffect(() => {
    if (!window.sigmaApi || !settings.username) return;
    void loadPage(0, mode, difficulty, colorFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.username, mode, difficulty, colorFilter]);

  // Only load diagnostics lazily when user toggles it open
  const toggleDiagnostics = async () => {
    const next = !showDiagnostics;
    setShowDiagnostics(next);
    if (next && !diagnostics && window.sigmaApi) {
      try {
        const d = await window.sigmaApi.getTrainingDiagnostics();
        if (mountedRef.current) setDiagnostics(d);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Diagnose konnte nicht geladen werden.', 'warning');
      }
    }
  };

  const rebuild = useCallback(async () => {
    if (!window.sigmaApi) return;
    setBuilding(true);
    try {
      const res = await window.sigmaApi.rebuildTrainerCards();
      if (!mountedRef.current) return;
      setStats(res.stats);
      setDiagnostics(res.diagnostics);
      await loadPage(0, mode, difficulty, colorFilter);
      pushToast(
        `Training aktualisiert: ${res.stats.total} Positionen aus ${res.diagnostics.processedGames} Partien.`,
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Fehler beim Aufbau des Trainings.', 'error');
    } finally {
      if (mountedRef.current) setBuilding(false);
    }
  }, [loadPage, mode, difficulty, colorFilter, pushToast]);

  const activeCard = pageCards[localIdx] ?? null;

  const arrows = useMemo<BoardArrow[]>(() => {
    if (engineHint?.bestUci && engineHint.bestUci.length >= 4) {
      return [{ from: engineHint.bestUci.slice(0, 2), to: engineHint.bestUci.slice(2, 4), color: 'rgba(16, 185, 129, 0.9)' }];
    }
    if (feedback && feedback.status !== 'correct' && activeCard) {
      const uci = activeCard.bestEngineMoveUci ?? activeCard.expectedMoves[0]?.uci;
      if (uci && uci.length >= 4) {
        return [{ from: uci.slice(0, 2), to: uci.slice(2, 4), color: 'rgba(16, 185, 129, 0.9)' }];
      }
    }
    return [];
  }, [engineHint, feedback, activeCard]);

  const handleMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
    if (!activeCard) return false;
    try {
      const chess = new Chess(activeCard.fen);
      const applied = chess.move({ from, to, promotion });
      if (!applied) return false;

      const uci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;
      const isEngineBest = Boolean(activeCard.bestEngineMoveUci) && activeCard.bestEngineMoveUci === uci;
      const matchEntry = activeCard.expectedMoves.find((m) => m.uci === uci);

      let outcome: 'correct' | 'suboptimal' | 'wrong';
      let title: string;
      let detail: string;

      if (
        isEngineBest ||
        (activeCard.kind === 'opening' &&
          matchEntry &&
          matchEntry === activeCard.expectedMoves[0] &&
          activeCard.mistakeCount === 0)
      ) {
        outcome = 'correct';
        title = 'Stark! Richtige Entscheidung';
        detail = isEngineBest
          ? `${applied.san} ist der beste Stockfish-Zug in dieser Stellung.`
          : `${applied.san} ist deine häufigste Repertoire-Fortsetzung.`;
      } else if (matchEntry && matchEntry.count > 0) {
        outcome = 'suboptimal';
        title = 'Spielbar, aber nicht optimal';
        detail = `Du hast ${applied.san} gespielt. Besser empfohlen: ${activeCard.bestEngineMoveSan ?? activeCard.expectedMoves[0]?.san ?? '—'}.`;
      } else {
        outcome = 'wrong';
        title = 'Nicht der Zielzug';
        detail =
          activeCard.explanation ||
          `Du hast ${applied.san} gespielt. Empfohlen in dieser Position: ${activeCard.bestEngineMoveSan ?? activeCard.expectedMoves[0]?.san ?? '—'}.`;
      }

      setFeedback({ status: outcome, title, detail });
      const updated = applyTrainerReview(activeCard, outcome);
      setPageCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setStats((prev) => {
        const nextAttempts = prev.totalAttempts + 1;
        const nextSuccess = prev.totalSuccesses + (outcome === 'correct' ? 1 : 0);
        return {
          ...prev,
          totalAttempts: nextAttempts,
          totalSuccesses: nextSuccess,
          hitRate: nextAttempts > 0 ? Math.round((nextSuccess / nextAttempts) * 100) : 0,
        };
      });
      void window.sigmaApi?.saveTrainerCard(updated);
      return true;
    } catch {
      pushToast('Ungültige Trainingsstellung übersprungen.', 'warning');
      return false;
    }
  };

  const handleNext = () => {
    setFeedback(null);
    setEngineHint(null);
    if (localIdx + 1 < pageCards.length) {
      setLocalIdx((i) => i + 1);
    } else {
      const nextOffset = pageOffset + PAGE_SIZE;
      if (nextOffset < totalMatching) {
        void loadPage(nextOffset, mode, difficulty, colorFilter);
      } else {
        void loadPage(0, mode, difficulty, colorFilter);
      }
    }
  };

  const requestHint = async () => {
    if (!activeCard || !window.sigmaApi) return;
    setHintLoading(true);
    try {
      const res = await window.sigmaApi.evaluatePositionLive(activeCard.fen, { depth: 11, multiPv: 1 });
      if (!mountedRef.current) return;
      setEngineHint({
        bestUci: res.bestMoveUci,
        bestSan: res.bestMoveSan,
        score: res.score,
        depth: res.depth,
      });
    } catch (err) {
      if (mountedRef.current) {
        pushToast(err instanceof Error ? err.message : 'Stockfish-Tipp fehlgeschlagen.', 'error');
      }
    } finally {
      if (mountedRef.current) setHintLoading(false);
    }
  };

  if (!hydrated) return null;
  if (!settings.username) return <DesktopOnboarding />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Training & Eigene Fehler</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {stats.total} Positionen verfügbar (paginiert geladen — kein Einfrieren, alle Positionen bleiben erhalten).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void toggleDiagnostics()}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold"
          >
            <Info className="h-3.5 w-3.5" />
            Diagnose {showDiagnostics ? 'ausblenden' : 'anzeigen'}
          </button>
          <button
            type="button"
            disabled={building}
            onClick={() => void rebuild()}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-45"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${building ? 'animate-spin' : ''}`} />
            {building ? 'Baut neu auf…' : 'Neu aufbauen'}
          </button>
        </div>
      </div>

      {/* Diagnostic Panel (cached SQLite — ZERO 21-second freeze!) */}
      {showDiagnostics && diagnostics && (
        <section className="glass-panel rounded-3xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Trainings-Diagnose (gecached in SQLite)</span>
            <span className="text-[11px] text-[var(--text-secondary)]">Trefferquote: {stats.hitRate} %</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Importiert</div>
              <div className="text-lg font-bold">{diagnostics.importedGames}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Geeignet</div>
              <div className="text-lg font-bold text-emerald-600">{diagnostics.eligibleGames}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Analysiert</div>
              <div className="text-lg font-bold text-sky-600">{diagnostics.analyzedGames}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Verarbeitet</div>
              <div className="text-lg font-bold">{diagnostics.processedGames}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Positionen gesamt</div>
              <div className="text-lg font-bold">{diagnostics.totalCards}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Fällig</div>
              <div className="text-lg font-bold text-amber-600">{stats.due}</div>
            </div>
          </div>

          {diagnostics.excludedReasons.length > 0 ? (
            <div className="rounded-2xl bg-amber-500/8 p-3 text-[11px] text-amber-800 dark:text-amber-200 space-y-1">
              <div className="font-semibold">Ausgeschlossene Partien (mit Begründung):</div>
              {diagnostics.excludedReasons.map((r) => (
                <div key={r.reason}>
                  • <strong>{r.count}×</strong> {r.reason}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
              Alle {diagnostics.eligibleGames} geeigneten Partien werden vollständig berücksichtigt.
            </div>
          )}
        </section>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 text-xs">
        <div className="flex gap-1 rounded-full bg-slate-900/6 p-1 dark:bg-white/10">
          {[
            { val: 'all' as const, label: `Alle (${stats.total})` },
            { val: 'mistakes' as const, label: `Eigene Fehler (${stats.mistakes})` },
            { val: 'opening' as const, label: `Eröffnungen (${stats.openings})` },
            { val: 'endgame' as const, label: `Endspiele (${stats.endgames})` },
          ].map((m) => (
            <button
              key={m.val}
              type="button"
              onClick={() => setMode(m.val)}
              className={`rounded-full px-3 py-1.5 font-semibold ${
                mode === m.val
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value as TrainerDifficulty)}
          className="glass-pill rounded-full px-3.5 py-1.5 font-semibold"
        >
          <option value="beginner">Einsteiger</option>
          <option value="intermediate">Mittel</option>
          <option value="advanced">Schwer</option>
        </select>

        <select
          value={colorFilter}
          onChange={(e) => setColorFilter(e.target.value as 'both' | PlayerColor)}
          className="glass-pill rounded-full px-3.5 py-1.5 font-semibold"
        >
          <option value="both">Beide Farben</option>
          <option value="white">Weiß</option>
          <option value="black">Schwarz</option>
        </select>

        <span className="ml-auto text-[11px] text-[var(--text-secondary)]">
          Position {totalMatching > 0 ? pageOffset + localIdx + 1 : 0} / {totalMatching}
        </span>
      </div>

      {loadError && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
          {loadError}
        </div>
      )}

      {/* Stage */}
      {loadingPage ? (
        <div className="h-[460px] animate-pulse rounded-3xl bg-slate-200/50 dark:bg-slate-800/40" />
      ) : !activeCard ? (
        <div className="glass-panel rounded-3xl p-10 text-center">
          <GraduationCap className="mx-auto h-10 w-10 text-sky-600/70" />
          <h2 className="mt-3 text-base font-semibold">Keine passenden Trainingspositionen</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Wähle einen anderen Filter oder klicke auf „Neu aufbauen“, um Positionen aus deinen analysierten Partien zu erzeugen.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(320px,520px)_1fr]">
          <ChessBoard
            fen={activeCard.fen || START_FEN}
            orientation={activeCard.userColor}
            arrows={arrows}
            interactive
            onMove={handleMove}
            showCoordinates={settings.showCoordinates}
            theme={settings.boardTheme}
            evalScore={engineHint?.score ?? activeCard.evalBefore ?? null}
            showEvalBar={Boolean(engineHint || feedback)}
          />

          <div className="space-y-4">
            <div className="glass-panel rounded-3xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-sky-600">
                    {activeCard.kind === 'opening'
                      ? 'Eröffnungstraining'
                      : activeCard.kind === 'endgame'
                      ? 'Endspiel-Aufgabe'
                      : activeCard.kind === 'defense'
                      ? 'Verteidigungs-Aufgabe'
                      : 'Taktik / Eigener Fehler'}
                  </span>
                  <h2 className="text-lg font-bold">{activeCard.openingName}</h2>
                </div>
                {activeCard.mistakeCount > 0 && (
                  <span className="rounded-full bg-rose-500/12 px-3 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                    {activeCard.mistakeCount}× Fehlerstelle
                  </span>
                )}
              </div>

              <div className="rounded-2xl bg-slate-900/4 px-3.5 py-2.5 text-xs font-mono text-[var(--text-secondary)] dark:bg-white/6">
                {activeCard.userColor === 'white' ? 'Weiß' : 'Schwarz'} am Zug (Zug {activeCard.moveNumber})
                {activeCard.moveHistorySan.length > 0 ? ` · Vorher: ${activeCard.moveHistorySan.join(' ')}` : ''}
              </div>

              <p className="text-xs text-[var(--text-secondary)]">
                Spiele deinen besten Zug auf dem Schachbrett. Diese Stellung stammt aus{' '}
                <strong>{activeCard.sourceGameIds.length}</strong> deiner echten importierten Partien.
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={hintLoading}
                  onClick={() => void requestHint()}
                  className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <Cpu className="h-3.5 w-3.5 text-sky-600" />
                  {hintLoading ? 'Stockfish rechnet…' : 'Stockfish-Tipp'}
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white"
                >
                  <SkipForward className="h-3.5 w-3.5" /> Nächste Aufgabe
                </button>
              </div>
            </div>

            {engineHint && (
              <div className="glass-panel rounded-3xl p-4 text-xs border-sky-500/25">
                <div className="flex items-center gap-2 font-semibold text-sky-700 dark:text-sky-300">
                  <Sparkles className="h-4 w-4" />
                  Stockfish-Tipp: {engineHint.bestSan ?? engineHint.bestUci} ({formatScore(engineHint.score)}, Tiefe {engineHint.depth})
                </div>
              </div>
            )}

            {feedback && (
              <div
                className={`glass-panel rounded-3xl p-5 text-xs border ${
                  feedback.status === 'correct'
                    ? 'border-emerald-500/30 bg-emerald-500/8'
                    : feedback.status === 'suboptimal'
                    ? 'border-amber-500/30 bg-amber-500/8'
                    : 'border-rose-500/30 bg-rose-500/8'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {feedback.status === 'correct' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <XCircle
                      className={`h-4 w-4 ${feedback.status === 'suboptimal' ? 'text-amber-600' : 'text-rose-600'}`}
                    />
                  )}
                  <span>{feedback.title}</span>
                </div>
                <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">{feedback.detail}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
