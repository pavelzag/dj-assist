// Genre normalisation and colour palette.
//
// Raw genre tags are free text ("Hip-Hop/Rap", "Melodic House & Techno",
// "Trap Music"). `normalizeGenre` maps them onto a fixed set of sub-genres,
// each of which belongs to a family. Families own a hue; sub-genres are
// lighter/darker shades of it, so a block of hip hop reads as "browns" at a
// glance while trap and boom bap stay distinguishable up close.
//
// Shades are kept above a minimum lightness so they remain visible on the
// app's near-black background (trap is a deeper, redder brown rather than a
// darker one).

export type GenreFamily = {
  id: string;
  label: string;
  hint: string;
  genres: Array<{ name: string; color: string }>;
};

export const GENRE_FAMILIES: GenreFamily[] = [
  { id: 'hip-hop', label: 'Hip hop', hint: 'browns', genres: [
    { name: 'Hip hop', color: '#a0673f' },
    { name: 'Boom bap', color: '#c79a68' },
    { name: 'Trap', color: '#8a3f1c' },
    { name: 'Drill', color: '#6e5546' },
  ] },
  { id: 'rnb', label: 'R&B & soul', hint: 'rose', genres: [
    { name: 'R&B', color: '#b0577a' },
    { name: 'Soul', color: '#c98197' },
    { name: 'Neo soul', color: '#934865' },
  ] },
  { id: 'house', label: 'House', hint: 'blues', genres: [
    { name: 'House', color: '#3b7be0' },
    { name: 'Deep house', color: '#2d5bb3' },
    { name: 'Tech house', color: '#5aa0ff' },
    { name: 'Afro house', color: '#2f93b5' },
  ] },
  { id: 'techno', label: 'Techno', hint: 'steel', genres: [
    { name: 'Techno', color: '#6b7487' },
    { name: 'Melodic techno', color: '#7d73b0' },
    { name: 'Hard techno', color: '#9aa3b5' },
  ] },
  { id: 'trance', label: 'Trance', hint: 'violets', genres: [
    { name: 'Trance', color: '#9256d6' },
    { name: 'Progressive', color: '#7458c0' },
    { name: 'Psytrance', color: '#c25ad8' },
  ] },
  { id: 'dnb', label: 'Drum & bass', hint: 'greens', genres: [
    { name: 'Drum & bass', color: '#3fa354' },
    { name: 'Liquid', color: '#5fc08a' },
    { name: 'Jungle', color: '#2f8240' },
  ] },
  { id: 'bass', label: 'Bass & garage', hint: 'lime / teal', genres: [
    { name: 'Dubstep', color: '#9cbc2f' },
    { name: 'Bass house', color: '#bfcf4f' },
    { name: 'UK garage', color: '#2fa89c' },
  ] },
  { id: 'disco', label: 'Disco & funk', hint: 'golds', genres: [
    { name: 'Disco', color: '#d4a22f' },
    { name: 'Nu-disco', color: '#e3bd55' },
    { name: 'Funk', color: '#b8862a' },
  ] },
  { id: 'latin-afro', label: 'Latin & Afro', hint: 'corals', genres: [
    { name: 'Reggaeton', color: '#d9503f' },
    { name: 'Afrobeats', color: '#c9432f' },
    { name: 'Amapiano', color: '#e3766a' },
  ] },
  { id: 'pop', label: 'Pop', hint: 'pinks', genres: [
    { name: 'Pop', color: '#e05a9c' },
    { name: 'Dance pop', color: '#f07ab6' },
  ] },
  { id: 'ambient', label: 'Ambient & downtempo', hint: 'sage', genres: [
    { name: 'Ambient', color: '#7fa395' },
    { name: 'Downtempo', color: '#6a8c7f' },
  ] },
];

const GENRE_INDEX = new Map<string, { name: string; color: string; family: GenreFamily }>();
for (const family of GENRE_FAMILIES) {
  for (const genre of family.genres) {
    GENRE_INDEX.set(genre.name.toLowerCase(), { ...genre, family });
  }
}

export const KNOWN_GENRES: string[] = GENRE_FAMILIES.flatMap((family) => family.genres.map((genre) => genre.name));

// Ordered: specific rules first so "Trap" never falls through to "Hip hop"
// and "Tech house" never falls through to "Techno".
const RULES: Array<[RegExp, string]> = [
  [/\btrap\b|phonk/, 'Trap'],
  [/drill/, 'Drill'],
  [/boom ?-?bap/, 'Boom bap'],
  [/hip ?-?hop|\brap\b/, 'Hip hop'],
  [/neo ?-?soul/, 'Neo soul'],
  [/\br ?(&|and|n|'n') ?b\b|\brnb\b/, 'R&B'],
  [/\bsoul\b/, 'Soul'],
  [/bass ?house/, 'Bass house'],
  [/deep ?house/, 'Deep house'],
  [/tech ?-?house/, 'Tech house'],
  [/afro ?-?house/, 'Afro house'],
  [/progressive ?house/, 'House'],
  [/melodic (house (&|and) )?techno/, 'Melodic techno'],
  [/hard ?techno|industrial techno/, 'Hard techno'],
  [/techno/, 'Techno'],
  [/\bhouse\b/, 'House'],
  [/psy/, 'Psytrance'],
  [/progressive/, 'Progressive'],
  [/trance/, 'Trance'],
  [/liquid/, 'Liquid'],
  [/jungle/, 'Jungle'],
  [/drum ?(and|&|n|'n') ?bass|\bdnb\b|\bd&b\b/, 'Drum & bass'],
  [/dubstep|riddim/, 'Dubstep'],
  [/uk ?garage|\bukg\b|2 ?-?step|speed garage/, 'UK garage'],
  [/nu ?-?disco/, 'Nu-disco'],
  [/disco/, 'Disco'],
  [/funk/, 'Funk'],
  [/reggaeton|dembow|latin/, 'Reggaeton'],
  [/amapiano/, 'Amapiano'],
  [/afro ?-?beats?|afro ?pop/, 'Afrobeats'],
  [/dance ?-?pop|electro ?pop/, 'Dance pop'],
  [/\bpop\b/, 'Pop'],
  [/ambient/, 'Ambient'],
  [/downtempo|chill ?out|lo ?-?fi|trip ?-?hop/, 'Downtempo'],
];

/** Map a raw genre tag onto a known sub-genre, or null when nothing matches. */
export function normalizeGenre(raw: unknown): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const direct = GENRE_INDEX.get(text.toLowerCase());
  if (direct) return direct.name;
  const parts = text.toLowerCase().split(/[;,|]/).map((part) => part.trim()).filter(Boolean);
  for (const [pattern, genre] of RULES) {
    for (const part of parts) {
      if (pattern.test(part)) return genre;
    }
  }
  return null;
}

export type GenreInfo = {
  genre: string;
  family: string;
  familyLabel: string;
  color: string;
};

export function genreInfo(genre: string | null | undefined): GenreInfo | null {
  if (!genre) return null;
  const entry = GENRE_INDEX.get(String(genre).toLowerCase());
  if (!entry) return null;
  return { genre: entry.name, family: entry.family.id, familyLabel: entry.family.label, color: entry.color };
}

/** The genre to show for a track: the user's override wins over the file tag. */
export function effectiveGenre(track: { genre?: unknown; genre_override?: unknown }): string | null {
  const override = String(track.genre_override ?? '').trim();
  if (override) return normalizeGenre(override) ?? override;
  return normalizeGenre(track.genre);
}
