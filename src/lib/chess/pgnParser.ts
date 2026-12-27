import { Chess } from 'chess.js';
import type {
  GameResult,
  PgnAnnotationMeta,
  PlayerColor,
  StoredGame,
  TimeClass,
} from '@/types/chess';
import { lookupOpeningByMoves, parseEcoUrlName } from '@/lib/openings/ecoDatabase';

export interface ChessComArchiveGameRaw {
  url?: string;
  pgn?: string;
  time_control?: string;
  end_time?: number;
  rated?: boolean;
  rules?: string;
  time_class?: string;
  eco?: string;
  white?: { username?: string; rating?: number; result?: string };
  black?: { username?: string; rating?: number; result?: string };
}

export interface ParsedMoveStep {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  inCheck: boolean;
  isCheckmate: boolean;
  clockSeconds?: number;
  evalTagWhite?: { type: 'cp' | 'mate'; value: number };
  comment?: string;
}

export function hashString(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function extractPgnHeaders(pgn: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const regex = /^\s*\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pgn)) !== null) {
    headers[match[1]] = match[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return headers;
}

/**
 * Parse a `[%eval ...]` tag value into a White-perspective EngineScore.
 * Examples: "0.35" -> +35cp, "-1.20" -> -120cp, "#3" -> mate +3, "#-2" -> mate -2
 */
export function parseEvalTagValue(raw: string): { type: 'cp' | 'mate'; value: number } | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const mateMatch = trimmed.match(/^(M|#)(-?)(\d+)$/i) ?? trimmed.match(/^(-?)(M|#)(\d+)$/i);
  if (mateMatch) {
    const neg = mateMatch[1] === '-' || mateMatch[2] === '-';
    const n = Number(mateMatch[3]);
    if (Number.isFinite(n) && n > 0) {
      return { type: 'mate', value: neg ? -n : n };
    }
  }
  const num = Number(trimmed);
  if (Number.isFinite(num)) {
    return { type: 'cp', value: Math.round(num * 100) };
  }
  return undefined;
}

/**
 * Parse a `[%clk HH:MM:SS(.d)]` tag into seconds.
 */
export function parseClockTagSeconds(raw: string): number | undefined {
  const trimmed = raw.trim();
  const parts = trimmed.split(':').map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return undefined;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return undefined;
}

/**
 * Inspect PGN text for `[%eval]`, `[%clk]`, and human comments so we honestly label
 * whether external/Chess.com annotations are actually present.
 */
export function extractPgnAnnotationMeta(pgn: string): PgnAnnotationMeta {
  const evalMatches = pgn.match(/\[%eval\s+[^\]]+\]/gi) ?? [];
  const clkMatches = pgn.match(/\[%clk\s+[^\]]+\]/gi) ?? [];

  // Strip header lines before checking comments
  const movetext = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, '');
  const comments = movetext.match(/\{[^}]*\}/g) ?? [];
  const meaningfulComments = comments.filter((c) => {
    const cleaned = c.replace(/^\{|\}$/g, '').replace(/\[%[^\]]+\]/g, '').trim();
    return cleaned.length > 0;
  });

  return {
    hasEvalTags: evalMatches.length > 0,
    hasClockTags: clkMatches.length > 0,
    hasComments: meaningfulComments.length > 0,
    evalCount: evalMatches.length,
    clockCount: clkMatches.length,
    commentCount: meaningfulComments.length,
  };
}

/**
 * Extract per-move inline comments (after removing variations) indexed by ply (1-based).
 */
