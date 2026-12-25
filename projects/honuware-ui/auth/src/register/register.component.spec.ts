import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RegisterComponent } from './register.component';
import { ActivatedRoute, Params, Router, convertToParamMap } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Observable, Subject, throwError } from 'rxjs';
import { take } from 'rxjs/operators';
import { AuthService } from '../auth.service';
import { AuthData } from '../auth.types';
import { ToastService } from '@honuware/ui/foundation';
import { AUTH_ROUTES, DEFAULT_AUTH_ROUTES } from '../auth-routes';
import { REMEMBERED_RETURN_URL_KEY, readRememberedReturnUrl } from '../remembered-return-url';
import { AuthAccess, LoginInfo, PasswordRules, UserInfo, HONUWARE_AUTH_ACCESS } from '@honuware/ui/access';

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

  const anyPassword: PasswordRules = {
    min_length: 1, max_length: 128, require_mix: false, check_leaked: false,
  };

  // A tiny stateful AuthAccess fake — register stores a user keyed by email,
  // login marks it current, getUserInfo returns it. Just enough of the seam
  // for the register → login round-trip below, with no app network layer.
  function makeFakeAuthAccess(): Pick<AuthAccess, 'register' | 'login' | 'getUserInfo' | 'passwordRules'> {
    const users = new Map<string, UserInfo>();
    let currentEmail = '';
    return {
      // Loose enough for the short passwords here.
      passwordRules: () => of(anyPassword),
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

  describe('the password', () => {
    const page = () => fixture.nativeElement as HTMLElement;
    const button = () => page().querySelector<HTMLButtonElement>('#Register')!;
    const refusal = () => page().querySelector('[data-test="password-refusal"]');
    let registerSpy: jasmine.Spy;
    let toastSpy: jasmine.Spy;

    function render(register: Observable<void>, rules: Observable<PasswordRules>): void {
      registerSpy = jasmine.createSpy('register').and.returnValue(register);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [RegisterComponent],
        providers: [
          AuthService,
          {
            provide: HONUWARE_AUTH_ACCESS,
            useValue: { ...makeFakeAuthAccess(), register: registerSpy, passwordRules: () => rules },
          },
          { provide: Router, useValue: routerSpy },
          activatedRoute(),
        ]
      });
      toastSpy = spyOn(TestBed.inject(ToastService), 'error');
      fixture = TestBed.createComponent(RegisterComponent);
      fixture.detectChanges();
    }

    function type(selector: string, value: string): void {
      const input = page().querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    function refused(field: string, detail: string): Observable<never> {
      return throwError(() => new HttpErrorResponse({
        status: 400,
        error: { type: 'validation_error', title: 'Validation Error', status: 400, detail, field },
      }));
    }

    it('keeps Register waiting for the rules it can check', () => {
      render(of(void 0), of({ ...anyPassword, min_length: 15 }));
      expect(button().disabled).toBeTrue();
      fillAndSubmit(fixture, 'john@example.com');  // Secret123
      expect(page().querySelector('[data-rule="length"] .rules__text')!.textContent)
        .toBe('At least 15 characters');
      expect(button().disabled).toBeTrue();
      // Enter in a field.
      fixture.componentInstance.onRegister();
      expect(registerSpy).not.toHaveBeenCalled();

      type('#password', 'copper lantern walks');
      expect(button().disabled).toBeFalse();
      type('#password2', 'copper lantern walks');
      button().click();
      expect(registerSpy).toHaveBeenCalledOnceWith(
        'John', 'Doe', 'john@example.com', 'copper lantern walks');
    });

    it('knows the name and address typed above it', () => {
      render(of(void 0), of(anyPassword));
      type('#password', 'copper lantern walks');
      for (const field of ['#email', '#first_name', '#last_name']) {
        type(field, 'Lantern');
        expect(button().disabled).withContext(field).toBeTrue();
        type(field, '');
        expect(button().disabled).withContext(field).toBeFalse();
      }
    });

    it('leaves it to the server when the rules cannot be read', () => {
      render(of(void 0), throwError(() => new HttpErrorResponse({ status: 503 })));
      expect(page().querySelector('[data-test="password-rules"]')).toBeNull();
      fillAndSubmit(fixture, 'john@example.com');
      expect(registerSpy).toHaveBeenCalledTimes(1);
      expect(toastSpy).not.toHaveBeenCalled();
    });

    it('shows a refusal under the field, and keeps what was typed', () => {
      const sentence = "That's one of the most common passwords. Please choose another.";
      render(refused('password', sentence), of(anyPassword));
      fillAndSubmit(fixture, 'john@example.com');

      expect(refusal()!.textContent).toBe(sentence);
      expect(toastSpy).not.toHaveBeenCalled();
      expect(routerSpy.navigate).not.toHaveBeenCalled();
      const values = Array.from(page().querySelectorAll('input')).map((input) => input.value);
      expect(values).toEqual(['john@example.com', 'John', 'Doe', 'Secret123', 'Secret123']);
      expect(button().disabled).toBeFalse();

      type('#password', 'Secret1234');
      expect(refusal()).toBeNull();
    });

    it('takes the refusal away while the same password is sent again', () => {
      render(refused('password', 'Please choose another.'), of(anyPassword));
      fillAndSubmit(fixture, 'john@example.com');
      expect(refusal()).not.toBeNull();

      registerSpy.and.returnValue(new Subject<void>());
      button().click();
      fixture.detectChanges();
      expect(registerSpy).toHaveBeenCalledTimes(2);
      expect(refusal()).toBeNull();
    });

    it('tells the browser both fields are for a new password', () => {
      for (const selector of ['#password', '#password2']) {
        expect(page().querySelector(selector)!.getAttribute('autocomplete'))
          .withContext(selector).toBe('new-password');
      }
    });

    it('says any other failure in a toast', () => {
      render(refused('email', 'That address is not one we can write to.'), of(anyPassword));
      fillAndSubmit(fixture, 'john@example.com');
      expect(toastSpy).toHaveBeenCalledOnceWith('That address is not one we can write to.');
      expect(refusal()).toBeNull();
    });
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
  it('marks both password fields as required', () => {
    for (const id of ['password', 'password2']) {
      const field = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`#${id}`)!;
      expect(field.required).withContext(id).toBeTrue();
      expect(field.getAttribute('aria-required')).withContext(id).toBe('true');
      expect(field.closest('mat-form-field')!.querySelector('.mat-mdc-form-field-required-marker'))
        .withContext(id).not.toBeNull();
    }
  });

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
