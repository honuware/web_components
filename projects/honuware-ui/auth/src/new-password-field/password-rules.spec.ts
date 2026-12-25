import { PasswordRules } from '@honuware/ui/access';

import { PasswordOwner, checkPasswordRules } from './password-rules';

describe('checkPasswordRules', () => {
  const defaults: PasswordRules = {
    min_length: 15, max_length: 128, require_mix: false, check_leaked: true,
  };
  const nobody: PasswordOwner = { email: '', firstName: '', lastName: '' };

  function met(id: string, password: string, owner = nobody, rules = defaults): boolean | undefined {
    return checkPasswordRules(rules, password, owner).find((line) => line.id === id)?.met;
  }

  it('lists the length and the name, and the mix only when the server asks for it', () => {
    expect(checkPasswordRules(defaults, '', nobody).map((line) => line.text))
      .toEqual(['At least 15 characters', 'Not your name or email address']);
    expect(checkPasswordRules({ ...defaults, min_length: 1, require_mix: true }, '', nobody)
      .map((line) => line.text)).toEqual([
      'At least 1 character',
      'Not your name or email address',
      'An upper-case letter, a number and a symbol',
    ]);
  });

  it('meets none of them with nothing typed', () => {
    expect(checkPasswordRules({ ...defaults, require_mix: true }, '', nobody)
      .some((line) => line.met)).toBeFalse();
  });

  it('counts characters, not the units a browser stores them in', () => {
    expect(met('length', 'a'.repeat(14))).toBeFalse();
    expect(met('length', 'a'.repeat(15))).toBeTrue();
    expect(met('length', '🧘'.repeat(14))).toBeFalse();
    expect(met('length', '🧘'.repeat(15))).toBeTrue();
  });

  it('gives the longest length only once it is passed', () => {
    expect(met('too-long', '🧘'.repeat(128))).toBeUndefined();
    const lines = checkPasswordRules(defaults, 'a'.repeat(129), nobody);
    expect(lines.find((line) => line.id === 'too-long'))
      .toEqual({ id: 'too-long', text: 'At most 128 characters', met: false });
  });

  it('finds the address, the part before the @ and both names, whatever their case', () => {
    const owner = { email: ' Kit.Rivers@Example.com ', firstName: ' Catherine ', lastName: 'Okafor' };
    for (const password of [
      'my kit.rivers@example.com', 'KIT.RIVERS walks', 'xx cAtHeRiNe xx', 'okafor okafor okafor',
    ]) {
      expect(met('name', password, owner)).withContext(password).toBeFalse();
    }
    expect(met('name', 'copper lantern walks', owner)).toBeTrue();
  });

  it('lets a name shorter than four characters be', () => {
    const owner = { email: 'al@example.com', firstName: 'Al', lastName: 'Lee' };
    expect(met('name', 'always sleeping alpacas', owner)).toBeTrue();
    expect(met('name', 'always sleeping alpacas', { ...owner, lastName: 'Paca' })).toBeFalse();
  });

  it('finds a name written with letters that share a capital', () => {
    for (const [lastName, password] of [
      ['Yıldız', 'xx YILDIZ xx'], ['İnci', 'xx inci xx'], ['Strauß', 'xx STRAUSS xx'],
      ['Παππάς', 'xx ΠΑΠΠΆΣ xx'], ['Žižek', 'xx žižek xx'],
    ]) {
      expect(met('name', password, { ...nobody, lastName })).withContext(lastName).toBeFalse();
    }
  });

  it('needs all three of the mix', () => {
    const rules = { ...defaults, require_mix: true };
    for (const password of ['lower 1', 'Upper !', 'Upper1', '']) {
      expect(met('mix', password, nobody, rules)).withContext(password).toBeFalse();
    }
    for (const password of ['Upper 1', 'Upper1!', 'Été2€', 'Я1🧘']) {
      expect(met('mix', password, nobody, rules)).withContext(password).toBeTrue();
    }
  });

  it('takes no letter for a symbol', () => {
    const rules = { ...defaults, require_mix: true };
    for (const password of ['A1é', 'A1ß', 'A1ª', 'A1µ', 'A1日']) {
      expect(met('mix', password, nobody, rules)).withContext(password).toBeFalse();
    }
  });
});
