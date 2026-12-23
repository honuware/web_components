import { resolveThemeValues } from './theme-values';

describe('resolveThemeValues', () => {
  const root = document.documentElement;
  let sheet: HTMLStyleElement;
  let before: string;

  beforeEach(() => {
    before = root.style.cssText;
    sheet = document.createElement('style');
    sheet.textContent = ':root { --spec-step: #111111; --spec-role: var(--spec-step); }';
    document.head.appendChild(sheet);
  });

  afterEach(() => {
    sheet.remove();
    root.style.cssText = before;
  });

  const resolve = (overrides: Record<string, string>) =>
    resolveThemeValues(document, ['--spec-step', '--spec-role', '--spec-none'], overrides);

  it("gives the stylesheet's values, not the ones the page has set", () => {
    root.style.setProperty('--spec-role', '#222222');
    expect(resolve({})).toEqual({
      '--spec-step': '#111111', '--spec-role': '#111111', '--spec-none': '',
    });
  });

  it('follows a role to the step it points at', () => {
    expect(resolve({ '--spec-step': '#333333' })['--spec-role']).toBe('#333333');
  });

  it('leaves the page as it was', () => {
    root.style.setProperty('--spec-role', '#222222');
    root.style.setProperty('--spec-other', '1');
    const styles = document.head.querySelectorAll('style').length;
    resolve({ '--spec-step': '#333333' });
    expect(root.style.getPropertyValue('--spec-role')).toBe('#222222');
    expect(root.style.getPropertyValue('--spec-other')).toBe('1');
    expect(root.style.getPropertyValue('--spec-step')).toBe('');
    expect(document.head.querySelectorAll('style').length).toBe(styles);
  });

  it("never sets a value that isn't safe", () => {
    expect(resolve({ '--spec-step': 'url(https://evil.example)' })['--spec-step']).toBe('#111111');
  });
});
