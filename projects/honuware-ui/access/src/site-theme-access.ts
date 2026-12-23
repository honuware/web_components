import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';

import { SiteInfo } from './site-info.types';
import {
  SiteFontFaceUploadResponse,
  SiteFontsAdmin,
  SiteFontsSaveRequest,
  SiteFontsSaveResponse,
} from './site-fonts.types';
import {
  SiteThemeAdmin,
  SiteThemeSaveRequest,
  SiteThemeSaveResponse,
  ThemeBundleImportOptions,
  ThemeBundleImportReport,
} from './site-theme.types';

/**
 * A site's look, on the server. Everyone may read the public part
 * ({@link getSiteInfo}); the rest answers 401 to someone signed out and 403 to
 * someone who isn't an administrator.
 */
export interface SiteThemeAccess {
  /**
   * The public look. The browser may answer from a copy up to a minute old;
   * `fresh` asks the server.
   */
  getSiteInfo(options?: { fresh?: boolean }): Observable<SiteInfo>;

  getTheme(): Observable<SiteThemeAdmin>;
  saveTheme(request: SiteThemeSaveRequest): Observable<SiteThemeSaveResponse>;

  getFonts(): Observable<SiteFontsAdmin>;
  saveFonts(request: SiteFontsSaveRequest): Observable<SiteFontsSaveResponse>;
  uploadFontFace(
    fontId: number, weight: number, style: string, data: ArrayBuffer,
  ): Observable<SiteFontFaceUploadResponse>;
  deleteFontFace(faceId: number): Observable<void>;

  /** The whole look as a .zip. */
  downloadBundle(): Observable<Blob>;
  /** What {@link applyBundle} would do with this file. Changes nothing. */
  validateBundle(file: Blob, options?: ThemeBundleImportOptions): Observable<ThemeBundleImportReport>;
  applyBundle(file: Blob, options?: ThemeBundleImportOptions): Observable<ThemeBundleImportReport>;
}

/**
 * Supplied by `provideHonuwareTheming()` (`@honuware/ui/theming`). It has no
 * default: an app that doesn't ask for theming has none.
 */
export const HONUWARE_SITE_THEME_ACCESS =
  new InjectionToken<SiteThemeAccess>('HONUWARE_SITE_THEME_ACCESS');