function extractMoveAnnotationsByPly(pgn: string): Map<number, {
  clockSeconds?: number;
  evalTagWhite?: { type: 'cp' | 'mate'; value: number };
  comment?: string;
}> {
  const map = new Map<
    number,
    {
      clockSeconds?: number;
      evalTagWhite?: { type: 'cp' | 'mate'; value: number };
      comment?: string;
    }
  >();

  // Remove headers
  let text = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ');

  // Remove nested parenthetical variations while preserving comments attached to main line
  let prev = '';
  while (prev !== text) {
    prev = text;
    text = text.replace(/\([^()]*\)/g, ' ');
  }

  // Tokenize comments and main-line tokens
  const tokenRegex = /\{[^}]*\}|\S+/g;
  let ply = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    const tok = match[0];
    if (tok.startsWith('{') && tok.endsWith('}')) {
      if (ply <= 0) continue;
      const body = tok.slice(1, -1);
      const entry = map.get(ply) ?? {};
      const evalM = body.match(/\[%eval\s+([^\]]+)\]/i);
      if (evalM) entry.evalTagWhite = parseEvalTagValue(evalM[1]);
      const clkM = body.match(/\[%clk\s+([^\]]+)\]/i);
      if (clkM) entry.clockSeconds = parseClockTagSeconds(clkM[1]);
      const plain = body.replace(/\[%[^\]]+\]/g, '').replace(/\s+/g, ' ').trim();
      if (plain) entry.comment = entry.comment ? `${entry.comment} ${plain}` : plain;
      map.set(ply, entry);
      continue;
    }

    // Skip move numbers, NAGs, results
    if (/^\d+\.+$/.test(tok) || /^\$\d+$/.test(tok) || tok === '1-0' || tok === '0-1' || tok === '1/2-1/2' || tok === '*') {
      continue;
    }
    ply++;
  }

  return map;
}

export function normalizeTimeClass(raw?: string): TimeClass {
  const val = (raw ?? '').toLowerCase().trim();
  if (val === 'bullet') return 'bullet';
  if (val === 'blitz') return 'blitz';
  if (val === 'rapid') return 'rapid';
  if (val === 'daily' || val === 'correspondence') return 'daily';
  return 'other';
}

export function inferTimeClassFromControl(timeControl?: string): TimeClass {
  if (!timeControl) return 'other';
  if (timeControl.includes('/')) return 'daily';
  const [baseStr, incStr] = timeControl.split('+');
  const base = Number(baseStr);
  const inc = Number(incStr ?? '0');
  if (!Number.isFinite(base)) return 'other';
  const estimated = base + inc * 40;
  if (estimated < 180) return 'bullet';
  if (estimated < 600) return 'blitz';
  if (estimated < 3600) return 'rapid';
  return 'daily';
}

export function resolvePgnResult(raw?: string): '1-0' | '0-1' | '1/2-1/2' | '*' {
  const trimmed = (raw ?? '').trim();
  if (trimmed === '1-0' || trimmed === '0-1' || trimmed === '1/2-1/2') return trimmed;
  return '*';
}

export function mapChessComResultToUser(
  pgnResult: '1-0' | '0-1' | '1/2-1/2' | '*',
  userColor: PlayerColor,
  whiteResultRaw?: string,
  blackResultRaw?: string
): GameResult {
  const ownRaw = (userColor === 'white' ? whiteResultRaw : blackResultRaw)?.toLowerCase();
  if (ownRaw === 'win') return 'win';
  if (
    ownRaw === 'checkmated' ||
    ownRaw === 'timeout' ||
    ownRaw === 'resigned' ||
    ownRaw === 'lose' ||
    ownRaw === 'abandoned'
  ) {
    return 'loss';
  }
  if (
    ownRaw === 'agreed' ||
    ownRaw === 'repetition' ||
    ownRaw === 'stalemate' ||
    ownRaw === 'insufficient' ||
    ownRaw === '50move' ||
    ownRaw === 'timevsinsufficient'
  ) {
    return 'draw';
  }
  if (pgnResult === '1-0') return userColor === 'white' ? 'win' : 'loss';
  if (pgnResult === '0-1') return userColor === 'black' ? 'win' : 'loss';
  return 'draw';
}

