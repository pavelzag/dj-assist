import { applyServerGenres, listGenreSyncRows, type GenreSyncRow } from '@/lib/db';
import { effectiveServerSettings, effectiveUserData, getClientId } from '@/lib/runtime-settings';

const BATCH_SIZE = 500;
const TIMEOUT_MS = 15_000;

export type GenreSyncResult =
  | { ok: true; pushed: number; pulled: number }
  | { ok: false; skipped: 'server disabled' | 'server url missing' | 'not signed in' };

type SkipReason = 'server disabled' | 'server url missing' | 'not signed in';
type ServerContext = { skipped: SkipReason } | {
  skipped?: undefined;
  baseUrl: string;
  headers: Headers;
  user: Awaited<ReturnType<typeof effectiveUserData>>;
  clientId: string;
};

async function serverContext(): Promise<ServerContext> {
  const server = await effectiveServerSettings();
  if (!server.enabled) return { skipped: 'server disabled' as const };
  const baseUrl = (server.localDebug ? server.localServerUrl : server.serverUrl).trim().replace(/\/+$/, '');
  if (!baseUrl) return { skipped: 'server url missing' as const };
  const user = await effectiveUserData();
  const idToken = String(user.google_id_token ?? '').trim();
  const accessToken = String(user.google_access_token ?? '').trim();
  if (user.type !== 'google' || (!idToken && !accessToken)) return { skipped: 'not signed in' as const };
  const headers = new Headers({ 'Content-Type': 'application/json', 'User-Agent': 'dj-assist-client' });
  if (idToken) {
    headers.set('Authorization', `Bearer ${idToken}`);
    headers.set('X-Google-Id-Token', idToken);
  }
  if (accessToken) headers.set('X-Google-Access-Token', accessToken);
  return { baseUrl, headers, user, clientId: await getClientId() };
}

async function failure(response: Response, what: string): Promise<Error> {
  const detail = (await response.text()).slice(0, 300).trim();
  return new Error(`genre ${what} failed status=${response.status}${detail ? ` detail=${detail}` : ''}`);
}

async function pushRows(ctx: Extract<ServerContext, { baseUrl: string }>, rows: GenreSyncRow[]) {
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const response = await fetch(`${ctx.baseUrl}/api/v1/genres/sync`, {
      method: 'POST',
      headers: ctx.headers,
      body: JSON.stringify({
        client_id: ctx.clientId,
        user_data: ctx.user,
        genres: rows.slice(i, i + BATCH_SIZE).map(({ client_track_id, file_hash, genre, genre_override, genre_lookup }) => (
          { client_track_id, file_hash, genre, genre_override, genre_lookup }
        )),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw await failure(response, 'push');
  }
}

/** Push the genres of specific tracks (used right after a local edit). */
export async function pushTrackGenres(trackIds: number[]): Promise<GenreSyncResult> {
  const ctx = await serverContext();
  if (ctx.skipped) return { ok: false, skipped: ctx.skipped };
  const rows = listGenreSyncRows(trackIds);
  await pushRows(ctx, rows);
  return { ok: true, pushed: rows.length, pulled: 0 };
}

/** Full sync: pull genres other devices set (filling gaps only), then push everything local. */
export async function syncAllGenres(): Promise<GenreSyncResult> {
  const ctx = await serverContext();
  if (ctx.skipped) return { ok: false, skipped: ctx.skipped };

  const pullHeaders = new Headers(ctx.headers);
  pullHeaders.set('X-User-Id', String(ctx.user.id ?? ''));
  const response = await fetch(`${ctx.baseUrl}/api/v1/genres/sync`, {
    method: 'GET',
    headers: pullHeaders,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw await failure(response, 'pull');
  const payload = await response.json() as { genres?: Array<{ file_hash: string; genre_override: string | null; genre_lookup: string | null }> };
  const pulled = applyServerGenres(Array.isArray(payload.genres) ? payload.genres : []);

  const rows = listGenreSyncRows();
  await pushRows(ctx, rows);
  return { ok: true, pushed: rows.length, pulled };
}
