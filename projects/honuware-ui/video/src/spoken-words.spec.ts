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

  it('marks the word most like one that only the server could find', () => {
    expect(marked('A flexible back.', 'flexibility')).toBe('A flexible back.');
    expect(marked('A flexible back.', 'flexibility back', true)).toBe('A [flexible] [back].');
    expect(marked('Nothing like it.', 'xylophone', true)).toBe('Nothing like it.');
  });
});
