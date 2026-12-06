/*
 * Start and end entry: the rules every form that takes a start and an end
 * follows (hw-date-time-pair in the generic table editor, and apps' own
 * forms):
 *  - the start date beside the end date, then the start time beside the end
 *    time;
 *  - a new pair starts at 10:00 AM – 11:00 AM, with no date;
 *  - a blank end date takes the start date, and a set one moves as many days
 *    as the start date does, so an event keeps its length;
 *  - the end time moves by as much as the start time does, into the next day
 *    and back.
 * The values are local wall-clock text: dates "2026-08-14", times "22:00".
 */

export const DEFAULT_PAIR_START_TIME = '10:00';
export const DEFAULT_PAIR_END_TIME = '11:00';

export interface DateTimePairParts {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

/** Two columns that hold one thing's start and end. */
export interface StartEndColumns {
  start: string;
  end: string;
}

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const CLOCK_PATTERN = /^(\d{1,2}):(\d{2})$/;
const MINUTES_PER_DAY = 24 * 60;
const MS_PER_DAY = MINUTES_PER_DAY * 60 * 1000;

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

// "2026-08-14" → that day's UTC midnight, for day arithmetic; null for blank
// or malformed text.
function dayToUtcMs(text: string): number | null {
  const match = DAY_PATTERN.exec(text.trim());
  if (!match) {
    return null;
  }
  const date = new Date(0);
  date.setUTCFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getTime();
}

function utcMsToDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

// "22:30" → 1350; null for blank or malformed text.
function minutesOfDay(text: string): number | null {
  const match = CLOCK_PATTERN.exec(text.trim());
  if (!match) {
    return null;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour > 23 || minute > 59 ? null : hour * 60 + minute;
}

function minutesToClock(minutes: number): string {
  return `${twoDigits(Math.floor(minutes / 60))}:${twoDigits(minutes % 60)}`;
}

/** A whole date ("2026-08-14"), not typing on the way to one. */
export function isDayText(text: string): boolean {
  return dayToUtcMs(text) !== null;
}

function validDate(value: unknown): Date | null {
  return value instanceof Date && !isNaN(value.getTime()) ? value : null;
}

/**
 * A picked date → "2026-08-14" (its local calendar day); blank for none, or
 * for typing that didn't parse. A year still being typed ("202") isn't whole.
 */
export function localDayText(value: unknown): string {
  const date = validDate(value);
  return date
    ? `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`
    : '';
}

/** A picked time → "22:00" (its local clock time); blank for none. */
export function localClockText(value: unknown): string {
  const date = validDate(value);
  return date ? `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}` : '';
}

/** "2026-08-14" → that day's local midnight, for a date picker; null if not whole. */
export function dayTextToDate(text: string): Date | null {
  const match = DAY_PATTERN.exec(text.trim());
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

/**
 * "22:00" → a Date at that local clock time, for a time picker; null if not
 * whole. The day under it is a fixed winter one, so no clock change moves it.
 */
export function clockTextToDate(text: string): Date | null {
  const minutes = minutesOfDay(text);
  return minutes === null ? null : new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60);
}

/** A date and a time → that local instant; null unless both are whole. */
export function composeLocalDateTime(dayText: string, clockText: string): Date | null {
  const day = dayTextToDate(dayText);
  const minutes = minutesOfDay(clockText);
  if (!day || minutes === null) {
    return null;
  }
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60);
}

/** An instant → its local date and time text; both blank for none. */
export function splitLocalDateTime(value: Date | null): { date: string; time: string } {
  return { date: localDayText(value), time: localClockText(value) };
}

/**
 * The start date was just set, from `previousStartDate` (its last whole date;
 * blank the first time). The end date to show, or null to leave it:
 *  - a blank end date takes the start date;
 *  - a set end date moves as many days as the start did, so a one-day event
 *    stays one day and a festival keeps its length;
 *  - the end is never left before the start: an earlier one takes the start
 *    date.
 */
export function endDateForStartDate(
  startDate: string,
  endDate: string,
  previousStartDate = '',
): string | null {
  const start = dayToUtcMs(startDate);
  if (start === null) {
    return null;
  }
  const end = dayToUtcMs(endDate);
  if (end === null) {
    return startDate;
  }
  const previous = dayToUtcMs(previousStartDate);
  const moved = previous === null ? end : end + (start - previous);
  const shown = moved <= start ? startDate : utcMsToDay(moved);
  return shown === endDate ? null : shown;
}

/**
 * The start time just moved from `previousStartTime` to `parts.startTime`: the
 * end moves by as much, so the thing keeps its length. 10:00–11:30 with the
 * start moved to 3:00 PM ends at 4:30 PM; an end pushed past midnight moves to
 * the next day, and back again. The end date and time to show, or null to
 * leave them: no readable end time, no readable start time either side, or no
 * move.
 */
export function endAfterStartTimeMove(
  parts: DateTimePairParts,
  previousStartTime: string,
): Pick<DateTimePairParts, 'endDate' | 'endTime'> | null {
  const from = minutesOfDay(previousStartTime);
  const to = minutesOfDay(parts.startTime);
  const endMinutes = minutesOfDay(parts.endTime);
  if (from === null || to === null || endMinutes === null || from === to) {
    return null;
  }
  const start = dayToUtcMs(parts.startDate);
  const end = start === null ? null : dayToUtcMs(parts.endDate);
  const endDays = start === null || end === null ? 0 : Math.round((end - start) / MS_PER_DAY);
  const total = endDays * MINUTES_PER_DAY + endMinutes + (to - from);
  const days = Math.floor(total / MINUTES_PER_DAY);
  return {
    endDate: start === null ? parts.endDate : utcMsToDay(start + days * MS_PER_DAY),
    endTime: minutesToClock(total - days * MINUTES_PER_DAY),
  };
}

const END_WORD_FOR: ReadonlyMap<string, string> = new Map([
  ['start', 'end'],
  ['starts', 'ends'],
]);

/**
 * The column that would hold a start column's end: its first "start" or
 * "starts" word swapped for "end" or "ends" (`starts_at_us` → `ends_at_us`,
 * `shift_start_us` → `shift_end_us`). Null for a name with neither word.
 */
export function endColumnFor(columnName: string): string | null {
  const words = columnName.split('_');
  const index = words.findIndex((word) => END_WORD_FOR.has(word));
  if (index === -1) {
    return null;
  }
  words[index] = END_WORD_FOR.get(words[index])!;
  return words.join('_');
}

/** The start and end column pairs among `columnNames`, each column in one pair at most. */
export function findStartEndColumns(columnNames: readonly string[]): StartEndColumns[] {
  const names = new Set(columnNames);
  const used = new Set<string>();
  const pairs: StartEndColumns[] = [];
  for (const start of columnNames) {
    const end = endColumnFor(start);
    if (end && end !== start && names.has(end) && !used.has(start) && !used.has(end)) {
      pairs.push({ start, end });
      used.add(start);
      used.add(end);
    }
  }
  return pairs;
}
