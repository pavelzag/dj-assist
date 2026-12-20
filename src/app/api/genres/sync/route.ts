import { NextResponse } from 'next/server';
import { syncAllGenres } from '@/lib/server-genres';

export const runtime = 'nodejs';

/** Sync genres with the remote server: pull what other devices set, push local genres. */
export async function POST() {
  try {
    const result = await syncAllGenres();
    return NextResponse.json(result, { status: result.ok ? 200 : 409 });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 });
  }
}
