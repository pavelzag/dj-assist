// Genre normalisation and colour palette.
//
// Raw genre text is messy and multilingual ("Hip-Hop/Rap", "Melodic House &
// Techno", "Электронная музыка"). `normalizeGenre` maps it onto a fixed set of
// English sub-genres, each belonging to a family. Every family owns a clearly
// different hue, so the common broad genres (Electro, Dance, Pop, Rock…) never
// look alike; sub-genres are lighter or darker shades of their family's hue.
// Shades stay above a minimum lightness so they remain visible on the app's
// near-black background.
//
// Genres come from, in order: the user's override, the file's genre tag, and an
// online lookup (`genre_lookup`, filled for tracks with no usable tag).

export type GenreFamily = {
  id: string;
  label: string;
  hint: string;
  genres: Array<{ name: string; color: string }>;
};

export const GENRE_FAMILIES: GenreFamily[] = [
  { id: 'electronic', label: 'Electronic & electro', hint: 'cyans', genres: [
    { name: 'Electro', color: '#3fd8ec' },
    { name: 'Electronic', color: '#1597a8' },
    { name: 'IDM', color: '#a8eef7' },
  ] },
  { id: 'dance', label: 'Dance & EDM', hint: 'oranges', genres: [
    { name: 'Dance', color: '#ff8a1f' },
    { name: 'EDM', color: '#ffbd70' },
  ] },
  { id: 'house', label: 'House', hint: 'blues', genres: [
    { name: 'House', color: '#3f7bff' },
    { name: 'Deep house', color: '#2a4cc0' },
    { name: 'Tech house', color: '#8fb4ff' },
    { name: 'Afro house', color: '#5b5cf0' },
  ] },
  { id: 'techno', label: 'Techno', hint: 'steel greys', genres: [
    { name: 'Techno', color: '#8a94a8' },
    { name: 'Melodic techno', color: '#b0a8de' },
    { name: 'Hard techno', color: '#cdd3de' },
    { name: 'Acid', color: '#6fb8a8' },
  ] },
  { id: 'trance', label: 'Trance', hint: 'violets', genres: [
    { name: 'Trance', color: '#9d5cff' },
    { name: 'Progressive', color: '#7046d6' },
    { name: 'Psytrance', color: '#d65cff' },
    { name: 'Goa trance', color: '#ff7be5' },
    { name: 'Full-on psytrance', color: '#b02fe0' },
    { name: 'Progressive psytrance', color: '#e9b0ff' },
  ] },
  { id: 'dnb', label: 'Drum & bass', hint: 'greens', genres: [
    { name: 'Drum & bass', color: '#2fbf55' },
    { name: 'Liquid', color: '#86e3a6' },
    { name: 'Jungle', color: '#1c8a39' },
  ] },
  { id: 'bass', label: 'Bass, breaks & garage', hint: 'limes', genres: [
    { name: 'Dubstep', color: '#a6d12a' },
    { name: 'Bass house', color: '#dcef73' },
    { name: 'UK garage', color: '#7a9c18' },
    { name: 'Breakbeat', color: '#c2c43a' },
    { name: 'Big beat', color: '#e6dc5a' },
  ] },
  { id: 'hip-hop', label: 'Hip hop', hint: 'browns', genres: [
    { name: 'Hip hop', color: '#b9773f' },
    { name: 'Boom bap', color: '#e2b47e' },
    { name: 'Trap', color: '#a1461f' },
    { name: 'Drill', color: '#857164' },
  ] },
  { id: 'rnb', label: 'R&B & soul', hint: 'plums', genres: [
    { name: 'R&B', color: '#b8508a' },
    { name: 'Soul', color: '#d98ab4' },
    { name: 'Neo soul', color: '#8c3a68' },
  ] },
  { id: 'pop', label: 'Pop', hint: 'pinks', genres: [
    { name: 'Pop', color: '#ff5fae' },
    { name: 'Dance pop', color: '#ffa0d2' },
    { name: 'Synth-pop', color: '#e0399a' },
  ] },
  { id: 'disco', label: 'Disco & funk', hint: 'golds', genres: [
    { name: 'Disco', color: '#f2c12e' },
    { name: 'Nu-disco', color: '#ffe07a' },
    { name: 'Funk', color: '#c99419' },
  ] },
  { id: 'latin-afro', label: 'Latin, Afro & reggae', hint: 'corals', genres: [
    { name: 'Reggaeton', color: '#ff5a47' },
    { name: 'Afrobeats', color: '#d93c28' },
    { name: 'Amapiano', color: '#ff9483' },
    { name: 'Reggae', color: '#e86a3a' },
    { name: 'Dub', color: '#a63d2a' },
  ] },
  { id: 'rock', label: 'Rock & indie', hint: 'reds', genres: [
    { name: 'Rock', color: '#e0263f' },
    { name: 'Alternative', color: '#f0606f' },
    { name: 'Indie', color: '#f79aa1' },
    { name: 'Metal', color: '#9a1426' },
  ] },
  { id: 'ambient', label: 'Ambient & downtempo', hint: 'sage', genres: [
    { name: 'Ambient', color: '#a6bd9a' },
    { name: 'Downtempo', color: '#6f8f78' },
  ] },
  { id: 'jazz-classical', label: 'Jazz, classical & soundtrack', hint: 'khaki', genres: [
    { name: 'Jazz', color: '#b39b62' },
    { name: 'Classical', color: '#dad0b4' },
    { name: 'Soundtrack', color: '#948a74' },
  ] },
];

