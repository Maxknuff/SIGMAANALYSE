import { NextResponse } from 'next/server';
import {
  fetchChessComUpstream,
  handleProxyException,
  mapUpstreamError,
  normalizeAndValidateUsername,
} from '@/lib/chesscom/serverProxy';

export async function GET(
  _req: Request,
  context: { params: Promise<{ username: string }> }
) {
  const { username: rawUsername } = await context.params;
  const username = normalizeAndValidateUsername(rawUsername);
  if (!username) {
    return NextResponse.json(
      { error: 'Ungültiger Chess.com-Benutzername (erlaubt: Buchstaben, Zahlen, _ und -).' },
      { status: 400 }
    );
  }

  try {
    const res = await fetchChessComUpstream(`/player/${encodeURIComponent(username)}`, {
      revalidateSeconds: 120,
    });
    if (!res.ok) {
      return mapUpstreamError(res, `Spielerprofil „${username}“`);
    }
    const data = await res.json();
    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300',
      },
    });
  } catch (err) {
    return handleProxyException(err, `Spielerprofil „${username}“`);
  }
}
