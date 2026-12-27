import { NextResponse } from 'next/server';

export const CHESSCOM_API_BASE = 'https://api.chess.com/pub';
const USER_AGENT = 'SIGMAANALYSE/1.0 (https://github.com/Maxknuff/SIGMAANALYSE; personal chess analysis)';

const USERNAME_REGEX = /^[a-zA-Z0-9_-]{2,40}$/;

export function normalizeAndValidateUsername(raw: string): string | null {
  const trimmed = decodeURIComponent(raw).trim();
  if (!USERNAME_REGEX.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

export function isValidArchiveYearMonth(yearStr: string, monthStr: string): { year: number; month: number; mm: string } | null {
  if (!/^\d{4}$/.test(yearStr) || !/^\d{1,2}$/.test(monthStr)) return null;
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (year < 2007 || year > 2100 || month < 1 || month > 12) return null;
  return { year, month, mm: String(month).padStart(2, '0') };
}

interface ProxyFetchOptions {
  ifNoneMatch?: string | null;
  timeoutMs?: number;
  revalidateSeconds?: number;
}

export async function fetchChessComUpstream(
  path: string,
  options: ProxyFetchOptions = {}
): Promise<Response> {
  const url = `${CHESSCOM_API_BASE}${path}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);

  const headers: Record<string, string> = {
    'User-Agent': USER_AGENT,
    Accept: path.endsWith('/pgn') ? 'application/x-chess-pgn, text/plain;q=0.9' : 'application/json',
  };
  if (options.ifNoneMatch) {
    headers['If-None-Match'] = options.ifNoneMatch;
  }

  try {
    return await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
      next: { revalidate: options.revalidateSeconds ?? 0 },
    });
  } finally {
    clearTimeout(timeout);
  }
}

export function mapUpstreamError(res: Response, context: string): NextResponse {
  if (res.status === 404) {
    return NextResponse.json(
      { error: `${context} wurde auf Chess.com nicht gefunden.` },
      { status: 404 }
    );
  }
  if (res.status === 429) {
    const retryAfter = res.headers.get('retry-after') ?? '5';
    return NextResponse.json(
      {
        error: 'Chess.com Rate-Limit erreicht. Bitte kurz warten und erneut versuchen.',
        retryAfter,
      },
      {
        status: 429,
        headers: { 'Retry-After': retryAfter },
      }
    );
  }
  if (res.status === 410) {
    return NextResponse.json(
      { error: `${context} ist nicht mehr verfügbar.` },
      { status: 410 }
    );
  }
  return NextResponse.json(
    { error: `Chess.com API-Fehler (${res.status}) beim Laden von ${context}.` },
    { status: res.status >= 500 ? 502 : res.status }
  );
}

export function handleProxyException(err: unknown, context: string): NextResponse {
  const isAbort = err instanceof Error && err.name === 'AbortError';
  if (isAbort) {
    return NextResponse.json(
      { error: `Zeitüberschreitung beim Abruf von ${context} über Chess.com.` },
      { status: 504 }
    );
  }
  return NextResponse.json(
    { error: `Netzwerkfehler beim Abruf von ${context}.` },
    { status: 502 }
  );
}
