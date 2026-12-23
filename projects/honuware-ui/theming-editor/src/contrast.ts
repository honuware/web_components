/** What WCAG AA asks of normal text. */
export const READABLE_CONTRAST = 4.5;

/**
 * The role each color is read against, by key: the one it's most often drawn
 * on, or that's drawn on it. A color that isn't here (a border, a step of a
 * ramp) is decoration and has no minimum.
 */
export const CONTRAST_PAIRS: Readonly<Record<string, string>> = {
  site_theme_primary: 'site_theme_background',
  site_theme_on_primary: 'site_theme_primary',
  site_theme_primary_hover: 'site_theme_on_primary',
  site_theme_accent: 'site_theme_background',
  site_theme_on_accent: 'site_theme_accent',
  site_theme_ink: 'site_theme_background',
  site_theme_text: 'site_theme_background',
  site_theme_text_muted: 'site_theme_surface_tint',
  site_theme_surface: 'site_theme_text',
  site_theme_surface_tint: 'site_theme_primary',
  site_theme_background: 'site_theme_text_muted',
  site_theme_inverse_surface: 'site_theme_on_inverse_surface',
  site_theme_on_inverse_surface: 'site_theme_inverse_surface',
  site_theme_success: 'site_theme_on_success',
  site_theme_on_success: 'site_theme_success',
  site_theme_warn: 'site_theme_on_warn',
  site_theme_on_warn: 'site_theme_warn',
  site_theme_danger: 'site_theme_on_danger',
  site_theme_on_danger: 'site_theme_danger',
  site_theme_info: 'site_theme_on_info',
  site_theme_on_info: 'site_theme_info',
};

/** The WCAG 2 contrast ratio of two `#rrggbb` colors, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** Two decimals, except that 4.499 never reads as the 4.5 it isn't. */
export function formatRatio(ratio: number): string {
  const rounded = Math.round(ratio * 100) / 100;
  return String(ratio < READABLE_CONTRAST && rounded >= READABLE_CONTRAST ? 4.49 : rounded);
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
