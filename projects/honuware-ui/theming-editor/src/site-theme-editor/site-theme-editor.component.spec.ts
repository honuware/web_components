import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { HONUWARE_SITE_THEME_ACCESS } from '@honuware/ui/access';
import { MockSiteThemeAccess, MockSiteThemeUser } from '@honuware/ui/testing';
import { SiteBrandingService } from '@honuware/ui/theming';

import { SiteThemeEditorComponent } from './site-theme-editor.component';
import { SiteThemeTabDirective } from './site-theme-tab.directive';

@Component({
  selector: 'hw-spec-host',
  standalone: true,
  imports: [SiteThemeEditorComponent, SiteThemeTabDirective],
  template: `
    <hw-site-theme-editor [hiddenFields]="['site_membership_blurb', 'site_logo_alt']">
      <ng-template hwSiteThemeTab="Pictures"><p data-test="pictures">Mine</p></ng-template>
    </hw-site-theme-editor>`,
})
class HostComponent {}

describe('SiteThemeEditorComponent', () => {
  let access: MockSiteThemeAccess;
  let branding: jasmine.SpyObj<SiteBrandingService>;
  let sheet: HTMLStyleElement;

  beforeEach(() => {
    access = new MockSiteThemeAccess();
    branding = jasmine.createSpyObj<SiteBrandingService>(
      ['applyTheme', 'applyContent', 'refresh'], { config: { displayName: 'Harbor' } as never });
    branding.refresh.and.returnValue(of(void 0));
    sheet = document.createElement('style');
    sheet.textContent = `:root {
      --palette-primary-400: #ed1c26; --theme-primary: var(--palette-primary-400);
      --theme-accent: #0b6e4f; --font-body: "Barlow", sans-serif; --text-base: 1rem;
      --weight-heading: 600; --radius-control: 4px;
    }`;
    document.head.appendChild(sheet);
  });

  afterEach(() => sheet.remove());

  function render<T = SiteThemeEditorComponent>(type: unknown = SiteThemeEditorComponent) {
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(), provideRouter([]),
        { provide: HONUWARE_SITE_THEME_ACCESS, useValue: access },
        { provide: SiteBrandingService, useValue: branding },
      ],
    });
    const fixture = TestBed.createComponent(type as new () => T);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const get = <E extends HTMLElement = HTMLElement>(name: string) =>
      element.querySelector<E>(`[data-test="${name}"]`);
    const tabs = () => Array.from(element.querySelectorAll<HTMLElement>('[role="tab"]'));
    const tab = async (label: string) => {
      tabs().find((t) => t.textContent!.trim() === label)!.click();
      fixture.detectChanges();
      // The tab group says which tab it's on, and fields fill in, a moment later.
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const type_ = (name: string, value: string) => {
      const input = get<HTMLInputElement>(name)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const hex = (key: string, value: string) => {
      const input = get(`color-${key}`)!.querySelector<HTMLInputElement>('[data-test="color-hex"]')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const click = (name: string) => { get(name)!.click(); fixture.detectChanges(); };
    const text = (name: string) => get(name)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    /** Opens a list, and gives what's in it. It opens outside this page's element. */
    const options = async (name: string) => {
      const select = get(name)!;
      select.querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const list = document.getElementById(select.getAttribute('aria-controls')!)!;
      return Array.from(list.querySelectorAll<HTMLElement>('mat-option'));
    };
    return { fixture, component: fixture.componentInstance, element, get, tabs, tab, type: type_, hex, click, text, options };
  }

  const fieldOf = (component: SiteThemeEditorComponent, key: string) =>
    component.themeFields.find((field) => field.key === key)!;

  // ---- loading ----

  it('says it is loading', () => {
    spyOn(access, 'getTheme').and.returnValue(NEVER);
    expect(render().element.querySelector('mat-spinner')).not.toBeNull();
  });

  it("says when it can't load, and tries again", () => {
    const getTheme = spyOn(access, 'getTheme').and.returnValue(throwError(() => ({ status: 500 })));
    const { text, click, tabs } = render();
    expect(text('problem-failed')).toContain("The site's look couldn't be loaded.");
    expect(tabs().length).toBe(0);
    getTheme.and.callThrough();
    click('try-again');
    expect(tabs().length).toBe(5);
  });

  it('shows someone signed out, or a member, a message and no editor', () => {
    const cases: [MockSiteThemeUser, string][] = [['signed-out', 'problem-signed-out'], ['member', 'problem-not-allowed']];
    for (const [user, name] of cases) {
      TestBed.resetTestingModule();
      access.user = user;
      const { get, tabs } = render();
      expect(get(name)).withContext(user).not.toBeNull();
      expect(tabs().length).withContext(user).toBe(0);
      expect(get('save')).withContext(user).toBeNull();
    }
  });

  // ---- tabs and fields ----

  it('has the five tabs, starting on Brand', () => {
    const { tabs, get } = render();
    expect(tabs().map((t) => t.textContent!.trim())).toEqual(['Brand', 'Copy', 'Colors', 'Fonts', 'Theme file']);
    expect(get<HTMLInputElement>('input-site_browser_title')!.placeholder).toBe('');
    expect(get('input-site_hero_headline')).toBeNull();
  });

  it("offers every content field the server has, some with room for lines", async () => {
    const { component, tab, get } = render();
    const offered = [...component.brandFields, ...component.copyFields].map((field) => field.key);
    let all: string[] = [];
    access.getTheme().subscribe((theme) => (all = theme.content.map((field) => field.key)));
    expect(offered.sort()).toEqual(all.sort());
    await tab('Copy');
    expect(get('input-site_about_markdown')!.tagName).toBe('TEXTAREA');
    expect(get('input-site_hero_headline')!.tagName).toBe('INPUT');
  });

  it("leaves out the fields the app hides, and shows the app's own tabs", async () => {
    const { tabs, tab, get, fixture, element } = render<HostComponent>(HostComponent);
    expect(tabs().map((t) => t.textContent!.trim()))
      .toEqual(['Brand', 'Copy', 'Colors', 'Fonts', 'Pictures', 'Theme file']);
    expect(get('input-site_logo_alt')).toBeNull();
    expect(get('input-site_browser_title')).not.toBeNull();
    expect(get('pictures')).toBeNull();

    await tab('Pictures');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(get('pictures')!.textContent).toBe('Mine');
    expect(get('save')).toBeNull();
    await tab('Theme file');
    expect(get('save')).toBeNull();
    expect(element.querySelector('hw-theme-file')).not.toBeNull();
    await tab('Copy');
    expect(get('save')).not.toBeNull();
    expect(get('input-site_membership_blurb')).toBeNull();
  });

  it('never lets a hint run over the field below it', () => {
    const { element, get } = render();
    element.style.width = '320px';
    const hint = get('field-site_favicon_url')!.querySelector('mat-hint')!.getBoundingClientRect();
    expect(hint.height).toBeGreaterThan(20);
    expect(hint.bottom).toBeLessThanOrEqual(get('field-site_favicon_url')!.getBoundingClientRect().bottom + 1);
  });

  it('names no other site, and uses no class from its stylesheet', async () => {
    const { element, tab } = render();
    for (const label of ['Brand', 'Copy', 'Colors', 'Fonts', 'Theme file']) {
      await tab(label);
      expect(element.textContent).withContext(label).not.toMatch(/knotty|yoga|studio|handstand|class pack/i);
      expect(element.querySelector('.din, .din-bold, .din-condensed-bold, .surface-card, .notice, .form-card, .badge')).toBeNull();
    }
  });

  // ---- colors ----

  it("shows the stylesheet's color where none is set, without setting it", async () => {
    access.values['site_theme_primary'] = '';
    const { component, tab, get } = render();
    await tab('Colors');
    const field = fieldOf(component, 'site_theme_primary');
    expect(component.colorOf(field)).toBe('#ed1c26');
    expect(component.values['site_theme_primary']).toBe('');
    expect(get('color-site_theme_primary')!.querySelector<HTMLInputElement>('[data-test="color-hex"]')!.placeholder)
      .toBe('#ed1c26');
    expect(get<HTMLButtonElement>('reset-site_theme_primary')!.disabled).toBeTrue();
  });

  it('reset goes back to the default, not to the value the page has now', async () => {
    document.documentElement.style.setProperty('--theme-accent', '#123456');
    access.values['site_theme_accent'] = '#123456';
    const { component, tab, click } = render();
    await tab('Colors');
    click('reset-site_theme_accent');
    expect(component.values['site_theme_accent']).toBe('');
    expect(component.colorOf(fieldOf(component, 'site_theme_accent'))).toBe('#0b6e4f');
    expect(document.documentElement.style.getPropertyValue('--theme-accent')).toBe('#123456');
    document.documentElement.style.removeProperty('--theme-accent');
  });

  it('shows a change in the samples before it is saved, in every color made from it', async () => {
    access.values['site_theme_primary'] = '';
    const { tab, hex, get } = render();
    await tab('Colors');
    hex('site_theme_palette_primary_400', '#0000ff');
    const sample = get('sample-brand')!;
    expect(getComputedStyle(sample.querySelector('.sample__button')!).backgroundColor).toBe('rgb(0, 0, 255)');
    expect(branding.applyTheme).not.toHaveBeenCalled();
  });

  it("never lets a stored value that isn't a color, length or font reach a sample", async () => {
    access.values['site_theme_primary'] = 'url(https://evil.example/a)';
    access.values['site_theme_palette_primary_400'] = 'url(https://evil.example/b)';
    const { component, tab, get } = render();
    await tab('Colors');
    expect(JSON.stringify(component.sampleStyle)).not.toContain('evil');
    expect(get('sample-brand')!.getAttribute('style')).not.toContain('evil');
    expect(get('sample-palette')!.innerHTML).not.toContain('evil');
  });

  it('leaves out a field whose name is a real CSS property, and never sets it', async () => {
    access.getTheme().subscribe((admin) => {
      const primary = admin.theme.find((f) => f.key === 'site_theme_primary')!;
      spyOn(access, 'getTheme').and.returnValue(of({
        ...admin,
        theme: [...admin.theme, { ...primary, key: 'site_theme_bad', value: 'fixed', css_variable: 'position' }],
      }));
    });
    const setProperty = spyOn(CSSStyleDeclaration.prototype, 'setProperty').and.callThrough();
    const { component, tab, get, element } = render();
    await tab('Colors');
    expect(component.themeFields.length).toBeGreaterThan(0);
    expect(component.themeFields.map((f) => f.key)).not.toContain('site_theme_bad');
    expect(get('color-site_theme_primary')).not.toBeNull();
    expect(get('color-site_theme_bad')).toBeNull();
    const samples = Array.from(element.querySelectorAll<HTMLElement>('.sample'));
    expect(samples.length).toBeGreaterThan(0);
    for (const sample of samples) expect(sample.style.position).toBe('');
    expect(setProperty.calls.allArgs().filter(([name]) => name === 'position')).toEqual([]);
  });

  it('shows the contrast of each color with the one it is paired with', async () => {
    Object.assign(access.values, { site_theme_primary: '#5e2a8c', site_theme_background: '#fbf7f2' });
    const { tab, text, get } = render();
    await tab('Colors');
    expect(text('contrast-site_theme_primary')).toBe('9.01 to 1 with --theme-background');
    expect(get('contrast-site_theme_border')).toBeNull();
    expect(get('contrast-site_theme_palette_primary_400')).toBeNull();
  });

  it('warns when a pair is hard to read, as it is typed, and still saves it', async () => {
    const { tab, hex, text, click } = render();
    await tab('Colors');
    hex('site_theme_accent', '#e8613c');
    hex('site_theme_on_accent', '#ffffff');
    expect(text('contrast-site_theme_on_accent'))
      .toBe('Hard to read: 3.38 to 1, needs 4.5 (with --theme-accent)');
    click('save');
    expect(access.values['site_theme_accent']).toBe('#e8613c');
    hex('site_theme_accent', '#b8401f');
    expect(text('contrast-site_theme_on_accent')).toBe('5.54 to 1 with --theme-accent');
  });

  // ---- fonts ----

  it('names the default font and weight, and shows each role in its font', async () => {
    const { component, tab, get } = render();
    await tab('Fonts');
    expect(component.defaultFontLabel(fieldOf(component, 'site_theme_font_body'))).toBe('Use the default (Barlow)');
    expect(component.defaultWeightLabel(fieldOf(component, 'site_theme_weight_heading')))
      .toBe('Use the default (600 — Semi Bold)');
    expect(get('font-sample-site_theme_font_body')!.style.fontFamily).toContain('Barlow');
    expect(get('font-sample-site_theme_font_heading')!.style.fontFamily).toContain('Georgia');
    expect(get('font-sample-site_theme_font_heading')!.textContent).toBe('Harbor');

    component.set(fieldOf(component, 'site_theme_font_body'), 'Verdana');
    expect(component.roleStack(fieldOf(component, 'site_theme_font_body'))).toBe('"Verdana", sans-serif');
  });

  it("lists the site's fonts each in its own typeface", async () => {
    const { tab, options } = render();
    await tab('Fonts');
    const listed = await options('font-site_theme_font_body');
    expect(listed.map((o) => o.textContent!.trim())).toEqual(['Use the default (Barlow)', 'Georgia', 'Verdana']);
    expect(listed[1].style.fontFamily).toMatch(/^"?Georgia"?, serif$/);
    expect(listed[2].style.fontFamily).toMatch(/^"?Verdana"?, sans-serif$/);
  });

  it("keeps a stored font or weight that isn't listed, as an option of its own", async () => {
    access.values['site_theme_font_body'] = 'Futura';
    access.values['site_theme_weight_heading'] = '650';
    const { tab, options, get } = render();
    await tab('Fonts');
    const fonts = (await options('font-site_theme_font_body')).map((o) => o.textContent!.trim());
    expect(fonts.length).toBe(4);
    expect(fonts[3]).toBe("Futura (not one of the site's fonts)");
    expect(get('font-site_theme_font_body')!.textContent).toContain('Futura');
    const weights = (await options('weight-site_theme_weight_heading')).map((o) => o.textContent!.trim());
    expect(weights.length).toBe(11);
    expect(weights[10]).toBe('650');
  });

  it('adds no option for a stored font and weight that are listed', async () => {
    access.values['site_theme_weight_heading'] = '700';
    const { tab, options } = render();
    await tab('Fonts');
    expect((await options('font-site_theme_font_heading')).length).toBe(3);
    expect((await options('weight-site_theme_weight_heading')).length).toBe(10);
  });

  it('says plainly "Use the default" when the stylesheet has none', () => {
    sheet.remove();
    const { component } = render();
    expect(component.defaultFontLabel(fieldOf(component, 'site_theme_font_body'))).toBe('Use the default');
    expect(component.defaultWeightLabel(fieldOf(component, 'site_theme_weight_heading'))).toBe('Use the default');
  });

  it('says so when the site has no fonts, and links to the page for them only when told where', async () => {
    access.fonts.families = [];
    const { tab, get, fixture } = render();
    await tab('Fonts');
    expect(get('no-fonts')).not.toBeNull();
    expect(get('to-fonts')).toBeNull();
    fixture.componentRef.setInput('fontsLink', '/admin/fonts');
    fixture.detectChanges();
    expect(get('to-fonts')!.getAttribute('href')).toBe('/admin/fonts');
  });

  it('shows and takes sizes in the unit chosen; choosing one changes nothing', async () => {
    access.values['site_theme_text_xl'] = '1.5rem';
    const { component, tab, fixture, type, get } = render();
    await tab('Fonts');
    component.sizeUnit = 'px';
    fixture.detectChanges();
    expect(component.sizeShown(fieldOf(component, 'site_theme_text_xl'))).toBe('24');
    expect(get<HTMLInputElement>('input-site_theme_text_base')!.placeholder).toBe('16');
    expect(component.changed).toEqual([]);
    type('input-site_theme_text_base', '18');
    expect(component.values['site_theme_text_base']).toBe('18px');
  });

  it("doesn't rewrite a size while it's being typed", async () => {
    const { component, tab, type, get, fixture } = render();
    await tab('Fonts');
    for (const text of ['1', '1.', '1.0', '1.05']) {
      type('input-site_theme_text_base', text);
      await fixture.whenStable();
      expect(get<HTMLInputElement>('input-site_theme_text_base')!.value).toBe(text);
    }
    get('input-site_theme_text_base')!.dispatchEvent(new Event('blur'));
    expect(component.values['site_theme_text_base']).toBe('1.05rem');
    expect(component.sizeBeingTyped).toBeNull();
  });

  // ---- saving ----

  it('saves only what changed on this tab, and puts it on the page and in the remembered look', async () => {
    const save = spyOn(access, 'saveTheme').and.callThrough();
    const { type, tab, hex, click, text, get } = render();
    type('input-site_browser_title', 'New title');
    await tab('Colors');
    expect(get<HTMLButtonElement>('save')!.disabled).toBeTrue();
    hex('site_theme_primary', '#0b6e4f');
    expect(text('unsaved')).toBe('1 unsaved change');
    click('save');
    expect(save).toHaveBeenCalledOnceWith({ content: {}, theme: { site_theme_primary: '#0b6e4f' } });
    expect(branding.applyTheme).toHaveBeenCalledOnceWith({ '--theme-primary': '#0b6e4f' });
    expect(branding.refresh).toHaveBeenCalledTimes(1);
    expect(text('saved')).toBe('Saved. Your site is using these changes now.');
    expect(text('unsaved')).toBeNull();

    await tab('Brand');
    expect(text('saved')).toBeNull();
    expect(text('unsaved')).toBe('1 unsaved change');
    click('save');
    expect(branding.applyContent).toHaveBeenCalledWith({ site_browser_title: 'New title' });
  });

  it('a value that was reset is saved empty and taken off the page', async () => {
    const { tab, click } = render();
    await tab('Colors');
    click('reset-site_theme_primary');
    click('save');
    expect(access.values['site_theme_primary']).toBe('');
    expect(branding.applyTheme).toHaveBeenCalledOnceWith({ '--theme-primary': '' });
  });

  it('sends a font by name, and shows it with its fallback', async () => {
    const save = spyOn(access, 'saveTheme').and.callThrough();
    const { component, tab, click, fixture } = render();
    await tab('Fonts');
    component.set(fieldOf(component, 'site_theme_font_body'), 'Georgia');
    fixture.detectChanges();
    click('save');
    expect(save).toHaveBeenCalledOnceWith({ content: {}, theme: { site_theme_font_body: 'Georgia' } });
    expect(branding.applyTheme).toHaveBeenCalledOnceWith({ '--font-body': '"Georgia", serif' });
  });

  it("shows the server's reason for refusing a value, and keeps it to be fixed", async () => {
    const { component, tab, hex, click, text } = render();
    await tab('Colors');
    hex('site_theme_primary', '#12');
    click('save');
    expect(text('error')).toContain('site_theme_primary: not a valid color value.');
    expect(text('saved')).toBeNull();
    expect(component.values['site_theme_primary']).toBe('#12');
    expect(text('unsaved')).toBe('1 unsaved change');
    expect(branding.refresh).not.toHaveBeenCalled();
  });

  it('says to sign in when the sign-in ends before a save', () => {
    const { type, click, text } = render();
    type('input-site_browser_title', 'New');
    access.user = 'signed-out';
    click('save');
    expect(text('error')).toContain('Sign in again');
  });

  it('after a theme file is applied, shows its values and keeps the report up', async () => {
    const { component, tab, element, fixture, get } = render();
    await tab('Theme file');
    const file = new File([JSON.stringify({
      format: 'honuware.site-theme', values: { site_theme_primary: '#010203', other: 'x' },
    })], 'look.zip');
    const files = new DataTransfer();
    files.items.add(file);
    const input = element.querySelector<HTMLInputElement>('[data-test="file-input"]')!;
    input.files = files.files;
    input.dispatchEvent(new Event('change'));
    const until = async (name: string) => {
      for (let i = 0; i < 50 && !get(name); i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        fixture.detectChanges();
      }
      return get(name)!;
    };
    (await until('file-apply')).click();
    expect((await until('file-result')).textContent).toContain('other');
    expect(component.values['site_theme_primary']).toBe('#010203');
    expect(component.values['site_browser_title']).toBe('');
    expect(branding.refresh).toHaveBeenCalledTimes(1);
  });
});
