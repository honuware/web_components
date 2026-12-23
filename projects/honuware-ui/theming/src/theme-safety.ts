import { SiteFontFace } from '@honuware/ui/access';

// What the server sends is checked again here before any of it reaches the
// page. A site's look is data an administrator (or a theme file someone gave
// them) wrote, so it may only ever set a custom property, name a font, or load
// a font or an image from an https address or this site's own font and image
// routes.

const OWN_FONT = /^\/api\/site_font_face\/[0-9]+$/;
const OWN_IMAGE = /^\/api\/site_asset\/[A-Za-z0-9][A-Za-z0-9._-]*(\?[A-Za-z0-9._=&-]*)?$/;

function isHttps(url: string): boolean {
  if (!url.startsWith('https://') || /[\s"'<>\\]/.test(url)) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/** An https address, or one of the site's own uploaded font files. */
export function isSafeFontUrl(url: unknown): url is string {
  return typeof url === 'string' && (OWN_FONT.test(url) || isHttps(url));
}

/** An https address, or one of the images the site holds (`/api/site_asset/…`). */
export function isSafeImageUrl(url: unknown): url is string {
  return typeof url === 'string' && (OWN_IMAGE.test(url) || isHttps(url));
}

/** `--like-this`: never the name of a real CSS property. */
export function isThemeProperty(name: string): boolean {
  return /^--[A-Za-z0-9_-]+$/.test(name);
}

/**
 * A color, length, weight or list of font names. With no brackets, slashes or
 * colons, a value can't hold a `url(…)`, which would be a request wherever the
 * property is used.
 */
export function isSafeThemeValue(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9#.,%'" _-]{1,512}$/.test(value);
}

/** A family name that's safe inside quotes in CSS. */
export function isSafeFontFamily(family: unknown): family is string {
  return typeof family === 'string' && /^[A-Za-z0-9 _-]{1,64}$/.test(family);
}

// The stored format is the file's extension; CSS has its own names for two of
// them, and a browser skips a file whose format it doesn't know.
const CSS_FORMAT = new Map([
  ['woff2', 'woff2'], ['woff', 'woff'], ['ttf', 'truetype'], ['otf', 'opentype'],
]);

/** The `@font-face` rule for an uploaded file, or '' if any part of it isn't right. */
export function fontFaceRule(face: SiteFontFace): string {
  const format = CSS_FORMAT.get(face.format);
  const weight = Number(face.weight);
  if (!format || !isSafeFontFamily(face.family) || !isSafeFontUrl(face.url)) return '';
  if (!Number.isFinite(weight) || weight < 1 || weight > 1000) return '';
  const style = face.style === 'italic' ? 'italic' : 'normal';
  // swap: text shows in the fallback until the font is here.
  return `@font-face{font-family:'${face.family}';`
    + `src:url('${face.url}') format('${format}');`
    + `font-weight:${weight};font-style:${style};font-display:swap;}`;
}
