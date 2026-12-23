import { Inject, Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { HONUWARE_API_BASE } from './api-base';
import { HonuwareAccessProxy } from './honuware-access-proxy';
import { SiteInfo } from './site-info.types';
import {
  SiteFontFaceUploadResponse,
  SiteFontsAdmin,
  SiteFontsSaveRequest,
  SiteFontsSaveResponse,
} from './site-fonts.types';
import { SiteThemeAccess } from './site-theme-access';
import {
  SiteThemeAdmin,
  SiteThemeSaveRequest,
  SiteThemeSaveResponse,
  ThemeBundleImportOptions,
  ThemeBundleImportReport,
} from './site-theme.types';

// The HttpClient implementation, over honuware_platform's site_info,
// manage_site_theme, manage_site_theme_bundle and manage_site_fonts endpoints.
// Its calls wait their turn in HonuwareAccessProxy's queue, with the sign-in
// and data calls: the server takes one request per session at a time.
@Injectable({ providedIn: 'root' })
export class SiteThemeHttpAccess implements SiteThemeAccess {
  constructor(
    private http: HttpClient,
    @Inject(HONUWARE_API_BASE) private base: string,
    private queue: HonuwareAccessProxy,
  ) {}

  getSiteInfo(options?: { fresh?: boolean }): Observable<SiteInfo> {
    const headers = options?.fresh ? new HttpHeaders({ 'Cache-Control': 'no-cache' }) : undefined;
    return this.queue.enqueue(() =>
      this.http.get<SiteInfo>(`${this.base}/site_info`, { withCredentials: true, headers }));
  }

  getTheme(): Observable<SiteThemeAdmin> {
    return this.queue.enqueue(() =>
      this.http.get<SiteThemeAdmin>(`${this.base}/manage/site_theme`, { withCredentials: true }));
  }

  saveTheme(request: SiteThemeSaveRequest): Observable<SiteThemeSaveResponse> {
    return this.queue.enqueue(() =>
      this.http.put<SiteThemeSaveResponse>(
        `${this.base}/manage/site_theme`, request, { withCredentials: true }));
  }

  getFonts(): Observable<SiteFontsAdmin> {
    return this.queue.enqueue(() =>
      this.http.get<SiteFontsAdmin>(`${this.base}/manage/site_fonts`, { withCredentials: true }));
  }

  saveFonts(request: SiteFontsSaveRequest): Observable<SiteFontsSaveResponse> {
    return this.queue.enqueue(() =>
      this.http.put<SiteFontsSaveResponse>(
        `${this.base}/manage/site_fonts`, request, { withCredentials: true }));
  }

  // The body is the font file itself, so what it's for goes in the address.
  uploadFontFace(
    fontId: number, weight: number, style: string, data: ArrayBuffer,
  ): Observable<SiteFontFaceUploadResponse> {
    const url = `${this.base}/manage/site_font_face/${fontId}/${weight}/${encodeURIComponent(style)}`;
    return this.queue.enqueue(() =>
      this.http.post<SiteFontFaceUploadResponse>(url, data, {
        withCredentials: true,
        headers: new HttpHeaders({ 'Content-Type': 'application/octet-stream' }),
      }));
  }

  deleteFontFace(faceId: number): Observable<void> {
    return this.queue.enqueue(() =>
      this.http.delete(`${this.base}/manage/site_font_face/${faceId}`, { withCredentials: true })
        .pipe(map(() => void 0)));
  }

  downloadBundle(): Observable<Blob> {
    return this.queue.enqueue(() =>
      this.http.get(`${this.base}/manage/site_theme_bundle`, {
        withCredentials: true,
        responseType: 'blob',
      }));
  }

  validateBundle(file: Blob, options?: ThemeBundleImportOptions): Observable<ThemeBundleImportReport> {
    return this.sendBundle('/validate', file, options);
  }

  applyBundle(file: Blob, options?: ThemeBundleImportOptions): Observable<ThemeBundleImportReport> {
    return this.sendBundle('', file, options);
  }

  private sendBundle(
    route: '' | '/validate', file: Blob, options: ThemeBundleImportOptions = {},
  ): Observable<ThemeBundleImportReport> {
    let params = new HttpParams();
    if (options.strict) params = params.set('strict', '1');
    if (options.merge) params = params.set('merge', '1');
    return this.queue.enqueue(() =>
      this.http.post<ThemeBundleImportReport>(`${this.base}/manage/site_theme_bundle${route}`, file, {
        withCredentials: true,
        params,
        headers: new HttpHeaders({ 'Content-Type': 'application/zip' }),
      }));
  }
}
