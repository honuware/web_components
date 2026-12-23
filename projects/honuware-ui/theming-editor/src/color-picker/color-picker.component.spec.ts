import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { ColorPickerComponent } from './color-picker.component';
import { CSS_COLOR_GROUPS, CSS_COLOR_NAMES, resolveCssColor } from './css-color-names';

describe('resolveCssColor', () => {
  it('turns a name, a short hex or capitals into the full hex', () => {
    expect(resolveCssColor('red')).toBe('#ff0000');
    expect(resolveCssColor('rebeccapurple')).toBe('#663399');
    expect(resolveCssColor('#ED1C26')).toBe('#ed1c26');
    expect(resolveCssColor('#f00')).toBe('#ff0000');
  });

  it("is empty for anything the browser doesn't know as a color", () => {
    for (const text of ['not-a-color', '', '   ', '#12', 'url(x)']) {
      expect(resolveCssColor(text)).withContext(text).toBe('');
    }
  });

  it('knows every listed name, so none is a typo', () => {
    expect(CSS_COLOR_NAMES.length).toBeGreaterThan(100);
    for (const name of CSS_COLOR_NAMES) {
      expect(resolveCssColor(name)).withContext(name).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('answers a color it has met without asking the browser again', () => {
    resolveCssColor('teal');
    const fillStyle = spyOnProperty(CanvasRenderingContext2D.prototype, 'fillStyle', 'set').and.callThrough();
    resolveCssColor('teal');
    expect(fillStyle).not.toHaveBeenCalled();
  });

  it('makes one canvas at most', () => {
    const create = spyOn(document, 'createElement').and.callThrough();
    for (let i = 0; i < 20; i++) resolveCssColor(`#${(0x13a000 + i).toString(16)}`);
    expect(create.calls.allArgs().filter(([tag]) => tag === 'canvas').length).toBeLessThanOrEqual(1);
  });
});

describe('ColorPickerComponent', () => {
  let fixture: ComponentFixture<ColorPickerComponent>;
  let component: ColorPickerComponent;
  let emitted: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ColorPickerComponent], providers: [provideNoopAnimations()],
    });
    fixture = TestBed.createComponent(ColorPickerComponent);
    component = fixture.componentInstance;
    emitted = [];
    component.valueChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();
  });

  const get = <T extends HTMLElement>(name: string) =>
    fixture.nativeElement.querySelector(`[data-test="${name}"]`) as T;
  const inputs = (name: string, value: string) => {
    const input = get<HTMLInputElement>(name);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const openNames = async () => {
    get('color-names-trigger').click();
    fixture.detectChanges();
    await fixture.whenStable();
    return Array.from(document.querySelectorAll<HTMLElement>('[data-test="color-name"]'));
  };

  it('gives the hex picked on the wheel', () => {
    inputs('color-wheel', '#0b6e4f');
    expect(emitted).toEqual(['#0b6e4f']);
    expect(get<HTMLInputElement>('color-hex').value).toBe('#0b6e4f');
  });

  it('keeps what is typed as it is, and makes it a full hex when done', () => {
    inputs('color-hex', '#ED1C2');
    inputs('color-hex', 'teal');
    expect(emitted).toEqual(['#ED1C2', 'teal']);
    get('color-hex').dispatchEvent(new Event('blur'));
    expect(emitted.at(-1)).toBe('#008080');
  });

  it("leaves text that isn't a color for the server to refuse", () => {
    inputs('color-hex', 'nope');
    get('color-hex').dispatchEvent(new Event('blur'));
    expect(emitted).toEqual(['nope']);
  });

  it('shows the default without choosing it, and black when there is none', () => {
    expect(component.effective).toBe('#000000');
    fixture.componentRef.setInput('placeholder', '#ed1c26');
    fixture.detectChanges();
    expect(get<HTMLInputElement>('color-wheel').value).toBe('#ed1c26');
    expect(get<HTMLInputElement>('color-hex').value).toBe('');
    fixture.componentRef.setInput('value', '#0b6e4f');
    expect(component.effective).toBe('#0b6e4f');
    expect(emitted).toEqual([]);
  });

  it('builds the named colors only when their menu opens, each named', async () => {
    expect(document.querySelector('[data-test="color-name"]')).toBeNull();
    const chips = await openNames();
    expect(chips.length).toBe(CSS_COLOR_GROUPS.reduce((n, group) => n + group.names.length, 0));
    const red = chips.find((chip) => chip.getAttribute('aria-label') === 'red')!;
    expect(red.style.backgroundColor).toBe('rgb(255, 0, 0)');
    red.click();
    expect(emitted).toEqual(['#ff0000']);
  });

  it('puts the keyboard on the first named color, and Tab stays in the menu', async () => {
    const chips = await openNames();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(chips[0]);
    chips[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', keyCode: 9, bubbles: true }));
    fixture.detectChanges();
    expect(document.querySelector('[data-test="color-name"]')).not.toBeNull();
  });

  it('labels each part, and turns them all off', async () => {
    fixture.componentRef.setInput('ariaLabel', '--theme-primary');
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    for (const name of ['color-wheel', 'color-names-trigger', 'color-hex']) {
      expect(get(name).getAttribute('aria-label')).withContext(name).toContain('--theme-primary');
      expect(get<HTMLInputElement>(name).disabled).withContext(name).toBeTrue();
    }
  });
});
