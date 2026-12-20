import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RegisterComponent } from './register.component';
import { ActivatedRoute, Params, Router, convertToParamMap } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Observable, Subject, throwError } from 'rxjs';
import { take } from 'rxjs/operators';
import { AuthService } from '../auth.service';
import { AuthData } from '../auth.types';
import { AUTH_ROUTES, DEFAULT_AUTH_ROUTES } from '../auth-routes';
import { REMEMBERED_RETURN_URL_KEY, readRememberedReturnUrl } from '../remembered-return-url';
import { AuthAccess, LoginInfo, UserInfo, HONUWARE_AUTH_ACCESS } from '@honuware/ui/access';

/** The page's route, with the query string an invitation link would carry. */
function activatedRoute(params: Params = {}) {
  return {
    provide: ActivatedRoute,
    useValue: { snapshot: { queryParamMap: convertToParamMap(params) } },
  };
}

describe('RegisterComponent', () => {
  let component: RegisterComponent;
  let fixture: ComponentFixture<RegisterComponent>;
  let authService: AuthService;
  let routerSpy: jasmine.SpyObj<Router>;

  afterEach(() => localStorage.removeItem(REMEMBERED_RETURN_URL_KEY));

  // A tiny stateful AuthAccess fake — register stores a user keyed by email,
  // login marks it current, getUserInfo returns it. Just enough of the seam
  // for the register → login round-trip below, with no app network layer.
  function makeFakeAuthAccess(): Pick<AuthAccess, 'register' | 'login' | 'getUserInfo'> {
    const users = new Map<string, UserInfo>();
    let currentEmail = '';
    return {
      register(firstName: string, lastName: string, email: string): Observable<void> {
        users.set(email, {
          person_id: users.size + 1,
          first_name: firstName,
          last_name: lastName,
          email,
          created_at: '0',
          roles: [],
          permissions: [],
          must_change_password: false,
        } as UserInfo);
        return of(void 0);
      },
      login(info: LoginInfo): Observable<void> {
        currentEmail = info.email;
        return of(void 0);
      },
      getUserInfo(): Observable<UserInfo> {
        const user = users.get(currentEmail);
        if (!user) throw new Error(`no registered user for ${currentEmail}`);
        return of(user);
      },
    };
  }

  beforeEach(async () => {
    routerSpy = jasmine.createSpyObj('Router', ['navigate']);

    await TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        AuthService,
        { provide: HONUWARE_AUTH_ACCESS, useValue: makeFakeAuthAccess() },
        { provide: Router, useValue: routerSpy },
        activatedRoute(),
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(RegisterComponent);
    component = fixture.componentInstance;
    authService = TestBed.inject(AuthService);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // Ships in @honuware/ui/auth — no hardcoded studio branding in the template.
  it('renders no hardcoded studio branding', () => {
    const html = (fixture.nativeElement as HTMLElement).innerHTML.toLowerCase();
    expect(html).not.toContain('knotty');
  });

  function fillAndSubmit(target: ComponentFixture<RegisterComponent>, email: string): void {
    const page: HTMLElement = target.nativeElement;
    const values: Record<string, string> = {
      '#email': email, '#first_name': 'John', '#last_name': 'Doe',
      '#password': 'Secret123', '#password2': 'Secret123',
    };
    for (const [selector, value] of Object.entries(values)) {
      const input = page.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    target.detectChanges();
    page.querySelector<HTMLButtonElement>('#Register')!.click();
    target.detectChanges();
  }

  it('should navigate to the check-email page, carrying the address, on successful register', () => {
    const emailInput: HTMLInputElement = fixture.nativeElement.querySelector('#email');
    const firstNameInput: HTMLInputElement = fixture.nativeElement.querySelector('#first_name');
    const lastNameInput: HTMLInputElement = fixture.nativeElement.querySelector('#last_name');
    const passwordInput: HTMLInputElement = fixture.nativeElement.querySelector('#password');
    const password2Input: HTMLInputElement = fixture.nativeElement.querySelector('#password2');
    const registerButton: HTMLButtonElement = fixture.nativeElement.querySelector('#Register');

    emailInput.value = 'john@example.com';
    emailInput.dispatchEvent(new Event('input'));
    firstNameInput.value = 'John';
    firstNameInput.dispatchEvent(new Event('input'));
    lastNameInput.value = 'Doe';
    lastNameInput.dispatchEvent(new Event('input'));
    passwordInput.value = 'Secret123';
    passwordInput.dispatchEvent(new Event('input'));
    password2Input.value = 'Secret123';
    password2Input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    registerButton.click();
    fixture.detectChanges();

    expect(routerSpy.navigate).toHaveBeenCalledWith(
      ['/check-email'], { state: { email: 'john@example.com' } });
  });

  // An app whose AuthRoutes predates checkEmailPath (CommunityFinder supplies
  // its own object) keeps the old behaviour: straight to the login page.
  it('goes straight to login when no check-email page is configured', () => {
    TestBed.resetTestingModule();
    const routesWithoutCheckEmail = { ...DEFAULT_AUTH_ROUTES };
    delete routesWithoutCheckEmail.checkEmailPath;
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        AuthService,
        { provide: HONUWARE_AUTH_ACCESS, useValue: makeFakeAuthAccess() },
        { provide: Router, useValue: routerSpy },
        { provide: AUTH_ROUTES, useValue: routesWithoutCheckEmail },
        activatedRoute(),
      ]
    });
    const legacyFixture = TestBed.createComponent(RegisterComponent);
    legacyFixture.detectChanges();
    fillAndSubmit(legacyFixture, 'john@example.com');

    expect(routerSpy.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('does not navigate anywhere when registration fails', () => {
    const failingAccess = makeFakeAuthAccess();
    failingAccess.register = () => throwError(() => new HttpErrorResponse({ status: 400 }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        AuthService,
        { provide: HONUWARE_AUTH_ACCESS, useValue: failingAccess },
        { provide: Router, useValue: routerSpy },
        activatedRoute({ returnUrl: '/my/sharing' }),
      ]
    });
    const failingFixture = TestBed.createComponent(RegisterComponent);
    failingFixture.detectChanges();
    fillAndSubmit(failingFixture, 'john@example.com');

    // "Check your email" after a failed registration would send people to
    // wait for a message that is never coming.
    expect(routerSpy.navigate).not.toHaveBeenCalled();
    // Nor is a later sign-in steered anywhere.
    expect(readRememberedReturnUrl()).toBeNull();
  });

  // Beta feedback 10.15: the server takes a second or more to store a password
  // (a slow hash, on purpose). The button now says so, and a second submit
  // while it waits sends nothing.
  it('shows it is working until the server answers, and takes one request', () => {
    const answer = new Subject<void>();
    const pendingAccess = makeFakeAuthAccess();
    const registerSpy = jasmine.createSpy('register').and.returnValue(answer.asObservable());
    pendingAccess.register = registerSpy;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        AuthService,
        { provide: HONUWARE_AUTH_ACCESS, useValue: pendingAccess },
        { provide: Router, useValue: routerSpy },
        activatedRoute(),
      ]
    });
    const pendingFixture = TestBed.createComponent(RegisterComponent);
    pendingFixture.detectChanges();
    const page: HTMLElement = pendingFixture.nativeElement;
    const button = page.querySelector<HTMLButtonElement>('#Register')!;
    expect(button.textContent!.trim()).toBe('Register');

    fillAndSubmit(pendingFixture, 'john@example.com');
    expect(button.disabled).toBeTrue();
    expect(button.textContent!.trim()).toBe('Registering…');
    expect(page.querySelector('[data-test="registering"]')).not.toBeNull();

    // Enter in a field still submits a form whose button is disabled.
    pendingFixture.componentInstance.onRegister();
    expect(registerSpy).toHaveBeenCalledTimes(1);

    answer.error(new HttpErrorResponse({ status: 400 }));
    pendingFixture.detectChanges();
    expect(button.disabled).toBeFalse();
    expect(button.textContent!.trim()).toBe('Register');
    expect(page.querySelector('[data-test="registering"]')).toBeNull();
  });

  // Beta feedback 4.5: an invitation email links to
  // /register?email=…&returnUrl=/my/sharing. The address is filled in, and the
  // first sign-in after activating goes to Sharing.
  describe('coming from an invitation', () => {
    function createWith(params: Params): ComponentFixture<RegisterComponent> {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [RegisterComponent],
        providers: [
          AuthService,
          { provide: HONUWARE_AUTH_ACCESS, useValue: makeFakeAuthAccess() },
          { provide: Router, useValue: routerSpy },
          activatedRoute(params),
        ]
      });
      const invitedFixture = TestBed.createComponent(RegisterComponent);
      invitedFixture.detectChanges();
      return invitedFixture;
    }

    it('fills in the address the invitation was sent to', async () => {
      const invitedFixture = createWith({ email: 'kit+yoga@example.com', returnUrl: '/my/sharing' });
      await invitedFixture.whenStable();
      const emailInput: HTMLInputElement = invitedFixture.nativeElement.querySelector('#email');
      expect(emailInput.value).toBe('kit+yoga@example.com');
      expect(invitedFixture.componentInstance.form.get('email')!.valid).toBeTrue();
    });

    it('leaves the address empty without one', () => {
      expect(component.form.get('email')!.value).toBe('');
    });

    it('remembers where they were going once they have registered', () => {
      const invitedFixture = createWith({ returnUrl: '/my/sharing' });
      expect(readRememberedReturnUrl()).toBeNull();  // not before they register

      fillAndSubmit(invitedFixture, 'kit@example.com');

      expect(readRememberedReturnUrl()).toBe('/my/sharing');
      expect(routerSpy.navigate).toHaveBeenCalledWith(
        ['/check-email'], { state: { email: 'kit@example.com' } });
    });

    it('never remembers a hostile returnUrl', () => {
      for (const hostile of ['https://evil.example.com/phish', '//evil.example.com', '/\\evil.example.com',
                             '/administer-evil', 'javascript:alert(1)']) {
        localStorage.setItem(REMEMBERED_RETURN_URL_KEY, '/my/older');
        const invitedFixture = createWith({ returnUrl: hostile });
        fillAndSubmit(invitedFixture, 'kit@example.com');
        // Sanitized to '/', which forgets the older one too.
        expect(readRememberedReturnUrl()).withContext(hostile).toBeNull();
      }
    });

    it('forgets an older return URL when this registration has none', () => {
      localStorage.setItem(REMEMBERED_RETURN_URL_KEY, '/my/older');
      fillAndSubmit(fixture, 'john@example.com');
      expect(readRememberedReturnUrl()).toBeNull();
    });
  });

  it('fills form, submits, navigates to check-email, then login updates authData with registered values', (done) => {
    const emailInput: HTMLInputElement = fixture.nativeElement.querySelector('#email');
    const firstNameInput: HTMLInputElement = fixture.nativeElement.querySelector('#first_name');
    const lastNameInput: HTMLInputElement = fixture.nativeElement.querySelector('#last_name');
    const passwordInput: HTMLInputElement = fixture.nativeElement.querySelector('#password');
    const password2Input: HTMLInputElement = fixture.nativeElement.querySelector('#password2');
    const registerButton: HTMLButtonElement = fixture.nativeElement.querySelector('#Register');

    const email = 'alice@example.com';
    const firstName = 'Alice';
    const lastName = 'Smith';
    const password = 'Secret123';

    emailInput.value = email;
    emailInput.dispatchEvent(new Event('input'));
    firstNameInput.value = firstName;
    firstNameInput.dispatchEvent(new Event('input'));
    lastNameInput.value = lastName;
    lastNameInput.dispatchEvent(new Event('input'));
    passwordInput.value = password;
    passwordInput.dispatchEvent(new Event('input'));
    password2Input.value = password;
    password2Input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    registerButton.click();
    fixture.detectChanges();

    expect(routerSpy.navigate).toHaveBeenCalledWith(['/check-email'], { state: { email } });

    // Now simulate login and check authData$
    authService.login(email, password, false).subscribe({
      next: () => {
        authService.authData$.pipe(take(1)).subscribe((data: AuthData) => {
          expect(data.isAuth).toBeTrue();
          if (data.isAuth) {
            expect(data.email).toBe(email);
            expect(data.firstName).toBe(firstName);
            expect(data.lastName).toBe(lastName);
          }
          done();
        });
      },
      error: () => fail('login should succeed after register')
    });
  });

  it('should only show mismatch error when both password fields are dirty and not matching', () => {
    const passwordInput: HTMLInputElement = fixture.nativeElement.querySelector('#password');
    const password2Input: HTMLInputElement = fixture.nativeElement.querySelector('#password2');

    // Only first is dirty
    passwordInput.value = 'abc';
    passwordInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.showPasswordMismatch()).toBeFalse();

    // Now both dirty but mismatch
    password2Input.value = 'xyz';
    password2Input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.showPasswordMismatch()).toBeTrue();

    // Make them match
    password2Input.value = 'abc';
    password2Input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.showPasswordMismatch()).toBeFalse();
  });

  // Both show/hide-password eyes were 24×24 — under the 44px a finger needs
  // (found by the knottyyoga app's mobile audit at 375px).
  it('gives both show-password buttons a 44×44 tap target', () => {
    const toggles = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.password-toggle'));
    expect(toggles.length).toBe(2);
    for (const toggle of toggles) {
      const box = toggle.getBoundingClientRect();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });

  // axe `button-name`: the eyes are icon-only buttons, so a screen reader had
  // nothing to announce for them.
  it('names both show-password buttons once, and lets aria-pressed say whether the password is shown', () => {
    const toggles = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.password-toggle'));
    expect(toggles.length).toBe(2);
    for (const toggle of toggles) {
      expect(toggle.getAttribute('aria-label')).toBe('Show password');
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
    }

    toggles[0].click();
    fixture.detectChanges();

    for (const toggle of toggles) {
      expect(toggle.getAttribute('aria-label')).toBe('Show password');
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
    }
  });
});
