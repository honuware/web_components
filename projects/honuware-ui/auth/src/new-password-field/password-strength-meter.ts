import { Injectable } from '@angular/core';

export type PasswordStrength = 'Weak' | 'Fair' | 'Good' | 'Strong';

/** How strong `password` is, for somebody whose names and address are `about`. */
export type PasswordScorer = (password: string, about: string[]) => PasswordStrength;

// By zxcvbn's score, 0 to 4.
const WORDS: readonly PasswordStrength[] = ['Weak', 'Weak', 'Fair', 'Good', 'Strong'];

// The work grows with the length, and nobody's strength is decided this far in.
const CHARACTERS_SCORED = 100;

/**
 * Loads what tells a strong password from a weak one. Its word lists are far
 * bigger than the pages that use it, so they are only ever fetched with
 * `import()`, never imported at the top of a file (ESLint refuses that).
 */
@Injectable({ providedIn: 'root' })
export class PasswordStrengthMeter {
  private loading: Promise<PasswordScorer> | null = null;

  /** Fetched once for the whole app. After a failure, the next call tries again. */
  load(): Promise<PasswordScorer> {
    if (!this.loading) {
      this.loading = this.fetchScorer().catch((error: unknown) => {
        this.loading = null;
        throw error;
      });
    }
    return this.loading;
  }

  protected async fetchScorer(): Promise<PasswordScorer> {
    const [{ ZxcvbnFactory }, common, english] = await Promise.all([
      import('@zxcvbn-ts/core'),
      import('@zxcvbn-ts/language-common'),
      import('@zxcvbn-ts/language-en'),
    ]);
    const zxcvbn = new ZxcvbnFactory({
      graphs: common.adjacencyGraphs,
      dictionary: { ...common.dictionary, ...english.dictionary },
    });
    return (password, about) => {
      const known = about.filter((text) => text !== '');
      return WORDS[zxcvbn.check(password.slice(0, CHARACTERS_SCORED), known).score];
    };
  }
}
