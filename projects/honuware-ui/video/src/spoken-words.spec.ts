import { hasSpokenWords, markSpokenWords } from './spoken-words';

/** The line with what is marked in brackets. */
const marked = (line: string, search: string, known = false) =>
  markSpokenWords(line, search, known).map(({ text, found }) => (found ? `[${text}]` : text)).join('');

describe('hasSpokenWords', () => {
  it('finds a line that has every word, in any order and whatever the capitals', () => {
    const line = 'Squeeze, and keep that body hollow.';
    for (const search of ['hollow body', 'BODY', 'keep, squeeze!', ' body ']) {
      expect(hasSpokenWords(line, search)).withContext(search).toBeTrue();
    }
    for (const search of ['hollow back', 'ollow', '', '  ', '?!']) {
      expect(hasSpokenWords(line, search)).withContext(search).toBeFalse();
    }
  });

  it('finds a word by its beginning or its English stem', () => {
    const pairs: [string, string][] = [
      ['A handstand.', 'hand'], ['A handstand.', 'handstands'], ['Squeeze it.', 'squeezing'], ['Squeezing it.', 'squeezes'],
      ['Our bodies.', 'body'], ['The body.', 'bodies'], ['Sit down.', 'sitting'], ['Roll up.', 'rolled'], ['Two classes.', 'class'],
      ["The handstand's end.", 'handstands'], ['Breathe in.', 'breathing'],
    ];
    for (const [line, search] of pairs) {
      expect(hasSpokenWords(line, search)).withContext(`${search} in ${line}`).toBeTrue();
    }
    for (const [line, search] of [['Bring it.', 'bred'], ['We need it.', 'net'], ['The bus.', 'but']]) {
      expect(hasSpokenWords(line, search)).withContext(`${search} in ${line}`).toBeFalse();
    }
  });

  it('finds a short verb in all its forms, from any of them', () => {
    const verbs = [
      ['try', 'tries', 'tried', 'trying'], ['use', 'uses', 'used', 'using'], ['dry', 'dries', 'dried', 'drying'],
      ['lie', 'lies', 'lied', 'lying'], ['tie', 'ties', 'tied', 'tying'], ['fly', 'flies', 'flying'], ['be', 'being'],
      ['add', 'adds', 'added', 'adding'], ['age', 'ages', 'aged'], ['eat', 'eats', 'eating'], ['sit', 'sits', 'sitting'],
      ['see', 'sees', 'seeing'], ['hop', 'hops', 'hopped', 'hopping'], ['hope', 'hopes', 'hoped', 'hoping'],
      ['move', 'moves', 'moved', 'moving'], ['play', 'plays', 'played', 'playing'], ['show', 'shows', 'showed', 'showing'],
      ['rotate', 'rotates', 'rotated', 'rotating'], ['balance', 'balances', 'balanced', 'balancing'],
      ['straddle', 'straddles', 'straddled', 'straddling'], ['raise', 'raises', 'raised', 'raising'],
    ];
    for (const forms of verbs) {
      for (const said of forms) {
        for (const search of forms) {
          expect(hasSpokenWords(`We ${said} it.`, search)).withContext(`${search} in ${said}`).toBeTrue();
        }
      }
    }
    for (const [line, search] of [['Between us.', 'use'], ['Between us.', 'using'], ['Hop on.', 'hoping'], ['Hold on.', 'one']]) {
      expect(hasSpokenWords(line, search)).withContext(`${search} in ${line}`).toBeFalse();
    }
  });

  it('takes a straight and a curly apostrophe as one, and a word that has one as it was typed', () => {
    expect(hasSpokenWords('Don’t let go.', "don't")).toBeTrue();
    expect(hasSpokenWords("Don't let go.", 'don’t')).toBeTrue();
    expect(hasSpokenWords('Done, take a rest.', "don't")).toBeFalse();
  });

  it('finds words in other alphabets, and accented ones typed without the accents', () => {
    expect(hasSpokenWords('Adho Mukha Vṛkṣāsana.', 'vrksasana')).toBeTrue();
    expect(hasSpokenWords('Стойка на руках', 'стойка')).toBeTrue();
  });
});

describe('markSpokenWords', () => {
  it('marks whole words and leaves the line as it was', () => {
    expect(marked('Squeeze, and keep that body hollow: "Vṛkṣāsana".', 'hollow body vrks'))
      .toBe('Squeeze, and keep that [body] [hollow]: "[Vṛkṣāsana]".');
    expect(marked('Body to body.', 'body')).toBe('[Body] to [body].');
    expect(marked('Nothing here.', 'body')).toBe('Nothing here.');
    expect(marked('Nothing here.', '')).toBe('Nothing here.');
    expect(marked('', 'body')).toBe('');
  });

  it('marks a short verb in another form, in a line that the server found too', () => {
    for (const known of [false, true]) {
      expect(marked('We tried it.', 'try', known)).toBe('We [tried] it.');
      expect(marked('Using your hips.', 'use', known)).toBe('[Using] your hips.');
    }
  });

  it('marks the word most like one that only the server could find', () => {
    expect(marked('A flexible back.', 'flexibility')).toBe('A flexible back.');
    expect(marked('A flexible back.', 'flexibility back', true)).toBe('A [flexible] [back].');
    expect(marked('Nothing like it.', 'xylophone', true)).toBe('Nothing like it.');
  });
});
