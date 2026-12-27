import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
  applyTrainerReview,
  selectCardsForSession,
  type TrainerDifficulty,
} from '@/lib/openings/trainerBuilder';
import { formatScore } from '@/lib/chess/evalMath';
import type { EngineScore, PlayerColor, TrainerCard, TrainingDiagnostics } from '@/types/chess';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const TrainingPage: React.FC = () => {
  const { hydrated, settings, games, pushToast } = useDesktop();

  const [cards, setCards] = useState<TrainerCard[]>([]);
  const [diagnostics, setDiagnostics] = useState<TrainingDiagnostics | null>(null);
  const [building, setBuilding] = useState(false);
  const [mode, setMode] = useState<'all' | 'mistakes' | 'opening' | 'endgame'>('all');
  const [difficulty, setDifficulty] = useState<TrainerDifficulty>('intermediate');
  const [colorFilter, setColorFilter] = useState<'both' | PlayerColor>('both');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [showDiagnostics, setShowDiagnostics] = useState(true);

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

  const rebuild = useCallback(async () => {
    if (!window.sigmaApi) return;
    setBuilding(true);
    try {
      const res = await window.sigmaApi.rebuildTrainerCards();
      setCards(res.cards);
      setDiagnostics(res.diagnostics);
      setCurrentIdx(0);
      setFeedback(null);
      setEngineHint(null);
      setNowTs(Date.now());
      pushToast(
        `Training aktualisiert: ${res.cards.length} Positionen aus ${res.diagnostics.processedGames} Partien.`,
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Fehler beim Aufbau des Trainings.', 'error');
    } finally {
      setBuilding(false);
    }
  }, [pushToast]);

  useEffect(() => {
    let active = true;
    if (!window.sigmaApi || !settings.username) return;
    void (async () => {
      const [saved, diag] = await Promise.all([
        window.sigmaApi!.getTrainerCards(),
        window.sigmaApi!.getTrainingDiagnostics(),
      ]);
      if (!active) return;
      setDiagnostics(diag);
      // Automatically rebuild if games were imported/analyzed and no cards exist yet or game count diverged
      if (saved.length === 0 && games.length > 0) {
        const built = await window.sigmaApi!.rebuildTrainerCards();
        if (!active) return;
        setCards(built.cards);
        setDiagnostics(built.diagnostics);
      } else {
        setCards(saved);
      }
    })();
    return () => {
      active = false;
    };
  }, [settings.username, games.length]);

  const deck = useMemo(
    () => selectCardsForSession(cards, { mode, difficulty, colorFilter, nowTs }),
    [cards, mode, difficulty, colorFilter, nowTs]
  );

  const activeCard = deck[currentIdx % Math.max(1, deck.length)] ?? null;

  const stats = useMemo(() => {
    const due = cards.filter((c) => c.nextDueAt <= nowTs).length;
    const totalAttempts = cards.reduce((s, c) => s + c.attempts, 0);
    const totalSuccess = cards.reduce((s, c) => s + c.successes, 0);
    return {
      total: cards.length,
      due,
      mistakes: cards.filter((c) => c.kind === 'mistake_tactic' || c.kind === 'defense').length,
      openings: cards.filter((c) => c.kind === 'opening').length,
      endgames: cards.filter((c) => c.kind === 'endgame').length,
      hitRate: totalAttempts > 0 ? Math.round((totalSuccess / totalAttempts) * 100) : 0,
    };
  }, [cards, nowTs]);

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
    const chess = new Chess(activeCard.fen);
    const applied = chess.move({ from, to, promotion });
    if (!applied) return false;

    const uci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;
    const isEngineBest = Boolean(activeCard.bestEngineMoveUci) && activeCard.bestEngineMoveUci === uci;
    const matchEntry = activeCard.expectedMoves.find((m) => m.uci === uci);

    let outcome: 'correct' | 'suboptimal' | 'wrong';
    let title: string;
    let detail: string;

    if (isEngineBest || (activeCard.kind === 'opening' && matchEntry && matchEntry === activeCard.expectedMoves[0] && activeCard.mistakeCount === 0)) {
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
    setNowTs(Date.now());
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    void window.sigmaApi?.saveTrainerCard(updated);
    return true;
  };

  const requestHint = async () => {
    if (!activeCard || !window.sigmaApi) return;
    setHintLoading(true);
    try {
      const res = await window.sigmaApi.evaluatePositionLive(activeCard.fen, { depth: 13, multiPv: 1 });
      setEngineHint({
        bestUci: res.bestMoveUci,
        bestSan: res.bestMoveSan,
        score: res.score,
        depth: res.depth,
      });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Stockfish-Tipp fehlgeschlagen.', 'error');
    } finally {
      setHintLoading(false);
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
            Verarbeitet sämtliche geeigneten importierten Partien — inkl. Eröffnungen, Taktik-, Verteidigungs- und Endspiel-Aufgaben.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowDiagnostics((v) => !v)}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold"
          >
            <Info className="h-3.5 w-3.5" />
            Diagnose {showDiagnostics ? 'ausblenden' : 'anzeigen'}
          </button>
          <button
            type="button"
            disabled={building || games.length === 0}
            onClick={() => void rebuild()}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-45"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${building ? 'animate-spin' : ''}`} />
            Aus allen Partien neu aufbauen
          </button>
        </div>
      </div>

      {/* Diagnostic Panel (Transparent Verification!) */}
      {showDiagnostics && diagnostics && (
        <section className="glass-panel rounded-3xl p-4 space-y-3 text-xs">
          <div className="font-semibold">Trainings-Diagnose (Datenbasis-Prüfung)</div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Importierte Partien</div>
              <div className="text-lg font-bold">{diagnostics.importedGames}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Geeignete Partien</div>
              <div className="text-lg font-bold text-emerald-600">{diagnostics.eligibleGames}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Analysierte Partien</div>
              <div className="text-lg font-bold text-sky-600">{diagnostics.analyzedGames}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Verarbeitete Partien</div>
              <div className="text-lg font-bold">{diagnostics.processedGames}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Trainingspositionen</div>
              <div className="text-lg font-bold">{diagnostics.totalCards}</div>
            </div>
            <div className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6">
              <div className="text-[10px] text-[var(--text-secondary)]">Trefferquote</div>
              <div className="text-lg font-bold text-emerald-600">{stats.hitRate} %</div>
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
              Alle {diagnostics.eligibleGames} importierten Partien wurden vollständig ohne Auslassungen berücksichtigt.
            </div>
          )}
        </section>
      )}

      {/* Mode & Filters */}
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
              onClick={() => { setMode(m.val); setCurrentIdx(0); setFeedback(null); setEngineHint(null); }}
              className={`rounded-full px-3 py-1.5 font-semibold ${
                mode === m.val ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white' : 'text-[var(--text-secondary)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <select
          value={difficulty}
          onChange={(e) => { setDifficulty(e.target.value as TrainerDifficulty); setCurrentIdx(0); setFeedback(null); }}
          className="glass-pill rounded-full px-3.5 py-1.5 font-semibold"
        >
          <option value="beginner">Einsteiger</option>
          <option value="intermediate">Mittel</option>
          <option value="advanced">Schwer</option>
        </select>

        <select
          value={colorFilter}
          onChange={(e) => { setColorFilter(e.target.value as 'both' | PlayerColor); setCurrentIdx(0); setFeedback(null); }}
          className="glass-pill rounded-full px-3.5 py-1.5 font-semibold"
        >
          <option value="both">Beide Farben</option>
          <option value="white">Weiß</option>
          <option value="black">Schwarz</option>
        </select>
      </div>

      {/* Stage */}
      {!activeCard ? (
        <div className="glass-panel rounded-3xl p-10 text-center">
          <GraduationCap className="mx-auto h-10 w-10 text-sky-600/70" />
          <h2 className="mt-3 text-base font-semibold">Keine passenden Trainingspositionen in diesem Filter</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Klicke auf „Aus allen Partien neu aufbauen“ oder lasse weitere Partien von Stockfish analysieren, um Fehler-/Endspiel-Aufgaben zu erhalten.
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
                  onClick={() => { setFeedback(null); setEngineHint(null); setCurrentIdx((i) => i + 1); }}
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
                    <XCircle className={`h-4 w-4 ${feedback.status === 'suboptimal' ? 'text-amber-600' : 'text-rose-600'}`} />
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
