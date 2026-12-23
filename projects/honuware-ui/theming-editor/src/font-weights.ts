export interface FontWeight {
  value: number;
  label: string;
}

/** The nine CSS weights, by the names type designers give them. */
export const FONT_WEIGHTS: readonly FontWeight[] = [
  { value: 100, label: '100 — Thin' },
  { value: 200, label: '200 — Extra Light' },
  { value: 300, label: '300 — Light' },
  { value: 400, label: '400 — Regular' },
  { value: 500, label: '500 — Medium' },
  { value: 600, label: '600 — Semi Bold' },
  { value: 700, label: '700 — Bold' },
  { value: 800, label: '800 — Extra Bold' },
  { value: 900, label: '900 — Black' },
];

/** The CSS list for a family: its name, quoted, then what shows without it. */
export function fontStack(family: string, fallback: string): string {
  const name = family.trim().replace(/["\\]/g, '');
  const rest = fallback.trim() || 'sans-serif';
  return name ? `"${name}", ${rest}` : rest;
}
