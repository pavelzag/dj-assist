// Genre colouring for track rows and genre labels.
//
// Labels are always English (see effectiveGenre). Known genres get a solid
// coloured label with readable text; unknown English genres get a plain label;
// tracks with no genre get a dashed "No genre" label (or "Finding genre…" while
// the online lookup has not reached them yet).

import { effectiveGenre, genreInfo, genreTextColor, type GenreInfo } from '@/lib/genres';
import { esc } from './html';

export type GenreDisplayMode = 'stripe' | 'fill' | 'label' | 'off';

export const GENRE_DISPLAY_MODES: Array<{ value: GenreDisplayMode; label: string }> = [
  { value: 'stripe', label: 'Stripe + tint' },
  { value: 'fill', label: 'Full row colour' },
  { value: 'label', label: 'Label only' },
  { value: 'off', label: 'Off (no genre markings)' },
];

export function parseGenreDisplayMode(value: unknown): GenreDisplayMode {
  return value === 'fill' || value === 'label' || value === 'off' ? value : 'stripe';
}

type TrackLike = Record<string, unknown>;

/** English genre for a track, or null. */
export function trackGenre(track: TrackLike): string | null {
  return effectiveGenre(track as { genre?: unknown; genre_override?: unknown; genre_lookup?: unknown });
}

/** Colour info for a track's genre (null for unknown or missing genres). */
export function trackGenreInfo(track: TrackLike): GenreInfo | null {
  return genreInfo(trackGenre(track));
}

/** English genre text to show ("" when the track has no genre). */
export function trackGenreLabel(track: TrackLike): string {
  return trackGenre(track) ?? '';
}

/** Inline style for a solid genre colour (background + readable text). */
export function genreColorStyle(color: string): string {
  return `--g:${color};--gt:${genreTextColor(color)}`;
}

export function genrePillMarkup(track: TrackLike, mode: GenreDisplayMode, options: { pendingLookup?: boolean } = {}): string {
  if (mode === 'off') return '';
  const label = trackGenreLabel(track);
  if (!label) {
    return options.pendingLookup
      ? '<span class="genre-pill missing pending" title="Looking up the genre online">Finding genre…</span>'
      : '<span class="genre-pill missing" title="No genre. Right-click the track to set one.">No genre</span>';
  }
  const info = trackGenreInfo(track);
  const raw = [track.genre_override, track.genre, track.genre_lookup].map((value) => String(value ?? '').trim()).find(Boolean) ?? '';
  const title = raw && raw !== label ? ` title="Source: ${esc(raw.slice(0, 120))}"` : '';
  if (!info) return `<span class="genre-pill uncoloured"${title}>${esc(label)}</span>`;
  return `<span class="genre-pill" style="${genreColorStyle(info.color)}"${title}>${esc(info.genre)}</span>`;
}

/** Apply the stripe/tint styling to a row element. */
export function applyGenreRowStyle(row: HTMLElement, track: TrackLike, mode: GenreDisplayMode): void {
  const info = mode === 'off' || mode === 'label' ? null : trackGenreInfo(track);
  row.classList.toggle('genre-tinted', Boolean(info));
  row.classList.toggle('genre-fill', Boolean(info) && mode === 'fill');
  if (info) row.style.setProperty('--g', info.color);
  else row.style.removeProperty('--g');
}

/**
 * Soft seam between neighbouring songs: each row learns the genre colour of the
 * row above (--gp) and below (--gn) so the stripe and row edges can blend.
 * Neighbours without a colour (or at a window edge) leave the variable unset,
 * which makes the row blend with itself, i.e. no seam.
 */
export function applySeamNeighbours(row: HTMLElement, prev: TrackLike | undefined, next: TrackLike | undefined, mode: GenreDisplayMode): void {
  const tinted = mode !== 'off' && mode !== 'label';
  const prevColor = tinted && prev ? trackGenreInfo(prev)?.color : null;
  const nextColor = tinted && next ? trackGenreInfo(next)?.color : null;
  if (prevColor) row.style.setProperty('--gp', prevColor); else row.style.removeProperty('--gp');
  if (nextColor) row.style.setProperty('--gn', nextColor); else row.style.removeProperty('--gn');
}

/** Parse a multi-genre filter ("Electro,Dance") into its parts. */
export function genreFilterParts(value: string): string[] {
  return String(value ?? '').split(',').map((part) => part.trim()).filter(Boolean);
}
