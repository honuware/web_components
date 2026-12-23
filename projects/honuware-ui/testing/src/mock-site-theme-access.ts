import { Observable, defer, from, of, throwError } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import {
  SiteFontFaceUploadResponse,
  SiteFontFamilyAdmin,
  SiteFontsAdmin,
  SiteFontsSaveRequest,
  SiteFontsSaveResponse,
  SiteInfo,
  SiteThemeAccess,
  SiteThemeAdmin,
  SiteThemeField,
  SiteThemeGroup,
  SiteThemeFieldType,
  SiteThemeSaveRequest,
  SiteThemeSaveResponse,
  ThemeBundleImportOptions,
  ThemeBundleImportReport,
} from '@honuware/ui/access';

export type MockSiteThemeUser = 'admin' | 'member' | 'signed-out';

export interface MockSiteThemeAccessOptions {
  /** Who is asking. A function is asked each time, to follow an app's own sign-in. Default `admin`. */
  user?: MockSiteThemeUser | (() => MockSiteThemeUser);
  displayName?: string;
  /** Stored values by key, over the seed's. A key the mock doesn't have is ignored. */
  values?: Record<string, string>;
  /** The app's own part of `site_info`. */
  app?: Record<string, unknown>;
}

type Token = [
  key: string, variable: string, type: SiteThemeFieldType, group: SiteThemeGroup, about: string,
];

const CONTENT: [key: string, type: SiteThemeFieldType][] = [
  ['site_logo_alt', 'line'],
  ['site_browser_title', 'line'],
  ['site_favicon_url', 'url'],
  ['site_hero_headline', 'line'],
  ['site_hero_subline', 'line'],
  ['site_hero_image_url', 'url'],
  ['site_tagline_lines', 'lines'],
  ['site_tagline_image_url', 'url'],
  ['site_address_lines', 'lines'],
  ['site_contact_email', 'line'],
  ['site_about_heading', 'line'],
  ['site_about_markdown', 'markdown'],
  ['site_start_intro', 'line'],
  ['site_membership_blurb', 'line'],
  ['site_social_links', 'lines'],
];

// Some of the server's list: at least one of each group and type.
const TOKENS: Token[] = [
  ['palette_primary_400', '--palette-primary-400', 'color', 'palette', 'The base shade.'],
  ['palette_primary_500', '--palette-primary-500', 'color', 'palette', 'Dark.'],
  ['primary', '--theme-primary', 'color', 'brand', 'Buttons and links.'],
  ['on_primary', '--theme-on-primary', 'color', 'brand', 'Text on the brand color.'],
  ['primary_hover', '--theme-primary-hover', 'color', 'brand', 'A button under the pointer.'],
  ['accent', '--theme-accent', 'color', 'brand', 'Highlights.'],
  ['on_accent', '--theme-on-accent', 'color', 'brand', 'Text on the accent.'],
  ['ink', '--theme-ink', 'color', 'surface', 'Headings.'],
  ['text', '--theme-text', 'color', 'surface', 'Body text.'],
  ['text_muted', '--theme-text-muted', 'color', 'surface', 'Secondary text.'],
  ['surface', '--theme-surface', 'color', 'surface', 'Cards and panels.'],
  ['surface_tint', '--theme-surface-tint', 'color', 'surface', 'A quiet fill.'],
  ['background', '--theme-background', 'color', 'surface', 'The page.'],
  ['border', '--theme-border', 'color', 'surface', 'Lines around things.'],
  ['inverse_surface', '--theme-inverse-surface', 'color', 'shell', 'The header and footer band.'],
  ['on_inverse_surface', '--theme-on-inverse-surface', 'color', 'shell', 'Text on that band.'],
  ['success', '--theme-success', 'color', 'status', 'It worked.'],
  ['on_success', '--theme-on-success', 'color', 'status', 'Text on the success color.'],
  ['danger', '--theme-danger', 'color', 'status', 'It went wrong.'],
  ['on_danger', '--theme-on-danger', 'color', 'status', 'Text on the danger color.'],
  ['radius_control', '--radius-control', 'length', 'radius', 'Corners of buttons and inputs.'],
  ['radius_card', '--radius-card', 'length', 'radius', 'Corners of cards.'],
  ['font_body', '--font-body', 'font', 'font_role', 'Reading text.'],
  ['font_heading', '--font-heading', 'font', 'font_role', 'Headings.'],
  ['text_base', '--text-base', 'length', 'type_scale', 'Body text size.'],
  ['text_xl', '--text-xl', 'length', 'type_scale', 'Section heading size.'],
  ['weight_heading', '--weight-heading', 'weight', 'type_scale', 'Heading weight.'],
];
const TOKEN_KEY = (token: Token) => `site_theme_${token[0]}`;

const SEED: Record<string, string> = {
  site_browser_title: 'Example Site',
  site_hero_headline: 'Welcome',
  site_theme_primary: '#2f5d8a',
  site_theme_on_primary: '#ffffff',
  site_theme_background: '#fafafa',
  site_theme_text: '#222222',
  site_theme_font_heading: 'Georgia',
  site_theme_radius_card: '12px',
};

