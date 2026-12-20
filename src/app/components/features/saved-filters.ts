// Saved smart filters: named snapshots of the songs-pane filters, shown as
// one-click chips in the filter bar. Stored locally per machine.

import { readJsonStorage, writeJsonStorage } from './html';

export type SavedFilter = {
  id: string;
  name: string;
  search: string;
  bpmMin: string;
  bpmMax: string;
  key: string;
  quickFilter: string;
  genre: string;
};

const STORAGE_KEY = 'dj-assist-saved-filters-v1';

export function loadSavedFilters(): SavedFilter[] {
  const raw = readJsonStorage<unknown>(STORAGE_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      id: String(item.id ?? ''),
      name: String(item.name ?? '').slice(0, 60),
      search: String(item.search ?? ''),
      bpmMin: String(item.bpmMin ?? ''),
      bpmMax: String(item.bpmMax ?? ''),
      key: String(item.key ?? ''),
      quickFilter: String(item.quickFilter ?? ''),
      genre: String(item.genre ?? ''),
    }))
    .filter((item) => item.id && item.name);
}

export function storeSavedFilters(filters: SavedFilter[]) {
  writeJsonStorage(STORAGE_KEY, filters);
}

export function isEmptyFilter(filter: Omit<SavedFilter, 'id' | 'name'>): boolean {
  return !filter.search && !filter.bpmMin && !filter.bpmMax && !filter.key && !filter.quickFilter && !filter.genre;
}

/** A short default name built from the filter's contents. */
export function describeFilter(filter: Omit<SavedFilter, 'id' | 'name'>): string {
  const parts: string[] = [];
  if (filter.genre) parts.push(filter.genre);
  if (filter.bpmMin || filter.bpmMax) parts.push(`${filter.bpmMin || '…'}–${filter.bpmMax || '…'} BPM`);
  if (filter.key) parts.push(filter.key.endsWith('+') ? `mixes from ${filter.key.slice(0, -1)}` : filter.key);
  if (filter.search) parts.push(`“${filter.search.slice(0, 24)}”`);
  if (filter.quickFilter) parts.push(filter.quickFilter.replace(/-/g, ' '));
  return parts.join(' · ').slice(0, 60) || 'Saved filter';
}

export function newFilterId(): string {
  return `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
