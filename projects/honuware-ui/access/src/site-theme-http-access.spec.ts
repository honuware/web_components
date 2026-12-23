import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { provideHonuwareAccess } from './access-tokens';
import { HONUWARE_API_BASE } from './api-base';
import { HonuwareAccessProxy } from './honuware-access-proxy';
import { SiteInfo } from './site-info.types';
import { HONUWARE_SITE_THEME_ACCESS } from './site-theme-access';
import { SiteThemeHttpAccess } from './site-theme-http-access';

describe('SiteThemeHttpAccess', () => {
  let access: SiteThemeHttpAccess;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    access = TestBed.inject(SiteThemeHttpAccess);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the public look, and asks past the browser copy only when told to', () => {
    access.getSiteInfo().subscribe();
    const plain = http.expectOne('/api/site_info');
    expect(plain.request.method).toBe('GET');
    expect(plain.request.withCredentials).toBeTrue();
    expect(plain.request.headers.has('Cache-Control')).toBeFalse();
    plain.flush({});

    access.getSiteInfo({ fresh: true }).subscribe();
    const fresh = http.expectOne('/api/site_info');
    expect(fresh.request.headers.get('Cache-Control')).toBe('no-cache');
    fresh.flush({});
  });

  it('passes unknown fields and the app blocks on as they came', () => {
    const answer = {
      display_name: 'Harbor', website_url: '', logo_url: '', content: { site_new_slot: 'x' },
      theme: {}, fonts: { preconnects: [], stylesheets: [], faces: [] },
      app: { counts: { events: 3 } }, something_new: [1, 2],
    };
    let seen: SiteInfo | undefined;
    access.getSiteInfo().subscribe((info) => (seen = info));
    http.expectOne('/api/site_info').flush(answer);
    expect(seen).toEqual(answer as unknown as SiteInfo);
  });

  it('reads and saves the theme', () => {
    access.getTheme().subscribe();
    const read = http.expectOne('/api/manage/site_theme');
    expect(read.request.method).toBe('GET');
    read.flush({ content: [], theme: [], font_families: [] });

    const request = { theme: { site_theme_primary: '#123456' } };
    let saved = 0;
    access.saveTheme(request).subscribe((r) => (saved = r.saved));
    const save = http.expectOne('/api/manage/site_theme');
    expect(save.request.method).toBe('PUT');
    expect(save.request.body).toEqual(request);
    expect(save.request.withCredentials).toBeTrue();
    save.flush({ saved: 1 });
    expect(saved).toBe(1);
  });

  it('reads and saves the fonts', () => {
    access.getFonts().subscribe();
    const read = http.expectOne('/api/manage/site_fonts');
    expect(read.request.method).toBe('GET');
    read.flush({ sources: [], families: [], max_face_bytes: 1 });

    const request = { sources: [], families: [] };
    access.saveFonts(request).subscribe();
    const save = http.expectOne('/api/manage/site_fonts');
    expect(save.request.method).toBe('PUT');
    expect(save.request.body).toEqual(request);
    save.flush({ sources: 0, families: 0 });
  });

  it('sends a font file as the body, with its family, weight and style in the address', () => {
    const data = new ArrayBuffer(4);
    access.uploadFontFace(7, 600, 'italic', data).subscribe();
    const upload = http.expectOne('/api/manage/site_font_face/7/600/italic');
    expect(upload.request.method).toBe('POST');
    expect(upload.request.body).toBe(data);
    expect(upload.request.headers.get('Content-Type')).toBe('application/octet-stream');
    upload.flush({ id: 1, format: 'woff2', weight: 600, style: 'italic' });
  });

  it('deletes a font file', () => {
    let done = false;
    access.deleteFontFace(12).subscribe({ complete: () => (done = true) });
    const request = http.expectOne('/api/manage/site_font_face/12');
    expect(request.request.method).toBe('DELETE');
    request.flush({ deleted: true });
    expect(done).toBeTrue();
  });

  it('downloads the theme file as a file, not as JSON', () => {
    let file: Blob | undefined;
    access.downloadBundle().subscribe((blob) => (file = blob));
    const request = http.expectOne('/api/manage/site_theme_bundle');
    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('blob');
    request.flush(new Blob(['PK']));
    expect(file?.size).toBe(2);
  });

  it('checks a theme file on a route of its own, and applies it on another', () => {
    const file = new Blob(['PK']);
    access.validateBundle(file).subscribe();
    const check = http.expectOne('/api/manage/site_theme_bundle/validate');
    expect(check.request.method).toBe('POST');
    expect(check.request.body).toBe(file);
    expect(check.request.headers.get('Content-Type')).toBe('application/zip');
    check.flush({});

    access.applyBundle(file, { strict: true, merge: true }).subscribe();
    const apply = http.expectOne('/api/manage/site_theme_bundle?strict=1&merge=1');
    expect(apply.request.method).toBe('POST');
    apply.flush({});
  });

  it("waits its turn behind the app's other calls", () => {
    TestBed.inject(HonuwareAccessProxy).me().subscribe();
    access.getTheme().subscribe();
    http.expectNone('/api/manage/site_theme');
    http.expectOne('/api/me').flush(null);
    http.expectOne('/api/manage/site_theme').flush({ content: [], theme: [], font_families: [] });
  });
});

describe('SiteThemeHttpAccess wiring', () => {
  it('follows the API base', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: HONUWARE_API_BASE, useValue: '/server/api' },
      ],
    });
    TestBed.inject(SiteThemeHttpAccess).getTheme().subscribe();
    TestBed.inject(HttpTestingController).expectOne('/server/api/manage/site_theme').flush({});
  });

  it("isn't part of provideHonuwareAccess: an app that doesn't ask for theming has none", () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideHonuwareAccess()],
    });
    expect(TestBed.inject(HONUWARE_SITE_THEME_ACCESS, null, { optional: true })).toBeNull();
  });
});
