'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  CheckCircle2,
  Cpu,
  GraduationCap,
  RefreshCw,
  SkipForward,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useApp } from '@/components/providers/AppProvider';
import { OnboardingCard } from '@/components/onboarding/OnboardingCard';
import { ChessBoard, type BoardArrow } from '@/components/chess/ChessBoard';
import {
  applyTrainerReview,
  buildTrainerCardsFromGames,
  selectCardsForDifficulty,
  type TrainerDifficulty,
} from '@/lib/openings/trainerBuilder';
import {
  getTrainerCardsForUser,
  saveTrainerCards,
  updateTrainerCard,
} from '@/lib/storage/db';
import { StockfishClient } from '@/lib/engine/stockfishClient';
import { uciMoveToSan } from '@/lib/engine/uciParser';
import { formatScore } from '@/lib/chess/evalMath';
import type { EngineScore, PlayerColor, TrainerCard } from '@/types/chess';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export default function TrainingPage() {
  const { hydrated, settings, games, analysesByGameId, pushToast } = useApp();

  const [cards, setCards] = useState<TrainerCard[]>([]);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [building, setBuilding] = useState(false);
  const [difficulty, setDifficulty] = useState<TrainerDifficulty>('intermediate');
  const [colorFilter, setColorFilter] = useState<'both' | PlayerColor>('both');
  const [currentIdx, setCurrentIdx] = useState(0);

  const [feedback, setFeedback] = useState<{
    status: 'correct' | 'suboptimal' | 'wrong';
    title: string;
    detail: string;
    playedSan: string;
  } | null>(null);

  const [hintLoading, setHintLoading] = useState(false);
  const [engineHint, setEngineHint] = useState<{
    bestUci: string | null;
    bestSan: string | null;
    score: EngineScore;
    depth: number;
  } | null>(null);

  const clientRef = useRef<StockfishClient | null>(null);

  const rebuildCards = useCallback(async () => {
    if (!settings.username || games.length === 0) return;
    setBuilding(true);
    try {
      const existing = await getTrainerCardsForUser(settings.username);
      const generated = buildTrainerCardsFromGames(games, analysesByGameId, existing, {
        maxPly: 14,
        minVisits: games.length >= 20 ? 2 : 1,
      });
      await saveTrainerCards(generated);
      setCards(generated);
      setCurrentIdx(0);
      setFeedback(null);
      setEngineHint(null);
      pushToast(`Repertoire aktualisiert: ${generated.length} Trainingspositionen.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Fehler beim Aufbau des Trainings.', 'error');
    } finally {
      setBuilding(false);
    }
  }, [settings.username, games, analysesByGameId, pushToast]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!settings.username) return;
      const saved = await getTrainerCardsForUser(settings.username);
      if (!active) return;
      if (saved.length > 0) {
        setCards(saved);
      } else if (games.length > 0) {
        const generated = buildTrainerCardsFromGames(games, analysesByGameId, [], {
          maxPly: 14,
          minVisits: games.length >= 20 ? 2 : 1,
        });
        await saveTrainerCards(generated);
        if (active) setCards(generated);
      }
    };
    void load();
    return () => {
      active = false;
      clientRef.current?.dispose();
    };
  }, [settings.username, games, analysesByGameId]);

  const deck = useMemo(
    () => selectCardsForDifficulty(cards, difficulty, colorFilter),
    [cards, difficulty, colorFilter]
  );

  const activeCard = deck[currentIdx % Math.max(1, deck.length)] ?? null;

  const progressSummary = useMemo(() => {
    const dueCount = cards.filter((c) => c.nextDueAt <= nowTs).length;
    const mistakeCards = cards.filter((c) => c.mistakeCount > 0).length;
    const totalAttempts = cards.reduce((s, c) => s + c.attempts, 0);
    const totalSuccesses = cards.reduce((s, c) => s + c.successes, 0);
    return {
      total: cards.length,
      dueCount,
      mistakeCards,
      hitRate: totalAttempts > 0 ? Math.round((totalSuccesses / totalAttempts) * 100) : 0,
    };
  }, [cards, nowTs]);

  const arrows = useMemo<BoardArrow[]>(() => {
    const list: BoardArrow[] = [];
    if (engineHint?.bestUci && engineHint.bestUci.length >= 4) {
      list.push({
        from: engineHint.bestUci.slice(0, 2),
        to: engineHint.bestUci.slice(2, 4),
        color: 'rgba(16, 185, 129, 0.88)',
      });
    } else if (feedback && feedback.status !== 'correct' && activeCard) {
      const target = activeCard.bestEngineMoveUci ?? activeCard.expectedMoves[0]?.uci;
      if (target && target.length >= 4) {
        list.push({
          from: target.slice(0, 2),
          to: target.slice(2, 4),
          color: 'rgba(16, 185, 129, 0.88)',
        });
      }
    }
    return list;
  }, [engineHint, feedback, activeCard]);

  const handleMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
    if (!activeCard) return false;
    const chess = new Chess(activeCard.fen);
    const applied = chess.move({ from, to, promotion });
    if (!applied) return false;

    const uci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;
    const isEngineBest =
      Boolean(activeCard.bestEngineMoveUci) && activeCard.bestEngineMoveUci === uci;
    const matchEntry = activeCard.expectedMoves.find((m) => m.uci === uci);

    let outcome: 'correct' | 'suboptimal' | 'wrong';
    let title: string;
    let detail: string;

    if (isEngineBest || (matchEntry && matchEntry === activeCard.expectedMoves[0] && activeCard.mistakeCount === 0)) {
      outcome = 'correct';
      title = 'Stark! Passender Repertoire-Zug';
      detail = isEngineBest
        ? `${applied.san} stimmt mit der Stockfish-Empfehlung überein.`
        : `${applied.san} ist dein häufigster Zug in dieser Stellung (${matchEntry?.winRate ?? 0}% Punktequote).`;
    } else if (matchEntry && matchEntry.count > 0) {
      outcome = 'suboptimal';
      const rec = activeCard.bestEngineMoveSan ?? activeCard.expectedMoves[0]?.san;
      title = 'Spielbar, aber nicht deine Top-Wahl';
      detail = `Du hast ${applied.san} gespielt. Besser/häufiger empfohlen: ${rec ?? '—'}.`;
    } else {
      outcome = 'wrong';
      const rec = activeCard.bestEngineMoveSan ?? activeCard.expectedMoves[0]?.san;
      title = 'Abweichung vom Zielzug';
      detail = `Du hast ${applied.san} gespielt. Empfohlen in dieser Position: ${rec ?? '—'}.`;
    }

    setFeedback({ status: outcome, title, detail, playedSan: applied.san });

    const updated = applyTrainerReview(activeCard, outcome);
    setNowTs(Date.now());
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    void updateTrainerCard(updated);
    return true;
  };

  const requestEngineHint = async () => {
    if (!activeCard) return;
    setHintLoading(true);
    try {
      if (!clientRef.current) {
        clientRef.current = new StockfishClient();
      }
      await clientRef.current.init('fast', 1);
      const res = await clientRef.current.evaluateFen(activeCard.fen, {
        depth: Math.max(10, Math.min(13, settings.fastDepth)),
        multiPv: 1,
      });
      const bestSan = res.bestMoveUci ? uciMoveToSan(activeCard.fen, res.bestMoveUci) : null;
      setEngineHint({
        bestUci: res.bestMoveUci,
        bestSan,
        score: res.score,
        depth: res.depth,
      });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Stockfish-Tipp fehlgeschlagen.', 'error');
    } finally {
      setHintLoading(false);
    }
  };

  const nextCard = () => {
    setFeedback(null);
    setEngineHint(null);
    setCurrentIdx((i) => i + 1);
  };

  if (!hydrated) return null;
  if (!settings.username) return <OnboardingCard />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Opening Trainer</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Personalisiertes Training direkt aus deinen eigenen Eröffnungen und Fehlern
          </p>
        </div>
        <button
          type="button"
          disabled={building || games.length === 0}
          onClick={() => void rebuildCards()}
          className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-semibold transition hover:opacity-85 disabled:opacity-45"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${building ? 'animate-spin' : ''}`} />
          Repertoire neu aufbauen
        </button>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Trainingspositionen</div>
          <div className="mt-1 text-2xl font-bold">{progressSummary.total}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Fällig zur Wiederholung</div>
          <div className="mt-1 text-2xl font-bold text-sky-600">{progressSummary.dueCount}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Bekannte Fehlerstellen</div>
          <div className="mt-1 text-2xl font-bold text-rose-600">{progressSummary.mistakeCards}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Trefferquote</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">{progressSummary.hitRate} %</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="flex gap-1 rounded-full bg-slate-900/5 p-1 dark:bg-white/8">
          {(
            [
              { val: 'beginner', label: 'Einsteiger' },
              { val: 'intermediate', label: 'Mittel' },
              { val: 'advanced', label: 'Schwer' },
            ] as const
          ).map((d) => (
            <button
              key={d.val}
              type="button"
              onClick={() => {
                setDifficulty(d.val);
                setCurrentIdx(0);
                setFeedback(null);
                setEngineHint(null);
              }}
              className={`rounded-full px-3.5 py-1.5 font-semibold transition ${
                difficulty === d.val
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <div className="flex gap-1 rounded-full bg-slate-900/5 p-1 dark:bg-white/8">
          {(
            [
              { val: 'both', label: 'Beide' },
              { val: 'white', label: 'Weiß' },
              { val: 'black', label: 'Schwarz' },
            ] as const
          ).map((c) => (
            <button
              key={c.val}
              type="button"
              onClick={() => {
                setColorFilter(c.val);
                setCurrentIdx(0);
                setFeedback(null);
                setEngineHint(null);
              }}
              className={`rounded-full px-3 py-1.5 font-semibold transition ${
                colorFilter === c.val
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Trainer Stage */}
      {!activeCard ? (
        <div className="glass-panel rounded-3xl p-10 text-center">
          <GraduationCap className="mx-auto h-10 w-10 text-sky-600/70" />
          <h2 className="mt-3 text-base font-semibold">Noch keine Trainingspositionen bereit</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Importiere deine Partien und analysiere idealerweise einige davon mit Stockfish,
            damit deine persönlichen Schwachstellen priorisiert werden können.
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
                  <span className="text-[11px] font-mono uppercase text-[var(--text-secondary)]">
                    {activeCard.eco !== '—' ? `${activeCard.eco} · ` : ''}
                    {activeCard.userColor === 'white' ? 'Weiß am Zug' : 'Schwarz am Zug'}
                  </span>
                  <h2 className="text-lg font-bold tracking-tight">{activeCard.openingName}</h2>
                </div>
                {activeCard.mistakeCount > 0 && (
                  <span className="rounded-full bg-rose-500/12 px-3 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                    {activeCard.mistakeCount}× Fehler in deinen Partien
                  </span>
                )}
              </div>

              <div className="rounded-2xl bg-slate-900/4 px-3.5 py-2.5 font-mono text-xs text-[var(--text-secondary)] dark:bg-white/6">
                {activeCard.moveHistorySan.length > 0
                  ? activeCard.moveHistorySan.map((s, i) => (
                      <span key={`${s}-${i}`} className="mr-1.5">
                        {i % 2 === 0 ? `${i / 2 + 1}. ` : ''}
                        <strong className="text-[var(--text-primary)]">{s}</strong>
                      </span>
                    ))
                  : 'Ausgangsstellung — wähle deinen Eröffnungszug'}
              </div>

              <p className="text-xs text-[var(--text-secondary)]">
                Spiele den nächsten Zug direkt auf dem Schachbrett. Diese Stellung trat in{' '}
                <strong>{activeCard.sourceGameIds.length}</strong> deiner Partien auf.
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={hintLoading}
                  onClick={() => void requestEngineHint()}
                  className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-semibold transition hover:opacity-85 disabled:opacity-50"
                >
                  <Cpu className="h-3.5 w-3.5 text-sky-600" />
                  {hintLoading ? 'Stockfish rechnet…' : 'Stockfish-Tipp zeigen'}
                </button>
                <button
                  type="button"
                  onClick={nextCard}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  Nächste Stellung
                </button>
              </div>
            </div>

            {engineHint && (
              <div className="glass-panel rounded-3xl p-4 border-sky-500/25 text-xs">
                <div className="flex items-center gap-2 font-semibold text-sky-700 dark:text-sky-300">
                  <Sparkles className="h-4 w-4" />
                  <span>
                    Stockfish-Empfehlung: {engineHint.bestSan ?? engineHint.bestUci} (
                    {formatScore(engineHint.score)}, Tiefe {engineHint.depth})
                  </span>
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
                      className={`h-4 w-4 ${
                        feedback.status === 'suboptimal' ? 'text-amber-600' : 'text-rose-600'
                      }`}
                    />
                  )}
                  <span>{feedback.title}</span>
                </div>
                <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">
                  {feedback.detail}
                </p>

                <div className="mt-3 space-y-1">
                  <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Bekannte Fortsetzungen aus deinen Partien:
                  </div>
                  {activeCard.expectedMoves.slice(0, 4).map((m) => (
                    <div
                      key={m.uci}
                      className="flex items-center justify-between rounded-xl bg-white/60 px-3 py-1.5 font-mono dark:bg-slate-900/50"
                    >
                      <span>
                        <strong>{m.san}</strong>
                        {m.isEngineBest && (
                          <span className="ml-2 rounded-full bg-emerald-500/15 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Engine-Favorit
                          </span>
                        )}
                      </span>
                      <span className="font-sans text-[11px] text-[var(--text-secondary)]">
                        {m.count > 0 ? `${m.count}× · ${m.winRate}% Punkte` : 'Empfohlene Alternative'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
