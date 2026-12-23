const MICROSECONDS_PER_MILLISECOND = 1000;

/**
 * When a session starts, such as `Saturday, January 2, 10:00 AM EST`. It's in the
 * visitor's own language and time zone unless told otherwise; the year is there
 * when it isn't this one.
 */
export function formatSessionStart(
  startAt: number, options: { locale?: string; timeZone?: string; now?: number } = {},
): string {
  const { locale, timeZone, now = Date.now() } = options;
  const start = new Date(startAt / MICROSECONDS_PER_MILLISECOND);
  const yearOf = (date: Date) => date.toLocaleDateString(locale, { year: 'numeric', timeZone });
  return start.toLocaleString(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...(yearOf(start) === yearOf(new Date(now)) ? {} : { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone,
  });
}

/** `2 days 3 hours`, `12 minutes 5 seconds`: the two largest units there are, and never less than a second. */
export function formatTimeLeft(milliseconds: number): string {
  const seconds = Math.max(1, Math.ceil(milliseconds / 1000));
  const units: [number, string][] = [
    [Math.floor(seconds / 86400), 'day'],
    [Math.floor(seconds / 3600) % 24, 'hour'],
    [Math.floor(seconds / 60) % 60, 'minute'],
    [seconds % 60, 'second'],
  ];
  const largest = units.findIndex(([count]) => count > 0);
  return units.slice(largest, largest + 2)
    .filter(([count]) => count > 0)
    .map(([count, unit]) => `${count} ${unit}${count === 1 ? '' : 's'}`)
    .join(' ');
}

/** How many milliseconds until the session was due to start; below 0 once that has passed. */
export function millisecondsUntil(startAt: number, now: number): number {
  return startAt / MICROSECONDS_PER_MILLISECOND - now;
}
