import { TestBed } from '@angular/core/testing';
import {
  HTTP_INTERCEPTORS,
  HttpClient,
  HttpHeaders,
  provideHttpClient,
  withInterceptorsFromDi,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router } from '@angular/router';

import { ErrorInterceptor, ParsedHttpErrorResponse } from './error.interceptor';
import { AuthService } from './auth.service';
import { ErrorTypes, HONUWARE_AUTH_ACCESS, LiveHttpAccess, ProblemDetails, UserInfo, VideoHttpAccess } from '@honuware/ui/access';
import { AUTH_ROUTES, AuthRoutes, DEFAULT_AUTH_ROUTES } from './auth-routes';

describe('ErrorInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let routerSpy: jasmine.SpyObj<Router>;
  let authService: AuthService;

  // Configure a fresh TestBed. `currentUrl` is the page the person is on;
  // `routesOverride` proves the redirect target is token-driven.
  function configure(currentUrl = '/my/account', routesOverride?: AuthRoutes): void {
    routerSpy = jasmine.createSpyObj<Router>('Router', ['navigate'], { url: currentUrl });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useClass: ErrorInterceptor, multi: true },
        { provide: Router, useValue: routerSpy },
        // AuthService needs one; the interceptor only calls clearSignIn.
        { provide: HONUWARE_AUTH_ACCESS, useValue: {} },
        ...(routesOverride ? [{ provide: AUTH_ROUTES, useValue: routesOverride }] : []),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    authService.updateAuthData({
      person_id: 4, first_name: 'Kit', last_name: 'Member', email: 'kit@example.com',
      created_at: '0', roles: [], permissions: [],
    } as UserInfo);
  }

  afterEach(() => {
    httpMock.verify();
    document.cookie = 'csrft=;path=/;expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  function problem(type: string, status: number): ProblemDetails {
    return { type, title: 'Test error', status, detail: 'test detail' };
  }

  const signedOut = problem(ErrorTypes.NOT_AUTHENTICATED, 401);

  interface Outcome {
    value?: unknown;
    error?: ParsedHttpErrorResponse;
  }

  function get(url: string): Outcome {
    const outcome: Outcome = {};
    http.get(url).subscribe({
      next: (v) => (outcome.value = v),
      error: (err: ParsedHttpErrorResponse) => (outcome.error = err),
    });
    return outcome;
  }

  function flushError(url: string, body: ProblemDetails | string, status: number): void {
    httpMock.expectOne(url).flush(body, { status, statusText: 'Error' });
  }

  function answerRemember(ok: boolean): void {
    const remember = httpMock.expectOne('/api/remember');
    expect(remember.request.method).toBe('POST');
    expect(remember.request.withCredentials).toBeTrue();
    if (ok) {
      remember.flush(null);
    } else {
      remember.flush(signedOut, { status: 401, statusText: 'Unauthorized' });
    }
  }

  // --- Beta feedback 11.3: a 401 mid-visit -------------------------------

  it('lets the remember-me cookie start a new session and sends the request again', () => {
    configure();
    const outcome = get('/api/get_user_info');
    flushError('/api/get_user_info', signedOut, 401);
    answerRemember(true);
    httpMock.expectOne('/api/get_user_info').flush({ first_name: 'Kit' });

    expect(outcome.value).toEqual({ first_name: 'Kit' });
    expect(outcome.error).toBeUndefined();
    expect(routerSpy.navigate).not.toHaveBeenCalled();
    expect(authService.authData.isAuth).toBeTrue();
  });

  it('does the same for an expired session', () => {
    configure();
    const outcome = get('/api/my_bookings');
    flushError('/api/my_bookings', problem(ErrorTypes.SESSION_EXPIRED, 401), 401);
    answerRemember(true);
    httpMock.expectOne('/api/my_bookings').flush([]);

    expect(outcome.value).toEqual([]);
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  // Beta feedback 11.11: the generic table reads (Manage Products' lists) now
  // answer a signed-out request 401, not 400, so they are restored too. The
  // repeated request carries the same body.
  it('restores a session that ran out on a generic table read and repeats it', () => {
    configure('/manage/subscriptions');
    const body = { table_name: 'subscriptions', column_name: 'id', asc: true, page_size: 0, page: 0, filter_pairs: [] };
    const outcome: Outcome = {};
    http.post('/api/get_filtered_table_rows', body).subscribe({
      next: (v) => (outcome.value = v),
      error: (err: ParsedHttpErrorResponse) => (outcome.error = err),
    });
    flushError('/api/get_filtered_table_rows', signedOut, 401);
    answerRemember(true);
    const repeated = httpMock.expectOne('/api/get_filtered_table_rows');
    expect(repeated.request.body).toEqual(body);
    repeated.flush({ sortedColumnNames: ['id'], dataTable: [['1']], totalCount: 1 });

    expect(outcome.value).toEqual({ sortedColumnNames: ['id'], dataTable: [['1']], totalCount: 1 });
    expect(outcome.error).toBeUndefined();
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  it('signs the person out and sends them to Log In, with a way back, when the cookie cannot', () => {
    configure('/my/account?tab=2');
    const outcome = get('/api/get_user_info');
    flushError('/api/get_user_info', problem(ErrorTypes.SESSION_EXPIRED, 401), 401);
    answerRemember(false);

    expect(authService.authData.isAuth).toBeFalse();
    expect(routerSpy.navigate).toHaveBeenCalledOnceWith(
      [DEFAULT_AUTH_ROUTES.loginPath], { queryParams: { returnUrl: '/my/account?tab=2' } });
    // The caller still hears about the original failure.
    expect(outcome.error?.problemDetails.type).toBe(ErrorTypes.SESSION_EXPIRED);
  });

  it('tries only once: signed out again after the new session goes to Log In', () => {
    configure();
    const outcome = get('/api/get_user_info');
    flushError('/api/get_user_info', signedOut, 401);
    answerRemember(true);
    flushError('/api/get_user_info', signedOut, 401);

    httpMock.expectNone('/api/remember');
    expect(routerSpy.navigate).toHaveBeenCalledOnceWith(
      [DEFAULT_AUTH_ROUTES.loginPath], { queryParams: { returnUrl: '/my/account' } });
    expect(outcome.error?.problemDetails.type).toBe(ErrorTypes.NOT_AUTHENTICATED);
    expect(authService.authData.isAuth).toBeFalse();
  });

  it('passes on any other failure of the repeated request without signing out', () => {
    configure();
    const outcome = get('/api/get_user_info');
    flushError('/api/get_user_info', signedOut, 401);
    answerRemember(true);
    flushError('/api/get_user_info', problem(ErrorTypes.INTERNAL_ERROR, 500), 500);

    expect(outcome.error?.problemDetails.type).toBe(ErrorTypes.INTERNAL_ERROR);
    expect(routerSpy.navigate).not.toHaveBeenCalled();
    expect(authService.authData.isAuth).toBeTrue();
  });

  it('asks /api/remember once for every request signed out at the same moment', () => {
    configure();
    const first = get('/api/get_user_info');
    const second = get('/api/my_bookings');
    flushError('/api/get_user_info', signedOut, 401);
    flushError('/api/my_bookings', signedOut, 401);
    answerRemember(true); // expectOne: a second call would fail here
    httpMock.expectOne('/api/get_user_info').flush({ ok: 1 });
    httpMock.expectOne('/api/my_bookings').flush({ ok: 2 });

    expect(first.value).toEqual({ ok: 1 });
    expect(second.value).toEqual({ ok: 2 });
  });

  it('asks again for a later sign-in problem once the first answer is in', () => {
    configure();
    get('/api/get_user_info');
    flushError('/api/get_user_info', signedOut, 401);
    answerRemember(true);
    httpMock.expectOne('/api/get_user_info').flush({});

    get('/api/my_bookings');
    flushError('/api/my_bookings', signedOut, 401);
    answerRemember(true);
    httpMock.expectOne('/api/my_bookings').flush([]);
  });

  it('sends the repeated change with the CSRF token the new session set', () => {
    configure();
    http.post('/api/set_user_info', { first_name: 'Kit' }, {
      headers: new HttpHeaders({ 'X-CSRF-Token': 'old-token' }),
    }).subscribe();
    flushError('/api/set_user_info', signedOut, 401);
    // What /api/remember's Set-Cookie leaves in the browser.
    document.cookie = 'csrft=new-token;path=/';
    answerRemember(true);

    const repeated = httpMock.expectOne('/api/set_user_info');
    expect(repeated.request.headers.get('X-CSRF-Token')).toBe('new-token');
    expect(repeated.request.body).toEqual({ first_name: 'Kit' });
    repeated.flush(null);
  });

  it('leaves a request that had no CSRF token without one', () => {
    configure();
    document.cookie = 'csrft=new-token;path=/';
    get('/api/get_user_info');
    flushError('/api/get_user_info', signedOut, 401);
    answerRemember(true);

    const repeated = httpMock.expectOne('/api/get_user_info');
    expect(repeated.request.headers.has('X-CSRF-Token')).toBeFalse();
    repeated.flush({});
  });

  it('adds no way back from the home page or Log In itself', () => {
    configure('/');
    get('/api/get_user_info');
    flushError('/api/get_user_info', signedOut, 401);
    answerRemember(false);
    expect(routerSpy.navigate).toHaveBeenCalledOnceWith([DEFAULT_AUTH_ROUTES.loginPath]);

    TestBed.resetTestingModule();
    configure('/login?returnUrl=%2Fmy');
    get('/api/get_user_info');
    flushError('/api/get_user_info', signedOut, 401);
    answerRemember(false);
    expect(routerSpy.navigate).toHaveBeenCalledOnceWith([DEFAULT_AUTH_ROUTES.loginPath]);
  });

  // --- The auth endpoints answer 401 as part of their job ----------------

  it('neither remembers nor redirects for a 401 from an auth endpoint', () => {
    configure();
    for (const url of [
      '/api/login', '/api/me', '/api/remember', '/api/register',
      '/api/forgot_password', '/api/reset_password',
    ]) {
      const outcome = get(url);
      flushError(url, problem(ErrorTypes.SESSION_EXPIRED, 401), 401);
      expect(outcome.error?.problemDetails.status).toBe(401);
    }
    httpMock.expectNone('/api/remember');
    expect(routerSpy.navigate).not.toHaveBeenCalled();
    expect(authService.authData.isAuth).toBeTrue();
  });

  // --- A request that asks whether anybody is signed in ------------------

  it('signs out but goes nowhere for a request that takes signed out as an answer', () => {
    configure('/live/3');
    let error: ParsedHttpErrorResponse | undefined;
    TestBed.inject(LiveHttpAccess).getLiveParticipation(3).subscribe({ error: (e) => (error = e) });
    flushError('/api/live_participation/3', signedOut, 401);
    answerRemember(false);
    expect(error?.status).toBe(401);
    expect(authService.authData.isAuth).toBeFalse();
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  it('still starts a new session for one, and goes nowhere if that does not help', () => {
    configure('/live/3');
    let answers = 0;
    let errors = 0;
    const ask = () => TestBed.inject(LiveHttpAccess).getLiveParticipation(3)
      .subscribe({ next: () => answers++, error: () => errors++ });
    ask();
    flushError('/api/live_participation/3', signedOut, 401);
    answerRemember(true);
    httpMock.expectOne('/api/live_participation/3').flush({ participation: null });
    expect(answers).toBe(1);

    ask();
    flushError('/api/live_participation/3', signedOut, 401);
    answerRemember(true);
    flushError('/api/live_participation/3', signedOut, 401);
    expect(errors).toBe(1);
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  it('leaves somebody signed in and where they are when the place in their video cannot be saved', () => {
    configure('/videos/7');
    const videos = TestBed.inject(VideoHttpAccess);
    const errors: number[] = [];
    const save = () => videos.saveVideoProgress(7, 15000).subscribe({ error: ({ status }) => errors.push(status) });
    save();
    flushError('/api/video_progress', signedOut, 401);
    answerRemember(false);
    save();
    flushError('/api/video_progress', problem(ErrorTypes.SESSION_EXPIRED, 401), 401);
    answerRemember(true);
    flushError('/api/video_progress', signedOut, 401);
    expect(errors).toEqual([401, 401]);
    expect(authService.authData.isAuth).toBeTrue();
    expect(routerSpy.navigate).not.toHaveBeenCalled();

    // What they ask for themselves still sends them to Log In.
    videos.saveVideo(7).subscribe({ error: () => undefined });
    flushError('/api/video_save', signedOut, 401);
    answerRemember(false);
    expect(authService.authData.isAuth).toBeFalse();
    expect(routerSpy.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { returnUrl: '/videos/7' } });
  });

  // --- Everything else passes straight through --------------------------

  it('does not redirect for non-auth errors and attaches parsed problemDetails', () => {
    configure();
    const outcome = get('/api/add_item');
    flushError('/api/add_item', problem(ErrorTypes.VALIDATION_ERROR, 400), 400);
    httpMock.expectNone('/api/remember');
    expect(routerSpy.navigate).not.toHaveBeenCalled();
    expect(outcome.error?.problemDetails.type).toBe(ErrorTypes.VALIDATION_ERROR);
    expect(outcome.error?.problemDetails.status).toBe(400);
  });

  it('parses legacy non-RFC7807 error bodies into problemDetails', () => {
    configure();
    const outcome = get('/api/add_item');
    flushError('/api/add_item', 'plain text failure', 500);
    expect(outcome.error?.problemDetails.type).toBe(ErrorTypes.INTERNAL_ERROR);
    expect(outcome.error?.problemDetails.detail).toBe('plain text failure');
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  // The redirect target is token-driven: a consumer that mounts login at a
  // different path gets bounced there, not to '/login'.
  it('honors an overridden AUTH_ROUTES.loginPath', () => {
    configure('/my/account', { ...DEFAULT_AUTH_ROUTES, loginPath: '/sign-in' });
    get('/api/get_user_info');
    flushError('/api/get_user_info', problem(ErrorTypes.SESSION_EXPIRED, 401), 401);
    answerRemember(false);
    expect(routerSpy.navigate).toHaveBeenCalledOnceWith(
      ['/sign-in'], { queryParams: { returnUrl: '/my/account' } });
  });
});
