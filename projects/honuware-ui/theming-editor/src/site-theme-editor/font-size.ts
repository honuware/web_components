export type SizeUnit = 'rem' | 'px' | 'pt';

const PER_REM: Record<SizeUnit, number> = { rem: 1, px: 16, pt: 12 };

/** A size in another unit ("1.125rem" in px is "18"), or null if it isn't rem, px or pt. */
export function sizeIn(unit: SizeUnit, size: string): string | null {
  const match = /^(\d+(?:\.\d+)?|\.\d+)(rem|px|pt)$/.exec(size.trim());
  if (!match) return size.trim() === '0' ? '0' : null;
  const rem = Number(match[1]) / PER_REM[match[2] as SizeUnit];
  return String(Math.round(rem * PER_REM[unit] * 1000) / 1000);
}

/** What to store for what was typed: a bare number is in `unit`; a whole size stays as it is. */
export function typedSize(unit: SizeUnit, text: string): string {
  const typed = text.trim();
  return /^(\d+(\.\d+)?|\.\d+)$/.test(typed) ? `${typed}${unit}` : typed;
}
