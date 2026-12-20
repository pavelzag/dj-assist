import { NextRequest, NextResponse } from 'next/server';
import { getSetById, deleteSet, syncSetsFromServer, serializeTrack, type Track } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const setId = parseInt(id, 10);
  // Return local data immediately — background sync keeps it fresh without blocking.
  const set = await getSetById(setId);
  if (!set) return NextResponse.json({ error: 'not found' }, { status: 404 });
  syncSetsFromServer().catch(() => {});
  // Serialize so the playlist view gets effective BPM/key/genre like the
  // songs pane does, keeping the playlist-entry fields alongside.
  const tracks = set.tracks.map((track) => ({
    ...serializeTrack(track as Track, { includeEmbeddedArtwork: false }),
    position: track.position,
    client_entry_id: track.client_entry_id,
  }));
  return NextResponse.json({ set: { ...set, tracks } });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    await deleteSet(parseInt(id, 10));
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not delete playlist.';
    const status = message.includes('conflict') ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
