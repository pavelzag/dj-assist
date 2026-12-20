// Genre colouring for track rows and genre labels.

import { effectiveGenre, genreInfo, type GenreInfo } from '@/lib/genres';
import { esc } from './html';

export type GenreDisplayMode = 'stripe' | 'fill' | 'label' | 'off';

export const GENRE_DISPLAY_MODES: Array<{ value: GenreDisplayMode; label: string }> = [
  { value: 'stripe', label: 'Stripe + soft tint' },
  { value: 'fill', label: 'Full row tint' },
  { value: 'label', label: 'Label only' },
  { value: 'off', label: 'Off' },
];

export function parseGenreDisplayMode(value: unknown): GenreDisplayMode {
  return value === 'fill' || value === 'label' || value === 'off' ? value : 'stripe';
}

/** Genre info for a serialized track (uses the server's effective_genre when present). */
export function trackGenreInfo(track: Record<string, unknown>): GenreInfo | null {
  const effective = typeof track.effective_genre === 'string' && track.effective_genre
    ? track.effective_genre
    : effectiveGenre(track as { genre?: unknown; genre_override?: unknown });
  return genreInfo(effective);
}

/** Raw genre text to show when no colour family matched. */
export function trackGenreLabel(track: Record<string, unknown>): string {
  const info = trackGenreInfo(track);
  if (info) return info.genre;
  return String(track.genre_override ?? '').trim() || String(track.genre ?? '').trim();
}

export function genrePillMarkup(track: Record<string, unknown>, mode: GenreDisplayMode): string {
  if (mode === 'off') return '';
  const info = trackGenreInfo(track);
  const label = trackGenreLabel(track);
  if (!label) return '';
  const raw = String(track.genre ?? '').trim();
  const title = raw && raw !== label ? ` title="File tag: ${esc(raw)}"` : '';
  if (!info) return `<span class="genre-pill uncoloured"${title}>${esc(label)}</span>`;
  return `<span class="genre-pill" style="--g:${esc(info.color)}"${title}>${esc(info.genre)}</span>`;
}

/** Apply the stripe/tint styling to a row element. */
export function applyGenreRowStyle(row: HTMLElement, track: Record<string, unknown>, mode: GenreDisplayMode): void {
  const info = mode === 'off' || mode === 'label' ? null : trackGenreInfo(track);
  row.classList.toggle('genre-tinted', Boolean(info));
  row.classList.toggle('genre-fill', Boolean(info) && mode === 'fill');
  if (info) row.style.setProperty('--g', info.color);
  else row.style.removeProperty('--g');
}
