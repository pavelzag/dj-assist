import { NextResponse } from 'next/server';
import { genreLookupStatus, startGenreLookup } from '@/lib/genre-lookup';

export const runtime = 'nodejs';

/** Progress of the online genre lookup (shown in the status area). */
export async function GET() {
  return NextResponse.json({ ok: true, status: genreLookupStatus() });
}

/** Start looking up genres for tracks that have none. */
export async function POST() {
  try {
    return NextResponse.json({ ok: true, status: startGenreLookup() });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
