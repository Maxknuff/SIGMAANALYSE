import { Chess } from 'chess.js';
import type { EnginePvLine, EngineScore } from '@/types/chess';
import { normalizeScoreToWhite } from '@/lib/chess/evalMath';

export interface ParsedUciInfo {
  depth: number;
  multipv: number;
  score: EngineScore; // Normalized to White perspective
  nodes?: number;
  nps?: number;
  pvUci: string[];
  isBound: boolean;
}

export interface ParsedBestMove {
  bestmove: string | null;
  ponder: string | null;
}

/**
 * Parse a Stockfish `info` line into structured data with score normalized to White's perspective.
 */
export function parseUciInfoLine(line: string, sideToMove: 'w' | 'b'): ParsedUciInfo | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('info ')) return null;
  // Ignore informational strings without scores or currmove notices
  if (trimmed.includes(' string ') || !trimmed.includes(' score ')) return null;

  const tokens = trimmed.split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let nodes: number | undefined;
  let nps: number | undefined;
  let score: EngineScore | null = null;
  let isBound = false;
  let pvStart = -1;

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'depth' && i + 1 < tokens.length) {
      depth = Number(tokens[++i]);
    } else if (tok === 'multipv' && i + 1 < tokens.length) {
      multipv = Number(tokens[++i]);
    } else if (tok === 'nodes' && i + 1 < tokens.length) {
      nodes = Number(tokens[++i]);
    } else if (tok === 'nps' && i + 1 < tokens.length) {
      nps = Number(tokens[++i]);
    } else if (tok === 'score' && i + 2 < tokens.length) {
      const kind = tokens[i + 1];
      const val = Number(tokens[i + 2]);
      if ((kind === 'cp' || kind === 'mate') && Number.isFinite(val)) {
        score = normalizeScoreToWhite({ type: kind, value: val }, sideToMove);
      }
      i += 2;
      if (i + 1 < tokens.length && (tokens[i + 1] === 'upperbound' || tokens[i + 1] === 'lowerbound')) {
        isBound = true;
        i++;
      }
    } else if (tok === 'pv') {
      pvStart = i + 1;
      break;
    }
  }

  if (!score || !Number.isFinite(depth) || depth <= 0) return null;

  const pvUci = pvStart >= 0 ? tokens.slice(pvStart).filter((t) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t)) : [];

  return {
    depth,
    multipv: Number.isFinite(multipv) && multipv >= 1 ? multipv : 1,
    score,
    nodes,
    nps,
    pvUci,
    isBound,
  };
}

/**
 * Parse a `bestmove <uci> [ponder <uci>]` line.
 */
export function parseBestMoveLine(line: string): ParsedBestMove | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('bestmove ')) return null;
  const parts = trimmed.split(/\s+/);
  const rawBest = parts[1];
  const bestmove = rawBest && rawBest !== '(none)' && rawBest !== '0000' ? rawBest : null;
  let ponder: string | null = null;
  const ponderIdx = parts.indexOf('ponder');
  if (ponderIdx >= 0 && parts[ponderIdx + 1] && parts[ponderIdx + 1] !== '(none)') {
    ponder = parts[ponderIdx + 1];
  }
  return { bestmove, ponder };
}

/**
 * Convert a single UCI move string on a FEN position into SAN. Returns null if illegal.
 */
export function uciMoveToSan(fen: string, uci: string): string | null {
  if (!uci || uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length >= 5 ? uci[4].toLowerCase() : undefined;
    const move = chess.move({ from, to, promotion });
    return move ? move.san : null;
  } catch {
    return null;
  }
}

/**
 * Convert a PV sequence of UCI moves into SAN notation safely.
 */
export function pvUciToSan(fen: string, pvUci: string[], maxPlies = 10): string[] {
  const result: string[] = [];
  try {
    const chess = new Chess(fen);
    for (const uci of pvUci.slice(0, maxPlies)) {
      if (uci.length < 4) break;
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length >= 5 ? uci[4].toLowerCase() : undefined,
      });
      if (!move) break;
      result.push(move.san);
    }
  } catch {
    // Stop cleanly if PV hits an unexpected state
  }
  return result;
}

/**
 * Convert a ParsedUciInfo into a full EnginePvLine with SAN conversion.
 */
export function toEnginePvLine(info: ParsedUciInfo, fen: string): EnginePvLine {
  return {
    multipv: info.multipv,
    depth: info.depth,
    score: info.score,
    pvUci: info.pvUci,
    pvSan: pvUciToSan(fen, info.pvUci),
    nodes: info.nodes,
    nps: info.nps,
  };
}