const GENRE_INDEX = new Map<string, { name: string; color: string; family: GenreFamily }>();
for (const family of GENRE_FAMILIES) {
  for (const genre of family.genres) {
    GENRE_INDEX.set(genre.name.toLowerCase(), { ...genre, family });
  }
}

export const KNOWN_GENRES: string[] = GENRE_FAMILIES.flatMap((family) => family.genres.map((genre) => genre.name));

// Cyrillic-aware word start (JS \b only understands ASCII letters).
const ru = (word: string) => new RegExp(`(^|[^а-яё])${word}`);

// Ordered: specific rules first so "Trap" never falls through to "Hip hop",
// "Tech house" never falls through to "Techno", and the broad tags at the end
// (Electronic, Electro, Dance, Rock…) only win when nothing specific matched.
const RULES: Array<[RegExp, string]> = [
  [/\btrap\b|phonk|трэп/, 'Trap'],
  [/drill/, 'Drill'],
  [/boom ?-?bap/, 'Boom bap'],
  [/hip ?-?hop|\brap\b|хип ?-?хоп|рэп/, 'Hip hop'],
  [/neo ?-?soul/, 'Neo soul'],
  [/\br ?(&|and|n|'n') ?b\b|\brnb\b|ритм-н-блюз/, 'R&B'],
  [/\bsoul\b|соул/, 'Soul'],
  [/bass ?house/, 'Bass house'],
  [/deep ?house|дип ?-?хаус/, 'Deep house'],
  [/tech ?-?house|тек ?-?хаус/, 'Tech house'],
  [/afro ?-?house/, 'Afro house'],
  [/progressive ?house/, 'House'],
  [/melodic (house (&|and) )?techno/, 'Melodic techno'],
  [/hard ?techno|industrial techno|hardstyle|hardcore/, 'Hard techno'],
  [/acid(?! ?-?jazz)/, 'Acid'],
  [/techno|minimal|техно|минимал/, 'Techno'],
  [/house|хаус/, 'House'],
  [/big ?-?beat/, 'Big beat'],
  [/\bdub\b/, 'Dub'],
  [/\bidm\b|intelligent dance/, 'IDM'],
  [/progressive ?-?psy|prog ?-?psy|psy ?-?prog/, 'Progressive psytrance'],
  [/full ?-?on/, 'Full-on psytrance'],
  [/\bgoa\b/, 'Goa trance'],
  [/psy|goa/, 'Psytrance'],
  [/progressive|прогрессив/, 'Progressive'],
  [/trance|транс/, 'Trance'],
  [/liquid/, 'Liquid'],
  [/jungle|джангл/, 'Jungle'],
  [/drum ?(and|&|n|'n') ?bass|\bdnb\b|\bd&b\b|драм/, 'Drum & bass'],
  [/dubstep|riddim|дабстеп/, 'Dubstep'],
  [/uk ?garage|\bukg\b|2 ?-?step|speed garage|гараж/, 'UK garage'],
  [/break ?beat|\bbreaks\b|брейк/, 'Breakbeat'],
  [/nu ?-?disco/, 'Nu-disco'],
  [/disco|диско/, 'Disco'],
  [/funk|фанк/, 'Funk'],
  [/reggaeton|dembow|latin|латин/, 'Reggaeton'],
  [/amapiano/, 'Amapiano'],
  [/afro ?-?beats?|afro ?pop/, 'Afrobeats'],
  [/reggae|dancehall|\bdub\b|регги/, 'Reggae'],
  [/synth ?-?pop|synthwave|new ?wave|синти/, 'Synth-pop'],
  [/dance ?-?pop|electro ?pop|euro ?dance|europop/, 'Dance pop'],
  [/k-?pop|j-?pop|\bpop\b/, 'Pop'],
  [ru('поп'), 'Pop'],
  [/ambient|psybient|эмбиент/, 'Ambient'],
  [/downtempo|chill|lounge|lo ?-?fi|trip ?-?hop|даунтемпо|лаунж/, 'Downtempo'],
  [/soundtrack|\bscore\b|\bfilms?\b|cinematic|саундтрек/, 'Soundtrack'],
  // Broad tags last, so any specific style above wins.
  [/\bedm\b|big ?room|complextro/, 'EDM'],
  [/electronica|electronic|электрон/, 'Electronic'],
  [/electro|электро/, 'Electro'],
  [/dance|\bclub\b|танц|клуб/, 'Dance'],
  [/metal|метал/, 'Metal'],
  [/alternative|альтернатив/, 'Alternative'],
  [/indie|инди/, 'Indie'],
  [/rock|punk|grunge|панк/, 'Rock'],
  [ru('рок'), 'Rock'],
  [/jazz|джаз/, 'Jazz'],
  [/classical|orchestral|классич/, 'Classical'],
];

