import { NextRequest, NextResponse } from 'next/server';
import { addTrackToSetFast, reorderSetTracks } from '@/lib/db';

export const runtime = 'nodejs';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { track_id, position } = await request.json();
  if (!track_id) return NextResponse.json({ error: 'track_id is required' }, { status: 400 });
  try {
    const entryId = await addTrackToSetFast(parseInt(id, 10), parseInt(track_id, 10), {
      position: position == null ? undefined : Number(position),
    });
    return NextResponse.json({ ok: true, client_entry_id: entryId }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not add track to playlist.';
    const status = message.includes('conflict') ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

// Reorder: body { order: string[] } listing every client_entry_id once.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await request.json().catch(() => ({})) as { order?: unknown };
  if (!Array.isArray(body.order)) return NextResponse.json({ error: 'order is required' }, { status: 400 });
  try {
    await reorderSetTracks(parseInt(id, 10), body.order.map((item) => String(item)));
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not reorder playlist.';
    const status = message.includes('conflict') ? 409 : message.includes('not found') ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