const VALID: Record<SiteThemeFieldType, RegExp> = {
  line: /^[^\n]*$/, lines: /^/, markdown: /^/, url: /^(https?:\/\/|\/)\S+$|^$/,
  color: /^#[0-9a-fA-F]{6}$/, length: /^(0|[0-9]*\.?[0-9]+(px|rem|em|%|pt))$/,
  font: /^[A-Za-z0-9 _,"-]+$/, weight: /^([1-9][0-9]{0,2}|1000)$/,
};

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function refuse(status: number, detail: string): Observable<never> {
  return throwError(() => ({ status, error: { status, detail } }));
}

/**
 * In-memory {@link SiteThemeAccess}, starting with a small theme, for tests and
 * for running an app with no server. It keeps what's saved, and refuses what
 * the server does: a value of the wrong kind (400), someone signed out (401)
 * and someone who isn't an administrator (403). `getSiteInfo` is for everyone.
 *
 * Its theme file is JSON rather than a .zip: it reads back only its own.
 */
export class MockSiteThemeAccess implements SiteThemeAccess {
  static readonly MAX_FACE_BYTES = 5 * 1024 * 1024;

  /** Who is asking. Tests may change it. */
  user: MockSiteThemeUser | (() => MockSiteThemeUser);
  displayName: string;
  /** The stored values, by key. Tests may set them directly. */
  readonly values: Record<string, string>;
  fonts: Omit<SiteFontsAdmin, 'max_face_bytes'> = {
    sources: [{
      id: '1', source_key: 'bunny', display_name: 'Bunny Fonts',
      base_url: 'https://fonts.bunny.net/css', query_suffix: 'display=swap',
      preconnect_lines: 'https://fonts.bunny.net|true',
    }],
    families: [
      { id: '1', family: 'Georgia', fallback: 'serif', source_kind: 'system', faces: [] },
      { id: '2', family: 'Verdana', fallback: 'sans-serif', source_kind: 'system', faces: [] },
    ],
  };
  private readonly app: Record<string, unknown>;
  private nextId = 100;

  constructor(options: MockSiteThemeAccessOptions = {}) {
    this.user = options.user ?? 'admin';
    this.displayName = options.displayName ?? 'Example Site';
    this.values = { ...SEED, ...options.values };
    this.app = options.app ?? {};
  }

  getSiteInfo(): Observable<SiteInfo> {
    return defer(() => {
      const theme: Record<string, string> = {};
      for (const token of TOKENS) {
        const value = this.values[TOKEN_KEY(token)];
        if (!value) continue;
        if (token[2] !== 'font') {
          theme[token[1]] = value;
          continue;
        }
        const family = this.fonts.families.find((f) => f.family === value);
        if (family) theme[token[1]] = `'${family.family}', ${family.fallback}`;
      }
      return of(clone<SiteInfo>({
        display_name: this.displayName,
        website_url: '',
        logo_url: '',
        content: Object.fromEntries(CONTENT.map(([key]) => [key, this.values[key] ?? ''])),
        theme,
        fonts: {
          preconnects: [],
          stylesheets: [],
          faces: this.fonts.families.flatMap((family) => (family.faces ?? []).map((face) => ({
            family: family.family, weight: Number(face.weight), style: face.style,
            format: face.format, url: `/api/site_font_face/${face.id}`,
          }))),
        },
        app: this.app,
      }));
    });
  }

  getTheme(): Observable<SiteThemeAdmin> {
    return this.asAdmin(() => of({
      content: this.contentFields(),
      theme: this.themeFields(),
      font_families: this.fonts.families.map(({ family, fallback, source_kind }) =>
        ({ family, fallback, source_kind })),
    }));
  }

  saveTheme(request: SiteThemeSaveRequest): Observable<SiteThemeSaveResponse> {
    return this.asAdmin(() => {
      const writes: [string, string][] = [];
      const parts: [SiteThemeField[], Record<string, string>][] = [
        [this.contentFields(), request.content ?? {}], [this.themeFields(), request.theme ?? {}],
      ];
      for (const [fields, values] of parts) {
        for (const field of fields) {
          const value = values[field.key];
          if (value === undefined) continue;
          if (value && !VALID[field.type].test(value)) {
            return refuse(400, `${field.key}: not a valid ${field.type} value.`);
          }
          writes.push([field.key, value]);
        }
      }
      if (!writes.length) return refuse(400, 'No recognised branding fields in the request.');
      for (const [key, value] of writes) this.values[key] = value;
      return of({ saved: writes.length });
    });
  }

  getFonts(): Observable<SiteFontsAdmin> {
    return this.asAdmin(() =>
      of(clone({ ...this.fonts, max_face_bytes: MockSiteThemeAccess.MAX_FACE_BYTES })));
  }

  saveFonts(request: SiteFontsSaveRequest): Observable<SiteFontsSaveResponse> {
    return this.asAdmin(() => {
      for (const source of request.sources) {
        if (!source.base_url.startsWith('https://')) {
          return refuse(400, `${source.source_key}: the address must be an https:// URL.`);
        }
      }
      for (const family of request.families) {
        if (!/^[A-Za-z0-9 _-]+$/.test(family.family)) {
          return refuse(400, `'${family.family}' is not a usable font family name.`);
        }
      }
      // Matched by name, as the server does: a family keeps its row, and its files.
      const families = request.families.map((family): SiteFontFamilyAdmin => {
        const existing = this.fonts.families.find((f) => f.family === family.family);
        return { ...family, id: existing?.id ?? this.newId(), faces: existing?.faces ?? [] };
      });
      const sources = request.sources.map((source) => ({ ...source, id: source.id ?? this.newId() }));
      this.fonts = clone({ sources, families });
      return of({ sources: sources.length, families: families.length });
    });
  }

  uploadFontFace(
    fontId: number, weight: number, style: string, data: ArrayBuffer,
  ): Observable<SiteFontFaceUploadResponse> {
    return this.asAdmin(() => {
      if (data.byteLength > MockSiteThemeAccess.MAX_FACE_BYTES) {
        return refuse(400, 'That font file is too large.');
      }
      const start = String.fromCharCode(...new Uint8Array(data.slice(0, 4)));
      const format = new Map([
        ['wOF2', 'woff2'], ['wOFF', 'woff'], ['\0\x01\0\0', 'ttf'], ['OTTO', 'otf'],
      ]).get(start);
      if (!format) return refuse(400, 'That file is not a WOFF2, WOFF, TTF or OTF font.');
      const family = this.fonts.families.find((f) => f.id === String(fontId));
      if (!family) return refuse(404, 'Font family not found');
      const id = this.newId();
      family.faces = [...(family.faces ?? []), { id, weight: String(weight), style, format }];
      return of({ id: Number(id), format, weight, style });
    });
  }

  deleteFontFace(faceId: number): Observable<void> {
    return this.asAdmin(() => {
      const family = this.fonts.families.find((f) => f.faces?.some((face) => face.id === String(faceId)));
      if (!family) return refuse(404, 'Font face not found');
      family.faces = family.faces?.filter((face) => face.id !== String(faceId));
      return of(void 0);
    });
  }

  downloadBundle(): Observable<Blob> {
    return this.asAdmin(() => {
      const known = [...this.contentFields(), ...this.themeFields()];
      const values = Object.fromEntries(known.filter((f) => f.value).map((f) => [f.key, f.value]));
      return of(new Blob([JSON.stringify({ format: 'honuware.site-theme', values })]));
    });
  }

  validateBundle(file: Blob, options?: ThemeBundleImportOptions): Observable<ThemeBundleImportReport> {
    return this.readBundle(file, options, false);
  }

  applyBundle(file: Blob, options?: ThemeBundleImportOptions): Observable<ThemeBundleImportReport> {
    return this.readBundle(file, options, true);
  }

  private readBundle(
    file: Blob, options: ThemeBundleImportOptions = {}, write: boolean,
  ): Observable<ThemeBundleImportReport> {
    return this.asAdmin(() => from(file.text()).pipe(switchMap((text) => {
      let values: Record<string, string>;
      try {
        const bundle = JSON.parse(text);
        if (bundle.format !== 'honuware.site-theme') throw new Error('another kind of file');
        values = bundle.values;
      } catch {
        return refuse(400, 'That file is not a theme file.');
      }
      const known = [...this.contentFields(), ...this.themeFields()];
      const unknown = Object.keys(values).filter((key) => !known.some((field) => field.key === key));
      if (options.strict && unknown.length) {
        return refuse(400, `That theme file has settings this site does not have: ${unknown.join(', ')}`);
      }
      const changes = { content: 0, tokens: 0, font_families: 0, assets: 0 };
      for (const field of known) {
        const value = values[field.key];
        if (value === undefined && options.merge) continue;
        if (value !== undefined) changes[field.css_variable ? 'tokens' : 'content']++;
        if (write) this.values[field.key] = value ?? '';
      }
      return of<ThemeBundleImportReport>({
        ok: true, migrated_from: 0, migrations_applied: [], unknown_keys: unknown,
        skipped_sections: [], problems: [], changes,
      });
    })));
  }

  private contentFields(): SiteThemeField[] {
    return CONTENT.map(([key, type]) => this.field(key, type));
  }

  private themeFields(): SiteThemeField[] {
    return TOKENS.map((token) => ({
      ...this.field(TOKEN_KEY(token), token[2]),
      css_variable: token[1], group: token[3], description: token[4],
    }));
  }

  private field(key: string, type: SiteThemeFieldType): SiteThemeField {
    const value = this.values[key] ?? '';
    return { key, type, value, is_set: !!value };
  }

  private newId(): string {
    return String(this.nextId++);
  }

  private asAdmin<T>(answer: () => Observable<T>): Observable<T> {
    return defer(() => {
      const user = typeof this.user === 'function' ? this.user() : this.user;
      if (user === 'signed-out') return refuse(401, 'Login required');
      if (user === 'member') return refuse(403, 'Admin required');
      return answer();
    });
  }
}
