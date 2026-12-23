import { formatSessionStart, formatTimeLeft, millisecondsUntil } from './session-time';

const START = Date.UTC(2027, 0, 2, 15, 0) * 1000;

describe('formatSessionStart', () => {
  // ICU puts a narrow no-break space before AM.
  const shown = (timeZone: string, now: number) =>
    formatSessionStart(START, { locale: 'en-US', timeZone, now }).replace(/\s/g, ' ');

  it('is in the time zone asked for, and says which', () => {
    const now = Date.UTC(2027, 0, 1);
    expect(shown('America/New_York', now + 86400000)).toMatch(/^Saturday, January 2.* 10:00 AM EST$/);
    expect(shown('Asia/Tokyo', now)).toMatch(/^Sunday, January 3.* 12:00 AM GMT\+9$/);
  });

  it('has the year only when it is another one', () => {
    expect(shown('UTC', Date.UTC(2026, 11, 31))).toContain('2027');
    expect(shown('UTC', Date.UTC(2027, 5, 1))).not.toContain('2027');
  });

  it("is in the visitor's own zone when nothing is said", () => {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(formatSessionStart(START)).toBe(formatSessionStart(START, { timeZone }));
  });
});

describe('formatTimeLeft', () => {
  it('gives the two largest units', () => {
    const second = 1000;
    const minute = 60 * second;
    const hour = 60 * minute;
    const day = 24 * hour;
    expect(formatTimeLeft(2 * day + 3 * hour + 59 * minute)).toBe('2 days 3 hours');
    expect(formatTimeLeft(day + 5 * minute)).toBe('1 day');
    expect(formatTimeLeft(hour + minute)).toBe('1 hour 1 minute');
    expect(formatTimeLeft(12 * minute + 5 * second)).toBe('12 minutes 5 seconds');
    expect(formatTimeLeft(minute)).toBe('1 minute');
    expect(formatTimeLeft(1)).toBe('1 second');
  });
});

describe('millisecondsUntil', () => {
  it('counts down to the start and past it', () => {
    expect(millisecondsUntil(START, START / 1000 - 5000)).toBe(5000);
    expect(millisecondsUntil(START, START / 1000 + 5000)).toBe(-5000);
  });
});
