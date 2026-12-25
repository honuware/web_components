import { PasswordRules } from '@honuware/ui/access';

/** Whose password it is, as far as the page knows. */
export interface PasswordOwner {
  email: string;
  firstName: string;
  lastName: string;
}

/** One line of the list under the field. */
export interface PasswordRuleLine {
  id: 'length' | 'too-long' | 'name' | 'mix';
  text: string;
  met: boolean;
}

// These follow the server's PasswordPolicy. Where the two can't be quite the same
// (its alphabets are a list), this is the one that lets more through, as the
// server checks again.

// A name or address shorter than this blocks nothing: "Al" is in too many words.
const SHORTEST_NAME_THAT_COUNTS = 4;

/** The rules a browser can check, each with whether `password` meets it. */
export function checkPasswordRules(
  rules: PasswordRules, password: string, owner: PasswordOwner,
): PasswordRuleLine[] {
  // By code point, as the server counts.
  const characters = [...password];
  const lines: PasswordRuleLine[] = [
    {
      id: 'length',
      text: `At least ${charactersText(rules.min_length)}`,
      met: characters.length >= rules.min_length,
    },
  ];
  // Hardly anybody gets there, so it's only a line once it's in the way.
  if (characters.length > rules.max_length) {
    lines.push({ id: 'too-long', text: `At most ${charactersText(rules.max_length)}`, met: false });
  }
  lines.push({
    id: 'name',
    text: 'Not your name or email address',
    // Nothing typed is nothing achieved, so no tick yet.
    met: characters.length > 0 && !containsName(password, owner),
  });
  if (rules.require_mix) {
    lines.push({
      id: 'mix',
      text: 'An upper-case letter, a number and a symbol',
      met: characters.some(isUpperCase) && characters.some(isDigit) && characters.some(isSymbol),
    });
  }
  return lines;
}

function charactersText(count: number): string {
  return `${count} ${count === 1 ? 'character' : 'characters'}`;
}

function containsName(password: string, owner: PasswordOwner): boolean {
  const email = owner.email.trim().toLowerCase();
  const text = ignoringCase(password);
  return [email, email.split('@')[0], owner.firstName.trim(), owner.lastName.trim()]
    .some((name) =>
      [...name].length >= SHORTEST_NAME_THAT_COUNTS && text.includes(ignoringCase(name)));
}

/**
 * Letter by letter through the capital, so small letters that share one are the
 * same (`ı` and `i`, `ς` and `σ`) and `ß` is `ss`. A whole word lower-cased at
 * once would end in `ς` again.
 */
function ignoringCase(text: string): string {
  return [...text.replace(/İ/g, 'i')].map((c) => c.toUpperCase())
    .map((capitals) => [...capitals].map((c) => c.toLowerCase()).join(''))
    .join('');
}

function isUpperCase(character: string): boolean {
  return character.toLowerCase() !== character;
}

function isDigit(character: string): boolean {
  return character >= '0' && character <= '9';
}

// Punctuation, signs, spaces and emoji.
function isSymbol(character: string): boolean {
  return character < '\u{80}'
    ? !/[0-9A-Za-z]/.test(character)
    : /[\u{A0}-\u{A9}\u{AB}-\u{B4}\u{B6}-\u{B9}\u{BB}-\u{BF}\u{D7}\u{F7}\u{2000}-\u{2BFF}\u{3000}-\u{303F}\u{1F000}-\u{1FAFF}]/u
      .test(character);
}
