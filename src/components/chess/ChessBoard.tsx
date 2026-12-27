'use client';

import React, { useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type { BoardTheme, EngineScore, MoveClassification, PlayerColor } from '@/types/chess';
import { ChessPieceSvg, type PieceCode } from '@/components/chess/ChessPieces';
import { evalBarPercentWhite, formatScore } from '@/lib/chess/evalMath';

export interface BoardArrow {
  from: string;
  to: string;
  color?: string;
}

interface ChessBoardProps {
  fen: string;
  orientation?: PlayerColor;
  lastMove?: { from: string; to: string } | null;
  arrows?: BoardArrow[];
  badgeSquare?: string | null;
  badgeClassification?: MoveClassification | null;
  interactive?: boolean;
  onMove?: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => boolean | void;
  showCoordinates?: boolean;
  theme?: BoardTheme;
  evalScore?: EngineScore | null;
  showEvalBar?: boolean;
  className?: string;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

const BOARD_THEMES: Record<
  BoardTheme,
  {
    light: string;
    dark: string;
    lightCoord: string;
    darkCoord: string;
    lastLight: string;
    lastDark: string;
    frame: string;
  }
> = {
  slate: {
    light: '#eef1f5',
    dark: '#7c90a6',
    lightCoord: '#475569',
    darkCoord: '#f8fafc',
    lastLight: '#dbeafe',
    lastDark: '#5b82b3',
    frame: 'rgba(148, 163, 184, 0.3)',
  },
  wood: {
    light: '#f0e2c8',
    dark: '#a97b52',
    lightCoord: '#6b472a',
    darkCoord: '#fef3e2',
    lastLight: '#f6d88b',
    lastDark: '#c9a03d',
    frame: 'rgba(120, 80, 48, 0.28)',
  },
  sage: {
    light: '#edf2eb',
    dark: '#6c9178',
    lightCoord: '#3e5d48',
    darkCoord: '#f4f9f5',
    lastLight: '#d4ecc9',
    lastDark: '#507d5f',
    frame: 'rgba(72, 118, 86, 0.26)',
  },
  ocean: {
    light: '#e8f1f8',
    dark: '#4d7c9c',
    lightCoord: '#2e516b',
    darkCoord: '#f0f8ff',
    lastLight: '#bae6fd',
    lastDark: '#2f6f99',
    frame: 'rgba(56, 120, 164, 0.28)',
  },
};

const BADGE_STYLE: Record<MoveClassification, { bg: string; label: string }> = {
  brilliant: { bg: '#0891b2', label: '!!' },
  best: { bg: '#059669', label: '★' },
  excellent: { bg: '#10b981', label: '!' },
  good: { bg: '#3b82f6', label: '✓' },
  ok: { bg: '#64748b', label: '○' },
  inaccuracy: { bg: '#d97706', label: '?!' },
  mistake: { bg: '#ea580c', label: '?' },
  blunder: { bg: '#dc2626', label: '??' },
};

function squareCenter(sq: string, orientation: PlayerColor): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  const col = orientation === 'white' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'white' ? rankIdx : 7 - rankIdx;
  return { x: (col + 0.5) * 12.5, y: (row + 0.5) * 12.5 };
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation = 'white',
  lastMove = null,
  arrows = [],
  badgeSquare = null,
  badgeClassification = null,
  interactive = false,
  onMove,
  showCoordinates = true,
  theme = 'slate',
  evalScore = null,
  showEvalBar = false,
  className = '',
}) => {
  const palette = BOARD_THEMES[theme] ?? BOARD_THEMES.slate;
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [dragSource, setDragSource] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square; color: 'w' | 'b' } | null>(null);

  const chessInstance = useMemo(() => {
    const c = new Chess();
    try {
      c.load(fen);
    } catch {
      // Fall back to default start position if an invalid FEN arrives
    }
    return c;
  }, [fen]);

  const legalTargets = useMemo(() => {
    const map = new Map<string, { capture: boolean; isPromotion: boolean }>();
    if (!interactive || !selectedSquare) return map;
    try {
      const moves = chessInstance.moves({ square: selectedSquare, verbose: true });
      for (const m of moves) {
        map.set(m.to, {
          capture: Boolean(m.captured),
          isPromotion: Boolean(m.promotion),
        });
      }
    } catch {
      return map;
    }
    return map;
  }, [chessInstance, interactive, selectedSquare]);

  const { squares, checkedKingSquare } = useMemo(() => {
    const matrix = chessInstance.board();
    const inCheck = chessInstance.inCheck();
    const turn = chessInstance.turn();
    let kingSq: string | null = null;

    const rows = orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
    const cols = orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

    const list: Array<{
      square: Square;
      piece: PieceCode | null;
      pieceColor: 'w' | 'b' | null;
      isLight: boolean;
      rankLabel: string | null;
      fileLabel: string | null;
    }> = [];

    for (let rp = 0; rp < 8; rp++) {
      const r = rows[rp];
      for (let cp = 0; cp < 8; cp++) {
        const c = cols[cp];
        const cell = matrix[r][c];
        const square = `${FILES[c]}${RANKS[r]}` as Square;
        const piece: PieceCode | null = cell
          ? (`${cell.color}${cell.type.toUpperCase()}` as PieceCode)
          : null;
        if (inCheck && cell && cell.type === 'k' && cell.color === turn) {
          kingSq = square;
        }
        list.push({
          square,
          piece,
          pieceColor: cell ? cell.color : null,
          isLight: (r + c) % 2 === 0,
          rankLabel: cp === 0 ? RANKS[r] : null,
          fileLabel: rp === 7 ? FILES[c] : null,
        });
      }
    }

    return { squares: list, checkedKingSquare: kingSq };
  }, [chessInstance, orientation]);

  const attemptMove = (from: Square, to: Square) => {
    if (!interactive || !onMove) return;
    const moves = chessInstance.moves({ square: from, verbose: true });
    const matching = moves.filter((m) => m.to === to);
    if (matching.length === 0) return;

    if (matching.some((m) => m.promotion)) {
      setPendingPromotion({ from, to, color: chessInstance.turn() });
      return;
    }
    onMove(from, to);
    setSelectedSquare(null);
  };

  const handleSquareClick = (sq: Square, pieceColor: 'w' | 'b' | null) => {
    if (!interactive) return;
    if (pendingPromotion) return;

    if (selectedSquare && selectedSquare !== sq && legalTargets.has(sq)) {
      attemptMove(selectedSquare, sq);
      return;
    }

    if (pieceColor && pieceColor === chessInstance.turn()) {
      setSelectedSquare((prev) => (prev === sq ? null : sq));
    } else {
      setSelectedSquare(null);
    }
  };

  const handlePromotionChoice = (promo: 'q' | 'r' | 'b' | 'n') => {
    if (!pendingPromotion || !onMove) return;
    onMove(pendingPromotion.from, pendingPromotion.to, promo);
    setPendingPromotion(null);
    setSelectedSquare(null);
  };

  const whiteBarPct = evalScore ? evalBarPercentWhite(evalScore) : 50;
  const barFlexWhite = orientation === 'white' ? whiteBarPct : 100 - whiteBarPct;
  const isScorePositiveForBottom =
    evalScore !== null &&
    (evalScore.type === 'mate'
      ? evalScore.value >= 0
      : evalScore.value >= 0);

  return (
    <div className={`flex items-stretch gap-2.5 select-none ${className}`}>
      {/* Vertical Evaluation Bar */}
      {showEvalBar && (
        <div
          className="relative flex w-6 shrink-0 flex-col overflow-hidden rounded-full border border-slate-300/70 bg-slate-800 shadow-inner dark:border-slate-700"
          aria-label={evalScore ? `Bewertung ${formatScore(evalScore)}` : 'Bewertungsbalken'}
          title={evalScore ? `Bewertung (Weiß-Sicht): ${formatScore(evalScore)}` : 'Noch nicht analysiert'}
        >
          {orientation === 'white' ? (
            <>
              <div
                className="w-full bg-slate-800 transition-[height] duration-300 ease-out"
                style={{ height: `${100 - whiteBarPct}%` }}
              />
              <div
                className="w-full bg-slate-50 transition-[height] duration-300 ease-out"
                style={{ height: `${whiteBarPct}%` }}
              />
            </>
          ) : (
            <>
              <div
                className="w-full bg-slate-50 transition-[height] duration-300 ease-out"
                style={{ height: `${whiteBarPct}%` }}
              />
              <div
                className="w-full bg-slate-800 transition-[height] duration-300 ease-out"
                style={{ height: `${100 - whiteBarPct}%` }}
              />
            </>
          )}
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-slate-400/60" />
          <span
            className={`pointer-events-none absolute inset-x-0 text-center text-[9px] font-bold tracking-tight ${
              barFlexWhite >= 50
                ? orientation === 'white'
                  ? 'bottom-1.5 text-slate-900'
                  : 'bottom-1.5 text-slate-100'
                : orientation === 'white'
                ? 'top-1.5 text-slate-100'
                : 'top-1.5 text-slate-900'
            }`}
            style={{ opacity: isScorePositiveForBottom || evalScore ? 0.95 : 0.6 }}
          >
            {evalScore ? formatScore(evalScore).replace('+', '') : '0.0'}
          </span>
        </div>
      )}

      {/* Main Board Container */}
      <div
        className="relative aspect-square w-full overflow-hidden rounded-2xl shadow-[0_12px_36px_-12px_rgba(15,23,42,0.3)]"
        style={{
          border: `1px solid ${palette.frame}`,
        }}
      >
        <div className="relative grid h-full w-full grid-cols-8 grid-rows-8">
          {squares.map(({ square, piece, pieceColor, isLight, rankLabel, fileLabel }) => {
            const isLastMove = lastMove?.from === square || lastMove?.to === square;
            const isSelected = selectedSquare === square;
            const targetInfo = legalTargets.get(square);
            const isChecked = checkedKingSquare === square;
            const showBadge = badgeSquare === square && badgeClassification && BADGE_STYLE[badgeClassification];

            const bgColor = isLastMove
              ? isLight
                ? palette.lastLight
                : palette.lastDark
              : isLight
              ? palette.light
              : palette.dark;

            return (
              <div
                key={square}
                onClick={() => handleSquareClick(square, pieceColor)}
                onDragOver={(e) => {
                  if (interactive) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (!interactive) return;
                  e.preventDefault();
                  const from = (e.dataTransfer.getData('text/plain') || dragSource) as Square | '';
                  if (from && from !== square) {
                    attemptMove(from as Square, square);
                  }
                  setDragSource(null);
                }}
                style={{ backgroundColor: bgColor }}
                className={`relative flex items-center justify-center transition-colors duration-100 ${
                  interactive ? 'cursor-pointer' : ''
                }`}
              >
                {isSelected && (
                  <div className="pointer-events-none absolute inset-0 bg-sky-400/35 ring-2 ring-inset ring-sky-500/75" />
                )}

                {isChecked && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(239,68,68,0.88) 0%, rgba(220,38,38,0.45) 52%, transparent 82%)',
                    }}
                  />
                )}

                {showCoordinates && rankLabel && (
                  <span
                    style={{ color: isLight ? palette.lightCoord : palette.darkCoord }}
                    className="pointer-events-none absolute left-[6%] top-[4%] text-[clamp(9px,1.05vw,12px)] font-semibold leading-none opacity-85"
                  >
                    {rankLabel}
                  </span>
                )}

                {showCoordinates && fileLabel && (
                  <span
                    style={{ color: isLight ? palette.lightCoord : palette.darkCoord }}
                    className="pointer-events-none absolute bottom-[4%] right-[6%] text-[clamp(9px,1.05vw,12px)] font-semibold leading-none opacity-85"
                  >
                    {fileLabel}
                  </span>
                )}

                {/* Legal move hint */}
                {targetInfo && !targetInfo.capture && (
                  <div className="pointer-events-none z-10 h-[28%] w-[28%] rounded-full bg-slate-900/25" />
                )}
                {targetInfo && targetInfo.capture && (
                  <div className="pointer-events-none absolute inset-[6%] z-10 rounded-full border-[4px] border-slate-900/28" />
                )}

                {/* Piece */}
                {piece && (
                  <div
                    draggable={interactive && pieceColor === chessInstance.turn()}
                    onDragStart={(e) => {
                      if (!interactive || pieceColor !== chessInstance.turn()) {
                        e.preventDefault();
                        return;
                      }
                      e.dataTransfer.setData('text/plain', square);
                      setDragSource(square);
                      setSelectedSquare(square);
                    }}
                    onDragEnd={() => setDragSource(null)}
                    className="relative z-10 h-[88%] w-[88%] drop-shadow-[0_2px_2.5px_rgba(15,23,42,0.3)] transition-transform duration-100 active:scale-105"
                  >
                    <ChessPieceSvg piece={piece} />
                  </div>
                )}

                {/* Move classification badge */}
                {showBadge && badgeClassification && (
                  <span
                    style={{ backgroundColor: BADGE_STYLE[badgeClassification].bg }}
                    className="pointer-events-none absolute right-[4%] top-[4%] z-20 flex h-[24%] min-w-[24%] items-center justify-center rounded-full px-1 text-[clamp(8px,0.9vw,11px)] font-bold leading-none text-white shadow-md ring-1 ring-white/80"
                  >
                    {BADGE_STYLE[badgeClassification].label}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* SVG Overlay Arrows (e.g. Stockfish Best Move) */}
        {arrows.length > 0 && (
          <svg
            viewBox="0 0 100 100"
            className="pointer-events-none absolute inset-0 z-20 h-full w-full"
          >
            <defs>
              {arrows.map((a, idx) => {
                const col = a.color ?? 'rgba(16, 185, 129, 0.85)';
                return (
                  <marker
                    key={`m-${idx}`}
                    id={`arrow-head-${idx}`}
                    markerWidth="3.2"
                    markerHeight="3.2"
                    refX="2.1"
                    refY="1.6"
                    orient="auto"
                  >
                    <polygon points="0 0, 3.2 1.6, 0 3.2" fill={col} />
                  </marker>
                );
              })}
            </defs>
            {arrows.map((a, idx) => {
              if (!a.from || !a.to || a.from.length < 2 || a.to.length < 2) return null;
              const start = squareCenter(a.from, orientation);
              const end = squareCenter(a.to, orientation);
              const dx = end.x - start.x;
              const dy = end.y - start.y;
              const len = Math.hypot(dx, dy) || 1;
              const trim = 3.2;
              const ex = end.x - (dx / len) * trim;
              const ey = end.y - (dy / len) * trim;
              const col = a.color ?? 'rgba(16, 185, 129, 0.85)';
              return (
                <line
                  key={`l-${idx}-${a.from}-${a.to}`}
                  x1={start.x}
                  y1={start.y}
                  x2={ex}
                  y2={ey}
                  stroke={col}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  markerEnd={`url(#arrow-head-${idx})`}
                  opacity="0.9"
                />
              );
            })}
          </svg>
        )}

        {/* Pawn Promotion Dialog */}
        {pendingPromotion && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs">
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/40 bg-white/95 p-4 shadow-2xl dark:bg-slate-900/95">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Umwandlung wählen
              </p>
              <div className="flex gap-2">
                {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                  <button
                    key={promo}
                    type="button"
                    onClick={() => handlePromotionChoice(promo)}
                    className="h-14 w-14 rounded-xl border border-slate-200 bg-slate-50 p-1.5 transition hover:scale-105 hover:border-sky-400 hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <ChessPieceSvg
                      piece={`${pendingPromotion.color}${promo.toUpperCase()}` as PieceCode}
                    />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPendingPromotion(null)}
                className="mt-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Abbrechen
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
