'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  Download,
  ExternalLink,
  FlipVertical2,
  Info,
  Pause,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react';
import { useApp } from '@/components/providers/AppProvider';
import { ChessBoard, type BoardArrow } from '@/components/chess/ChessBoard';
import { MoveBadge } from '@/components/chess/MoveBadge';
import { EvalChart } from '@/components/charts/EvalChart';
import { getGameById, getAnalysisByGameId } from '@/lib/storage/db';
import { parsePgnMoves } from '@/lib/chess/pgnParser';
import { formatScore } from '@/lib/chess/evalMath';
import { analyzeGameWithStockfish, type GameAnalysisProgress } from '@/lib/engine/gameAnalyzer';
import { StockfishClient } from '@/lib/engine/stockfishClient';
import type {
  EngineDownloadProgress,
  EnginePvLine,
  EngineScore,
  EngineTier,
  PlayerColor,
  StoredAnalysis,
  StoredGame,
} from '@/types/chess';

export default function GameDetailPage() {
  const params = useParams<{ id: string }>();
  const gameId = decodeURIComponent(params?.id ?? '');
  const { settings, games, analysesByGameId, saveCompletedAnalysis, pushToast } = useApp();

  const [game, setGame] = useState<StoredGame | null>(null);
  const [analysis, setAnalysis] = useState<StoredAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [orientation, setOrientation] = useState<PlayerColor>('white');
  const [currentPly, setCurrentPly] = useState(0);

  // Explore variation mode (when user makes moves on the board)
  const [exploreFen, setExploreFen] = useState<string | null>(null);
  const [exploreMoves, setExploreMoves] = useState<Array<{ san: string; from: string; to: string; fen: string }>>([]);
  const [liveEval, setLiveEval] = useState<{ score: EngineScore; depth: number; pvLines: EnginePvLine[] } | null>(null);
  const [liveAnalyzing, setLiveAnalyzing] = useState(false);

  // Full game analysis state
  const [selectedTier, setSelectedTier] = useState<EngineTier>(settings.defaultEngineTier);
  const [targetDepth, setTargetDepth] = useState<number>(
    settings.defaultEngineTier === 'strong' ? settings.strongDepth : settings.fastDepth
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [progress, setProgress] = useState<GameAnalysisProgress | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<EngineDownloadProgress | null>(null);
  const [rightTab, setRightTab] = useState<'moves' | 'critical' | 'summary'>('moves');

  const fullAbortRef = useRef<AbortController | null>(null);
  const pausedRef = useRef(false);
  const liveClientRef = useRef<StockfishClient | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const memGame = games.find((g) => g.id === gameId);
      const memAn = analysesByGameId.get(gameId);
      const g = memGame ?? (await getGameById(gameId));
      const a = memAn ?? (await getAnalysisByGameId(gameId));
      if (!active) return;
      setGame(g ?? null);
      setAnalysis(a ?? null);
      if (g) {
        setOrientation(g.userColor);
      }
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, [gameId, games, analysesByGameId]);

  useEffect(() => {
    return () => {
      fullAbortRef.current?.abort();
      liveAbortRef.current?.abort();
      liveClientRef.current?.dispose();
    };
  }, []);

  const parsed = useMemo(() => {
    if (!game) return null;
    return parsePgnMoves(game.pgn);
  }, [game]);

  const activeFen = useMemo(() => {
    if (exploreFen) return exploreFen;
    if (!parsed) return 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    if (currentPly <= 0) return parsed.startFen;
    const idx = Math.min(currentPly - 1, parsed.moves.length - 1);
    return parsed.moves[idx]?.fenAfter ?? parsed.startFen;
  }, [exploreFen, parsed, currentPly]);

  const activeAnalyzedMove = useMemo(() => {
    if (!analysis || currentPly <= 0 || exploreFen) return null;
    return analysis.moves.find((m) => m.ply === currentPly) ?? null;
  }, [analysis, currentPly, exploreFen]);

  const displayedEvalScore = useMemo<EngineScore | null>(() => {
    if (liveEval) return liveEval.score;
    if (!analysis) return null;
    if (currentPly <= 0) return analysis.moves[0]?.evalBefore ?? null;
    return activeAnalyzedMove?.evalAfter ?? null;
  }, [liveEval, analysis, currentPly, activeAnalyzedMove]);

  const lastMoveHighlight = useMemo(() => {
    if (exploreMoves.length > 0) {
      const m = exploreMoves[exploreMoves.length - 1];
      return { from: m.from, to: m.to };
    }
    if (!parsed || currentPly <= 0) return null;
    const m = parsed.moves[currentPly - 1];
    return m ? { from: m.from, to: m.to } : null;
  }, [exploreMoves, parsed, currentPly]);

  const arrows = useMemo<BoardArrow[]>(() => {
    if (!settings.showBestMoveArrow) return [];
    if (exploreFen && liveEval?.pvLines[0]?.pvUci[0]) {
      const uci = liveEval.pvLines[0].pvUci[0];
      return [{ from: uci.slice(0, 2), to: uci.slice(2, 4), color: 'rgba(14, 165, 233, 0.85)' }];
    }
    if (!activeAnalyzedMove) return [];
    const bm = activeAnalyzedMove.bestMoveUci;
    if (bm && bm.length >= 4 && bm !== activeAnalyzedMove.uci) {
      return [{ from: bm.slice(0, 2), to: bm.slice(2, 4), color: 'rgba(16, 185, 129, 0.88)' }];
    }
    return [];
  }, [settings.showBestMoveArrow, exploreFen, liveEval, activeAnalyzedMove]);

  const jumpToPly = useCallback(
    (ply: number) => {
      if (!parsed) return;
      const clamped = Math.max(0, Math.min(parsed.moves.length, ply));
      setExploreFen(null);
      setExploreMoves([]);
      setLiveEval(null);
      liveAbortRef.current?.abort();
      setCurrentPly(clamped);
    },
    [parsed]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (!parsed) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        jumpToPly(currentPly - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        jumpToPly(currentPly + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'Home') {
        e.preventDefault();
        jumpToPly(0);
      } else if (e.key === 'ArrowDown' || e.key === 'End') {
        e.preventDefault();
        jumpToPly(parsed.moves.length);
      } else if (e.key.toLowerCase() === 'f') {
        setOrientation((prev) => (prev === 'white' ? 'black' : 'white'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [parsed, currentPly, jumpToPly]);

  const runLiveEvalForFen = useCallback(
    async (fen: string) => {
      liveAbortRef.current?.abort();
      const ctrl = new AbortController();
      liveAbortRef.current = ctrl;
      setLiveAnalyzing(true);

      try {
        if (!liveClientRef.current) {
          liveClientRef.current = new StockfishClient();
        }
        await liveClientRef.current.init('fast', 2, setDownloadProgress);
        const result = await liveClientRef.current.evaluateFen(fen, {
          depth: Math.max(10, Math.min(14, settings.fastDepth)),
          multiPv: 2,
          signal: ctrl.signal,
          onUpdate: (depth, pvLines) => {
            if (pvLines[0]) {
              setLiveEval({ score: pvLines[0].score, depth, pvLines });
            }
          },
        });
        setLiveEval({ score: result.score, depth: result.depth, pvLines: result.pvLines });
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          pushToast(err instanceof Error ? err.message : 'Live-Analyse fehlgeschlagen.', 'warning');
        }
      } finally {
        if (liveAbortRef.current === ctrl) {
          setLiveAnalyzing(false);
        }
      }
    },
    [settings.fastDepth, pushToast]
  );

  const handleBoardMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    const chess = new Chess(activeFen);
    const applied = chess.move({ from, to, promotion });
    if (!applied) return false;
    const nextFen = chess.fen();
    setExploreFen(nextFen);
    setExploreMoves((prev) => [...prev, { san: applied.san, from, to, fen: nextFen }]);
    void runLiveEvalForFen(nextFen);
    return true;
  };

  const handleStartFullAnalysis = async () => {
    if (!game || !game.isStandardVariant) return;
    liveAbortRef.current?.abort();
    liveClientRef.current?.dispose();
    liveClientRef.current = null;
    setLiveEval(null);

    fullAbortRef.current?.abort();
    const ctrl = new AbortController();
    fullAbortRef.current = ctrl;
    pausedRef.current = false;
    setPaused(false);
    setAnalyzing(true);
    setAnalysisError(null);
    setProgress(null);

    try {
      const result = await analyzeGameWithStockfish({
        game,
        tier: selectedTier,
        depth: targetDepth,
        multiPv: settings.multiPv,
        signal: ctrl.signal,
        isPaused: () => pausedRef.current,
        onEngineProgress: setDownloadProgress,
        onProgress: setProgress,
      });
      await saveCompletedAnalysis(result);
      setAnalysis(result);
      pushToast(`Analyse fertig (${result.engineName}, Tiefe ${result.depth}).`, 'success');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        pushToast('Analyse abgebrochen.', 'info');
      } else {
        const msg = err instanceof Error ? err.message : 'Stockfish-Analyse fehlgeschlagen.';
        setAnalysisError(msg);
        pushToast(msg, 'error');
      }
    } finally {
      setAnalyzing(false);
      setPaused(false);
      pausedRef.current = false;
      fullAbortRef.current = null;
    }
  };

  const handleDownloadPgn = () => {
    if (!game) return;
    const blob = new Blob([game.pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${game.whiteName}-vs-${game.blackName}-${game.dateIso.slice(0, 10)}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Group move list into pairs [1. White, Black]
  const moveRows = useMemo(() => {
    if (!parsed) return [];
    const rows: Array<{
      moveNumber: number;
      white?: { ply: number; san: string; cls?: StoredAnalysis['moves'][number]['classification'] };
      black?: { ply: number; san: string; cls?: StoredAnalysis['moves'][number]['classification'] };
    }> = [];
    for (let i = 0; i < parsed.moves.length; i += 2) {
      const w = parsed.moves[i];
      const b = parsed.moves[i + 1];
      const wAn = analysis?.moves.find((a) => a.ply === w.ply);
      const bAn = b ? analysis?.moves.find((a) => a.ply === b.ply) : undefined;
      rows.push({
        moveNumber: w.moveNumber,
        white: { ply: w.ply, san: w.san, cls: wAn?.classification },
        black: b ? { ply: b.ply, san: b.san, cls: bAn?.classification } : undefined,
      });
    }
    return rows;
  }, [parsed, analysis]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-12 w-64 animate-pulse rounded-2xl bg-slate-200/60 dark:bg-slate-800/50" />
        <div className="h-[520px] animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />
      </div>
    );
  }

  if (!game || !parsed) {
    return (
      <div className="glass-panel rounded-3xl p-10 text-center">
        <h1 className="text-lg font-semibold">Partie nicht gefunden</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Diese Partie ist lokal nicht vorhanden oder wurde gelöscht.
        </p>
        <Link
          href="/games"
          className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Zurück zu Meine Partien
        </Link>
      </div>
    );
  }

  const topPlayer = orientation === 'white'
    ? { name: game.blackName, rating: game.blackRating, color: 'Schwarz' }
    : { name: game.whiteName, rating: game.whiteRating, color: 'Weiß' };
  const bottomPlayer = orientation === 'white'
    ? { name: game.whiteName, rating: game.whiteRating, color: 'Weiß' }
    : { name: game.blackName, rating: game.blackRating, color: 'Schwarz' };

  return (
    <div className="space-y-4">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/games"
            className="glass-pill inline-flex h-9 w-9 items-center justify-center rounded-2xl transition hover:opacity-80"
            title="Zurück zu Meine Partien"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-lg font-bold tracking-tight sm:text-xl">
              {game.whiteName} vs. {game.blackName}
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {game.dateIso.slice(0, 10)} · {game.eco !== '—' ? `${game.eco} · ` : ''}
              {game.openingName} · Ergebnis: {game.pgnResult}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPgn}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-semibold"
          >
            <Download className="h-3.5 w-3.5" />
            PGN
          </button>
          {game.url && (
            <a
              href={game.url}
              target="_blank"
              rel="noreferrer"
              className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-semibold"
            >
              Chess.com
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {!game.isStandardVariant && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Diese Partie nutzt die Variante <strong>{game.rules}</strong>. Standard-Stockfish-Analysen
            werden dafür nicht unterstützt.
          </span>
        </div>
      )}

      {/* Main Split View: Board + Controls / Right Inspector */}
      <div className="grid gap-5 lg:grid-cols-[minmax(320px,560px)_1fr]">
        {/* Left: Board Column */}
        <div className="space-y-3">
          {/* Top player strip */}
          <div className="flex items-center justify-between px-1 text-xs">
            <div className="flex items-center gap-2 font-semibold">
              <span
                className={`h-3 w-3 rounded-full border ${
                  topPlayer.color === 'Weiß'
                    ? 'border-slate-300 bg-white'
                    : 'border-slate-600 bg-slate-900'
                }`}
              />
              <span>{topPlayer.name}</span>
              <span className="font-mono text-[var(--text-secondary)]">
                ({topPlayer.rating ?? '—'})
              </span>
            </div>
            {displayedEvalScore && (
              <span className="rounded-full bg-slate-900/6 px-2.5 py-0.5 font-mono text-[11px] font-bold dark:bg-white/10">
                {formatScore(displayedEvalScore)}
              </span>
            )}
          </div>

          <ChessBoard
            fen={activeFen}
            orientation={orientation}
            lastMove={lastMoveHighlight}
            arrows={arrows}
            badgeSquare={activeAnalyzedMove?.to ?? null}
            badgeClassification={activeAnalyzedMove?.classification ?? null}
            interactive={game.isStandardVariant}
            onMove={handleBoardMove}
            showCoordinates={settings.showCoordinates}
            theme={settings.boardTheme}
            evalScore={displayedEvalScore}
            showEvalBar={settings.showEvalBar}
          />

          {/* Bottom player strip */}
          <div className="flex items-center justify-between px-1 text-xs">
            <div className="flex items-center gap-2 font-semibold">
              <span
                className={`h-3 w-3 rounded-full border ${
                  bottomPlayer.color === 'Weiß'
                    ? 'border-slate-300 bg-white'
                    : 'border-slate-600 bg-slate-900'
                }`}
              />
              <span>{bottomPlayer.name}</span>
              <span className="font-mono text-[var(--text-secondary)]">
                ({bottomPlayer.rating ?? '—'})
              </span>
            </div>
            {exploreFen && (
              <button
                type="button"
                onClick={() => jumpToPly(currentPly)}
                className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-500/20 dark:text-sky-300"
              >
                <RotateCcw className="h-3 w-3" />
                Zurück zur Partie
              </button>
            )}
          </div>

          {/* Board Navigation Controls */}
          <div className="glass-panel flex items-center justify-between rounded-2xl px-3 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => jumpToPly(0)}
                disabled={currentPly <= 0 && !exploreFen}
                className="rounded-xl p-2 hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"
                title="Anfang (Pfeil hoch)"
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => jumpToPly(currentPly - 1)}
                disabled={currentPly <= 0 && !exploreFen}
                className="rounded-xl p-2 hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"
                title="Zurück (Pfeil links)"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => jumpToPly(currentPly + 1)}
                disabled={currentPly >= parsed.moves.length && !exploreFen}
                className="rounded-xl p-2 hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"
                title="Vor (Pfeil rechts)"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => jumpToPly(parsed.moves.length)}
                disabled={currentPly >= parsed.moves.length && !exploreFen}
                className="rounded-xl p-2 hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"
                title="Ende (Pfeil runter)"
              >
                <ChevronsRight className="h-4 w-4" />
              </button>
            </div>
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">
              {exploreFen
                ? `Variante (${exploreMoves.map((m) => m.san).join(' ')})`
                : `Zug ${currentPly} / ${parsed.moves.length}`}
            </div>
            <button
              type="button"
              onClick={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
              className="rounded-xl p-2 hover:bg-slate-900/6 dark:hover:bg-white/10"
              title="Brett drehen (Taste F)"
            >
              <FlipVertical2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Right: Engine Control, Eval Graph & Move/Critical Inspector */}
        <div className="flex flex-col gap-4 min-w-0">
          {/* Stockfish Run Panel */}
          <div className="glass-panel rounded-3xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-sky-600" />
                <span className="text-sm font-semibold">Stockfish-Analyse (lokal im Browser)</span>
              </div>
              {analysis && !analyzing && (
                <span className="rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Gespeichert · {analysis.engineName} · Tiefe {analysis.depth}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={selectedTier}
                disabled={analyzing}
                onChange={(e) => {
                  const t = e.target.value as EngineTier;
                  setSelectedTier(t);
                  setTargetDepth(t === 'strong' ? settings.strongDepth : settings.fastDepth);
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-1.5 font-medium dark:bg-slate-900/70"
              >
                <option value="fast">Schnelle Analyse (Lite)</option>
                <option value="strong">Starke Analyse (Voll-WASM)</option>
              </select>

              <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white/60 px-3 py-1.5 dark:bg-slate-900/50">
                <span className="text-[var(--text-secondary)]">Tiefe:</span>
                <select
                  value={targetDepth}
                  disabled={analyzing}
                  onChange={(e) => setTargetDepth(Number(e.target.value))}
                  className="bg-transparent font-semibold outline-none"
                >
                  {[10, 12, 14, 16, 18].map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>

              {!analyzing ? (
                <button
                  type="button"
                  disabled={!game.isStandardVariant}
                  onClick={() => void handleStartFullAnalysis()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-1.5 font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)] disabled:opacity-45"
                >
                  <Play className="h-3.5 w-3.5" />
                  {analysis ? 'Neu analysieren' : 'Partie analysieren'}
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !pausedRef.current;
                      pausedRef.current = next;
                      setPaused(next);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-700 dark:text-amber-300"
                  >
                    {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    {paused ? 'Fortsetzen' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={() => fullAbortRef.current?.abort()}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-500/15 px-3 py-1.5 font-semibold text-rose-700 dark:text-rose-300"
                  >
                    <Square className="h-3 w-3" />
                    Abbrechen
                  </button>
                </div>
              )}
            </div>

            {downloadProgress && downloadProgress.stage === 'downloading' && (
              <div className="rounded-xl bg-sky-500/8 p-2.5 text-[11px]">
                <div className="flex justify-between font-medium text-sky-700 dark:text-sky-300">
                  <span>
                    Lade {downloadProgress.tier === 'strong' ? 'Starke Engine' : 'Schnelle Engine'}…
                  </span>
                  <span>{downloadProgress.percent}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-sky-500/15">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-all"
                    style={{ width: `${downloadProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {analyzing && progress && (
              <div className="rounded-xl bg-slate-900/4 p-2.5 text-[11px] dark:bg-white/6">
                <div className="flex justify-between font-medium">
                  <span>
                    {paused ? 'Pausiert' : `Prüfe Stellung ${progress.currentPly}/${progress.totalPlies}`}
                    {' · '}Tiefe {progress.currentDepth}/{progress.targetDepth}
                  </span>
                  <span>{progress.percent}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-300/60 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
                {progress.fallbackUsed && (
                  <p className="mt-1 text-[10px] text-amber-600">
                    Hinweis: Voll-WASM ist in dieser Bereitstellung nicht verfügbar — Lite-Engine wird genutzt.
                  </p>
                )}
              </div>
            )}

            {analysisError && (
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {analysisError}
              </div>
            )}
          </div>

          {/* Active Move / Explore Engine Details */}
          {(activeAnalyzedMove || exploreFen) && (
            <div className="glass-panel rounded-3xl p-4 space-y-2.5">
              {exploreFen ? (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-sky-700 dark:text-sky-300">
                      Varianten-Analyse
                    </span>
                    <span className="font-mono text-[var(--text-secondary)]">
                      {liveAnalyzing
                        ? 'Stockfish rechnet…'
                        : liveEval
                        ? `${formatScore(liveEval.score)} · Tiefe ${liveEval.depth}`
                        : 'Ziehe eine Figur zum Testen'}
                    </span>
                  </div>
                  {liveEval?.pvLines.map((line) => (
                    <div
                      key={line.multipv}
                      className="flex items-baseline gap-2.5 rounded-xl bg-slate-900/4 px-3 py-1.5 text-xs dark:bg-white/6"
                    >
                      <span className="w-12 shrink-0 font-mono font-bold">
                        {formatScore(line.score)}
                      </span>
                      <span className="truncate font-mono text-[11px] text-[var(--text-secondary)]">
                        {line.pvSan.join(' ')}
                      </span>
                    </div>
                  ))}
                </>
              ) : activeAnalyzedMove ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">
                        {activeAnalyzedMove.moveNumber}.
                        {activeAnalyzedMove.color === 'black' ? '.. ' : ' '}
                        {activeAnalyzedMove.san}
                      </span>
                      <MoveBadge classification={activeAnalyzedMove.classification} />
                    </div>
                    <span className="font-mono text-xs text-[var(--text-secondary)]">
                      {formatScore(activeAnalyzedMove.evalBefore)} →{' '}
                      <strong className="text-[var(--text-primary)]">
                        {formatScore(activeAnalyzedMove.evalAfter)}
                      </strong>
                      {activeAnalyzedMove.cpLoss > 0
                        ? ` (−${activeAnalyzedMove.cpLoss} cp / −${activeAnalyzedMove.winProbLoss.toFixed(1)}%)`
                        : ''}
                    </span>
                  </div>

                  {activeAnalyzedMove.bestMoveSan &&
                    activeAnalyzedMove.bestMoveUci !== activeAnalyzedMove.uci && (
                      <div className="text-xs text-[var(--text-secondary)]">
                        Empfohlen von Stockfish:{' '}
                        <strong className="text-emerald-700 dark:text-emerald-300">
                          {activeAnalyzedMove.bestMoveSan}
                        </strong>
                        {' · '}Tiefe {activeAnalyzedMove.depth}
                      </div>
                    )}

                  {activeAnalyzedMove.pvLines.length > 0 && (
                    <div className="space-y-1">
                      {activeAnalyzedMove.pvLines.slice(0, 3).map((line) => (
                        <div
                          key={line.multipv}
                          className="flex items-baseline gap-2.5 rounded-xl bg-slate-900/4 px-3 py-1.5 text-[11px] dark:bg-white/6"
                        >
                          <span className="w-12 shrink-0 font-mono font-bold text-[var(--text-primary)]">
                            {formatScore(line.score)}
                          </span>
                          <span className="truncate font-mono text-[var(--text-secondary)]">
                            {line.pvSan.join(' ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}

          {/* Evaluation Graph */}
          {analysis && (
            <div className="glass-panel rounded-3xl p-4">
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-semibold">Bewertungsverlauf (Weiß-Sicht)</span>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Klick springt direkt zur Stellung
                </span>
              </div>
              <EvalChart
                moves={analysis.moves}
                selectedPly={exploreFen ? -1 : currentPly}
                onSelectPly={jumpToPly}
              />
            </div>
          )}

          {/* Tabs: Move List / Critical Moments / Summary */}
          <div className="glass-panel flex flex-1 flex-col rounded-3xl overflow-hidden min-h-[280px]">
            <div className="flex border-b border-[var(--border-subtle)] px-2 pt-2 gap-1">
              {[
                { key: 'moves' as const, label: 'Zugliste' },
                {
                  key: 'critical' as const,
                  label: `Kritische Momente${analysis ? ` (${analysis.criticalMoments.length})` : ''}`,
                },
                { key: 'summary' as const, label: 'Auswertung' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setRightTab(t.key)}
                  className={`rounded-t-xl px-3.5 py-2 text-xs font-semibold transition ${
                    rightTab === t.key
                      ? 'bg-slate-900/6 text-[var(--text-primary)] dark:bg-white/10'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 max-h-[340px]">
              {rightTab === 'moves' && (
                <div className="space-y-0.5 text-xs">
                  {moveRows.map((row) => (
                    <div
                      key={row.moveNumber}
                      className="grid grid-cols-[36px_1fr_1fr] items-center gap-1 rounded-xl px-2 py-0.5"
                    >
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                        {row.moveNumber}.
                      </span>
                      {row.white ? (
                        <button
                          type="button"
                          onClick={() => jumpToPly(row.white!.ply)}
                          className={`flex items-center justify-between rounded-lg px-2 py-1 font-mono transition ${
                            !exploreFen && currentPly === row.white.ply
                              ? 'bg-[var(--accent)] text-white font-semibold'
                              : 'hover:bg-slate-900/6 dark:hover:bg-white/10'
                          }`}
                        >
                          <span>{row.white.san}</span>
                          {row.white.cls && row.white.cls !== 'good' && (
                            <span className="ml-1 text-[10px] opacity-90">
                              {row.white.cls === 'best'
                                ? '★'
                                : row.white.cls === 'excellent'
                                ? '!'
                                : row.white.cls === 'inaccuracy'
                                ? '?!'
                                : row.white.cls === 'mistake'
                                ? '?'
                                : '??'}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span />
                      )}
                      {row.black ? (
                        <button
                          type="button"
                          onClick={() => jumpToPly(row.black!.ply)}
                          className={`flex items-center justify-between rounded-lg px-2 py-1 font-mono transition ${
                            !exploreFen && currentPly === row.black.ply
                              ? 'bg-[var(--accent)] text-white font-semibold'
                              : 'hover:bg-slate-900/6 dark:hover:bg-white/10'
                          }`}
                        >
                          <span>{row.black.san}</span>
                          {row.black.cls && row.black.cls !== 'good' && (
                            <span className="ml-1 text-[10px] opacity-90">
                              {row.black.cls === 'best'
                                ? '★'
                                : row.black.cls === 'excellent'
                                ? '!'
                                : row.black.cls === 'inaccuracy'
                                ? '?!'
                                : row.black.cls === 'mistake'
                                ? '?'
                                : '??'}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {rightTab === 'critical' && (
                <div className="space-y-2">
                  {!analysis ? (
                    <p className="py-8 text-center text-xs text-[var(--text-secondary)]">
                      Starte eine Stockfish-Analyse, um kritische Wendepunkte zu erkennen.
                    </p>
                  ) : analysis.criticalMoments.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--text-secondary)]">
                      Keine größeren Wendepunkte in dieser Partie erkannt.
                    </p>
                  ) : (
                    analysis.criticalMoments.map((cm) => (
                      <button
                        key={`${cm.ply}-${cm.kind}`}
                        type="button"
                        onClick={() => jumpToPly(cm.ply)}
                        className="w-full rounded-2xl border border-[var(--border-subtle)] bg-white/60 p-3 text-left transition hover:border-sky-400/50 dark:bg-slate-900/50"
                      >
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>{cm.title}</span>
                          <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                            {cm.moveNumber}.{cm.color === 'black' ? '..' : ''} {cm.san}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                          {cm.summary}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              )}

              {rightTab === 'summary' && (
                <div className="space-y-3 text-xs">
                  {!analysis ? (
                    <p className="py-8 text-center text-[var(--text-secondary)]">
                      Noch keine Analyse vorhanden.
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        {[
                          { label: `Weiß (${game.whiteName})`, s: analysis.whiteSummary },
                          { label: `Schwarz (${game.blackName})`, s: analysis.blackSummary },
                        ].map((side) => (
                          <div
                            key={side.label}
                            className="rounded-2xl bg-slate-900/4 p-3 dark:bg-white/6"
                          >
                            <div className="truncate font-semibold">{side.label}</div>
                            <div className="mt-1 text-xl font-bold text-sky-600">
                              {side.s.accuracyEstimate.toFixed(1)} %
                            </div>
                            <div className="text-[10px] text-[var(--text-secondary)]">
                              Ø {side.s.acpl} cp Verlust
                            </div>
                            <div className="mt-2 space-y-0.5 text-[11px] text-[var(--text-secondary)]">
                              <div>★ Beste: {side.s.best}</div>
                              <div>! Sehr gut: {side.s.excellent}</div>
                              <div>?! Ungenau: {side.s.inaccuracy}</div>
                              <div>? Fehler: {side.s.mistake}</div>
                              <div>?? Schwer: {side.s.blunder}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="flex items-start gap-1.5 text-[10px] text-[var(--text-secondary)]">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        Die Prozentangabe ist eine eigene Schätzung aus dem Gewinnwahrscheinlichkeitsverlust
                        (nicht identisch mit der Chess.com-Berechnung).
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
