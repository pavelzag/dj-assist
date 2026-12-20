// NOTE: This route reads from the local filesystem and only works in Node.js environments
// (local dev, self-hosted). It will not function on Vercel's serverless runtime.

import { NextRequest } from 'next/server';
import { closeSync, createReadStream, existsSync, openSync, readSync, statSync } from 'fs';
import path from 'path';
import { getTrackById } from '@/lib/db';
import { ensureLocalCloudTrackFile } from '@/lib/cloud-track';
import { isCloudTrackPath } from '@/lib/cloud-source';

export const runtime = 'nodejs';

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.flac': 'audio/flac',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.aiff': 'audio/x-aiff',
    '.aif': 'audio/x-aiff',
  };
  return map[ext] ?? 'application/octet-stream';
}

/**
 * Some downloads are AAC-in-MP4 with an ID3 tag glued on the front and a
 * ".mp3" name; browsers trust the ID3 header and fail to play them. Returns the
 * offset where the MP4 starts (0 for ordinary files) so we can serve it as MP4.
 */
function mp4AfterId3Offset(filePath: string): number {
  let fd: number | null = null;
  try {
    fd = openSync(filePath, 'r');
    const head = Buffer.alloc(10);
    if (readSync(fd, head, 0, 10, 0) < 10 || head.toString('latin1', 0, 3) !== 'ID3') return 0;
    if ((head[6] | head[7] | head[8] | head[9]) & 0x80) return 0;
    const size = (head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9];
    const offset = 10 + size + (head[5] & 0x10 ? 10 : 0);
    const box = Buffer.alloc(8);
    if (readSync(fd, box, 0, 8, offset) < 8) return 0;
    const type = box.toString('latin1', 4, 8);
    return type === 'ftyp' || type === 'styp' ? offset : 0;
  } catch {
    return 0;
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

function resolveTrackPath(trackPath: string): string {
  const expanded = trackPath.startsWith('~')
    ? path.join(process.env.HOME ?? '', trackPath.slice(1))
    : trackPath;
  return path.resolve(expanded);
}

function nodeStreamToWeb(
  nodeStream: ReturnType<typeof createReadStream>,
): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      nodeStream.on('data', (chunk) =>
        controller.enqueue(chunk instanceof Buffer ? chunk : Buffer.from(chunk)),
      );
      nodeStream.on('end', () => controller.close());
      nodeStream.on('error', (err) => controller.error(err));
    },
    cancel() {
      nodeStream.destroy();
    },
  });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const trackId = parseInt(id, 10);
  if (isNaN(trackId)) {
    return Response.json({ error: 'invalid id' }, { status: 400 });
  }

  const track = await getTrackById(trackId);
  if (!track?.path) {
    return Response.json({ error: 'not found' }, { status: 404 });
  }
  let filePath: string = resolveTrackPath(track.path);
  let mimeTypeOverride: string | null = null;
  if (isCloudTrackPath(track.path)) {
    try {
      const cloudTrack = await ensureLocalCloudTrackFile(track.path);
      if (cloudTrack) {
        filePath = cloudTrack.localPath;
        mimeTypeOverride = cloudTrack.mimeType || null;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return Response.json({ error: `Cloud download failed: ${message}` }, { status: 502 });
    }
  }
  if (!existsSync(filePath)) {
    return Response.json({ error: 'file missing' }, { status: 404 });
  }

  const fileSize = statSync(filePath).size;
  const base = mimeTypeOverride ? 0 : mp4AfterId3Offset(filePath);
  const size = fileSize - base;
  const mimeType = base ? 'audio/mp4' : (mimeTypeOverride ?? getMimeType(filePath));
  const rangeHeader = request.headers.get('range');

  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = parseInt(match[1], 10);
      const end = match[2] ? parseInt(match[2], 10) : size - 1;
      const chunkSize = end - start + 1;
      return new Response(nodeStreamToWeb(createReadStream(filePath, { start: base + start, end: base + end })), {
        status: 206,
        headers: {
          'Content-Type': mimeType,
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
        },
      });
    }
  }

  return new Response(nodeStreamToWeb(createReadStream(filePath, { start: base })), {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(size),
    },
  });
}
