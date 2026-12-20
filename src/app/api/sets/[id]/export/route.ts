import { NextRequest, NextResponse } from 'next/server';
import { getSetById } from '@/lib/db';
import { EXPORT_FORMATS, exportPlaylist, type ExportFormat } from '@/lib/set-export';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/sets/:id/export?format=rekordbox|m3u8|txt
// Returns JSON { content, file_name, mime, included, skipped } so the desktop
// client can hand the text to a native save dialog.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const format = String(request.nextUrl.searchParams.get('format') ?? 'rekordbox') as ExportFormat;
  if (!(format in EXPORT_FORMATS)) {
    return NextResponse.json({ error: 'Unknown export format.' }, { status: 400 });
  }
  const set = await getSetById(parseInt(id, 10));
  if (!set) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const result = exportPlaylist(set.name, set.tracks, format);
  return NextResponse.json({
    content: result.content,
    file_name: result.fileName,
    mime: result.mime,
    included: result.included,
    skipped: result.skipped,
  });
}
