import { Observable, firstValueFrom } from 'rxjs';
import { SiteFontFamilyAdmin } from '@honuware/ui/access';

import { MockSiteThemeAccess } from './mock-site-theme-access';

const status = async (call: Observable<unknown>): Promise<number> => {
  try {
    await firstValueFrom(call, { defaultValue: null });
    return 200;
  } catch (error) {
    return (error as { status: number }).status;
  }
};
const bytes = (start: string) => new TextEncoder().encode(start).buffer as ArrayBuffer;

describe('MockSiteThemeAccess', () => {
  it('starts with a small theme, with a field of every group and type', async () => {
    const theme = await firstValueFrom(new MockSiteThemeAccess().getTheme());
    expect(new Set(theme.theme.map((f) => f.group)).size).toBe(8);
    expect(new Set([...theme.content, ...theme.theme].map((f) => f.type)).size).toBe(8);
    expect(theme.theme.find((f) => f.key === 'site_theme_primary')).toEqual(jasmine.objectContaining({
      css_variable: '--theme-primary', value: '#2f5d8a', is_set: true,
    }));
  });

  it('gives everyone the public look, and only administrators the rest', async () => {
    let user: 'admin' | 'member' | 'signed-out' = 'signed-out';
    const access = new MockSiteThemeAccess({ user: () => user });
    const calls = (): Observable<unknown>[] => [
      access.getTheme(), access.saveTheme({ content: { site_logo_alt: 'x' } }), access.getFonts(),
      access.saveFonts({ sources: [], families: [] }), access.uploadFontFace(1, 400, 'normal', bytes('wOF2')),
      access.deleteFontFace(1), access.downloadBundle(), access.validateBundle(new Blob()),
      access.applyBundle(new Blob()),
    ];
    for (const call of calls()) expect(await status(call)).toBe(401);
    expect(await status(access.getSiteInfo())).toBe(200);
    user = 'member';
    for (const call of calls()) expect(await status(call)).toBe(403);
    expect(await status(access.getSiteInfo())).toBe(200);
    user = 'admin';
    expect(await status(access.getTheme())).toBe(200);
  });

  it("puts a saved value in the public look, and a cleared one isn't there", async () => {
    const access = new MockSiteThemeAccess({ app: { counts: 1 } });
    await firstValueFrom(access.saveTheme({
      content: { site_hero_headline: 'Hi' },
      theme: { site_theme_accent: '#112233', site_theme_primary: '' },
    }));
    const info = await firstValueFrom(access.getSiteInfo());
    expect(info.content.site_hero_headline).toBe('Hi');
    expect(info.theme['--theme-accent']).toBe('#112233');
    expect('--theme-primary' in info.theme).toBeFalse();
    expect(info.theme['--font-heading']).toBe("'Georgia', serif");
    expect(info.app).toEqual({ counts: 1 });
  });

  it('refuses a value of the wrong kind, and saves none of the rest', async () => {
    const access = new MockSiteThemeAccess();
    expect(await status(access.saveTheme({
      content: { site_hero_headline: 'Hi' }, theme: { site_theme_primary: 'red' },
    }))).toBe(400);
    expect(access.values['site_hero_headline']).toBe('Welcome');
    expect(await status(access.saveTheme({ theme: { unknown: 'x' } }))).toBe(400);
  });

  it("refuses a font file over the server's limit", async () => {
    const access = new MockSiteThemeAccess();
    const font = (size: number) => {
      const data = new Uint8Array(size);
      data.set(new Uint8Array(bytes('wOF2')));
      return data.buffer;
    };
    const error = await firstValueFrom(
      access.uploadFontFace(1, 400, 'normal', font(MockSiteThemeAccess.MAX_FACE_BYTES + 1))).catch((e) => e);
    expect(error).toEqual(jasmine.objectContaining({ status: 400 }));
    expect(error.error.detail).toBe('That font file is too large.');
    expect(access.fonts.families[0].faces).toEqual([]);
    expect(await status(access.uploadFontFace(1, 400, 'normal', font(MockSiteThemeAccess.MAX_FACE_BYTES)))).toBe(200);
  });

  it('takes a font file by what it holds, and keeps a family and its files by name', async () => {
    const access = new MockSiteThemeAccess();
    expect(await status(access.uploadFontFace(1, 400, 'normal', bytes('<htm')))).toBe(400);
    expect(await status(access.uploadFontFace(9, 400, 'normal', bytes('wOF2')))).toBe(404);
    const face = await firstValueFrom(access.uploadFontFace(1, 700, 'italic', bytes('wOF2')));
    expect(face.format).toBe('woff2');
    expect((await firstValueFrom(access.getSiteInfo())).fonts.faces[0].url)
      .toBe(`/api/site_font_face/${face.id}`);

    const kept: SiteFontFamilyAdmin = { family: 'Georgia', fallback: 'serif', source_kind: 'uploaded' };
    await firstValueFrom(access.saveFonts({ sources: [], families: [kept] }));
    const fonts = await firstValueFrom(access.getFonts());
    expect(fonts.families.map((f) => [f.id, f.faces?.length])).toEqual([['1', 1]]);

    await firstValueFrom(access.deleteFontFace(face.id), { defaultValue: null });
    expect(access.fonts.families[0].faces).toEqual([]);
    expect(await status(access.deleteFontFace(face.id))).toBe(404);
  });

  it('refuses a font service without https, and a family name CSS could not hold', async () => {
    const access = new MockSiteThemeAccess();
    const source = { ...access.fonts.sources[0], base_url: 'http://fonts.example' };
    expect(await status(access.saveFonts({ sources: [source], families: [] }))).toBe(400);
    expect(await status(access.saveFonts({
      sources: [], families: [{ family: "a'b", fallback: 'serif', source_kind: 'system' }],
    }))).toBe(400);
  });

  it('reads back its own theme file: a check changes nothing, applying it does', async () => {
    const access = new MockSiteThemeAccess();
    const file = await firstValueFrom(access.downloadBundle());
    access.values['site_theme_primary'] = '#000000';
    access.values['site_logo_alt'] = 'Later';

    const report = await firstValueFrom(access.validateBundle(file));
    expect(report.changes).toEqual({ content: 2, tokens: 6, font_families: 0, assets: 0 });
    expect(access.values['site_theme_primary']).toBe('#000000');

    await firstValueFrom(access.applyBundle(file, { merge: true }));
    expect(access.values['site_theme_primary']).toBe('#2f5d8a');
    expect(access.values['site_logo_alt']).toBe('Later');
    await firstValueFrom(access.applyBundle(file));
    expect(access.values['site_logo_alt']).toBe('');
  });

  it("reports a setting it doesn't have, and refuses it when strict", async () => {
    const access = new MockSiteThemeAccess();
    const file = new Blob([JSON.stringify({ format: 'honuware.site-theme', values: { other: 'x' } })]);
    expect((await firstValueFrom(access.validateBundle(file))).unknown_keys).toEqual(['other']);
    expect(await status(access.validateBundle(file, { strict: true }))).toBe(400);
    expect(await status(access.validateBundle(new Blob(['PK'])))).toBe(400);
  });
});
