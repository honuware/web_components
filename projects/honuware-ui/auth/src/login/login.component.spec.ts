import { ApplicationRef } from '@angular/core';
import { ComponentFixture, fakeAsync, flush, TestBed, tick } from '@angular/core/testing';
import { LoginComponent } from './login.component';
import { ActivatedRoute, Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { AuthService } from '../auth.service';
import { AUTH_ROUTES, AuthRoutes, DEFAULT_AUTH_ROUTES } from '../auth-routes';
import { REMEMBERED_RETURN_URL_KEY } from '../remembered-return-url';
import { AuthAccess, UserInfo, HONUWARE_AUTH_ACCESS } from '@honuware/ui/access';
import { ToastService } from '@honuware/ui/foundation';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let authAccess: jasmine.SpyObj<AuthAccess>;
  let authService: AuthService;
  let router: Router;

  // The admin profile these assertions pin — the same default the app's
  // ServerAccessMock handed back, reproduced through the narrow AuthAccess
  // seam so this library spec carries no app-network-layer dependency.
  const DEFAULT_USER: UserInfo = {
    person_id: 1,
    first_name: 'Mason',
    last_name: 'Bendixen',
    email: 'masonbendixen@gmail.com',
    created_at: '0',
    roles: ['admin'],
    permissions: [],
    must_change_password: false,
  } as UserInfo;

  function setup(returnUrl?: string, routes?: AuthRoutes): void {
    authAccess = jasmine.createSpyObj<AuthAccess>('AuthAccess', ['login', 'getUserInfo']);
    authAccess.login.and.returnValue(of(void 0));
    authAccess.getUserInfo.and.returnValue(of(DEFAULT_USER));

    const queryParamMap = {
      get: (key: string) => key === 'returnUrl' ? (returnUrl || null) : null,
    };

    TestBed.configureTestingModule({
      imports: [LoginComponent, RouterTestingModule.withRoutes([]), NoopAnimationsModule],
      providers: [
        AuthService,
        { provide: HONUWARE_AUTH_ACCESS, useValue: authAccess },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap } },
        },
        ...(routes ? [{ provide: AUTH_ROUTES, useValue: routes }] : []),
      ],
    });

    fixture = TestBed.createComponent(LoginComponent);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl');

    fixture.detectChanges();
  }

  function fillAndSubmitLogin(): void {
    const emailInput: HTMLInputElement = fixture.nativeElement.querySelector('#email');
    const passwordInput: HTMLInputElement = fixture.nativeElement.querySelector('#password');
    const signInButton: HTMLButtonElement = fixture.nativeElement.querySelector('#signIn');

    emailInput.value = 'masonbendixen@gmail.com';
    emailInput.dispatchEvent(new Event('input'));
    passwordInput.value = 'Secret';
    passwordInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    signInButton.click();
    fixture.detectChanges();
  }

  it('should navigate to "/" after successful login with no returnUrl', () => {
    setup();
    fillAndSubmitLogin();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('should navigate to returnUrl after successful login when returnUrl is provided', () => {
    setup('/shop/event/1');
    fillAndSubmitLogin();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/shop/event/1');
  });

  // Phase 10.2 of the security review: end-to-end behavioural checks
  // that the component goes through sanitizeReturnUrl and refuses to
  // bounce the user to an attacker-supplied destination after login.
  // Unit tests for the pure sanitizer function live below — these
  // pin the wiring inside the component constructor.
  it('returnUrlValidationRejectsAbsoluteUrls: external URL falls back to "/"', () => {
    setup('https://evil.example.com/phish');
    fillAndSubmitLogin();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('returnUrlValidationRejectsProtocolRelative: //evil.com falls back to "/"', () => {
    setup('//evil.example.com/phish');
    fillAndSubmitLogin();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('returnUrlValidationAllowsKnownPath: /my/account passes through unchanged', () => {
    setup('/my/account');
    fillAndSubmitLogin();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/my/account');
  });

  it('after login, AuthService.authData reflects default user info and admin privileges', () => {
    setup();
    fillAndSubmitLogin();

    const data = authService.authData;
    expect(data.isAuth).toBeTrue();
    if (data.isAuth) {
      expect(data.isAdmin).toBeTrue();
      expect(data.firstName).toBe('Mason');
      expect(data.lastName).toBe('Bendixen');
      expect(data.email).toBe('masonbendixen@gmail.com');
      expect(data.roles).toContain('admin');
    }

    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  // Beta feedback 10.15: checking a password takes the server a second or more
  // (a slow hash, on purpose). The button used to stay as it was and take more
  // clicks, each one another sign-in.
  it('shows it is working until the server answers, and takes one sign-in', () => {
    setup();
    const answer = new Subject<void>();
    authAccess.login.and.returnValue(answer.asObservable());
    const page: HTMLElement = fixture.nativeElement;
    const button = page.querySelector<HTMLButtonElement>('#signIn')!;
    expect(button.textContent!.trim()).toBe('Sign in');
    expect(page.querySelector('[data-test="signing-in"]')).toBeNull();

    fillAndSubmitLogin();
    expect(button.disabled).toBeTrue();
    expect(button.textContent!.trim()).toBe('Signing in…');
    expect(page.querySelector('[data-test="signing-in"]')).not.toBeNull();

    // Enter in a field still submits a form whose button is disabled.
    fixture.componentInstance.onSignIn();
    expect(authAccess.login).toHaveBeenCalledTimes(1);

    answer.error(new HttpErrorResponse({ status: 401 }));
    fixture.detectChanges();
    expect(button.disabled).toBeFalse();
    expect(button.textContent!.trim()).toBe('Sign in');
    expect(page.querySelector('[data-test="signing-in"]')).toBeNull();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('is ready again after a sign-in that worked', () => {
    setup();
    fillAndSubmitLogin();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
    expect(fixture.componentInstance.signingIn).toBeFalse();
  });

  // VerifyComponent sends somebody here with "Email verified — please log in.",
  // which stays five seconds: signing in sooner took it to the next page. These
  // use the real toast, and look at what is on the screen.
  describe('a toast still showing', () => {
    const VERIFIED = 'Email verified — please log in.';

    function toastsShowing(): string[] {
      return Array.from(document.querySelectorAll('mat-snack-bar-container'))
        .map((toast) => toast.textContent ?? '');
    }

    /** Lets a toast come or go, in far less than the five seconds it stays. */
    function settle(): void {
      TestBed.inject(ApplicationRef).tick();
      tick(500);
      TestBed.inject(ApplicationRef).tick();
    }

    function showVerifiedToast(): void {
      TestBed.inject(ToastService).success(VERIFIED);
      settle();
      expect(toastsShowing()).toEqual([jasmine.stringContaining(VERIFIED)]);
    }

    /** Signs in, and answers whether the toast was dismissed before the page changed. */
    function signInAndSettle(): boolean {
      const dismiss = spyOn(TestBed.inject(ToastService), 'dismiss').and.callThrough();
      let dismissedFirst = false;
      (router.navigateByUrl as jasmine.Spy).and.callFake(() => {
        dismissedFirst = dismiss.calls.any();
        return Promise.resolve(true);
      });
      fillAndSubmitLogin();
      settle();
      return dismissedFirst;
    }

    it('is gone once they are signed in, before the next page', fakeAsync(() => {
      setup('/my/account');
      showVerifiedToast();

      expect(signInAndSettle()).toBeTrue();

      expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/my/account');
      expect(toastsShowing()).toEqual([]);
      flush();
    }));

    it('is gone before the must-change-password page too', fakeAsync(() => {
      setup('/my/account');
      authAccess.getUserInfo.and.returnValue(of({ ...DEFAULT_USER, must_change_password: true }));
      showVerifiedToast();

      expect(signInAndSettle()).toBeTrue();

      expect(router.navigateByUrl)
        .toHaveBeenCalledOnceWith(DEFAULT_AUTH_ROUTES.mustChangePasswordPath);
      expect(toastsShowing()).toEqual([]);
      flush();
    }));

    it('gives way to the error when sign-in is refused, which stays', fakeAsync(() => {
      setup();
      authAccess.login.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
      const error = spyOn(TestBed.inject(ToastService), 'error').and.callThrough();
      showVerifiedToast();

      signInAndSettle();

      expect(router.navigateByUrl).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledTimes(1);
      const message = error.calls.mostRecent().args[0];
      expect(message).toBeTruthy();
      expect(toastsShowing()).toEqual([jasmine.stringContaining(message)]);
      flush();  // its five seconds
    }));
  });

  // The login page ships in @honuware/ui/auth — it must carry no studio
  // branding (a consumer supplies that via layout/theme), so the template
  // must not hardcode the knottyyoga name. Mirrors the server mail-branding
  // Not(HasSubstr("Knotty Yoga")) assertions.
  it('renders no hardcoded studio branding', () => {
    setup();
    const html = (fixture.nativeElement as HTMLElement).innerHTML.toLowerCase();
    expect(html).not.toContain('knotty');
  });

  // Tap targets: 44px is the smallest box a finger reliably hits (Apple HIG /
  // WCAG 2.5.5). The password eye was 24×24 and the register link 24px tall —
  // found by the knottyyoga app's mobile audit at 375px.
  it('gives the show-password button a 44×44 tap target', () => {
    setup();
    const toggle = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.password-toggle')!;
    const box = toggle.getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  // axe `button-name`: the eye is an icon-only button, so a screen reader had
  // nothing to announce for it.
  it('names the show-password button once, and lets aria-pressed say whether the password is shown', () => {
    setup();
    const toggle = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.password-toggle')!;
    expect(toggle.getAttribute('aria-label')).toBe('Show password');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-label')).toBe('Show password');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });

  it('gives the create-account link a 44px-tall tap target', () => {
    setup();
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('#create-account-link')!;
    expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });

  // Beta feedback 4.5: someone invited by email registers, activates, and
  // signs in on a login page with no returnUrl. They still land on Sharing.
  describe('where registration was headed', () => {
    afterEach(() => localStorage.removeItem(REMEMBERED_RETURN_URL_KEY));

    function registerLink(): URL {
      const link = (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLAnchorElement>('#create-account-link')!;
      return new URL(link.getAttribute('href')!, 'http://localhost');
    }

    it('goes there when the page has no returnUrl, then forgets it', () => {
      localStorage.setItem(REMEMBERED_RETURN_URL_KEY, '/my/sharing');
      setup();
      fillAndSubmitLogin();

      expect(router.navigateByUrl).toHaveBeenCalledWith('/my/sharing');
      expect(localStorage.getItem(REMEMBERED_RETURN_URL_KEY)).toBeNull();
    });

    it('sanitizes the remembered one too', () => {
      for (const hostile of ['https://evil.example.com/phish', '//evil.example.com', '/administer-evil']) {
        TestBed.resetTestingModule();
        localStorage.setItem(REMEMBERED_RETURN_URL_KEY, hostile);
        setup();
        fillAndSubmitLogin();
        expect(router.navigateByUrl).withContext(hostile).toHaveBeenCalledWith('/');
      }
    });

    it('lets a returnUrl on the page win, and still forgets the remembered one', () => {
      localStorage.setItem(REMEMBERED_RETURN_URL_KEY, '/my/sharing');
      setup('/shop/event/1');
      fillAndSubmitLogin();

      expect(router.navigateByUrl).toHaveBeenCalledWith('/shop/event/1');
      expect(localStorage.getItem(REMEMBERED_RETURN_URL_KEY)).toBeNull();
    });

    it('keeps it when sign-in fails, for the next try', () => {
      localStorage.setItem(REMEMBERED_RETURN_URL_KEY, '/my/sharing');
      setup();
      authAccess.login.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
      fillAndSubmitLogin();

      expect(router.navigateByUrl).not.toHaveBeenCalled();
      expect(localStorage.getItem(REMEMBERED_RETURN_URL_KEY)).toBe('/my/sharing');
    });

    it('carries the returnUrl on Create an account', () => {
      setup('/my/sharing');
      const url = registerLink();
      expect(url.pathname).toBe('/register');
      expect(url.searchParams.get('returnUrl')).toBe('/my/sharing');
    });

    it('carries no returnUrl on Create an account without one, or for a hostile one', () => {
      setup();
      expect(registerLink().search).toBe('');

      TestBed.resetTestingModule();
      setup('https://evil.example.com/phish');
      expect(registerLink().search).toBe('');
    });

    it('follows a remapped registerPath', () => {
      setup('/my/sharing', { ...DEFAULT_AUTH_ROUTES, registerPath: '/account/new' });
      expect(registerLink().pathname).toBe('/account/new');
    });
  });

  // Finishing website Phase 11: the way into forgot password.
  describe('Forgot password? link', () => {
    function forgotLink(): HTMLAnchorElement | null {
      return (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLAnchorElement>('#forgot-password-link');
    }

    it('sits beneath the password field and opens the forgot-password page', () => {
      setup();
      const link = forgotLink();
      expect(link).not.toBeNull();
      expect(link!.textContent!.trim()).toBe('Forgot password?');
      expect(link!.getAttribute('href')).toBe(DEFAULT_AUTH_ROUTES.forgotPasswordPath!);

      const passwordField = (fixture.nativeElement as HTMLElement)
        .querySelector('#password')!.closest('mat-form-field')!;
      expect(passwordField.compareDocumentPosition(link!) & Node.DOCUMENT_POSITION_FOLLOWING)
        .toBeTruthy();
      const checkbox = (fixture.nativeElement as HTMLElement).querySelector('#remember')!;
      expect(link!.compareDocumentPosition(checkbox) & Node.DOCUMENT_POSITION_FOLLOWING)
        .toBeTruthy();
    });

    it('follows a remapped forgotPasswordPath', () => {
      setup(undefined, { ...DEFAULT_AUTH_ROUTES, forgotPasswordPath: '/account/forgot' });
      expect(forgotLink()!.getAttribute('href')).toBe('/account/forgot');
    });

    it('is left out when the consumer routes no forgot-password page', () => {
      setup(undefined, { ...DEFAULT_AUTH_ROUTES, forgotPasswordPath: undefined });
      expect(forgotLink()).toBeNull();
    });

    it('has a 44px-tall tap target', () => {
      setup();
      expect(forgotLink()!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    });
  });
});
