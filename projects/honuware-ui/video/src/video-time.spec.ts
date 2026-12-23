import { formatVideoTime } from './video-time';

describe('formatVideoTime', () => {
  it('shows minutes and seconds, and hours only when there are any', () => {
    expect(formatVideoTime(0)).toBe('0:00');
    expect(formatVideoTime(9.9)).toBe('0:09');
    expect(formatVideoTime(65)).toBe('1:05');
    expect(formatVideoTime(600)).toBe('10:00');
    expect(formatVideoTime(3723)).toBe('1:02:03');
  });

  it('shows no time for a length that is not known', () => {
    expect(formatVideoTime(NaN)).toBe('0:00');
    expect(formatVideoTime(Infinity)).toBe('0:00');
    expect(formatVideoTime(-1)).toBe('0:00');
  });
});
