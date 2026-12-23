import { FONT_WEIGHTS, fontStack } from './font-weights';

describe('font-weights', () => {
  it('names the nine CSS weights', () => {
    expect(FONT_WEIGHTS.map((w) => w.value)).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900]);
  });

  it('writes a family as CSS does, with something to show without it', () => {
    expect(fontStack(' Example Sans ', 'Georgia, serif')).toBe('"Example Sans", Georgia, serif');
    expect(fontStack('Inter', '')).toBe('"Inter", sans-serif');
    expect(fontStack('', 'serif')).toBe('serif');
    expect(fontStack('a", url(x)', 'serif')).toBe('"a, url(x)", serif');
  });
});
