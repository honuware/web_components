import { FAKE_CATALOG } from './assistant-fakes';
import { findCatalogRoute, fitsCatalogValue } from './assistant-catalog';
import { AssistantValueType } from './assistant.types';

describe('findCatalogRoute', () => {
  const nameOf = (path: string) => findCatalogRoute(FAKE_CATALOG, path)?.name ?? null;

  it('finds the page an address is of', () => {
    expect(nameOf('/calendar')).toBe('calendar');
    expect(nameOf('/calendar/')).toBe('calendar');
    expect(nameOf('/calendar?date=2026-12-29')).toBe('calendar');
    expect(nameOf('/services/12')).toBe('service_booking');
    expect(nameOf('/blog/caf%C3%A9')).toBe('post');
  });

  it('prefers a page of its own to one with a value', () => {
    expect(nameOf('/blog/new')).toBe('new_post');
    expect(nameOf('/blog/old')).toBe('post');
  });

  it('knows no other address', () => {
    for (const path of [
      '/manage', '/services', '/services/abc', '/services/12/edit', 'calendar', '',
      'https://evil.example/calendar', '//evil.example/calendar', '//calendar', '/\\calendar',
      'javascript:alert(1)', '/blog/..', '/blog/%2E%2E', '/blog/%', '/blog/a;b=1', '/calendar#top',
      '/blog/a(side:x)',
    ]) {
      expect(nameOf(path)).withContext(path).toBeNull();
    }
  });

  it('knows no value the page does not take', () => {
    expect(nameOf('/calendar?date=2026-02-30')).toBeNull();
    expect(nameOf('/calendar?date=2026-12-29&date=2026-12-30')).toBeNull();
    expect(nameOf('/calendar?returnUrl=//evil.example')).toBeNull();
  });

  it('wants the values the page needs, and cannot link to one that needs more than an address', () => {
    expect(nameOf('/search')).toBeNull();
    expect(nameOf('/search?q=yoga')).toBe('search');
    expect(nameOf('/desk')).toBeNull();
    // Router state is never part of the address.
    expect(nameOf('/services/12?forPersonId=4')).toBeNull();
  });

  it('knows nothing before the catalog is there', () => {
    expect(findCatalogRoute(null, '/calendar')).toBeNull();
  });
});

describe('fitsCatalogValue', () => {
  const cases: [AssistantValueType, string[], string[]][] = [
    ['id', ['1', '123456789012345678'], ['', '-1', '1.5', 'a', '1234567890123456789']],
    ['number', ['0', '-12'], ['', '-', '1.5', '--1']],
    ['text', ['', 'é'.repeat(200), '🧘'.repeat(200)], ['a'.repeat(201)]],
    ['date', ['2026-12-29', '2028-02-29'], ['2026-02-29', '2026-13-01', '2026-12-00', '12/29/2026']],
    ['time', ['00:00', '23:59'], ['24:00', '12:60', '9:00', '2 PM']],
    ['flag', ['true', 'false'], ['yes', '']],
    ['choice', ['week'], ['month', '']],
  ];
  for (const [type, good, bad] of cases) {
    it(`knows a ${type}`, () => {
      const value = { name: 'x', type, choices: ['day', 'week'] };
      for (const text of good) expect(fitsCatalogValue(value, text)).withContext(text).toBeTrue();
      for (const text of bad) expect(fitsCatalogValue(value, text)).withContext(text).toBeFalse();
    });
  }

  it('fits nothing to a type it does not know', () => {
    expect(fitsCatalogValue({ name: 'x', type: 'colour' as AssistantValueType }, 'red')).toBeFalse();
    expect(fitsCatalogValue({ name: 'x', type: 'choice' }, 'red')).toBeFalse();
  });
});
