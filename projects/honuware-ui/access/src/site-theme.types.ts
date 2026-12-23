// The administrator's side of a site's look: GET / PUT /api/manage/site_theme,
// and the theme file (a whole look as one .zip) at /api/manage/site_theme_bundle.

/** Which control edits a field. */
export type SiteThemeFieldType =
  | 'line'      // single-line text
  | 'lines'     // one value per line
  | 'markdown'  // long text
  | 'url'
  | 'color'     // #RRGGBB
  | 'length'    // 8px, 0.5rem or 0
  | 'font'      // the name of one of the site's font families
  | 'weight';   // 1 to 1000

/** Which part of the editor a design value belongs to. */
export type SiteThemeGroup =
  | 'brand'
  | 'surface'
  | 'status'
  | 'shell'
  | 'palette'
  | 'radius'
  | 'type_scale'
  | 'font_role';

export interface SiteThemeField {
  key: string;
  type: SiteThemeFieldType;
  /** What was typed, even when the site can't use it, so it can be seen and fixed. */
  value: string;
  is_set: boolean;
  /** Design values only: the CSS custom property this one sets. */
  css_variable?: string;
  /** Design values only. */
  group?: SiteThemeGroup;
  /** Design values only: what it's for, in the server's words. */
  description?: string;
}

export interface SiteThemeFontFamily {
  family: string;
  fallback: string;
  source_kind: string;
}

export interface SiteThemeAdmin {
  content: SiteThemeField[];
  theme: SiteThemeField[];
  /** The families a font role can be given. They're edited with the fonts. */
  font_families: SiteThemeFontFamily[];
}

/** Only the keys present are written. An empty value goes back to the default. */
export interface SiteThemeSaveRequest {
  content?: Record<string, string>;
  theme?: Record<string, string>;
}

export interface SiteThemeSaveResponse {
  saved: number;
}

/** One thing a theme file asked for that this site can't do, and why. */
export interface ThemeBundleProblem {
  /** `assets`, `fonts`, `content`, `tokens`, or `section:<name>`. */
  area: string;
  /** The setting, font or image it's about; empty when it's the whole area. */
  item: string;
  reason: string;
}

/** What a theme file changed, or, from the check, would change. */
export interface ThemeBundleImportReport {
  ok: boolean;
  /** 0 when the file is in the current format, else the version it was in. */
  migrated_from: number;
  migrations_applied: string[];
  /** Settings this site doesn't have. */
  unknown_keys: string[];
  /** Parts of the file for another kind of site. */
  skipped_sections: string[];
  problems: ThemeBundleProblem[];
  changes: {
    content: number;
    tokens: number;
    font_families: number;
    assets: number;
  };
  /** Set when `ok` is false. */
  error?: string;
}

export interface ThemeBundleImportOptions {
  /** Refuse the whole file if any part doesn't fit. Default: apply what fits, report the rest. */
  strict?: boolean;
  /** Keep what the file doesn't mention. Default: it goes back to its default. */
  merge?: boolean;
}
