// What GET /api/site_info answers: the public look of a site, which every
// visitor's page load reads. The snake_case keys are the server's own.

/**
 * The words and image addresses a site's administrators set, one entry per
 * content slot the server registers. A slot nobody has set is an empty string.
 * A server newer than this library may send slots that aren't named here; they
 * are passed on as they came.
 */
export interface SiteContent {
  site_logo_alt: string;
  site_browser_title: string;
  site_favicon_url: string;
  site_hero_headline: string;
  site_hero_subline: string;
  site_hero_image_url: string;
  /** One line per row. */
  site_tagline_lines: string;
  site_tagline_image_url: string;
  /** One line per row. */
  site_address_lines: string;
  site_contact_email: string;
  site_about_heading: string;
  site_about_markdown: string;
  site_start_intro: string;
  site_membership_blurb: string;
  /** One `label|url` per row. */
  site_social_links: string;
  [slot: string]: string;
}

export interface SiteFontPreconnect {
  href: string;
  crossorigin: boolean;
}

/** One uploaded font file, served from the site's own address. */
export interface SiteFontFace {
  family: string;
  weight: number;
  style: string;
  format: string;
  url: string;
}

/**
 * Where a site's fonts are loaded from. Which font does which job is a
 * `--font-*` entry in {@link SiteInfo.theme}.
 */
export interface SiteFonts {
  preconnects: SiteFontPreconnect[];
  /** One address per font service, holding every family taken from it. */
  stylesheets: string[];
  faces: SiteFontFace[];
}

export interface SiteInfo {
  display_name: string;
  website_url: string;
  /** Empty when the site has no logo. */
  logo_url: string;
  content: Partial<SiteContent>;
  /**
   * CSS custom property to value: only what the site has set. One that isn't
   * here has the app's stylesheet default.
   */
  theme: Record<string, string>;
  fonts: SiteFonts;
  /** What the app's own server adds, by block name. The library never reads it. */
  app?: Record<string, unknown>;
  [field: string]: unknown;
}
