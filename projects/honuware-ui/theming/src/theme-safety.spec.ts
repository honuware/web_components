import {
  fontFaceRule,
  isSafeFontFamily,
  isSafeFontUrl,
  isSafeImageUrl,
  isSafeThemeValue,
  isThemeProperty,
} from './theme-safety';

const HOSTILE_URLS = [
  '', 'http://fonts.example/a.woff2', '//fonts.example/a.woff2', 'javascript:alert(1)',
  'data:font/woff2;base64,AAAA', '/api/logout', 'HTTPS//x', 'https://', 'https:// x',
  "https://fonts.example/a')", 'https://fonts.example/"><script>', 'https:\\\\fonts.example',
  'https://fonts.example/a\nb', null, undefined, 7, {},
];

describe('theme-safety', () => {
  it("allows a font from https or the site's own font route, and nowhere else", () => {
    expect(isSafeFontUrl('https://fonts.example/css2?family=A:wght@400;700&display=swap')).toBeTrue();
    expect(isSafeFontUrl('/api/site_font_face/12')).toBeTrue();
    for (const url of [
      ...HOSTILE_URLS, '/api/site_font_face/', '/api/site_font_face/../logout',
      '/api/site_font_face/1/../../logout', '/api/site_font_face/%2e%2e', '/api/site_asset/a.png',
    ]) {
      expect(isSafeFontUrl(url)).withContext(String(url)).toBeFalse();
    }
  });

  it("allows an image from https or the site's own images, and nowhere else", () => {
    expect(isSafeImageUrl('https://cdn.example/logo.png')).toBeTrue();
    expect(isSafeImageUrl('/api/site_asset/logo.png')).toBeTrue();
    expect(isSafeImageUrl('/api/site_asset/logo.png?v=2')).toBeTrue();
    for (const url of [
      ...HOSTILE_URLS, '/api/site_asset/', '/api/site_asset/../logout', '/api/site_asset/a/../../logout',
      '/api/site_font_face/1',
    ]) {
      expect(isSafeImageUrl(url)).withContext(String(url)).toBeFalse();
    }
  });

  it('allows only custom property names', () => {
    expect(isThemeProperty('--theme-on-primary')).toBeTrue();
    for (const name of ['color', 'background-image', '-webkit-x', '--', '--a b', '--a;b', '']) {
      expect(isThemeProperty(name)).withContext(name).toBeFalse();
    }
  });

  it('allows every kind of value the server sends', () => {
    for (const value of [
      '#5e2a8c', '8px', '0.875rem', '0', '700', "'Example Sans', Georgia, serif", '"Inter", system-ui',
    ]) {
      expect(isSafeThemeValue(value)).withContext(value).toBeTrue();
    }
  });

  it('refuses a value that could be a request or end a declaration', () => {
    for (const value of [
      'url(https://evil.example/x)', 'image-set("a" 1x)', 'red;background:blue', 'red}', '\\75rl',
      'http://evil.example', '<b>', 'a\nb', '', null, 5, 'a'.repeat(513),
    ]) {
      expect(isSafeThemeValue(value)).withContext(String(value)).toBeFalse();
    }
  });

  it('allows a family name of letters, digits, spaces, - and _', () => {
    expect(isSafeFontFamily('Studio_Sans-2 Pro')).toBeTrue();
    for (const name of ["Evil'", 'a;b', 'a}', '', 'a'.repeat(65), null]) {
      expect(isSafeFontFamily(name)).withContext(String(name)).toBeFalse();
    }
  });

  describe('fontFaceRule', () => {
    const face = {
      family: 'Example Sans', weight: 600, style: 'italic', format: 'woff2',
      url: '/api/site_font_face/9',
    };

    it('writes the rule', () => {
      expect(fontFaceRule(face)).toBe(
        "@font-face{font-family:'Example Sans';src:url('/api/site_font_face/9') format('woff2');"
        + 'font-weight:600;font-style:italic;font-display:swap;}');
    });

    it('names each format as CSS does, or the browser would skip the file', () => {
      expect(fontFaceRule({ ...face, format: 'ttf' })).toContain("format('truetype')");
      expect(fontFaceRule({ ...face, format: 'otf' })).toContain("format('opentype')");
      expect(fontFaceRule({ ...face, format: 'woff' })).toContain("format('woff')");
    });

    it('is upright unless the style is exactly italic', () => {
      expect(fontFaceRule({ ...face, style: 'normal;}body{' })).toContain('font-style:normal;');
    });

    it('is empty when any part is wrong', () => {
      for (const wrong of [
        { family: "x';}body{display:none}" }, { url: 'http://evil.example/a' },
        { url: "/api/site_font_face/1')" }, { weight: 0 }, { weight: 1001 }, { weight: NaN },
        { format: 'svg' }, { format: 'constructor' },
      ]) {
        expect(fontFaceRule({ ...face, ...wrong })).withContext(JSON.stringify(wrong)).toBe('');
      }
    });
  });
});
