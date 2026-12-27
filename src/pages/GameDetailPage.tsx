import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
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
  RotateCcw,
  Share2,
  Sparkles,
} from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';
import { ChessBoard, type BoardArrow } from '@/components/chess/ChessBoard';
import { CLASSIFICATION_ORDER, classificationMeta, MoveBadge } from '@/components/chess/MoveBadge';
import { EvalChart } from '@/components/charts/EvalChart';
import { ShareAnalysisDialog } from '@/components/share/ShareAnalysisDialog';
import { parsePgnMoves } from '@/lib/chess/pgnParser';
import { formatScore } from '@/lib/chess/evalMath';
import type {
  CompactAnalysis,
  EngineIntensity,
  EnginePvLine,
  EngineScore,
  PlayerColor,
  StoredAnalysis,
  StoredGame,
} from '@/types/chess';

export const GameDetailPage: React.FC = () => {
  const params = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const gameId = decodeURIComponent(params.id ?? '');
  const initialPlyParam = Number(searchParams.get('ply') ?? '0');
  const { settings, games, analysesByGameId, queueStatus, prioritizeGame, pushToast } = useDesktop();

  const [game, setGame] = useState<StoredGame | null>(null);
  const [analysis, setAnalysis] = useState<StoredAnalysis | null>(null);
  const [compactAnalysis, setCompactAnalysis] = useState<CompactAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [orientation, setOrientation] = useState<PlayerColor>('white');
  const [currentPly, setCurrentPly] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);

  // Explore variation mode
  const [exploreFen, setExploreFen] = useState<string | null>(null);
  const [exploreMoves, setExploreMoves] = useState<Array<{ san: string; from: string; to: string; fen: string }>>([]);
  const [liveEval, setLiveEval] = useState<{ score: EngineScore; depth: number; pvLines: EnginePvLine[] } | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);

  const [summaryScope, setSummaryScope] = useState<'user' | 'opponent' | 'both'>('user');
  const [rightTab, setRightTab] = useState<'summary' | 'moves' | 'critical'>('summary');
  const [reanalyzeIntensity, setReanalyzeIntensity] = useState<EngineIntensity>(settings.engineIntensity);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const memG = games.find((x) => x.id === gameId);
      const memA = analysesByGameId.get(gameId);
      const g = memG ?? (await window.sigmaApi?.getGameById(gameId)) ?? null;
      const a = memA ?? (await window.sigmaApi?.getAnalysisByGameId(gameId)) ?? null;
      const c = !a ? (await window.sigmaApi?.getCompactAnalysisByGameId(gameId)) ?? null : null;
      if (!active) return;
      setGame(g);
      setAnalysis(a);
      setCompactAnalysis(c);
      if (g) setOrientation(g.userColor);
      if (Number.isFinite(initialPlyParam) && initialPlyParam > 0) {
        setCurrentPly(initialPlyParam);
      }
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
      void window.sigmaApi?.stopLiveEval();
    };
  }, [gameId, games, analysesByGameId, initialPlyParam]);

  const parsed = useMemo(() => (game ? parsePgnMoves(game.pgn) : null), [game]);

  const activeFen = useMemo(() => {
    if (exploreFen) return exploreFen;
    if (!parsed) return 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    if (currentPly <= 0) return parsed.startFen;
    return parsed.moves[Math.min(currentPly - 1, parsed.moves.length - 1)]?.fenAfter ?? parsed.startFen;
  }, [exploreFen, parsed, currentPly]);

  const activeAnalyzedMove = useMemo(() => {
    if (!analysis || currentPly <= 0 || exploreFen) return null;
    return analysis.moves.find((m) => m.ply === currentPly) ?? null;
  }, [analysis, currentPly, exploreFen]);

  const activeParsedMove = useMemo(() => {
    if (!parsed || currentPly <= 0 || exploreFen) return null;
    return parsed.moves[currentPly - 1] ?? null;
  }, [parsed, currentPly, exploreFen]);

  const displayedEval = useMemo<EngineScore | null>(() => {
    if (liveEval) return liveEval.score;
    if (activeAnalyzedMove) return activeAnalyzedMove.evalAfter;
    if (analysis && currentPly <= 0) return analysis.moves[0]?.evalBefore ?? null;
    if (activeParsedMove?.evalTagWhite) return activeParsedMove.evalTagWhite;
    return null;
  }, [liveEval, activeAnalyzedMove, analysis, currentPly, activeParsedMove]);

  const lastMove = useMemo(() => {
    if (exploreMoves.length > 0) {
      const m = exploreMoves[exploreMoves.length - 1];
      return { from: m.from, to: m.to };
    }
    return activeParsedMove ? { from: activeParsedMove.from, to: activeParsedMove.to } : null;
  }, [exploreMoves, activeParsedMove]);

  const arrows = useMemo<BoardArrow[]>(() => {
    if (!settings.showBestMoveArrow) return [];
    if (exploreFen && liveEval?.pvLines[0]?.pvUci[0]) {
      const uci = liveEval.pvLines[0].pvUci[0];
      return [{ from: uci.slice(0, 2), to: uci.slice(2, 4), color: 'rgba(14, 165, 233, 0.85)' }];
    }
    if (activeAnalyzedMove?.bestMoveUci && activeAnalyzedMove.bestMoveUci !== activeAnalyzedMove.uci) {
      const uci = activeAnalyzedMove.bestMoveUci;
      return [{ from: uci.slice(0, 2), to: uci.slice(2, 4), color: 'rgba(16, 185, 129, 0.88)' }];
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
      void window.sigmaApi?.stopLiveEval();
      setCurrentPly(clamped);
    },
    [parsed]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (!parsed) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); jumpToPly(currentPly - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); jumpToPly(currentPly + 1); }
      else if (e.key === 'ArrowUp' || e.key === 'Home') { e.preventDefault(); jumpToPly(0); }
      else if (e.key === 'ArrowDown' || e.key === 'End') { e.preventDefault(); jumpToPly(parsed.moves.length); }
      else if (e.key.toLowerCase() === 'f') setOrientation((p) => (p === 'white' ? 'black' : 'white'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [parsed, currentPly, jumpToPly]);

  const handleBoardMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
    const chess = new Chess(activeFen);
    const applied = chess.move({ from, to, promotion });
    if (!applied) return false;
    const nextFen = chess.fen();
    setExploreFen(nextFen);
    setExploreMoves((prev) => [...prev, { san: applied.san, from, to, fen: nextFen }]);

    if (window.sigmaApi) {
      setLiveLoading(true);
      void window.sigmaApi
        .evaluatePositionLive(nextFen, { depth: 14, multiPv: 2 })
        .then((res) => setLiveEval({ score: res.score, depth: res.depth, pvLines: res.pvLines }))
        .catch(() => undefined)
        .finally(() => setLiveLoading(false));
    }
    return true;
  };

  const handleExportPgn = async () => {
    if (!game || !window.sigmaApi) return;
    const res = await window.sigmaApi.exportPgnFile(
      game.pgn,
      `${game.whiteName}-vs-${game.blackName}-${game.dateIso.slice(0, 10)}.pgn`
    );
    if (res.ok) pushToast('PGN gespeichert.', 'success');
  };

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
      rows.push({
        moveNumber: w.moveNumber,
        white: { ply: w.ply, san: w.san, cls: analysis?.moves.find((a) => a.ply === w.ply)?.classification },
        black: b ? { ply: b.ply, san: b.san, cls: analysis?.moves.find((a) => a.ply === b.ply)?.classification } : undefined,
      });
    }
    return rows;
  }, [parsed, analysis]);

  const isAnalyzingThis = queueStatus?.currentGameId === gameId;

  if (loading) return <div className="h-96 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />;
  if (!game || !parsed) {
    return (
      <div className="glass-panel rounded-3xl p-10 text-center">
        <p className="text-sm font-semibold">Partie nicht gefunden.</p>
        <Link to="/games" className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white">
          <ArrowLeft className="h-4 w-4" /> Zurück
        </Link>
      </div>
    );
  }

  const topP = orientation === 'white'
    ? { name: game.blackName, rating: game.blackRating, color: 'Schwarz' }
    : { name: game.whiteName, rating: game.whiteRating, color: 'Weiß' };
  const botP = orientation === 'white'
    ? { name: game.whiteName, rating: game.whiteRating, color: 'Weiß' }
    : { name: game.blackName, rating: game.blackRating, color: 'Schwarz' };

  const activeSummary = analysis
    ? summaryScope === 'user'
      ? analysis.userSummary
      : summaryScope === 'opponent'
      ? analysis.opponentSummary ?? (game.userColor === 'white' ? analysis.blackSummary : analysis.whiteSummary)
      : null
    : null;

  const summarySum = activeSummary
    ? CLASSIFICATION_ORDER.reduce((acc, k) => acc + (activeSummary[k] ?? 0), 0)
    : 0;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/games" className="glass-pill inline-flex h-9 w-9 items-center justify-center rounded-2xl">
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
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Honest Data Source & Quality Badge */}
          {analysis ? (
            <span
              className={`rounded-full px-3 py-1 font-semibold ${
                analysis.profile === 'deep'
                  ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                  : 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
              }`}
            >
              {analysis.profile === 'deep' ? 'Vertiefende Detailanalyse' : 'Detailanalyse'} ({analysis.engineVersion} · T{analysis.depth})
            </span>
          ) : compactAnalysis ? (
            <span className="rounded-full bg-amber-500/14 px-3 py-1 font-semibold text-amber-700 dark:text-amber-300">
              Kompakte Auswertung ({compactAnalysis.engineVersion} · T{compactAnalysis.depth})
            </span>
          ) : game.hasChessComAnnotations ? (
            <span className="rounded-full bg-violet-500/14 px-3 py-1 font-semibold text-violet-700 dark:text-violet-300">
              Importierte PGN-Analyse ([%eval])
            </span>
          ) : (
            <span className="rounded-full bg-slate-500/12 px-3 py-1 font-medium text-[var(--text-secondary)]">
              Chess.com-Spieldaten (noch nicht analysiert)
            </span>
          )}
          <button type="button" onClick={() => setShareOpen(true)} className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-3 py-1.5 font-semibold text-white hover:bg-[var(--accent-hover)]">
            <Share2 className="h-3.5 w-3.5" /> Analyse teilen
          </button>
          <button type="button" onClick={() => void handleExportPgn()} className="glass-pill inline-flex items-center gap-1 rounded-2xl px-3 py-1.5 font-semibold">
            <Download className="h-3.5 w-3.5" /> PGN
          </button>
          {game.url && (
            <button type="button" onClick={() => void window.sigmaApi?.openExternalUrl(game.url!)} className="glass-pill inline-flex items-center gap-1 rounded-2xl px-3 py-1.5 font-semibold">
              Chess.com <ExternalLink className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {!game.isStandardVariant && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Variante <strong>{game.rules}</strong> wird nicht für Standard-Stockfish-Analysen unterstützt.
        </div>
      )}

      {/* Split Layout */}
      <div className="grid gap-5 lg:grid-cols-[minmax(320px,540px)_1fr]">
        {/* Board column */}
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1 text-xs">
            <span className="font-semibold">
              {topP.name} <span className="font-mono text-[var(--text-secondary)]">({topP.rating ?? '—'})</span>
            </span>
            {displayedEval && (
              <span className="rounded-full bg-slate-900/6 px-2.5 py-0.5 font-mono text-[11px] font-bold dark:bg-white/10">
                {formatScore(displayedEval)}
              </span>
            )}
          </div>

          <ChessBoard
            fen={activeFen}
            orientation={orientation}
            lastMove={lastMove}
            arrows={arrows}
            badgeSquare={activeAnalyzedMove?.to ?? null}
            badgeClassification={activeAnalyzedMove?.classification ?? null}
            interactive={game.isStandardVariant}
            onMove={handleBoardMove}
            showCoordinates={settings.showCoordinates}
            theme={settings.boardTheme}
            evalScore={displayedEval}
            showEvalBar={settings.showEvalBar}
          />

          <div className="flex items-center justify-between px-1 text-xs">
            <span className="font-semibold">
              {botP.name} <span className="font-mono text-[var(--text-secondary)]">({botP.rating ?? '—'})</span>
            </span>
            {exploreFen && (
              <button
                type="button"
                onClick={() => jumpToPly(currentPly)}
                className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300"
              >
                <RotateCcw className="h-3 w-3" /> Zurück zur Partie
              </button>
            )}
          </div>

          <div className="glass-panel flex items-center justify-between rounded-2xl px-3 py-2">
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => jumpToPly(0)} disabled={currentPly <= 0 && !exploreFen} className="rounded-xl p-2 hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"><ChevronsLeft className="h-4 w-4" /></button>
              <button type="button" onClick={() => jumpToPly(currentPly - 1)} disabled={currentPly <= 0 && !exploreFen} className="rounded-xl p-2 hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" onClick={() => jumpToPly(currentPly + 1)} disabled={currentPly >= parsed.moves.length && !exploreFen} className="rounded-xl p-2 hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"><ChevronRight className="h-4 w-4" /></button>
              <button type="button" onClick={() => jumpToPly(parsed.moves.length)} disabled={currentPly >= parsed.moves.length && !exploreFen} className="rounded-xl p-2 hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"><ChevronsRight className="h-4 w-4" /></button>
            </div>
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">
              {exploreFen ? `Variante: ${exploreMoves.map((m) => m.san).join(' ')}` : `Zug ${currentPly} / ${parsed.moves.length}`}
            </div>
            <button type="button" onClick={() => setOrientation((p) => (p === 'white' ? 'black' : 'white'))} className="rounded-xl p-2 hover:bg-slate-900/6 dark:hover:bg-white/10" title="Brett drehen (F)">
              <FlipVertical2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Right panel */}
        <div className="flex flex-col gap-4 min-w-0">
          {/* Action strip */}
          <div className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-3xl p-4 text-xs">
            <div className="flex items-center gap-2 font-semibold">
              <Cpu className="h-4 w-4 text-sky-600" />
              {isAnalyzingThis ? (
                <span className="text-emerald-600">
                  Läuft im Hintergrund ({queueStatus.currentPly}/{queueStatus.totalPlies} · Tiefe {queueStatus.currentDepth})
                </span>
              ) : (
                <span>{analysis ? 'Stockfish-Analyse gespeichert' : 'Mit lokalem Stockfish 19 analysieren'}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <select
                value={reanalyzeIntensity}
                onChange={(e) => setReanalyzeIntensity(e.target.value as EngineIntensity)}
                className="rounded-xl border border-[var(--border-subtle)] bg-white/80 px-2.5 py-1.5 font-medium dark:bg-slate-900/70"
              >
                <option value="fast">Schnell</option>
                <option value="standard">Standard</option>
                <option value="deep">Tiefgehend</option>
              </select>
              <button
                type="button"
                disabled={!game.isStandardVariant}
                onClick={() => void prioritizeGame(game.id, true, reanalyzeIntensity)}
                className="rounded-xl bg-[var(--accent)] px-3.5 py-1.5 font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-45"
              >
                {analysis ? 'Neu analysieren' : 'Priorisiert analysieren'}
              </button>
            </div>
          </div>

          {/* Selected Move / Explore box */}
          {(activeAnalyzedMove || exploreFen || activeParsedMove?.comment) && (
            <div className="glass-panel rounded-3xl p-4 space-y-2 text-xs">
              {exploreFen ? (
                <>
                  <div className="flex justify-between font-semibold">
                    <span className="text-sky-600">Live-Variantenanalyse (Stockfish nativ)</span>
                    <span className="font-mono">
                      {liveLoading ? 'Rechnet…' : liveEval ? `${formatScore(liveEval.score)} · T${liveEval.depth}` : ''}
                    </span>
                  </div>
                  {liveEval?.pvLines.map((line) => (
                    <div key={line.multipv} className="flex gap-2.5 rounded-xl bg-slate-900/4 px-3 py-1.5 font-mono text-[11px] dark:bg-white/6">
                      <span className="w-12 shrink-0 font-bold">{formatScore(line.score)}</span>
                      <span className="truncate text-[var(--text-secondary)]">{line.pvSan.join(' ')}</span>
                    </div>
                  ))}
                </>
              ) : activeAnalyzedMove ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">
                        {activeAnalyzedMove.moveNumber}.{activeAnalyzedMove.color === 'black' ? '.. ' : ' '}
                        {activeAnalyzedMove.san}
                      </span>
                      <MoveBadge classification={activeAnalyzedMove.classification} />
                    </div>
                    <span className="font-mono text-[var(--text-secondary)]">
                      {formatScore(activeAnalyzedMove.evalBefore)} →{' '}
                      <strong className="text-[var(--text-primary)]">{formatScore(activeAnalyzedMove.evalAfter)}</strong>
                      {activeAnalyzedMove.cpLoss > 0 ? ` (−${activeAnalyzedMove.cpLoss} cp)` : ''}
                    </span>
                  </div>
                  {activeAnalyzedMove.brilliantReason && (
                    <div className="flex items-start gap-2 rounded-xl bg-cyan-500/12 p-2.5 text-[11px] text-cyan-800 dark:text-cyan-200">
                      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span><strong>Brilliant:</strong> {activeAnalyzedMove.brilliantReason}</span>
                    </div>
                  )}
                  {activeAnalyzedMove.bestMoveSan && activeAnalyzedMove.bestMoveUci !== activeAnalyzedMove.uci && (
                    <div className="text-[var(--text-secondary)]">
                      Empfohlen von Stockfish:{' '}
                      <strong className="text-emerald-700 dark:text-emerald-300">{activeAnalyzedMove.bestMoveSan}</strong>
                      {' · '}Tiefe {activeAnalyzedMove.depth}
                    </div>
                  )}
                  {activeAnalyzedMove.pvLines.slice(0, 3).map((line) => (
                    <div key={line.multipv} className="flex gap-2.5 rounded-xl bg-slate-900/4 px-3 py-1.5 font-mono text-[11px] dark:bg-white/6">
                      <span className="w-12 shrink-0 font-bold">{formatScore(line.score)}</span>
                      <span className="truncate text-[var(--text-secondary)]">{line.pvSan.join(' ')}</span>
                    </div>
                  ))}
                  {activeAnalyzedMove.comment && (
                    <div className="rounded-xl bg-violet-500/10 px-3 py-2 text-[11px] text-violet-800 dark:text-violet-200">
                      PGN-Kommentar: {activeAnalyzedMove.comment}
                    </div>
                  )}
                </>
              ) : activeParsedMove?.comment ? (
                <div className="rounded-xl bg-violet-500/10 px-3 py-2 text-[11px] text-violet-800 dark:text-violet-200">
                  PGN-Kommentar: {activeParsedMove.comment}
                </div>
              ) : null}
            </div>
          )}

          {/* Evaluation Chart */}
          {analysis && (
            <div className="glass-panel rounded-3xl p-4">
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-semibold">Bewertungsverlauf (Weiß-Sicht)</span>
                <span className="text-[11px] text-[var(--text-secondary)]">Klick springt direkt zur Stellung</span>
              </div>
              <EvalChart moves={analysis.moves} selectedPly={exploreFen ? -1 : currentPly} onSelectPly={jumpToPly} />
            </div>
          )}

          {/* Inspector Tabs */}
          <div className="glass-panel flex flex-1 flex-col rounded-3xl overflow-hidden min-h-[300px]">
            <div className="flex gap-1 border-b border-[var(--border-subtle)] px-2 pt-2">
              {[
                { key: 'summary' as const, label: 'Auswertung' },
                { key: 'moves' as const, label: 'Zugliste' },
                { key: 'critical' as const, label: `Kritische Momente${analysis ? ` (${analysis.criticalMoments.length})` : ''}` },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setRightTab(t.key)}
                  className={`rounded-t-xl px-3.5 py-2 text-xs font-semibold transition ${
                    rightTab === t.key ? 'bg-slate-900/6 text-[var(--text-primary)] dark:bg-white/10' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 max-h-[380px]">
              {/* END-OF-GAME SUMMARY WITH ALL 8 CATEGORIES + BRILLIANT HIGHLIGHT */}
              {rightTab === 'summary' && (
                !analysis && compactAnalysis ? (
                  <div className="space-y-4 text-xs">
                    <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-amber-900 dark:text-amber-100 space-y-1">
                      <div className="font-semibold">
                        {compactAnalysis.confidence === 'derived_from_detailed'
                          ? 'Archivierte Zusammenfassung (ehemalige Detailanalyse)'
                          : 'Kompakte Schnellbewertung (Schätzung)'}
                      </div>
                      <p className="text-[11px] opacity-90">
                        {compactAnalysis.confidence === 'derived_from_detailed'
                          ? 'Diese Partie liegt außerhalb der letzten 50 Detailanalysen. Ihre echten Prozentwerte bleiben dauerhaft gespeichert.'
                          : `Berechnet aus ${compactAnalysis.sampledMoves} von ${compactAnalysis.totalUserMoves} eigenen Zügen mit ${compactAnalysis.engineVersion} (Tiefe ${compactAnalysis.depth}).`}
                      </p>
                      {!compactAnalysis.brilliantChecked ? (
                        <p className="font-semibold text-[11px]">
                          Keine detaillierte Brilliant-Prüfung durchgeführt.
                        </p>
                      ) : typeof compactAnalysis.brilliantCount === 'number' && compactAnalysis.brilliantCount > 0 ? (
                        <p className="font-bold text-cyan-700 dark:text-cyan-300">
                          Brilliant: {compactAnalysis.brilliantCount} (Einzelzüge bei Detailanalyse einsehbar)
                        </p>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      <div className="rounded-2xl bg-slate-900/5 p-3 dark:bg-white/6">
                        <div className="text-[11px] text-[var(--text-secondary)]">Spielqualität (Schätzung)</div>
                        <div className="text-2xl font-bold text-sky-600">{compactAnalysis.accuracyEstimate.toFixed(1)} %</div>
                      </div>
                      <div
                        className="rounded-2xl bg-slate-900/5 p-3 dark:bg-white/6"
                        title="ACPL steht für Average Centipawn Loss (100 CP ≈ 1 Bauernwert Verlust pro eigenem Zug). Keine Prozentzahl."
                      >
                        <div className="text-[11px] text-[var(--text-secondary)]">Ø Bewertungsverlust (ACPL)</div>
                        <div className="text-2xl font-bold">{compactAnalysis.acpl} CP</div>
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          ≈ {(compactAnalysis.acpl / 100).toFixed(2).replace('.', ',')} Bauern/Zug
                        </div>
                      </div>
                      <div className="rounded-2xl bg-slate-900/5 p-3 dark:bg-white/6">
                        <div className="text-[11px] text-[var(--text-secondary)]">Gute Züge oder besser</div>
                        <div className="text-2xl font-bold text-emerald-600">{compactAnalysis.goodOrBetterRate.toFixed(1)} %</div>
                      </div>
                    </div>

                    <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] overflow-hidden">
                      {[
                        { label: 'Gut oder besser', val: compactAnalysis.goodOrBetterRate, color: '#10b981' },
                        { label: 'Okay', val: compactAnalysis.okRate, color: '#64748b' },
                        { label: 'Ungenauigkeiten', val: compactAnalysis.inaccuracyRate, color: '#f59e0b' },
                        { label: 'Fehler', val: compactAnalysis.mistakeRate, color: '#f97316' },
                        { label: 'Blunder', val: compactAnalysis.blunderRate, color: '#ef4444' },
                      ].map((row) => (
                        <div key={row.label} className="flex items-center justify-between gap-3 px-3.5 py-2">
                          <span className="min-w-[125px] font-semibold">{row.label}</span>
                          <div className="flex-1 h-2 overflow-hidden rounded-full bg-slate-200/70 dark:bg-slate-800">
                            <div className="h-full rounded-full" style={{ width: `${row.val}%`, backgroundColor: row.color }} />
                          </div>
                          <span className="w-12 text-right font-mono font-bold">{row.val.toFixed(1)} %</span>
                        </div>
                      ))}
                    </div>

                    {game.isStandardVariant && (
                      <button
                        type="button"
                        onClick={() => void prioritizeGame(game.id, true, 'standard', 'quick')}
                        className="w-full rounded-2xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                      >
                        Vollständige Detailanalyse anfordern (Ausnahme)
                      </button>
                    )}
                  </div>
                ) : !analysis ? (
                  <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
                    Starte oben die lokale Stockfish-Analyse, um die vollständige Zugklassifizierung (inkl. Brilliant) zu sehen.
                  </p>
                ) : (
                  <div className="space-y-4 text-xs">
                    {/* Prominent Brilliant Highlight Card when present */}
                    {analysis.moves.some((m) => m.classification === 'brilliant' && (summaryScope === 'both' || (summaryScope === 'user' ? m.isUserMove : !m.isUserMove))) && (
                      <div className="rounded-2xl border border-cyan-500/40 bg-cyan-500/12 p-3.5 space-y-2">
                        <div className="flex items-center gap-2 font-bold text-cyan-800 dark:text-cyan-200">
                          <Sparkles className="h-4 w-4" />
                          Brilliant: {analysis.moves.filter((m) => m.classification === 'brilliant' && (summaryScope === 'both' || (summaryScope === 'user' ? m.isUserMove : !m.isUserMove))).length}
                        </div>
                        {analysis.moves
                          .filter((m) => m.classification === 'brilliant' && (summaryScope === 'both' || (summaryScope === 'user' ? m.isUserMove : !m.isUserMove)))
                          .map((bm) => (
                            <button
                              key={bm.ply}
                              type="button"
                              onClick={() => jumpToPly(bm.ply)}
                              className="w-full rounded-xl bg-white/70 px-3 py-2 text-left text-[11px] hover:bg-white dark:bg-slate-900/60"
                            >
                              <div className="flex justify-between font-bold text-cyan-900 dark:text-cyan-100">
                                <span>
                                  {bm.moveNumber}.{bm.color === 'black' ? '.. ' : ' '}
                                  {bm.san} — Brilliant
                                </span>
                                <span className="font-mono">{formatScore(bm.evalAfter)}</span>
                              </div>
                              {bm.brilliantReason && (
                                <p className="mt-0.5 text-[var(--text-secondary)]">{bm.brilliantReason}</p>
                              )}
                            </button>
                          ))}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex gap-1 rounded-full bg-slate-900/6 p-1 dark:bg-white/10">
                        {[
                          { val: 'user' as const, label: `Meine Züge (${game.userColor === 'white' ? 'Weiß' : 'Schwarz'})` },
                          { val: 'opponent' as const, label: 'Gegner' },
                          { val: 'both' as const, label: 'Beide' },
                        ].map((s) => (
                          <button
                            key={s.val}
                            type="button"
                            onClick={() => setSummaryScope(s.val)}
                            className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                              summaryScope === s.val ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white' : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {summaryScope !== 'both' && activeSummary ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                          <div className="rounded-2xl bg-slate-900/5 p-3 dark:bg-white/6">
                            <div className="text-[11px] text-[var(--text-secondary)]">Genauigkeit (Schätzung)</div>
                            <div className="text-2xl font-bold text-sky-600">{activeSummary.accuracyEstimate.toFixed(1)} %</div>
                          </div>
                          <div
                            className="rounded-2xl bg-slate-900/5 p-3 dark:bg-white/6"
                            title="ACPL steht für Average Centipawn Loss. Der Wert beschreibt den durchschnittlichen Bewertungsverlust deiner eigenen Züge gegenüber der Engine-Referenz. 100 CP entsprechen ungefähr einem Bauernwert."
                          >
                            <div className="text-[11px] text-[var(--text-secondary)]">Ø Bewertungsverlust (ACPL)</div>
                            <div className="text-2xl font-bold">{activeSummary.acpl} CP</div>
                            <div className="text-[10px] text-[var(--text-secondary)]">
                              ≈ {(activeSummary.acpl / 100).toFixed(2).replace('.', ',')} Bauern/Zug
                            </div>
                          </div>
                          <div className="rounded-2xl bg-slate-900/5 p-3 dark:bg-white/6">
                            <div className="text-[11px] text-[var(--text-secondary)]">Ausgewertete Züge</div>
                            <div className="text-2xl font-bold">{summarySum} / {activeSummary.movesCount}</div>
                          </div>
                        </div>

                        <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] overflow-hidden">
                          {CLASSIFICATION_ORDER.map((cat) => {
                            const meta = classificationMeta(cat);
                            const count = activeSummary[cat] ?? 0;
                            const pct = activeSummary.movesCount > 0 ? Math.round((count / activeSummary.movesCount) * 100) : 0;
                            return (
                              <div key={cat} className="flex items-center justify-between gap-3 px-3.5 py-2">
                                <div className="flex items-center gap-2 min-w-[125px]">
                                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: meta.barColor }} />
                                  <span className={`font-semibold ${cat === 'brilliant' ? 'text-cyan-700 dark:text-cyan-300' : ''}`}>
                                    {meta.label}
                                  </span>
                                </div>
                                <div className="flex-1 h-2 overflow-hidden rounded-full bg-slate-200/70 dark:bg-slate-800">
                                  <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: meta.barColor }} />
                                </div>
                                <span className="w-8 text-right font-mono font-bold">{count}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        {[
                          { title: `Weiß (${game.whiteName})`, s: analysis.whiteSummary },
                          { title: `Schwarz (${game.blackName})`, s: analysis.blackSummary },
                        ].map((side) => (
                          <div key={side.title} className="rounded-2xl border border-[var(--border-subtle)] p-3 space-y-1.5">
                            <div className="truncate font-bold">{side.title}</div>
                            <div className="text-lg font-bold text-sky-600">{side.s.accuracyEstimate.toFixed(1)} %</div>
                            <div className="text-[11px] text-[var(--text-secondary)]">Ø {side.s.acpl} cp · {side.s.movesCount} Züge</div>
                            <div className="space-y-1 pt-1 text-[11px]">
                              {CLASSIFICATION_ORDER.map((cat) => (
                                <div key={cat} className="flex justify-between">
                                  <span className={cat === 'brilliant' ? 'font-semibold text-cyan-700 dark:text-cyan-300' : 'text-[var(--text-secondary)]'}>
                                    {classificationMeta(cat).label}
                                  </span>
                                  <span className="font-mono font-semibold">{side.s[cat] ?? 0}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <p className="flex items-start gap-1.5 text-[10px] text-[var(--text-secondary)]">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      Eigene, transparente SIGMA-ANALYSE-Klassifizierung (inkl. Brilliant-Regel für taktisch gerechtfertigte Opfer) — nicht identisch mit Chess.com.
                    </p>
                  </div>
                )
              )}

              {/* MOVE LIST */}
              {rightTab === 'moves' && (
                <div className="space-y-0.5 text-xs">
                  {moveRows.map((row) => (
                    <div key={row.moveNumber} className="grid grid-cols-[36px_1fr_1fr] items-center gap-1 rounded-xl px-1.5 py-0.5">
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">{row.moveNumber}.</span>
                      {[row.white, row.black].map((cell, idx) =>
                        cell ? (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => jumpToPly(cell.ply)}
                            className={`flex items-center justify-between rounded-lg px-2 py-1 font-mono transition ${
                              !exploreFen && currentPly === cell.ply
                                ? 'bg-[var(--accent)] text-white font-semibold'
                                : 'hover:bg-slate-900/6 dark:hover:bg-white/10'
                            }`}
                          >
                            <span>{cell.san}</span>
                            {cell.cls === 'brilliant' ? (
                              <span className="ml-1 rounded bg-cyan-500/25 px-1 text-[9px] font-sans font-bold text-cyan-800 dark:text-cyan-200">
                                Brilliant
                              </span>
                            ) : cell.cls && cell.cls !== 'good' && cell.cls !== 'ok' ? (
                              <span className="ml-1 text-[10px] opacity-90">
                                {classificationMeta(cell.cls).symbol}
                              </span>
                            ) : null}
                          </button>
                        ) : (
                          <span key={idx} />
                        )
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* CRITICAL MOMENTS */}
              {rightTab === 'critical' && (
                <div className="space-y-2">
                  {!analysis ? (
                    <p className="py-8 text-center text-xs text-[var(--text-secondary)]">Noch keine Stockfish-Analyse vorhanden.</p>
                  ) : analysis.criticalMoments.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--text-secondary)]">Keine größeren Wendepunkte erkannt.</p>
                  ) : (
                    analysis.criticalMoments.map((cm) => (
                      <button
                        key={`${cm.ply}-${cm.kind}`}
                        type="button"
                        onClick={() => jumpToPly(cm.ply)}
                        className={`w-full rounded-2xl border p-3 text-left transition ${
                          cm.kind === 'brilliant'
                            ? 'border-cyan-500/35 bg-cyan-500/8 hover:border-cyan-500/60'
                            : 'border-[var(--border-subtle)] bg-white/60 hover:border-sky-400/50 dark:bg-slate-900/50'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>{cm.title}</span>
                          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                            {cm.moveNumber}.{cm.color === 'black' ? '..' : ''} {cm.san}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{cm.summary}</p>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {shareOpen && (
        <ShareAnalysisDialog
          game={game}
          analysis={analysis}
          onClose={() => setShareOpen(false)}
          onToast={pushToast}
        />
      )}
    </div>
  );
};
