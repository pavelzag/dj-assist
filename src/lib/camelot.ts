// Camelot wheel helpers: key normalisation and transition scoring.
//
// Keys reach the UI as Camelot codes ("8A") from analysis, but tags and
// Spotify can also produce musical notation ("Am", "F# major", "Dbm").
// Everything is normalised to Camelot before comparing.

const MAJOR: Record<string, number> = { C: 8, 'C#': 3, D: 10, 'D#': 5, E: 12, F: 7, 'F#': 2, G: 9, 'G#': 4, A: 11, 'A#': 6, B: 1 };
const MINOR: Record<string, number> = { C: 5, 'C#': 12, D: 7, 'D#': 2, E: 9, F: 4, 'F#': 11, G: 6, 'G#': 1, A: 8, 'A#': 3, B: 10 };
const FLATS: Record<string, string> = { DB: 'C#', EB: 'D#', GB: 'F#', AB: 'G#', BB: 'A#', CB: 'B', FB: 'E' };

export type CamelotKey = { num: number; mode: 'A' | 'B' };

export function parseCamelot(raw: unknown): CamelotKey | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const camelot = text.match(/^0?(1[0-2]|[1-9])\s*([ABab])$/);
  if (camelot) return { num: Number(camelot[1]), mode: camelot[2].toUpperCase() as 'A' | 'B' };
  const musical = text.match(/^([A-Ga-g])\s*([#♯b♭]?)\s*(m|min|minor|maj|major|M)?$/);
  if (!musical) return null;
  let note = musical[1].toUpperCase();
  const accidental = musical[2];
  if (accidental === '#' || accidental === '♯') note += '#';
  if (accidental === 'b' || accidental === '♭') note = FLATS[`${note}B`] ?? note;
  const quality = musical[3] ?? '';
  const minor = quality === 'm' || quality.toLowerCase() === 'min' || quality.toLowerCase() === 'minor';
  const num = minor ? MINOR[note] : MAJOR[note];
  if (!num) return null;
  return { num, mode: minor ? 'A' : 'B' };
}

export function toCamelot(raw: unknown): string | null {
  const parsed = parseCamelot(raw);
  return parsed ? `${parsed.num}${parsed.mode}` : null;
}

function wheelDistance(a: number, b: number): number {
  return Math.min((a - b + 12) % 12, (b - a + 12) % 12);
}

/** 2 = smooth, 1 = workable, 0 = clash, null = unknown key. */
export function keyCompatibility(a: unknown, b: unknown): 0 | 1 | 2 | null {
  const left = parseCamelot(a);
  const right = parseCamelot(b);
  if (!left || !right) return null;
  const distance = wheelDistance(left.num, right.num);
  if (left.mode === right.mode && distance <= 1) return 2;
  if (left.num === right.num) return 2; // relative major/minor
  if (left.mode === right.mode && distance === 2) return 1; // energy boost
  if (distance === 1) return 1; // diagonal move
  return 0;
}

/** 2 = within 2.5%, 1 = within 6%, 0 = further apart, null = unknown BPM. */
export function bpmCompatibility(a: unknown, b: unknown): 0 | 1 | 2 | null {
  const left = Number(a);
  const right = Number(b);
  if (!Number.isFinite(left) || !Number.isFinite(right) || left <= 0 || right <= 0) return null;
  const pct = (Math.abs(right - left) / left) * 100;
  if (pct <= 2.5) return 2;
  if (pct <= 6) return 1;
  return 0;
}

export type TransitionScore = {
  /** 2 smooth, 1 workable, 0 clash, null when neither key nor BPM is known. */
  score: 0 | 1 | 2 | null;
  keyScore: 0 | 1 | 2 | null;
  bpmScore: 0 | 1 | 2 | null;
  label: string;
  reason: string;
};

export function scoreTransition(
  from: { bpm?: unknown; key?: unknown },
  to: { bpm?: unknown; key?: unknown },
): TransitionScore {
  const keyScore = keyCompatibility(from.key, to.key);
  const bpmScore = bpmCompatibility(from.bpm, to.bpm);
  const known = [keyScore, bpmScore].filter((value): value is 0 | 1 | 2 => value != null);
  const score = known.length ? (Math.min(...known) as 0 | 1 | 2) : null;

  const fromKey = toCamelot(from.key) ?? '?';
  const toKey = toCamelot(to.key) ?? '?';
  const fromBpm = Number(from.bpm);
  const toBpm = Number(to.bpm);
  let bpmText = '? BPM';
  if (Number.isFinite(fromBpm) && Number.isFinite(toBpm) && fromBpm > 0 && toBpm > 0) {
    const diff = toBpm - fromBpm;
    const pct = (Math.abs(diff) / fromBpm) * 100;
    const sign = diff > 0 ? '+' : diff < 0 ? '−' : '±';
    bpmText = pct > 2.5 ? `${sign}${pct.toFixed(1)}%` : `${sign}${Math.abs(Math.round(diff * 10) / 10)} BPM`;
  }

  const reasons: string[] = [];
  if (keyScore === 0) reasons.push('key clash');
  else if (keyScore === 1) reasons.push('key needs care');
  if (bpmScore === 0) reasons.push('large tempo jump');
  else if (bpmScore === 1) reasons.push('tempo needs a longer blend');
  return {
    score,
    keyScore,
    bpmScore,
    label: `${fromKey} → ${toKey} · ${bpmText}`,
    reason: reasons.join(', ') || (score == null ? 'unknown key and BPM' : 'smooth'),
  };
}

/** All 24 Camelot codes in wheel order, outer (B) then inner (A) per number. */
export const CAMELOT_KEYS: string[] = Array.from({ length: 12 }, (_, index) => index + 1)
  .flatMap((num) => [`${num}B`, `${num}A`]);

/** Keys that mix from `key` with at least the given compatibility. */
export function compatibleKeys(key: unknown, minimum: 1 | 2 = 2): string[] {
  return CAMELOT_KEYS.filter((candidate) => (keyCompatibility(key, candidate) ?? 0) >= minimum);
}
