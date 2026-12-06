import {
  clockTextToDate,
  composeLocalDateTime,
  DateTimePairParts,
  dayTextToDate,
  DEFAULT_PAIR_END_TIME,
  DEFAULT_PAIR_START_TIME,
  endAfterStartTimeMove,
  endColumnFor,
  endDateForStartDate,
  findStartEndColumns,
  isDayText,
  localClockText,
  localDayText,
  splitLocalDateTime,
} from './date-time-pair';

function parts(fields: Partial<DateTimePairParts>): DateTimePairParts {
  return { startDate: '2026-08-14', startTime: '10:00', endDate: '2026-08-14', endTime: '11:00', ...fields };
}

describe('date-time-pair', () => {
  it('starts a new pair at 10 AM – 11 AM', () => {
    expect(DEFAULT_PAIR_START_TIME).toBe('10:00');
    expect(DEFAULT_PAIR_END_TIME).toBe('11:00');
  });

  describe('text and pickers', () => {
    it('reads a picked date and time as local text', () => {
      const picked = new Date(2026, 7, 14, 22, 5);
      expect(localDayText(picked)).toBe('2026-08-14');
      expect(localClockText(picked)).toBe('22:05');
      expect(splitLocalDateTime(picked)).toEqual({ date: '2026-08-14', time: '22:05' });
    });

    it('reads nothing, or typing that did not parse, as blank', () => {
      expect(localDayText(null)).toBe('');
      expect(localDayText(new Date(NaN))).toBe('');
      expect(localClockText('22:00')).toBe('');
      expect(splitLocalDateTime(null)).toEqual({ date: '', time: '' });
    });

    it('gives the pickers local dates back', () => {
      expect(dayTextToDate('2026-08-14')).toEqual(new Date(2026, 7, 14));
      expect(dayTextToDate('202-08-14')).toBeNull();
      expect(clockTextToDate('22:30')).toEqual(new Date(2000, 0, 1, 22, 30));
      expect(clockTextToDate('24:00')).toBeNull();
      expect(clockTextToDate('')).toBeNull();
    });

    it('puts a date and a time together, only when both are whole', () => {
      expect(composeLocalDateTime('2026-08-14', '22:30')).toEqual(new Date(2026, 7, 14, 22, 30));
      expect(composeLocalDateTime('2026-08-14', '')).toBeNull();
      expect(composeLocalDateTime('', '22:30')).toBeNull();
    });

    it('knows a whole date from one being typed', () => {
      expect(isDayText('2026-08-14')).toBeTrue();
      expect(isDayText('202-08-14')).toBeFalse();
      expect(isDayText('')).toBeFalse();
    });
  });

  describe('endDateForStartDate', () => {
    it('gives a blank end date the start date', () => {
      expect(endDateForStartDate('2026-08-14', '')).toBe('2026-08-14');
      expect(endDateForStartDate('2026-08-14', '', '2026-08-10')).toBe('2026-08-14');
    });

    it('moves a set end date as many days as the start moved', () => {
      // A one-day event moved a week earlier stays one day.
      expect(endDateForStartDate('2026-12-11', '2026-12-18', '2026-12-18')).toBe('2026-12-11');
      // A three-day festival moved later keeps its three days, across a year end.
      expect(endDateForStartDate('2026-12-30', '2026-12-20', '2026-12-18')).toBe('2027-01-01');
      // By calendar days across the spring clock change.
      expect(endDateForStartDate('2027-03-14', '2027-03-08', '2027-03-06')).toBe('2027-03-16');
    });

    it('never leaves the end before the start', () => {
      expect(endDateForStartDate('2026-08-14', '2026-08-10')).toBe('2026-08-14');
      expect(endDateForStartDate('2026-08-20', '2026-08-10', '2026-08-18')).toBe('2026-08-20');
    });

    it('leaves the end date otherwise', () => {
      expect(endDateForStartDate('2026-08-14', '2026-08-16')).toBeNull();
      expect(endDateForStartDate('2026-08-14', '2026-08-16', '2026-08-14')).toBeNull();
      expect(endDateForStartDate('', '2026-08-16', '2026-08-14')).toBeNull();
      expect(endDateForStartDate('202-08-14', '2026-08-16', '2026-08-14')).toBeNull();
    });
  });

  describe('endAfterStartTimeMove', () => {
    it('moves the end by as much as the start moved', () => {
      expect(endAfterStartTimeMove(parts({ startTime: '14:00' }), '10:00')).toEqual({
        endDate: '2026-08-14',
        endTime: '15:00',
      });
      expect(endAfterStartTimeMove(parts({ startTime: '15:00', endTime: '11:30' }), '10:00')).toEqual({
        endDate: '2026-08-14',
        endTime: '16:30',
      });
    });

    it('takes the end into the next day, and back', () => {
      const late = endAfterStartTimeMove(parts({ startTime: '23:30', endTime: '16:30' }), '15:00');
      expect(late).toEqual({ endDate: '2026-08-15', endTime: '01:00' });
      expect(endAfterStartTimeMove(parts({ startTime: '15:00', ...late! }), '23:30')).toEqual({
        endDate: '2026-08-14',
        endTime: '16:30',
      });
    });

    it('keeps an overnight end the next morning', () => {
      expect(
        endAfterStartTimeMove(parts({ startTime: '22:00', endDate: '2026-08-15', endTime: '02:00' }), '21:00'),
      ).toEqual({ endDate: '2026-08-15', endTime: '03:00' });
    });

    it('fills a blank end date from the start date', () => {
      expect(endAfterStartTimeMove(parts({ startTime: '14:00', endDate: '' }), '10:00')).toEqual({
        endDate: '2026-08-14',
        endTime: '15:00',
      });
    });

    it('moves only the time with no start date', () => {
      expect(
        endAfterStartTimeMove(parts({ startDate: '', endDate: '', startTime: '14:00' }), '10:00'),
      ).toEqual({ endDate: '', endTime: '15:00' });
    });

    it('leaves the end with no end time, no readable start time, or no move', () => {
      expect(endAfterStartTimeMove(parts({ startTime: '14:00', endTime: '' }), '10:00')).toBeNull();
      expect(endAfterStartTimeMove(parts({ startTime: '14:00' }), '')).toBeNull();
      expect(endAfterStartTimeMove(parts({ startTime: '' }), '10:00')).toBeNull();
      expect(endAfterStartTimeMove(parts({}), '10:00')).toBeNull();
    });
  });

  describe('start and end columns', () => {
    it('finds the end column by swapping start for end', () => {
      expect(endColumnFor('starts_at_us')).toBe('ends_at_us');
      expect(endColumnFor('start_time_us')).toBe('end_time_us');
      expect(endColumnFor('shift_start_us')).toBe('shift_end_us');
      expect(endColumnFor('current_period_start_us')).toBe('current_period_end_us');
    });

    it('finds none for a name without a whole start word', () => {
      expect(endColumnFor('valid_from_us')).toBeNull();
      expect(endColumnFor('started_us')).toBeNull();
      expect(endColumnFor('restart_count')).toBeNull();
    });

    it('pairs the columns both present, each once', () => {
      expect(
        findStartEndColumns(['title', 'starts_at_us', 'ends_at_us', 'lunch_start_us', 'created_us']),
      ).toEqual([{ start: 'starts_at_us', end: 'ends_at_us' }]);
      expect(
        findStartEndColumns(['shift_start_us', 'shift_end_us', 'lunch_start_us', 'lunch_end_us']),
      ).toEqual([
        { start: 'shift_start_us', end: 'shift_end_us' },
        { start: 'lunch_start_us', end: 'lunch_end_us' },
      ]);
      expect(findStartEndColumns([])).toEqual([]);
    });
  });
});
