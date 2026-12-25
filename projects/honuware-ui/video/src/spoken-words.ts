// Finding words in what is said, by the rules of the server's transcript search
// (Video::TranscriptSearch in honuware's server components): a line has every
// word that was typed, in any order, each by its beginning or its English stem.

/** A piece of a line, and whether it is one of the words looked for. */
export interface SpokenPart {
  text: string;
  found: boolean;
}

// Letters with their accents, and an apostrophe only between letters.
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu;
// Fewer letters in common than this don't make two words the same one.
const LIKENESS = 3;

interface Wanted {
  start: string;
  /** Empty for a word with an apostrophe, which is found by its beginning only. */
  stem: string;
}

/** Whether `line` has every word of `search`. Never, for a search without a word in it. */
export function hasSpokenWords(line: string, search: string): boolean {
  const wanted = wantedIn(search);
  if (wanted.length === 0) {
    return false;
  }
  const words = Array.from(line.matchAll(WORD), ([word]) => plain(word));
  return wanted.every((one) => words.some((word) => isWanted(word, one)));
}

/**
 * `line` in pieces, those that are a word of `search` marked. Together they are
 * the line. With `known` the server found the line, so a word of the search that
 * isn't seen in it marks the word most like it: the server knows more endings.
 */
export function markSpokenWords(line: string, search: string, known = false): SpokenPart[] {
  const wanted = wantedIn(search);
  const words = Array.from(line.matchAll(WORD), (match) => ({ at: match.index, text: match[0], plain: plain(match[0]) }));
  const found = new Set<number>();
  for (const one of wanted) {
    const matches = words.filter((word) => isWanted(word.plain, one));
    for (const word of matches.length > 0 || !known ? matches : mostLike(words, one)) {
      found.add(word.at);
    }
  }
  const parts: SpokenPart[] = [];
  let end = 0;
  for (const { at, text } of words.filter((word) => found.has(word.at))) {
    if (at > end) {
      parts.push({ text: line.slice(end, at), found: false });
    }
    parts.push({ text, found: true });
    end = at + text.length;
  }
  if (end < line.length) {
    parts.push({ text: line.slice(end), found: false });
  }
  return parts;
}

function wantedIn(search: string): Wanted[] {
  return Array.from(search.matchAll(WORD), ([word]) => {
    const start = plain(word);
    return { start, stem: start.includes("'") ? '' : stemOf(start) };
  });
}

function isWanted(word: string, { start, stem }: Wanted): boolean {
  return word.startsWith(start) || (stem !== '' && stemOf(word) === stem);
}

function mostLike<T extends { plain: string }>(words: T[], { start }: Wanted): T[] {
  const likeness = words.map((word) => sharedStart(word.plain, start));
  const most = Math.max(LIKENESS, ...likeness);
  return words.filter((_, index) => likeness[index] === most);
}

function sharedStart(a: string, b: string): number {
  let length = 0;
  while (length < a.length && a[length] === b[length]) {
    length++;
  }
  return length;
}

/** Small letters without accents, so "vrksasana" finds "Vṛkṣāsana", and one kind of apostrophe. */
function plain(word: string): string {
  return word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/’/g, "'");
}

/** The word without the endings English gives it most: "squeezing" and "squeezes" are both "squeez". */
function stemOf(word: string): string {
  let stem = word.replace(/'s?$/, '');
  if (stem.length <= 3) {
    return stem;
  }
  if (stem.endsWith('sses')) {
    stem = stem.slice(0, -2);
  } else if (stem.endsWith('ies')) {
    stem = `${stem.slice(0, -3)}y`;
  } else if (/[^su]s$/.test(stem)) {
    stem = stem.slice(0, -1);
  }
  const base = /^(.*[aeiouy].*)(?:ing|ed)$/.exec(stem)?.[1];
  if (base && !stem.endsWith('eed')) {
    // "sitting" is "sit", but "rolling" is "roll".
    stem = /([^aeioulsz])\1$/.test(base) ? base.slice(0, -1) : base;
  }
  return stem.length > 3 ? stem.replace(/e$/, '').replace(/y$/, 'i') : stem;
}
