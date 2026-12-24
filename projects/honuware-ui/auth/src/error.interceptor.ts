import { Injectable, Inject, Injector } from '@angular/core';
import {
  HttpClient,
  HttpInterceptor,
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpErrorResponse,
} from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { catchError, finalize, map, mergeMap, shareReplay } from 'rxjs/operators';
import { Router } from '@angular/router';
import {
  CSRF_HEADER_NAME,
  ErrorService,
  ErrorTypes,
  HONUWARE_API_BASE,
  ProblemDetails,
  SIGNED_OUT_IS_AN_ANSWER,
  SIGNING_OUT_CAN_WAIT,
  readCsrfCookie,
} from '@honuware/ui/access';
import { AUTH_ROUTES, AuthRoutes } from './auth-routes';
import { AuthService } from './auth.service';

/**
 * Extended HttpErrorResponse that includes parsed ProblemDetails
 */
export interface ParsedHttpErrorResponse extends HttpErrorResponse {
  problemDetails: ProblemDetails;
}

@Injectable()
export class ErrorInterceptor implements HttpInterceptor {
  // Beta feedback 11.3: the one /api/remember in flight. Every request that
  // comes back signed out while it runs waits for the same answer, rather
  // than each spending the remember-me cookie again.
  private remembering: Observable<boolean> | null = null;

  constructor(
    private errorService: ErrorService,
    private router: Router,
    @Inject(AUTH_ROUTES) private authRoutes: AuthRoutes,
    @Inject(HONUWARE_API_BASE) private apiBase: string,
    // HttpClient and AuthService both lead back to the interceptors, so they
    // are looked up when first needed, not injected.
    private injector: Injector
  ) {}

  intercept(
    request: HttpRequest<unknown>,
    next: HttpHandler
  ): Observable<HttpEvent<unknown>> {
    return next.handle(request).pipe(
      catchError((error: HttpErrorResponse) => {
        const problemDetails = this.errorService.parseError(error);
        if (!this.isSignedOut(problemDetails, request)) {
          return this.rethrow(error, problemDetails);
        }

        // Beta feedback 11.3: the session ran out mid-visit. Let the
        // remember-me cookie start a new one and send the request again.
        // Only if that fails is the person signed out and sent to Log In,
        // which brings them back here afterwards.
        return this.rememberOnce().pipe(
          mergeMap((restored) => {
            if (!restored) {
              this.signOut(request);
              return this.rethrow(error, problemDetails);
            }
            return next.handle(this.withCurrentCsrfToken(request)).pipe(
              catchError((retryError: HttpErrorResponse) => {
                const retryDetails = this.errorService.parseError(retryError);
                // Once only: signed out again straight after a fresh
                // session means it won't work this time either.
                if (this.isSignedOut(retryDetails, request)) {
                  this.signOut(request);
                }
                return this.rethrow(retryError, retryDetails);
              })
            );
          })
        );
      })
    );
  }

  // A sign-in problem on an ordinary request. The auth endpoints answer 401
  // as part of their job (wrong password, no remember-me cookie at start-up),
  // and /api/remember is what this calls, so they never trigger it.
  private isSignedOut(problemDetails: ProblemDetails, request: HttpRequest<unknown>): boolean {
    return (
      (problemDetails.type === ErrorTypes.SESSION_EXPIRED ||
        problemDetails.type === ErrorTypes.NOT_AUTHENTICATED) &&
      !this.isAuthEndpoint(request.url)
    );
  }

  // Straight through HttpClient, NOT the app's access layer: that queues
  // requests behind the ones in flight, and those are the ones waiting here.
  private rememberOnce(): Observable<boolean> {
    if (!this.remembering) {
      this.remembering = this.injector
        .get(HttpClient)
        .post(`${this.apiBase}/remember`, null, { withCredentials: true })
        .pipe(
          map(() => true),
          catchError(() => of(false)),
          finalize(() => {
            this.remembering = null;
          }),
          shareReplay(1)
        );
    }
    return this.remembering;
  }

  // /api/remember set a new csrft cookie with the new session; a
  // state-changing request must carry that one or the server refuses it.
  private withCurrentCsrfToken(request: HttpRequest<unknown>): HttpRequest<unknown> {
    if (!request.headers.has(CSRF_HEADER_NAME)) {
      return request;
    }
    const token = readCsrfCookie();
    return token ? request.clone({ setHeaders: { [CSRF_HEADER_NAME]: token } }) : request;
  }

  private signOut(request: HttpRequest<unknown>): void {
    // Even signing out would change the page they are on.
    if (request.context.get(SIGNING_OUT_CAN_WAIT)) {
      return;
    }
    this.injector.get(AuthService).clearSignIn();
    // Nobody may have been signed in at all, and the page has something to say
    // to them itself.
    if (!request.context.get(SIGNED_OUT_IS_AN_ANSWER)) {
      this.sendToLogIn();
    }
  }

  private sendToLogIn(): void {
    const loginPath = this.authRoutes.loginPath;
    const here = this.router.url;
    // Back to this page after signing in; Log In checks it against
    // AUTH_ROUTES.returnUrlAllowlist.
    if (here && here !== '/' && !here.startsWith(loginPath)) {
      this.router.navigate([loginPath], { queryParams: { returnUrl: here } });
    } else {
      this.router.navigate([loginPath]);
    }
  }

  private rethrow(
    error: HttpErrorResponse,
    problemDetails: ProblemDetails
  ): Observable<never> {
    // Create extended error with parsed problem details
    const parsedError = Object.assign(error, {
      problemDetails,
    }) as ParsedHttpErrorResponse;
    return throwError(() => parsedError);
  }

  private isAuthEndpoint(url: string): boolean {
    // The forgot-password pair serve someone who isn't signed in; a 401 from
    // them must not bounce that person to the login page they just left.
    const authEndpoints = [
      '/api/login', '/api/register', '/api/me', '/api/remember',
      '/api/forgot_password', '/api/reset_password',
    ];
    return authEndpoints.some((endpoint) => url.includes(endpoint));
  }
}
