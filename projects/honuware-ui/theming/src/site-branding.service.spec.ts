import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { HONUWARE_SITE_THEME_ACCESS, SiteInfo, SiteThemeAccess } from '@honuware/ui/access';

import { SiteBrandingService } from './site-branding.service';
import { HONUWARE_THEMING_OPTIONS } from './theming-options';

const KEY = 'theming-spec';

function siteInfo(overrides: Partial<SiteInfo> = {}): SiteInfo {
  return {
    display_name: 'Harbor', website_url: '', logo_url: '', content: {}, theme: {},
    fonts: { preconnects: [], stylesheets: [], faces: [] },
    ...overrides,
  };
}

describe('SiteBrandingService', () => {
  const root = document.documentElement;
  let rootStyle: string | null;
  let title: string;
  let headBefore: Set<Element>;
  let answer: (options?: { fresh?: boolean }) => Observable<unknown>;
  let getSiteInfo: jasmine.Spy;
  let warn: jasmine.Spy;
  /** The images asked for, to answer by hand. */
  let probes: HTMLImageElement[];

  const inline = (property: string) => root.style.getPropertyValue(property);
  const added = (selector: string) =>
    Array.from(document.head.querySelectorAll<HTMLElement>(selector)).filter((n) => !headBefore.has(n));
  const addToHead = (html: string) => {
    const template = document.createElement('template');
    template.innerHTML = html;
    const node = template.content.firstElementChild as HTMLElement;
    document.head.appendChild(node);
    return node;
  };

  beforeEach(() => {
    rootStyle = root.getAttribute('style');
    title = document.title;
    headBefore = new Set(Array.from(document.head.children));
    localStorage.removeItem(KEY);
    warn = spyOn(console, 'warn');
    probes = [];
    const create = document.createElement.bind(document);
    // An address set on a probe isn't fetched; the test says how it went.
    spyOn(document, 'createElement').and.callFake(((tag: string) => {
      const element = create(tag);
      if (tag === 'img') {
        let src = '';
        Object.defineProperty(element, 'src', { get: () => src, set: (value) => (src = value) });
        probes.push(element as HTMLImageElement);
      }
      return element;
    }) as typeof document.createElement);
    answer = () => of(siteInfo());
    getSiteInfo = jasmine.createSpy('getSiteInfo').and.callFake((o?: { fresh?: boolean }) => answer(o));
  });

  afterEach(() => {
    if (rootStyle === null) root.removeAttribute('style');
    else root.setAttribute('style', rootStyle);
    Array.from(document.head.children).filter((n) => !headBefore.has(n)).forEach((n) => n.remove());
    document.title = title;
    localStorage.removeItem(KEY);
  });

  function service(homeScreenIcon = false, access: Partial<SiteThemeAccess> | null = { getSiteInfo }) {
    TestBed.configureTestingModule({
      providers: [
        { provide: HONUWARE_THEMING_OPTIONS, useValue: { storageKey: KEY, homeScreenIcon } },
        ...(access ? [{ provide: HONUWARE_SITE_THEME_ACCESS, useValue: access }] : []),
      ],
    });
    return TestBed.inject(SiteBrandingService);
  }

  describe('load', () => {
    it('shows the answer, remembers it, and announces it', () => {
      answer = () => of(siteInfo({
        theme: { '--theme-primary': '#123456' }, content: { site_hero_headline: 'Hello' },
      }));
      const branding = service();
      const names: string[] = [];
      branding.config$.subscribe((c) => names.push(c.displayName));

      branding.load();

      expect(inline('--theme-primary')).toBe('#123456');
      expect(branding.config.content.site_hero_headline).toBe('Hello');
      expect(names).toEqual(['', 'Harbor']);
      expect(JSON.parse(localStorage.getItem(KEY)!).theme).toEqual({ '--theme-primary': '#123456' });
      expect(getSiteInfo).toHaveBeenCalledOnceWith(undefined);
    });

    it('shows the remembered look first, without waiting, then the fresh one', () => {
      localStorage.setItem(KEY, JSON.stringify(siteInfo({ theme: { '--theme-primary': '#111111' } })));
      const server = new Subject<unknown>();
      answer = () => server;
      let completed = false;

      service().load().subscribe({ complete: () => (completed = true) });
      expect(completed).toBeTrue();
      expect(inline('--theme-primary')).toBe('#111111');

      server.next(siteInfo({ theme: { '--theme-primary': '#222222' } }));
      expect(inline('--theme-primary')).toBe('#222222');
    });

    it("doesn't show the same answer twice", () => {
      localStorage.setItem(KEY, JSON.stringify(siteInfo()));
      const branding = service();
      let changes = -1;
      branding.config$.subscribe(() => changes++);
      branding.load();
      expect(changes).toBe(1);
    });

    it('keeps the remembered look when the server fails, and still completes', () => {
      localStorage.setItem(KEY, JSON.stringify(siteInfo({ theme: { '--theme-primary': '#111111' } })));
      answer = () => throwError(() => ({ status: 500 }));
      let completed = false;
      const branding = service();
      branding.load().subscribe({ complete: () => (completed = true) });
      expect(completed).toBeTrue();
      expect(inline('--theme-primary')).toBe('#111111');
      expect(branding.config.displayName).toBe('Harbor');
      expect(warn).toHaveBeenCalled();
    });

    it('keeps the bundled look when the first request fails, even by throwing', () => {
      answer = () => { throw new Error('no network'); };
      const branding = service();
      branding.load();
      expect(branding.config.displayName).toBe('');
      expect(document.title).toBe(title);
      expect(localStorage.getItem(KEY)).toBeNull();
    });

    it("ignores a remembered copy, or an answer, that isn't a look", () => {
      answer = () => of('<!doctype html>');
      for (const text of ['not json', '[]', 'null', '"x"']) {
        localStorage.setItem(KEY, text);
        TestBed.resetTestingModule();
        const branding = service();
        expect(() => branding.load()).not.toThrow();
        expect(branding.config.info).toBeNull();
        expect(localStorage.getItem(KEY)).toBe(text);
      }
    });

    it('starts when storage is forbidden', () => {
      spyOn(Storage.prototype, 'getItem').and.throwError('denied');
      spyOn(Storage.prototype, 'setItem').and.throwError('denied');
      const branding = service();
      branding.load();
      expect(branding.config.displayName).toBe('Harbor');
    });

    it('does nothing without provideHonuwareTheming', () => {
      const branding = service(false, null);
      branding.load();
      branding.refresh().subscribe();
      expect(branding.config.info).toBeNull();
      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('asks past the browser copy, shows the answer and remembers it', () => {
      const branding = service();
      answer = () => of(siteInfo({ display_name: 'New name' }));
      branding.refresh().subscribe();
      expect(getSiteInfo).toHaveBeenCalledOnceWith({ fresh: true });
      expect(branding.config.displayName).toBe('New name');
      expect(localStorage.getItem(KEY)).toContain('New name');
    });

    it('is not undone by an older request that answers late', () => {
      const slow = new Subject<unknown>();
      answer = (o) => (o?.fresh ? of(siteInfo({ display_name: 'New' })) : slow);
      const branding = service();
      branding.load();
      branding.refresh().subscribe();
      slow.next(siteInfo({ display_name: 'Old' }));
      expect(branding.config.displayName).toBe('New');
      expect(localStorage.getItem(KEY)).toContain('New');
    });
  });

  describe('design values', () => {
    function shown(theme: Record<string, string>, branding = service()) {
      answer = () => of(siteInfo({ theme }));
      branding.refresh().subscribe();
      return branding;
    }

    it('takes back a value that a full answer no longer has', () => {
      const branding = shown({ '--theme-primary': '#111111', '--radius-card': '4px' });
      shown({ '--radius-card': '6px' }, branding);
      expect(inline('--theme-primary')).toBe('');
      expect(inline('--radius-card')).toBe('6px');
    });

    it("leaves alone a property the page set that wasn't the site's", () => {
      root.style.setProperty('--app-own', '1');
      shown({ '--theme-primary': '#111111' });
      expect(inline('--app-own')).toBe('1');
    });

    it('applyTheme touches only what it names, and an empty value takes one off', () => {
      const branding = shown({ '--theme-primary': '#111111', '--theme-accent': '#222222' });
      branding.applyTheme({ '--theme-accent': '#333333' });
      expect(inline('--theme-primary')).toBe('#111111');
      expect(inline('--theme-accent')).toBe('#333333');
      branding.applyTheme({ '--theme-primary': ' ' });
      expect(inline('--theme-primary')).toBe('');
    });

    it('a full answer takes back what applyTheme set', () => {
      const branding = service();
      branding.applyTheme({ '--theme-accent': '#333333' });
      shown({}, branding);
      expect(inline('--theme-accent')).toBe('');
    });

    it('never writes a real CSS property, or a value that could make a request', () => {
      shown({
        color: 'red', 'background-image': 'url(https://evil.example/a)',
        '--theme-surface': 'url(https://evil.example/b)', '--theme-ink': '#010203',
      });
      expect(root.style.color).toBe('');
      expect(root.style.backgroundImage).toBe('');
      expect(inline('--theme-surface')).toBe('');
      expect(inline('--theme-ink')).toBe('#010203');
    });

    it('a value that turned unusable goes back to the default', () => {
      const branding = shown({ '--theme-primary': '#111111' });
      shown({ '--theme-primary': 'url(x)' }, branding);
      expect(inline('--theme-primary')).toBe('');
    });
  });

  describe('the phone bar color', () => {
    const colors = () => Array.from(document.head.querySelectorAll('meta[name="theme-color"]'))
      .map((tag) => tag.getAttribute('content'));

    it('follows the header band, on every tag', () => {
      addToHead('<meta name="theme-color" content="#aaaaaa">');
      addToHead('<meta name="theme-color" content="#bbbbbb">');
      service().applyTheme({ '--theme-inverse-surface': '#2b1640', '--theme-primary': '#111111' });
      expect(colors()).toEqual(['#2b1640', '#2b1640']);
    });

    it("follows the stylesheet's header band when the site hasn't set one", () => {
      addToHead('<style>:root { --theme-inverse-surface: #445566; }</style>');
      service().applyTheme({ '--theme-primary': '#111111' });
      expect(colors()).toEqual(['#445566']);
    });

    it('goes back to what the page came with', () => {
      addToHead('<meta name="theme-color" content="#aaaaaa">');
      const branding = service();
      branding.applyTheme({ '--theme-inverse-surface': '#2b1640' });
      branding.applyTheme({ '--theme-inverse-surface': '' });
      expect(colors()).toEqual(['#aaaaaa']);
    });

    it('takes off a tag it added', () => {
      const branding = service();
      branding.applyTheme({ '--theme-primary': '#111111' });
      expect(colors()).toEqual(['#111111']);
      branding.applyTheme({ '--theme-primary': '' });
      expect(colors()).toEqual([]);
    });
  });

  describe('fonts', () => {
    const FONTS = {
      preconnects: [
        { href: 'https://fonts.example', crossorigin: false },
        { href: 'https://files.example', crossorigin: true },
      ],
      stylesheets: ['https://fonts.example/css?family=A:wght@400;700'],
      faces: [{
        family: 'Example Sans', weight: 400, style: 'normal', format: 'woff2',
        url: '/api/site_font_face/9',
      }],
    };
    const NONE = { preconnects: [], stylesheets: [], faces: [] };
    const hrefs = (rel: string) => added(`link[rel="${rel}"]`).map((l) => l.getAttribute('href'));
    const rules = () => added('style').map((s) => s.textContent).join('');

    beforeEach(() => {
      // Nothing here is to reach the network: keep the links from loading.
      const append = document.head.appendChild.bind(document.head);
      spyOn(document.head, 'appendChild').and.callFake(((node: HTMLLinkElement) => {
        if (node.rel === 'stylesheet') node.setAttribute('media', 'not all');
        return append(node);
      }) as typeof document.head.appendChild);
    });

    it('loads what the site lists, and a full answer without them takes them off', () => {
      const branding = service();
      answer = () => of(siteInfo({ fonts: FONTS }));
      branding.refresh().subscribe();
      expect(hrefs('preconnect')).toEqual(['https://fonts.example', 'https://files.example']);
      expect(added('link[rel="preconnect"]').map((l) => l.getAttribute('crossorigin')))
        .toEqual([null, 'anonymous']);
      expect(hrefs('stylesheet')).toEqual(FONTS.stylesheets);
      expect(rules()).toContain("font-family:'Example Sans'");

      answer = () => of(siteInfo());
      branding.refresh().subscribe();
      expect(hrefs('preconnect')).toEqual([]);
      expect(hrefs('stylesheet')).toEqual([]);
      expect(rules()).toBe('');
    });

    it('leaves out a hostile address or family name, and keeps the rest', () => {
      answer = () => of(siteInfo({
        fonts: {
          preconnects: [{ href: 'http://evil.example', crossorigin: false }],
          stylesheets: ['javascript:alert(1)', '//evil.example/css', ...FONTS.stylesheets],
          faces: [
            { ...FONTS.faces[0], family: "x';}body{display:none}@font-face{font-family:'y" },
            { ...FONTS.faces[0], url: 'http://evil.example/a.woff2' },
            { ...FONTS.faces[0], url: '/api/site_font_face/../logout' },
            FONTS.faces[0],
          ],
        },
      }));
      service().load();
      expect(hrefs('preconnect')).toEqual([]);
      expect(hrefs('stylesheet')).toEqual(FONTS.stylesheets);
      expect(rules().match(/@font-face/g)!.length).toBe(1);
      expect(rules()).not.toContain('display:none');
      expect(rules()).not.toContain('evil');
    });

    it("doesn't add a link the page came with", () => {
      addToHead('<link rel="preconnect" href="https://fonts.example">');
      answer = () => of(siteInfo({ fonts: FONTS }));
      service().load();
      expect(document.head.querySelectorAll('link[href="https://fonts.example"]').length).toBe(1);
    });

    it("applyFonts previews fonts, replacing its last ones and never the site's", () => {
      const branding = service();
      answer = () => of(siteInfo({ fonts: { ...FONTS, preconnects: [], faces: [] } }));
      branding.refresh().subscribe();

      branding.applyFonts({ ...FONTS, preconnects: [] });
      expect(hrefs('stylesheet')).toEqual(FONTS.stylesheets);
      expect(rules()).toContain('Example Sans');

      branding.applyFonts({ ...NONE, stylesheets: ['https://fonts.example/css?family=B'] });
      expect(hrefs('stylesheet')).toEqual([...FONTS.stylesheets, 'https://fonts.example/css?family=B']);
      expect(rules()).toBe('');

      branding.applyFonts(NONE);
      expect(hrefs('stylesheet')).toEqual(FONTS.stylesheets);
    });

    it("loads the site's own copy of a font that's only previewed", () => {
      const branding = service();
      branding.applyFonts({ ...FONTS, preconnects: [], faces: [] });
      answer = () => of(siteInfo({ fonts: { ...FONTS, preconnects: [], faces: [] } }));
      branding.refresh().subscribe();
      branding.applyFonts(NONE);
      expect(hrefs('stylesheet')).toEqual(FONTS.stylesheets);
    });
  });

  describe('the tab', () => {
    const withContent = (content: SiteInfo['content'], overrides: Partial<SiteInfo> = {}) =>
      (answer = () => of(siteInfo({ content, ...overrides })));
    const icon = (link: Element) => [link.getAttribute('href'), link.getAttribute('type')];

    it("is titled with the site's browser title, else its name, else as the page came", () => {
      document.title = 'Bundled';
      const branding = service();
      withContent({ site_browser_title: 'Harbor  Events' });
      branding.refresh().subscribe();
      expect(document.title).toBe('Harbor Events');
      withContent({});
      branding.refresh().subscribe();
      expect(document.title).toBe('Harbor');
      withContent({}, { display_name: '' });
      branding.refresh().subscribe();
      expect(document.title).toBe('Bundled');
    });

    it('keeps a title a page has set for itself', () => {
      const branding = service();
      branding.load();
      document.title = 'Events | Harbor';
      withContent({ site_browser_title: 'Harbor' });
      branding.refresh().subscribe();
      expect(document.title).toBe('Events | Harbor');
    });

    it('swaps every icon only once the new one has loaded, and puts each back', () => {
      const ico = addToHead('<link rel="icon" href="data:," type="image/x-icon" sizes="32x32">');
      const svg = addToHead('<link rel="icon" href="data:,x" type="image/svg+xml">');
      const branding = service();
      withContent({ site_favicon_url: '/api/site_asset/icon.png' });
      branding.refresh().subscribe();
      expect(probes.map((p) => p.src)).toEqual(['/api/site_asset/icon.png']);
      expect(icon(ico)).toEqual(['data:,', 'image/x-icon']);

      probes[0].dispatchEvent(new Event('load'));
      expect(icon(ico)).toEqual(['/api/site_asset/icon.png', null]);
      expect(ico.hasAttribute('sizes')).toBeFalse();
      expect(icon(svg)).toEqual(['/api/site_asset/icon.png', null]);

      withContent({});
      branding.refresh().subscribe();
      expect(icon(ico)).toEqual(['data:,', 'image/x-icon']);
      expect(ico.getAttribute('sizes')).toBe('32x32');
      expect(icon(svg)).toEqual(['data:,x', 'image/svg+xml']);
    });

    it('keeps the bundled icon when the address is dead', () => {
      const link = addToHead('<link rel="icon" href="data:,">');
      withContent({ site_favicon_url: 'https://dead.example/icon.png' });
      service().load();
      probes[0].dispatchEvent(new Event('error'));
      expect(link.getAttribute('href')).toBe('data:,');
    });

    it('ignores an icon that loads after it was changed', () => {
      const link = addToHead('<link rel="icon" href="data:,">');
      const branding = service();
      withContent({ site_favicon_url: 'https://a.example/1.png' });
      branding.refresh().subscribe();
      withContent({ site_favicon_url: 'https://a.example/2.png' });
      branding.refresh().subscribe();
      probes[1].dispatchEvent(new Event('load'));
      probes[0].dispatchEvent(new Event('load'));
      expect(link.getAttribute('href')).toBe('https://a.example/2.png');
    });

    it("never asks for an icon at an address that isn't allowed", () => {
      withContent({ site_favicon_url: '/api/logout' });
      service().load();
      expect(probes.length).toBe(0);
    });

    it('applyContent changes only the slots it names', () => {
      const branding = service();
      withContent({ site_hero_headline: 'Hello', site_contact_email: 'a' });
      branding.refresh().subscribe();
      branding.applyContent({ site_contact_email: '', site_hero_image_url: 'http://evil.example/a' });
      expect(branding.config.content).toEqual({
        site_hero_headline: 'Hello', site_contact_email: '', site_hero_image_url: '',
      });
      expect(branding.config.displayName).toBe('Harbor');
    });
  });

  describe('the home-screen icon', () => {
    const LOGO = { logo_url: '/api/site_asset/logo.png' };

    it("isn't asked for unless the app says the server has it", () => {
      answer = () => of(siteInfo(LOGO));
      service().load();
      expect(probes.length).toBe(0);
    });

    it('takes over once loaded, and goes back when the logo goes', () => {
      const link = addToHead('<link rel="apple-touch-icon" href="/touch.png">');
      const branding = service(true);
      answer = () => of(siteInfo(LOGO));
      branding.refresh().subscribe();
      expect(link.getAttribute('href')).toBe('/touch.png');
      expect(probes.map((p) => p.src)).toEqual(['/api/site_icon/192']);
      probes[0].dispatchEvent(new Event('load'));
      expect(link.getAttribute('href')).toBe('/api/site_icon/192');
      answer = () => of(siteInfo());
      branding.refresh().subscribe();
      expect(link.getAttribute('href')).toBe('/touch.png');
      expect(link.hasAttribute('sizes')).toBeFalse();
    });

    it("isn't asked for when the server can't make one from the logo", () => {
      for (const logo_url of ['', '/api/site_asset/logo.svg', 'https://cdn.example/logo.png']) {
        answer = () => of(siteInfo({ logo_url }));
        TestBed.resetTestingModule();
        service(true).load();
        localStorage.removeItem(KEY);
      }
      expect(probes.length).toBe(0);
    });
  });
});