export function archiveKeyFromTimestamp(epochSeconds: number): string {
  const d = new Date(epochSeconds * 1000);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function parsePgnMoves(pgn: string): {
  headers: Record<string, string>;
  startFen: string;
  moves: ParsedMoveStep[];
  sanList: string[];
  annotationMeta: PgnAnnotationMeta;
  error?: string;
} {
  const headers = extractPgnHeaders(pgn);
  const annotationMeta = extractPgnAnnotationMeta(pgn);
  const defaultStart = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const startFen = headers.FEN && headers.SetUp === '1' ? headers.FEN : defaultStart;

  if (!pgn || pgn.trim().length === 0) {
    return { headers, startFen, moves: [], sanList: [], annotationMeta, error: 'Leere PGN-Daten.' };
  }

  const annotations = extractMoveAnnotationsByPly(pgn);

  const loader = new Chess();
  try {
    loader.loadPgn(pgn, { strict: false });
  } catch (err) {
    return {
      headers,
      startFen,
      moves: [],
      sanList: [],
      annotationMeta,
      error: err instanceof Error ? err.message : 'Ungültige PGN-Datei.',
    };
  }

  const verboseHistory = loader.history({ verbose: true });
  const replay = new Chess();
  try {
    if (headers.FEN && headers.SetUp === '1') {
      replay.load(headers.FEN);
    }
  } catch {
    return {
      headers,
      startFen,
      moves: [],
      sanList: [],
      annotationMeta,
      error: 'Ungültige Startstellung (FEN).',
    };
  }

  const actualStartFen = replay.fen();
  const moves: ParsedMoveStep[] = [];
  const sanList: string[] = [];

  for (let i = 0; i < verboseHistory.length; i++) {
    const h = verboseHistory[i];
    const fenBefore = replay.fen();
    const applied = replay.move({
      from: h.from,
      to: h.to,
      promotion: h.promotion,
    });
    if (!applied) break;
    const fenAfter = replay.fen();
    const color: PlayerColor = applied.color === 'w' ? 'white' : 'black';
    const ply = i + 1;
    const ann = annotations.get(ply);
    moves.push({
      ply,
      moveNumber: Math.floor(i / 2) + 1,
      color,
      san: applied.san,
      uci: `${applied.from}${applied.to}${applied.promotion ?? ''}`,
      from: applied.from,
      to: applied.to,
      promotion: applied.promotion,
      fenBefore,
      fenAfter,
      inCheck: replay.inCheck(),
      isCheckmate: replay.isCheckmate(),
      clockSeconds: ann?.clockSeconds,
      evalTagWhite: ann?.evalTagWhite,
      comment: ann?.comment,
    });
    sanList.push(applied.san);
  }

  return { headers, startFen: actualStartFen, moves, sanList, annotationMeta };
}

export function splitMultiPgn(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  return normalized
    .split(/\n{2,}(?=\[Event\s+")/g)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

export function resolveOpening(
  headers: Record<string, string>,
  sanList: string[],
  ecoUrl?: string
): { eco: string; openingName: string; openingSource: StoredGame['openingSource'] } {
  const rawEco = (headers.ECO ?? '').trim();
  const rawOpening = (headers.Opening ?? '').trim();
  const effectiveEcoUrl = ecoUrl ?? headers.ECOUrl;

  if (rawOpening && rawOpening !== '?') {
    return {
      eco: rawEco || '—',
      openingName: rawOpening,
      openingSource: 'pgn',
    };
  }

  const localMatch = lookupOpeningByMoves(sanList);
  if (localMatch) {
    return {
      eco: rawEco || localMatch.eco,
      openingName: localMatch.name,
      openingSource: 'local-db',
    };
  }

  const urlName = parseEcoUrlName(effectiveEcoUrl);
  if (urlName) {
    return {
      eco: rawEco || '—',
      openingName: urlName,
      openingSource: 'eco-url',
    };
  }

  return {
    eco: rawEco || '—',
    openingName: 'Unbekannte Eröffnung',
    openingSource: 'unknown',
  };
}

export function normalizeChessComGame(
  raw: ChessComArchiveGameRaw,
  ownerUsername: string
): StoredGame | null {
  const ownerLower = ownerUsername.trim().toLowerCase();
  const whiteName = raw.white?.username?.trim() ?? '';
  const blackName = raw.black?.username?.trim() ?? '';
  if (!whiteName || !blackName) return null;

  const isWhite = whiteName.toLowerCase() === ownerLower;
  const isBlack = blackName.toLowerCase() === ownerLower;
  const userColor: PlayerColor = isBlack && !isWhite ? 'black' : 'white';
  const opponentName = userColor === 'white' ? blackName : whiteName;

  const whiteRating = typeof raw.white?.rating === 'number' ? raw.white.rating : null;
  const blackRating = typeof raw.black?.rating === 'number' ? raw.black.rating : null;
  const userRating = userColor === 'white' ? whiteRating : blackRating;
  const opponentRating = userColor === 'white' ? blackRating : whiteRating;

  const pgn = raw.pgn ?? '';
  const headers = extractPgnHeaders(pgn);
  const rules = (raw.rules ?? headers.Variant ?? 'chess').toLowerCase();
  const isStandardVariant =
    (rules === 'chess' || rules === 'standard' || rules === '') &&
    headers.SetUp !== '1';

  const parsed = isStandardVariant && pgn
    ? parsePgnMoves(pgn)
    : {
        headers,
        startFen: '',
        moves: [],
        sanList: [],
        annotationMeta: extractPgnAnnotationMeta(pgn),
      };

  const pgnResult = resolvePgnResult(headers.Result);
  const result = mapChessComResultToUser(pgnResult, userColor, raw.white?.result, raw.black?.result);

  const endTime = typeof raw.end_time === 'number' && Number.isFinite(raw.end_time)
    ? raw.end_time
    : Math.floor(Date.now() / 1000);
  const dateIso = new Date(endTime * 1000).toISOString();

  const timeClass = raw.time_class
    ? normalizeTimeClass(raw.time_class)
    : inferTimeClassFromControl(raw.time_control ?? headers.TimeControl);

  const ecoUrl = raw.eco ?? headers.ECOUrl;
  const opening = isStandardVariant
    ? resolveOpening(headers, parsed.sanList, ecoUrl)
    : { eco: '—', openingName: `Variante (${rules})`, openingSource: 'unknown' as const };

  const idSource = raw.url?.trim() || `${whiteName}|${blackName}|${endTime}|${pgn}`;
  const id = raw.url?.trim() ? `cc:${raw.url.trim()}` : `pgn:${hashString(idSource)}`;

  const hasAnnotatedEvals = parsed.annotationMeta.hasEvalTags;
  const dataSourceLabel = hasAnnotatedEvals ? 'chesscom_annotated_pgn' : 'chesscom_game_only';
  const openingSeq = parsed.sanList.slice(0, 6).join(' ');

  return {
    id,
    source: 'chesscom',
    dataSourceLabel,
    ownerUsername: ownerLower,
    url: raw.url,
    pgn,
    whiteName,
    blackName,
    whiteRating,
    blackRating,
    userColor,
    opponentName,
    userRating,
    opponentRating,
    result,
    pgnResult,
    termination: headers.Termination ?? raw[userColor]?.result ?? '',
    timeClass,
    timeControl: raw.time_control ?? headers.TimeControl ?? '',
    rated: Boolean(raw.rated ?? true),
    endTime,
    dateIso,
    rules: rules || 'chess',
    isStandardVariant,
    eco: opening.eco,
    openingName: opening.openingName,
    openingSource: opening.openingSource,
    ecoUrl,
    openingSeq,
    moveCount: Math.ceil(parsed.moves.length / 2),
    plyCount: parsed.moves.length,
    archiveKey: archiveKeyFromTimestamp(endTime),
    hasChessComAnnotations: hasAnnotatedEvals,
    pgnMeta: parsed.annotationMeta,
    analyzed: false,
    createdAt: Date.now(),
  };
}

export function normalizeManualPgnGame(
  pgn: string,
  ownerUsername: string
): { game: StoredGame | null; error?: string } {
  const trimmed = pgn.trim();
  if (!trimmed) return { game: null, error: 'Leere PGN-Eingabe.' };

  const parsed = parsePgnMoves(trimmed);
  const headers = parsed.headers;
  const variant = (headers.Variant ?? 'chess').toLowerCase();
  const isStandardVariant = (variant === 'chess' || variant === 'standard' || variant === '') && headers.SetUp !== '1';

  if (isStandardVariant && parsed.error) {
    return { game: null, error: parsed.error };
  }

  const ownerLower = ownerUsername.trim().toLowerCase() || 'local';
  const whiteName = headers.White?.trim() || 'Weiß';
  const blackName = headers.Black?.trim() || 'Schwarz';

  const isWhite = whiteName.toLowerCase() === ownerLower;
  const isBlack = blackName.toLowerCase() === ownerLower;
  const userColor: PlayerColor = isBlack && !isWhite ? 'black' : 'white';
  const opponentName = userColor === 'white' ? blackName : whiteName;

  const parseElo = (val?: string): number | null => {
    if (!val) return null;
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };
  const whiteRating = parseElo(headers.WhiteElo);
  const blackRating = parseElo(headers.BlackElo);
  const userRating = userColor === 'white' ? whiteRating : blackRating;
  const opponentRating = userColor === 'white' ? blackRating : whiteRating;

  const pgnResult = resolvePgnResult(headers.Result);
  const result = mapChessComResultToUser(pgnResult, userColor);

  let endTime = Math.floor(Date.now() / 1000);
  const rawDate = headers.UTCDate ?? headers.Date;
  if (rawDate && /^\d{4}\.\d{2}\.\d{2}$/.test(rawDate)) {
    const isoDate = rawDate.replace(/\./g, '-');
    const rawTime = headers.UTCTime ?? headers.StartTime ?? '12:00:00';
    const ts = Date.parse(`${isoDate}T${rawTime}Z`);
    if (Number.isFinite(ts)) {
      endTime = Math.floor(ts / 1000);
    }
  }

  const opening = isStandardVariant
    ? resolveOpening(headers, parsed.sanList, headers.ECOUrl)
    : { eco: '—', openingName: `Variante (${variant})`, openingSource: 'unknown' as const };

  const idKey = headers.Link?.trim() || `${whiteName}|${blackName}|${rawDate ?? ''}|${parsed.sanList.join(' ')}`;
  const id = `pgn:${hashString(idKey)}`;

  const hasAnnotatedEvals = parsed.annotationMeta.hasEvalTags;
  const isChessCom = /chess\.com/i.test(headers.Site ?? '') || /chess\.com/i.test(headers.Link ?? '');
  const openingSeq = parsed.sanList.slice(0, 6).join(' ');

  return {
    game: {
      id,
      source: isChessCom ? 'chesscom' : 'pgn',
      dataSourceLabel: hasAnnotatedEvals ? 'chesscom_annotated_pgn' : 'chesscom_game_only',
      ownerUsername: ownerLower,
      url: headers.Link,
      pgn: trimmed,
      whiteName,
      blackName,
      whiteRating,
      blackRating,
      userColor,
      opponentName,
      userRating,
      opponentRating,
      result,
      pgnResult,
      termination: headers.Termination ?? '',
      timeClass: inferTimeClassFromControl(headers.TimeControl),
      timeControl: headers.TimeControl ?? '',
      rated: false,
      endTime,
      dateIso: new Date(endTime * 1000).toISOString(),
      rules: variant || 'chess',
      isStandardVariant,
      eco: opening.eco,
      openingName: opening.openingName,
      openingSource: opening.openingSource,
      ecoUrl: headers.ECOUrl,
      openingSeq,
      moveCount: Math.ceil(parsed.moves.length / 2),
      plyCount: parsed.moves.length,
      archiveKey: archiveKeyFromTimestamp(endTime),
      hasChessComAnnotations: hasAnnotatedEvals,
      pgnMeta: parsed.annotationMeta,
      analyzed: false,
      createdAt: Date.now(),
    },
  };
}
