// Playlist export: Rekordbox XML, M3U8 and a plain-text tracklist.
//
// Rekordbox and M3U8 reference audio files by path, so tracks that only exist
// in a cloud source (Google Drive, Dropbox) are left out of those formats and
// reported back as skipped. The text tracklist includes everything.

import { isCloudTrackPath } from '@/lib/cloud-source';
import { parseCamelot } from '@/lib/camelot';
import { effectiveGenre } from '@/lib/genres';

export type ExportFormat = 'rekordbox' | 'm3u8' | 'txt';

export const EXPORT_FORMATS: Record<ExportFormat, { label: string; extension: string; mime: string }> = {
  rekordbox: { label: 'Rekordbox XML', extension: 'xml', mime: 'application/xml' },
  m3u8: { label: 'M3U8 playlist', extension: 'm3u8', mime: 'audio/x-mpegurl' },
  txt: { label: 'Tracklist text', extension: 'txt', mime: 'text/plain' },
};

export type ExportTrack = {
  id: number;
  path: string | null;
  title: string | null;
  artist: string | null;
  album: string | null;
  duration: number | null;
  bitrate: number | null;
  bpm: number | null;
  bpm_override?: number | null;
  spotify_tempo?: number | null;
  key: string | null;
  spotify_key?: string | null;
  key_numeric?: string | null;
  genre?: string | null;
  genre_override?: string | null;
};

const CAMELOT_TO_MUSICAL: Record<string, string> = {
  '1A': 'G#m', '2A': 'D#m', '3A': 'A#m', '4A': 'Fm', '5A': 'Cm', '6A': 'Gm',
  '7A': 'Dm', '8A': 'Am', '9A': 'Em', '10A': 'Bm', '11A': 'F#m', '12A': 'C#m',
  '1B': 'B', '2B': 'F#', '3B': 'C#', '4B': 'G#', '5B': 'D#', '6B': 'A#',
  '7B': 'F', '8B': 'C', '9B': 'G', '10B': 'D', '11B': 'A', '12B': 'E',
};

function effectiveBpm(track: ExportTrack): number | null {
  const value = Number(track.bpm_override ?? track.bpm ?? track.spotify_tempo ?? 0);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function camelotKey(track: ExportTrack): string | null {
  const parsed = parseCamelot(track.key || track.spotify_key || track.key_numeric);
  return parsed ? `${parsed.num}${parsed.mode}` : null;
}

function xmlEscape(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** file://localhost URL in the form Rekordbox writes and reads. */
export function rekordboxLocation(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const withRoot = normalized.startsWith('/') ? normalized : `/${normalized}`;
  const encoded = withRoot.split('/').map((segment) => encodeURIComponent(segment)).join('/');
  // Keep Windows drive colons readable ("C:") as Rekordbox expects.
  return `file://localhost${encoded.replace(/^\/([A-Za-z])%3A/, '/$1:')}`;
}

function formatClock(seconds: number | null): string {
  if (!seconds || !Number.isFinite(seconds)) return '';
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${minutes}:${String(secs).padStart(2, '0')}`;
}

export type ExportResult = {
  content: string;
  fileName: string;
  mime: string;
  included: number;
  skipped: number;
};

function safeFileName(name: string): string {
  return (name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'playlist').slice(0, 120);
}

export function exportPlaylist(name: string, tracks: ExportTrack[], format: ExportFormat): ExportResult {
  const meta = EXPORT_FORMATS[format];
  const fileName = `${safeFileName(name)}.${meta.extension}`;
  const fileTracks = tracks.filter((track) => track.path && !isCloudTrackPath(track.path));
  const skipped = format === 'txt' ? 0 : tracks.length - fileTracks.length;

  if (format === 'txt') {
    const lines = tracks.map((track, index) => {
      const bpm = effectiveBpm(track);
      const key = camelotKey(track);
      const details = [key, bpm ? `${Math.round(bpm * 10) / 10} BPM` : null].filter(Boolean).join(' · ');
      return `${String(index + 1).padStart(2, '0')}. ${track.artist || 'Unknown Artist'} – ${track.title || 'Untitled'}${details ? `  [${details}]` : ''}`;
    });
    const total = tracks.reduce((sum, track) => sum + (Number(track.duration) || 0), 0);
    const content = [`${name}`, `${tracks.length} tracks · ${formatClock(total)}`, '', ...lines, ''].join('\n');
    return { content, fileName, mime: meta.mime, included: tracks.length, skipped };
  }

  if (format === 'm3u8') {
    const lines = ['#EXTM3U', `#PLAYLIST:${name}`];
    for (const track of fileTracks) {
      const duration = Math.round(Number(track.duration) || -1);
      lines.push(`#EXTINF:${duration},${track.artist || 'Unknown Artist'} - ${track.title || 'Untitled'}`);
      lines.push(String(track.path));
    }
    lines.push('');
    return { content: lines.join('\n'), fileName, mime: meta.mime, included: fileTracks.length, skipped };
  }

  const collection = fileTracks.map((track) => {
    const bpm = effectiveBpm(track);
    const key = camelotKey(track);
    const attributes: Array<[string, unknown]> = [
      ['TrackID', track.id],
      ['Name', track.title || ''],
      ['Artist', track.artist || ''],
      ['Album', track.album || ''],
      ['Genre', effectiveGenre(track) || track.genre || ''],
      ['Kind', `${String(track.path).split('.').pop()?.toUpperCase() ?? ''} File`],
      ['TotalTime', Math.round(Number(track.duration) || 0)],
      ['BitRate', Math.round(Number(track.bitrate) || 0)],
      ['AverageBpm', bpm ? bpm.toFixed(2) : '0.00'],
      ['Tonality', key ? CAMELOT_TO_MUSICAL[key] ?? key : ''],
      ['Location', rekordboxLocation(String(track.path))],
    ];
    return `    <TRACK ${attributes.map(([attr, value]) => `${attr}="${xmlEscape(value)}"`).join(' ')}/>`;
  });
  const content = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<DJ_PLAYLISTS Version="1.0.0">',
    '  <PRODUCT Name="DJ Assist" Version="1" Company=""/>',
    `  <COLLECTION Entries="${fileTracks.length}">`,
    ...collection,
    '  </COLLECTION>',
    '  <PLAYLISTS>',
    '    <NODE Type="0" Name="ROOT" Count="1">',
    `      <NODE Name="${xmlEscape(name)}" Type="1" KeyType="0" Entries="${fileTracks.length}">`,
    ...fileTracks.map((track) => `        <TRACK Key="${track.id}"/>`),
    '      </NODE>',
    '    </NODE>',
    '  </PLAYLISTS>',
    '</DJ_PLAYLISTS>',
    '',
  ].join('\n');
  return { content, fileName, mime: meta.mime, included: fileTracks.length, skipped };
}
