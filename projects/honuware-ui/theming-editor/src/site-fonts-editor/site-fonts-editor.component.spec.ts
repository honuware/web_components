import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { HONUWARE_SITE_THEME_ACCESS, SiteFonts } from '@honuware/ui/access';
import { MockSiteThemeAccess, MockSiteThemeUser } from '@honuware/ui/testing';
import { SiteBrandingService } from '@honuware/ui/theming';

import { SiteFontsEditorComponent } from './site-fonts-editor.component';

const GOOGLE = {
  id: '1', source_key: 'google', display_name: 'Google Fonts', base_url: 'https://fonts.googleapis.com/css2',
  query_suffix: 'display=swap',
  preconnect_lines: 'https://fonts.googleapis.com|false\nhttps://fonts.gstatic.com|true',
};

describe('SiteFontsEditorComponent', () => {
  let access: MockSiteThemeAccess;
  let branding: jasmine.SpyObj<SiteBrandingService>;

  beforeEach(() => {
    access = new MockSiteThemeAccess();
    access.fonts = {
      sources: [{ ...GOOGLE }],
      families: [
        {
          id: '1', family: 'Roboto', fallback: 'sans-serif', source_kind: 'cdn', source_key: 'google',
          spec: 'family=Roboto:wght@400;700', faces: [],
        },
        {
          id: '2', family: 'House Sans', fallback: 'Georgia, serif', source_kind: 'uploaded',
          faces: [{ id: '9', weight: '700', style: 'italic', format: 'woff2' }],
        },
      ],
    };
    branding = jasmine.createSpyObj<SiteBrandingService>(
      ['applyFonts', 'refresh'], { config: { displayName: 'Harbor' } as never });
    branding.refresh.and.returnValue(of(void 0));
  });

  function render() {
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(), provideRouter([]),
        { provide: HONUWARE_SITE_THEME_ACCESS, useValue: access },
        { provide: SiteBrandingService, useValue: branding },
      ],
    });
    const fixture = TestBed.createComponent(SiteFontsEditorComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const get = <E extends HTMLElement = HTMLElement>(name: string) => element.querySelector<E>(`[data-test="${name}"]`);
    const click = (name: string) => { get(name)!.click(); fixture.detectChanges(); };
    const type = (name: string, value: string) => {
      const input = get<HTMLInputElement>(name)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const tab = async (label: string) => {
      Array.from(element.querySelectorAll<HTMLElement>('[role="tab"]'))
        .find((t) => t.textContent!.trim() === label)!.click();
      fixture.detectChanges();
      // The tab group says which tab it's on, and fields fill in, a moment later.
      await fixture.whenStable();
      fixture.detectChanges();
    };
    /** Chooses a file for a family's "Add a font file", and lets it be read. */
    const addFile = async (row: number, file: File) => {
      const files = new DataTransfer();
      files.items.add(file);
      const input = get<HTMLInputElement>(`face-input-${row}`)!;
      input.files = files.files;
      input.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve, 20));
      fixture.detectChanges();
    };
    return { fixture, component: fixture.componentInstance, element, get, click, type, tab, addFile };
  }

  const previewed = (): SiteFonts => branding.applyFonts.calls.mostRecent().args[0];

  // ---- loading ----

  it('says it is loading', () => {
    spyOn(access, 'getFonts').and.returnValue(NEVER);
    expect(render().element.querySelector('mat-spinner')).not.toBeNull();
  });

  it("says when it can't load, and tries again", () => {
    const getFonts = spyOn(access, 'getFonts').and.returnValue(throwError(() => ({ status: 500 })));
    const { get, click } = render();
    expect(get('problem-failed')!.textContent).toContain("The fonts couldn't be loaded.");
    getFonts.and.callThrough();
    click('try-again');
    expect(get('family')).not.toBeNull();
  });

  it('shows someone signed out, or a member, a message and no editor', () => {
    const cases: [MockSiteThemeUser, string][] = [['signed-out', 'problem-signed-out'], ['member', 'problem-not-allowed']];
    for (const [user, name] of cases) {
      TestBed.resetTestingModule();
      access.user = user;
      const { get } = render();
      expect(get(name)).withContext(user).not.toBeNull();
      expect(get('save')).withContext(user).toBeNull();
    }
  });

  it('names no other site, and uses no class from its stylesheet', async () => {
    const { element, tab } = render();
    for (const label of ['Fonts', 'Font services']) {
      await tab(label);
      expect(element.textContent).not.toMatch(/knotty|yoga|studio|handstand/i);
      expect(element.querySelector('.din, .din-bold, .din-condensed-bold, .surface-card, .notice, .form-card, .badge')).toBeNull();
    }
  });

  // ---- samples ----

  it('shows each family, and each file, in the real typeface', () => {
    const { get, element, type } = render();
    expect(get('sample-0')!.style.fontFamily).toContain('Roboto');
    expect(get('sample-0')!.style.fontFamily).toContain('sans-serif');
    expect(get('sample-0')!.textContent).toBe('Harbor 0123456789');
    const face = element.querySelector<HTMLElement>('.face__sample')!;
    expect(face.style.fontFamily).toContain('House Sans');
    expect([face.style.fontWeight, face.style.fontStyle]).toEqual(['700', 'italic']);
    type('preview-text', 'My words');
    expect(get('sample-1')!.textContent).toBe('My words');
  });

  it('loads every font listed, and lets go of them when the page closes', () => {
    const { fixture } = render();
    expect(previewed()).toEqual({
      preconnects: [
        { href: 'https://fonts.googleapis.com', crossorigin: false },
        { href: 'https://fonts.gstatic.com', crossorigin: true },
      ],
      stylesheets: ['https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap'],
      faces: [{
        family: 'House Sans', weight: 700, style: 'italic', format: 'woff2', url: '/api/site_font_face/9',
      }],
    });
    fixture.destroy();
    expect(previewed()).toEqual({ preconnects: [], stylesheets: [], faces: [] });
  });

  // ---- font services ----

  it('adds a service with its details filled in, and a second one under another key', async () => {
    const { component, tab, click, get, fixture } = render();
    await tab('Font services');
    click('add-source');
    await fixture.whenStable();
    expect(component.sources.map((s) => s.source_key)).toEqual(['google', 'google-2']);
    expect(get<HTMLInputElement>('source-url-1')!.value).toBe('https://fonts.googleapis.com/css2');
  });

  it('removing a service leaves its fonts able to be saved', async () => {
    const { component, tab, click } = render();
    await tab('Font services');
    click('remove-source-0');
    expect(component.rows[0].family).toEqual(jasmine.objectContaining({ source_kind: 'system', spec: '' }));
    expect(component.rows[0].source).toBeNull();
  });

  it("a service's fonts follow its key", async () => {
    const save = spyOn(access, 'saveFonts').and.callThrough();
    const { tab, type, click } = render();
    await tab('Font services');
    type('source-key-0', 'gf');
    click('save');
    const { sources, families } = save.calls.mostRecent().args[0];
    expect(sources[0].source_key).toBe('gf');
    expect(families[0].source_key).toBe('gf');
  });

  it("a key typed through another service's key takes none of that service's fonts", async () => {
    const save = spyOn(access, 'saveFonts').and.callThrough();
    access.fonts.sources.push({ ...GOOGLE, id: '2', source_key: 'google-2' });
    access.fonts.families.push({
      id: '3', family: 'Barlow', fallback: 'sans-serif', source_kind: 'cdn', source_key: 'google-2',
      spec: 'family=Barlow:wght@400', faces: [],
    });
    const { tab, type, click } = render();
    await tab('Font services');
    for (const key of ['google-', 'google', 'googlef', 'googlefonts']) type('source-key-1', key);
    click('save');
    const { sources, families } = save.calls.mostRecent().args[0];
    expect(sources.map((s) => s.source_key)).toEqual(['google', 'googlefonts']);
    expect(families.map((f) => [f.family, f.source_key])).toEqual([
      ['Roboto', 'google'], ['House Sans', ''], ['Barlow', 'googlefonts'],
    ]);
  });

  it("finds a font's service by row id when that's all an older server gives", () => {
    access.fonts.families[0] = { ...access.fonts.families[0], source_key: undefined, font_source_id: '1' };
    expect(render().component.rows[0].source?.source_key).toBe('google');
  });

  // ---- families ----

  it('says what a new font still needs', () => {
    const { component, click, get, type, fixture } = render();
    click('add-family');
    expect(component.rows[2].family.source_kind).toBe('cdn');
    expect(component.rows[2].source).toBe(component.sources[0]);
    expect(get('missing-2')!.textContent).toContain('name');
    type('family-name-2', 'Barlow');
    expect(get('missing-2')!.textContent).toContain('which weights');
    type('family-spec-2', 'family=Barlow:wght@400');
    expect(get('missing-2')).toBeNull();

    component.rows[2].family.source_kind = 'uploaded';
    component.onKindChange(component.rows[2]);
    fixture.detectChanges();
    expect(component.rows[2].family.spec).toBe('');
    expect(get('missing-2')!.textContent).toContain('no files yet');
  });

  it('removes a font, and saves without it', () => {
    const save = spyOn(access, 'saveFonts').and.callThrough();
    const { element, click } = render();
    click('remove-family-0');
    expect(element.querySelectorAll('[data-test="family"]').length).toBe(1);
    expect(save).not.toHaveBeenCalled();
    click('save');
    expect(save.calls.mostRecent().args[0].families.map((f) => f.family)).toEqual(['House Sans']);
  });

  it('shows how the chosen service writes its weights', () => {
    const { component, element, fixture } = render();
    expect(element.textContent).toContain('such as family=Barlow:ital,wght@0,400;0,700;1,400');
    component.sources[0].base_url = 'https://fonts.bunny.net/css';
    fixture.detectChanges();
    expect(element.textContent).toContain('such as family=Barlow:400,700');
    component.sources[0].base_url = 'https://fonts.example/css';
    fixture.detectChanges();
    expect(element.textContent).toContain('such as family=YourFont:wght@400;700');
  });

  it("keeps a fallback that isn't one of the usual ones", () => {
    const { component } = render();
    expect(component.fallbacksFor(component.rows[1].family)[0]).toBe('Georgia, serif');
    expect(component.fallbacksFor(component.rows[0].family)).not.toContain('Georgia, serif');
  });

  it('warns that a new name loses the files, since the server goes by name', () => {
    const { get, type } = render();
    expect(get('renamed-1')).toBeNull();
    type('family-name-1', 'House Serif');
    expect(get('renamed-1')!.textContent).toContain('House Sans');
    type('family-name-1', 'House Sans');
    expect(get('renamed-1')).toBeNull();
  });

  it('says so when there are no fonts', () => {
    access.fonts = { sources: [], families: [] };
    expect(render().get('no-families')).not.toBeNull();
  });

  // ---- font files ----

  it('names each file by its weight, and says when it is italic', () => {
    access.fonts.families[1].faces = [
      { id: '9', weight: '700', style: 'italic', format: 'woff2' },
      { id: '10', weight: '400', style: 'normal', format: 'ttf' },
      { id: '11', weight: '450', style: 'normal', format: 'woff' },
    ];
    const { element, get } = render();
    const labels = Array.from(element.querySelectorAll('[data-test="face"] .hint')).map((e) => e.textContent!.trim());
    expect(labels).toEqual(['700 — Bold, italic (woff2)', '400 — Regular (ttf)', '450 (woff)']);
    expect(get('remove-face-9')!.getAttribute('aria-label')).toBe('Remove the 700 — Bold, italic file');
  });

  it('adds a file with the weight and style chosen, and the site has it at once', async () => {
    const { component, addFile } = render();
    const upload = spyOn(access, 'uploadFontFace').and.callThrough();
    component.rows[1].weight = 600;
    await addFile(1, new File(['wOF2....'], 'house.woff2'));
    expect(upload.calls.mostRecent().args.slice(0, 3)).toEqual([2, 600, 'normal']);
    expect(component.rows[1].faces.length).toBe(2);
    expect(component.rows[1].uploading).toBeFalse();
    expect(previewed().faces.length).toBe(2);
    expect(branding.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses a file over the server's limit before sending it", async () => {
    const { get, addFile } = render();
    const upload = spyOn(access, 'uploadFontFace');
    await addFile(1, new File([new Uint8Array(MockSiteThemeAccess.MAX_FACE_BYTES + 1)], 'big.woff2'));
    expect(get('face-error-1')!.textContent).toContain('larger than 5 MB');
    expect(upload).not.toHaveBeenCalled();
  });

  it("shows the server's reason when a file isn't a font", async () => {
    const { component, get, addFile } = render();
    await addFile(1, new File(['<html>'], 'page.woff2'));
    expect(get('face-error-1')!.textContent).toContain('not a WOFF2');
    expect(component.rows[1].faces.length).toBe(1);
    expect(component.rows[1].uploading).toBeFalse();
    expect(branding.refresh).not.toHaveBeenCalled();
  });

  it('asks for a new font to be saved before it has files', async () => {
    const { component, click, get, addFile, fixture } = render();
    click('add-family');
    component.rows[2].family.source_kind = 'uploaded';
    fixture.detectChanges();
    await addFile(2, new File(['wOF2'], 'a.woff2'));
    expect(get('face-error-2')!.textContent).toContain('Save this font first');
  });

  it('removes a file, and keeps it listed when that fails', () => {
    const { component, click, get } = render();
    const remove = spyOn(access, 'deleteFontFace').and.returnValue(throwError(() => ({ status: 500 })));
    click('remove-face-9');
    expect(component.rows[1].faces.length).toBe(1);
    expect(get('face-error-1')!.textContent).toContain("couldn't be removed");
    expect(branding.refresh).not.toHaveBeenCalled();

    remove.and.callThrough();
    click('remove-face-9');
    expect(component.rows[1].faces).toEqual([]);
    expect(get('face-error-1')).toBeNull();
    expect(previewed().faces).toEqual([]);
    expect(branding.refresh).toHaveBeenCalledTimes(1);
  });

  // ---- saving ----

  it('saves every font, leaving out one with no name and what only a service needs', () => {
    const save = spyOn(access, 'saveFonts').and.callThrough();
    const { component, click, get } = render();
    component.rows[1].family.spec = 'left over';
    click('add-family');
    click('save');
    const { families } = save.calls.mostRecent().args[0];
    expect(families.map((f) => f.family)).toEqual(['Roboto', 'House Sans']);
    expect(families[1]).toEqual({
      family: 'House Sans', fallback: 'Georgia, serif', source_kind: 'uploaded', source_key: '', spec: '',
    });
    expect(get('saved')!.textContent).toContain('Saved.');
    expect(branding.refresh).toHaveBeenCalledTimes(1);
    expect(component.saving).toBeFalse();
  });

  it('asks for a name rather than removing a saved font whose name was cleared', () => {
    const save = spyOn(access, 'saveFonts').and.callThrough();
    const { click, type, get } = render();
    for (const [row, name] of [[0, 'Roboto'], [1, 'House Sans']] as const) {
      type(`family-name-${row}`, ' ');
      expect(get(`renamed-${row}`)).withContext(name).toBeNull();
      click('save');
      expect(get('error')!.textContent).withContext(name).toContain(`"${name}" needs a name`);
      expect(get('saved')).withContext(name).toBeNull();
      type(`family-name-${row}`, name);
    }
    expect(save).not.toHaveBeenCalled();
    click('save');
    expect(get('error')).toBeNull();
    expect(access.fonts.families.map((f) => f.family)).toEqual(['Roboto', 'House Sans']);
  });

  it("keeps what's typed and added while it saves", () => {
    const saving = new Subject<void>();
    const reading = new Subject<void>();
    const { saveFonts, getFonts } = access;
    spyOn(access, 'saveFonts').and.callFake((request) => {
      const answer = saveFonts.call(access, request);
      return saving.pipe(switchMap(() => answer));
    });
    const { component, click, type } = render();
    spyOn(access, 'getFonts').and.callFake(() => reading.pipe(switchMap(() => getFonts.call(access))));
    click('add-family');
    type('family-name-2', 'Barlow');
    click('save');

    // One change before each answer.
    type('family-name-0', 'Roboto Flex');
    click('add-family');
    type('family-name-3', 'Lora');
    saving.next();
    type('family-spec-0', 'family=Roboto+Flex:wght@400');
    reading.next();
    type('preview-text', 'Done');

    expect(component.saving).toBeFalse();
    expect(component.rows.map((row) => row.family.family)).toEqual(['Roboto Flex', 'House Sans', 'Barlow', 'Lora']);
    expect(component.rows[0].family.spec).toBe('family=Roboto+Flex:wght@400');
    expect(component.rows.map((row) => row.savedName)).toEqual(['Roboto', 'House Sans', 'Barlow', '']);
    expect(component.rows[2].family.id).toBeTruthy();
    expect(component.rows[1].faces.length).toBe(1);

    click('save');
    saving.next();
    reading.next();
    expect(access.fonts.families.map((f) => f.family)).toEqual(['Roboto Flex', 'House Sans', 'Barlow', 'Lora']);
  });

  it('says when a save went without what was changed during it', () => {
    const saving = new Subject<{ sources: number; families: number }>();
    spyOn(access, 'saveFonts').and.returnValue(saving);
    const { fixture, click, type, get } = render();
    click('save');
    type('family-name-0', 'Roboto Flex');
    saving.next({ sources: 1, families: 2 });
    fixture.detectChanges();
    expect(get('saved')!.textContent).toContain("not what you've changed since");
  });

  it('keeps the page when the fonts are saved but not read again', () => {
    const { component, click, type, get } = render();
    spyOn(access, 'getFonts').and.returnValue(throwError(() => ({ status: 500 })));
    type('family-name-1', 'House Serif');
    click('save');
    expect(get('saved')).not.toBeNull();
    expect(get('error')!.textContent).toContain("couldn't be read again");
    expect(get('family-name-1')).not.toBeNull();
    expect(component.saving).toBeFalse();
    // It's a new font on the server, with no files.
    expect(component.rows[1].savedName).toBe('House Serif');
    expect(component.rows[1].family.id).toBeUndefined();
    expect(component.rows[1].faces).toEqual([]);
  });

  it('stops saying "Saved." once something changes', () => {
    const { click, type, get } = render();
    const changes = [
      () => type('family-name-0', 'Roboto Flex'), () => click('add-family'), () => click('remove-family-0'),
    ];
    for (const change of changes) {
      click('save');
      expect(get('saved')).not.toBeNull();
      change();
      expect(get('saved')).toBeNull();
    }
  });

  it('a new font can take files once it is saved', () => {
    const { component, click, type } = render();
    click('add-family');
    type('family-name-2', 'Barlow');
    click('save');
    expect(component.rows[2].family.id).toBeTruthy();
    expect(component.rows[2].savedName).toBe('Barlow');
  });

  it('catches two fonts with one name before sending them', () => {
    const save = spyOn(access, 'saveFonts');
    const { click, type, get } = render();
    type('family-name-1', ' Roboto ');
    click('save');
    expect(get('error')!.textContent).toContain('Two fonts are both called "Roboto".');
    expect(save).not.toHaveBeenCalled();
  });

  it("shows the server's reason for refusing a save, and keeps what was typed", () => {
    const { component, click, type, get } = render();
    type('family-name-0', "Ro'boto");
    click('save');
    expect(get('error')!.textContent).toContain('not a usable font family name');
    expect(get('saved')).toBeNull();
    expect(component.rows[0].family.family).toBe("Ro'boto");
    expect(component.saving).toBeFalse();
    expect(branding.refresh).not.toHaveBeenCalled();
  });

  it('links to the page for the look only when told where it is', () => {
    const { fixture, get } = render();
    expect(get('to-theme')).toBeNull();
    fixture.componentRef.setInput('themeLink', '/admin/site-look');
    fixture.detectChanges();
    expect(get('to-theme')!.getAttribute('href')).toBe('/admin/site-look');
  });
});
