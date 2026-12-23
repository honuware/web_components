import { CONTRAST_PAIRS, contrastRatio, formatRatio } from './contrast';

describe('contrast', () => {
  it('follows the WCAG 2 formula', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
    // Worked out for the Beyond the Freeze look.
    for (const [a, b, ratio] of [
      ['#5e2a8c', '#fbf7f2', '9.01'], ['#ffffff', '#e8613c', '3.38'], ['#5f5670', '#f3ecf8', '5.95'],
      ['#ffffff', '#2b1640', '16.26'], ['#f2a541', '#241b2f', '8.04'],
    ]) {
      expect(contrastRatio(a, b).toFixed(2)).withContext(`${a} ${b}`).toBe(ratio);
      expect(contrastRatio(b, a)).toBe(contrastRatio(a, b));
    }
  });

  it("rounds, but a pair that's just short never reads as enough", () => {
    expect(formatRatio(9.0054)).toBe('9.01');
    expect(formatRatio(4.499)).toBe('4.49');
    expect(formatRatio(4.5)).toBe('4.5');
    expect(formatRatio(21)).toBe('21');
  });

  it('pairs every status color both ways, and no color with itself', () => {
    for (const status of ['success', 'warn', 'danger', 'info']) {
      expect(CONTRAST_PAIRS[`site_theme_${status}`]).toBe(`site_theme_on_${status}`);
      expect(CONTRAST_PAIRS[`site_theme_on_${status}`]).toBe(`site_theme_${status}`);
    }
    for (const [key, other] of Object.entries(CONTRAST_PAIRS)) expect(other).not.toBe(key);
  });
});
