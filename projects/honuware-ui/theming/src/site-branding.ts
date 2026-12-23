import { SiteContent, SiteFonts, SiteInfo } from '@honuware/ui/access';

import { isSafeImageUrl } from './theme-safety';

/**
 * A site's name, words and images, for the app's own header, footer and pages.
 * Everything is empty until the site has a value for it: the app has its own
 * words and images for those.
 */
export interface SiteBranding {
  displayName: string;
  websiteUrl: string;
  /** Empty when there's none, or it isn't an address an image may load from. */
  logoUrl: string;
  /** The content slots by key; the image ones are checked as `logoUrl` is. */
  content: Partial<SiteContent>;
  /** What the app's own server adds, as it came. */
  app: Record<string, unknown>;
  /** The whole answer, unknown fields included, or null before there's been one. */
  info: SiteInfo | null;
}

export const NO_BRANDING: SiteBranding = Object.freeze({
  displayName: '', websiteUrl: '', logoUrl: '', content: {}, app: {}, info: null,
});

const IMAGE_SLOTS = ['site_favicon_url', 'site_hero_image_url', 'site_tagline_image_url'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function strings(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}

function records<T>(value: unknown): T[] {
  return Array.isArray(value) ? value.filter(isRecord) as T[] : [];
}

/**
 * The server's answer, or a remembered one, with every part the library reads
 * in the shape it expects, so a damaged answer can't stop the page. Null when
 * it isn't an answer at all. Fields the library doesn't know stay as they are.
 */
export function readSiteInfo(raw: unknown): SiteInfo | null {
  if (!isRecord(raw)) return null;
  const fonts = isRecord(raw['fonts']) ? raw['fonts'] : {};
  return {
    ...raw,
    display_name: text(raw['display_name']),
    website_url: text(raw['website_url']),
    logo_url: text(raw['logo_url']),
    content: strings(raw['content']),
    theme: strings(raw['theme']),
    fonts: {
      ...fonts,
      preconnects: records(fonts['preconnects']),
      stylesheets: Array.isArray(fonts['stylesheets'])
        ? fonts['stylesheets'].filter((url) => typeof url === 'string') : [],
      faces: records(fonts['faces']),
    } as SiteFonts,
  };
}

/** Content with any image address that can't be used left empty. */
export function safeContent(content: Partial<SiteContent>): Partial<SiteContent> {
  const safe = { ...content };
  for (const slot of IMAGE_SLOTS) {
    if (safe[slot] && !isSafeImageUrl(safe[slot])) safe[slot] = '';
  }
  return safe;
}

export function brandingFrom(info: SiteInfo): SiteBranding {
  return {
    displayName: info.display_name,
    websiteUrl: info.website_url,
    logoUrl: isSafeImageUrl(info.logo_url) ? info.logo_url : '',
    content: safeContent(info.content),
    app: isRecord(info.app) ? info.app : {},
    info,
  };
}
