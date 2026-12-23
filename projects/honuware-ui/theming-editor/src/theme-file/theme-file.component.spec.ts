import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { HONUWARE_SITE_THEME_ACCESS, ThemeBundleImportReport } from '@honuware/ui/access';

import { ThemeFileComponent } from './theme-file.component';

function report(overrides: Partial<ThemeBundleImportReport> = {}): ThemeBundleImportReport {
  return {
    ok: true, migrated_from: 0, migrations_applied: [], unknown_keys: [], skipped_sections: [], problems: [],
    changes: { content: 4, tokens: 60, font_families: 2, assets: 3 }, ...overrides,
  };
}

describe('ThemeFileComponent', () => {
  function render() {
    const access = {
      downloadBundle: jasmine.createSpy().and.returnValue(of(new Blob(['PK']))),
      validateBundle: jasmine.createSpy().and.returnValue(of(report())),
      applyBundle: jasmine.createSpy().and.returnValue(of(report())),
    };
    TestBed.configureTestingModule({
      imports: [ThemeFileComponent],
      providers: [{ provide: HONUWARE_SITE_THEME_ACCESS, useValue: access }],
    });
    const fixture = TestBed.createComponent(ThemeFileComponent);
    const component = fixture.componentInstance;
    const applied = jasmine.createSpy('applied');
    component.applied.subscribe(applied);
    fixture.detectChanges();
    const get = (name: string) => fixture.nativeElement.querySelector(`[data-test="${name}"]`) as HTMLElement | null;
    const click = (name: string) => { get(name)!.click(); fixture.detectChanges(); };
    const file = new File(['PK'], 'look.zip');
    const choose = () => {
      const files = new DataTransfer();
      files.items.add(file);
      const input = get('file-input') as HTMLInputElement;
      input.files = files.files;
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    return { fixture, component, access, applied, get, click, choose, file };
  }

  it('downloads the look as a .zip', () => {
    const { click, access } = render();
    const clicked = spyOn(HTMLAnchorElement.prototype, 'click');
    click('file-download');
    expect(access.downloadBundle).toHaveBeenCalledTimes(1);
    const link = clicked.calls.mostRecent().object as HTMLAnchorElement;
    expect(link.download).toBe('site-theme.zip');
    expect(link.href).toMatch(/^blob:/);
  });

  it("says when the download fails, or someone's signed out", () => {
    const { click, access, get } = render();
    access.downloadBundle.and.returnValue(throwError(() => ({ status: 500, error: new Blob() })));
    click('file-download');
    expect(get('download-error')!.textContent).toContain("couldn't be downloaded");
    access.downloadBundle.and.returnValue(throwError(() => ({ status: 401 })));
    click('file-download');
    expect(get('download-error')!.textContent).toContain('Sign in again');
  });

  it('checks a chosen file and shows what it would change, applying nothing until a second click', () => {
    const { choose, click, access, applied, get, file } = render();
    choose();
    expect(access.validateBundle).toHaveBeenCalledOnceWith(file, { strict: false });
    expect(access.applyBundle).not.toHaveBeenCalled();
    expect(get('file-name')!.textContent).toBe('look.zip');
    const text = get('file-report')!.textContent!;
    for (const count of ['4 words', '60 colors', '2 font families', '3 images']) expect(text).toContain(count);
    expect(get('file-skipped')).toBeNull();

    click('file-apply');
    expect(access.applyBundle).toHaveBeenCalledOnceWith(file, { strict: false });
    expect(applied).toHaveBeenCalledTimes(1);
    expect(get('file-report')).toBeNull();
    expect(get('file-result')!.textContent).toContain('Theme applied.');
  });

  it('Cancel applies nothing', () => {
    const { choose, click, access, get } = render();
    choose();
    click('file-cancel');
    expect(get('file-report')).toBeNull();
    expect(get('file-name')).toBeNull();
    expect(access.applyBundle).not.toHaveBeenCalled();
  });

  it('lists what will be skipped and why, and again once applied', () => {
    const { choose, click, access, get } = render();
    const partial = report({
      migrated_from: 1, unknown_keys: ['site_theme_brand'], skipped_sections: ['page_content'],
      problems: [
        { area: 'fonts', item: 'Brandon', reason: 'the file is missing' },
        { area: 'section:home', item: '', reason: 'no such table' },
      ],
    });
    access.validateBundle.and.returnValue(of(partial));
    access.applyBundle.and.returnValue(of(partial));
    choose();
    const expectList = () => {
      const text = get('file-skipped')!.textContent!;
      expect(text).toContain('Fonts, Brandon: the file is missing');
      expect(text).toContain('Page content: no such table');
      expect(text).toContain('site_theme_brand');
      expect(text).toContain('page_content');
      return text;
    };
    expect(get('file-report')!.textContent).toContain('older format');
    expect(expectList()).toContain('will be skipped');
    click('file-apply');
    expect(expectList()).toContain('were skipped');
  });

  it('puts the parts of a problem in words', () => {
    const { component } = render();
    const area = (name: string) => component.area({ area: name, item: '', reason: '' });
    expect(['assets', 'fonts', 'content', 'tokens', 'section:x', 'other'].map(area))
      .toEqual(['Images', 'Fonts', 'Words and links', 'Colors and sizes', 'Page content', 'other']);
  });

  it('checks again when the strict box changes, and only the last check counts', () => {
    const { choose, component, access, fixture, get, file } = render();
    const slow = new Subject<ThemeBundleImportReport>();
    access.validateBundle.and.returnValue(slow);
    choose();
    access.validateBundle.and.returnValue(throwError(() => ({ status: 400, error: { detail: 'Has extras.' } })));
    component.setStrict(true);
    expect(access.validateBundle).toHaveBeenCalledWith(file, { strict: true });
    slow.next(report());
    fixture.detectChanges();
    expect(get('file-report')).toBeNull();
    expect(get('file-error')!.textContent).toContain('Has extras.');
  });

  it("shows the server's reason for refusing a file, and offers nothing to apply", () => {
    const { choose, access, get } = render();
    access.validateBundle.and.returnValue(throwError(() => ({ status: 400, error: { detail: 'Not a zip.' } })));
    choose();
    expect(get('file-error')!.textContent).toContain('Not a zip.');
    expect(get('file-apply')).toBeNull();

    access.validateBundle.and.returnValue(of(report({ ok: false, error: 'Too old.' })));
    choose();
    expect(get('file-error')!.textContent).toContain('Too old.');
    expect(get('file-apply')).toBeNull();
  });

  it('keeps the file ready when applying it fails', () => {
    const { choose, click, access, applied, get } = render();
    access.applyBundle.and.returnValue(throwError(() => ({ status: 500 })));
    choose();
    click('file-apply');
    expect(get('file-error')!.textContent).toContain("couldn't be applied");
    expect(get('file-apply')).not.toBeNull();
    expect(applied).not.toHaveBeenCalled();
  });
});
