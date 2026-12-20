import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ExternalSignInProvider } from '../auth.types';
import { ExternalSignInButtonsComponent } from './external-sign-in-buttons.component';

describe('ExternalSignInButtonsComponent', () => {
  let fixture: ComponentFixture<ExternalSignInButtonsComponent>;

  const startUrl = (provider: ExternalSignInProvider): string =>
    `https://sign-in.example/api/external_sign_in/start?provider=${provider}&site=studio`;

  function setup(providers?: readonly ExternalSignInProvider[]): void {
    TestBed.configureTestingModule({ imports: [ExternalSignInButtonsComponent] });
    fixture = TestBed.createComponent(ExternalSignInButtonsComponent);
    fixture.componentRef.setInput('startUrl', startUrl);
    if (providers !== undefined) {
      fixture.componentRef.setInput('providers', providers);
    }
    fixture.detectChanges();
  }

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function links(): HTMLAnchorElement[] {
    return Array.from(root().querySelectorAll<HTMLAnchorElement>('a.external-button'));
  }

  it('shows nothing when no provider is on', () => {
    setup();
    expect(links().length).toBe(0);
    expect(root().querySelector('.external-sign-in')).toBeNull();
  });

  it('shows nothing for an empty list', () => {
    setup([]);
    expect(links().length).toBe(0);
  });

  it('shows Continue with Google alone, as a link to its start address', () => {
    setup(['google']);
    expect(links().length).toBe(1);
    const link = links()[0];
    expect(link.textContent?.trim()).toBe('Continue with Google');
    expect(link.getAttribute('href')).toBe(startUrl('google'));
    expect(link.id).toBe('external-sign-in-google');
    expect(link.dataset['provider']).toBe('google');
  });

  it('shows Continue with Microsoft alone, as a link to its start address', () => {
    setup(['microsoft']);
    expect(links().length).toBe(1);
    const link = links()[0];
    expect(link.textContent?.trim()).toBe('Continue with Microsoft');
    expect(link.getAttribute('href')).toBe(startUrl('microsoft'));
    expect(link.id).toBe('external-sign-in-microsoft');
  });

  it('shows both in the order given', () => {
    setup(['google', 'microsoft']);
    expect(links().map(l => l.dataset['provider'])).toEqual(['google', 'microsoft']);
    fixture.componentRef.setInput('providers', ['microsoft', 'google']);
    fixture.detectChanges();
    expect(links().map(l => l.dataset['provider'])).toEqual(['microsoft', 'google']);
  });

  it('puts each provider\'s own logo in its button, hidden from a screen reader', () => {
    setup(['google', 'microsoft']);
    const [google, microsoft] = links();
    expect(google.querySelectorAll('svg path').length).toBe(4);
    expect(microsoft.querySelectorAll('svg rect').length).toBe(4);
    for (const link of links()) {
      expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    }
    // The name a screen reader hears is the words, not the logo's.
    expect(google.textContent?.trim()).toBe('Continue with Google');
  });

  it('is plain links: no button, no script, no form', () => {
    setup(['google', 'microsoft']);
    expect(root().querySelector('button')).toBeNull();
    expect(root().querySelector('script')).toBeNull();
    expect(root().querySelector('form')).toBeNull();
    expect(links().every(l => l.hasAttribute('href'))).toBeTrue();
    expect(links().every(l => !l.hasAttribute('onclick'))).toBeTrue();
  });

  it('groups the buttons under a name', () => {
    setup(['google']);
    const group = root().querySelector('[role="group"]');
    expect(group?.getAttribute('aria-label')).toBe('Other ways to sign in');
  });

  it('follows a change of providers', () => {
    setup(['google']);
    fixture.componentRef.setInput('providers', ['microsoft']);
    fixture.detectChanges();
    expect(links().map(l => l.dataset['provider'])).toEqual(['microsoft']);
  });
});