/** Map raw genre text onto a known English sub-genre, or null when nothing matches. */
export function normalizeGenre(raw: unknown): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const direct = GENRE_INDEX.get(text.toLowerCase());
  if (direct) return direct.name;
  const parts = text.toLowerCase().split(/[;,|/]/).map((part) => part.trim()).filter(Boolean);
  for (const [pattern, genre] of RULES) {
    for (const part of parts) {
      if (pattern.test(part)) return genre;
    }
  }
  return null;
}

const PLACEHOLDER_GENRES = new Set(['other', 'others', 'unknown', 'misc', 'miscellaneous', 'genre', 'none', 'n/a', 'na', 'default', 'various', 'music']);

/**
 * English display text for a genre the palette does not know ("Country",
 * "Blues"): the first part of the tag, title-cased, only when it is plain
 * English text. Non-Latin text and placeholders ("Other") give null.
 */
export function englishGenreLabel(raw: unknown): string | null {
  const first = String(raw ?? '').split(/[;,|/]/)[0]?.trim() ?? '';
  if (!first || first.length > 40) return null;
  if (!/^[A-Za-z][A-Za-z0-9 &'+.-]*$/.test(first)) return null;
  if (PLACEHOLDER_GENRES.has(first.toLowerCase())) return null;
  return first.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

export type GenreInfo = {
  genre: string;
  family: string;
  familyLabel: string;
  color: string;
};

let colorOverrides: Record<string, string> = {};

/** User-chosen colours (Settings → Appearance), keyed by genre name. */
export function setGenreColorOverrides(overrides: Record<string, string> | null | undefined) {
  colorOverrides = {};
  for (const [name, color] of Object.entries(overrides ?? {})) {
    if (GENRE_INDEX.has(name.toLowerCase()) && /^#[0-9a-f]{6}$/i.test(color)) colorOverrides[name.toLowerCase()] = color;
  }
}

export function defaultGenreColor(genre: string): string | null {
  return GENRE_INDEX.get(genre.toLowerCase())?.color ?? null;
}

export function genreInfo(genre: string | null | undefined): GenreInfo | null {
  if (!genre) return null;
  const key = String(genre).toLowerCase();
  const entry = GENRE_INDEX.get(key);
  if (!entry) return null;
  return {
    genre: entry.name,
    family: entry.family.id,
    familyLabel: entry.family.label,
    color: colorOverrides[key] ?? entry.color,
  };
}

/** Readable text colour (near-black or white) on a solid genre colour. */
export function genreTextColor(hex: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return '#111';
  const value = parseInt(match[1], 16);
  const channel = (shift: number) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  return luminance > 0.2 ? '#111' : '#fff';
}

type GenreSource = { genre?: unknown; genre_override?: unknown; genre_lookup?: unknown };

/**
 * The genre to show for a track, always in English: the user's override wins,
 * then the file tag, then the online lookup. Unknown English text is kept
 * (uncoloured); non-English text the rules cannot place is dropped.
 */
export function effectiveGenre(track: GenreSource): string | null {
  const override = String(track.genre_override ?? '').trim();
  if (override) return normalizeGenre(override) ?? englishGenreLabel(override) ?? override;
  return normalizeGenre(track.genre)
    ?? normalizeGenre(track.genre_lookup)
    ?? englishGenreLabel(track.genre)
    ?? englishGenreLabel(track.genre_lookup);
}

/** True when neither the override nor the file tag gives a genre to show. */
export function needsGenreLookup(track: GenreSource): boolean {
  if (String(track.genre_override ?? '').trim()) return false;
  return !normalizeGenre(track.genre) && !englishGenreLabel(track.genre);
}
