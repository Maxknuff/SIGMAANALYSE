import { NextResponse } from 'next/server';
import {
  fetchChessComUpstream,
  handleProxyException,
  isValidArchiveYearMonth,
  mapUpstreamError,
  normalizeAndValidateUsername,
} from '@/lib/chesscom/serverProxy';

export async function GET(
  req: Request,
  context: { params: Promise<{ username: string; year: string; month: string }> }
) {
  const { username: rawUsername, year: yearStr, month: monthStr } = await context.params;
  const username = normalizeAndValidateUsername(rawUsername);
  if (!username) {
    return NextResponse.json({ error: 'Ungültiger Chess.com-Benutzername.' }, { status: 400 });
  }

  const ym = isValidArchiveYearMonth(yearStr, monthStr);
  if (!ym) {
    return NextResponse.json({ error: 'Ungültiger Monat/Jahr-Parameter.' }, { status: 400 });
  }

  const url = new URL(req.url);
  const format = url.searchParams.get('format') === 'pgn' ? 'pgn' : 'json';
  const ifNoneMatch = req.headers.get('if-none-match');

  const path =
    format === 'pgn'
      ? `/player/${encodeURIComponent(username)}/games/${ym.year}/${ym.mm}/pgn`
      : `/player/${encodeURIComponent(username)}/games/${ym.year}/${ym.mm}`;

  try {
    const res = await fetchChessComUpstream(path, {
      ifNoneMatch,
      timeoutMs: 18000,
    });

    if (res.status === 304) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: res.headers.get('etag') ?? ifNoneMatch ?? '',
        },
      });
    }

    if (!res.ok) {
      return mapUpstreamError(res, `Monatsarchiv ${ym.year}/${ym.mm}`);
    }

    const etag = res.headers.get('etag');
    const now = new Date();
    const isPastMonth =
      ym.year < now.getUTCFullYear() ||
      (ym.year === now.getUTCFullYear() && ym.month < now.getUTCMonth() + 1);
    const cacheControl = isPastMonth
      ? 'public, s-maxage=86400, stale-while-revalidate=604800'
      : 'public, s-maxage=60, stale-while-revalidate=120';

    const headers: Record<string, string> = {
      'Cache-Control': cacheControl,
    };
    if (etag) headers.ETag = etag;

    if (format === 'pgn') {
      const text = await res.text();
      headers['Content-Type'] = 'application/x-chess-pgn; charset=utf-8';
      headers['Content-Disposition'] = `attachment; filename="${username}-${ym.year}-${ym.mm}.pgn"`;
      return new NextResponse(text, { status: 200, headers });
    }

    const data = await res.json();
    return NextResponse.json(data, { status: 200, headers });
  } catch (err) {
    return handleProxyException(err, `Monatsarchiv ${ym.year}/${ym.mm}`);
  }
}
