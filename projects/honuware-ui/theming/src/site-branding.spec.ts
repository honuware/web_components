import { brandingFrom, readSiteInfo, safeContent } from './site-branding';

describe('readSiteInfo', () => {
  it("is null for anything that isn't an answer", () => {
    for (const raw of [null, undefined, 'text', 3, []]) expect(readSiteInfo(raw)).toBeNull();
  });

  it('puts every part it reads in shape, whatever came', () => {
    const info = readSiteInfo({
      display_name: 5, theme: 'x', content: { site_logo_alt: 'Logo', site_about_heading: null },
      fonts: { preconnects: [null, { href: 'a' }], stylesheets: ['b', 4], faces: 'none' },
    })!;
    expect(info.display_name).toBe('');
    expect(info.logo_url).toBe('');
    expect(info.theme).toEqual({});
    expect(info.content).toEqual({ site_logo_alt: 'Logo' });
    expect(info.fonts.preconnects.length).toBe(1);
    expect(info.fonts.stylesheets).toEqual(['b']);
    expect(info.fonts.faces).toEqual([]);
  });

  it("keeps the fields it doesn't know, and the app blocks", () => {
    const app = { counts: { events: 3 } };
    const info = readSiteInfo({ app, something_new: [1], content: { site_new_slot: 'x' } })!;
    expect(info.app).toBe(app);
    expect(info['something_new']).toEqual([1]);
    expect(info.content['site_new_slot']).toBe('x');
  });
});

describe('brandingFrom', () => {
  it('gives the app names, words and images', () => {
    const branding = brandingFrom(readSiteInfo({
      display_name: 'Harbor', website_url: 'https://harbor.example',
      logo_url: '/api/site_asset/logo.png', content: { site_hero_headline: 'Hello' },
      app: { a: 1 },
    })!);
    expect(branding.displayName).toBe('Harbor');
    expect(branding.websiteUrl).toBe('https://harbor.example');
    expect(branding.logoUrl).toBe('/api/site_asset/logo.png');
    expect(branding.content.site_hero_headline).toBe('Hello');
    expect(branding.app).toEqual({ a: 1 });
  });

  it("leaves out an image address that isn't allowed", () => {
    const branding = brandingFrom(readSiteInfo({
      logo_url: 'http://evil.example/x.png',
      content: { site_favicon_url: '/api/logout', site_hero_image_url: 'https://cdn.example/a.jpg' },
    })!);
    expect(branding.logoUrl).toBe('');
    expect(branding.content.site_favicon_url).toBe('');
    expect(branding.content.site_hero_image_url).toBe('https://cdn.example/a.jpg');
  });
});

describe('safeContent', () => {
  it('changes a copy, and only the image slots', () => {
    const content = { site_tagline_image_url: 'javascript:1', site_about_markdown: 'http://fine.example' };
    expect(safeContent(content)).toEqual({
      site_tagline_image_url: '', site_about_markdown: 'http://fine.example',
    });
    expect(content.site_tagline_image_url).toBe('javascript:1');
  });
});
