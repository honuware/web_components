import { Injectable, Inject } from '@angular/core';
import { BehaviorSubject, Observable, defer, of, throwError, timer } from 'rxjs';
import { catchError, map, mergeMap, retry, tap } from 'rxjs/operators';
import {
  AuthData,
  DEFAULT_NON_AUTH_DATA,
} from './auth.types';
import { AuthAccess, LoginInfo, UserInfo, SetUserInfo, UpdateUserPasswordInfo, PasswordRules, HONUWARE_AUTH_ACCESS } from '@honuware/ui/access';

/** How long start-up waits before asking the server a second time. */
export const STARTUP_RETRY_DELAY_MS = 1000;

/**
 * Calls the server, and on a failure that ISN'T a 401 calls it once more
 * after STARTUP_RETRY_DELAY_MS. A 401 is an answer (not signed in), so it
 * passes straight through. `call` is invoked per attempt, so the retry sends
 * a new request.
 */
function retryOnceUnlessSignedOut<T>(call: () => Observable<T>): Observable<T> {
  return defer(call).pipe(
    retry({
      count: 1,
      delay: (err) =>
        err?.status === 401 ? throwError(() => err) : timer(STARTUP_RETRY_DELAY_MS),
    })
  );
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private _authDataSubject = new BehaviorSubject<AuthData>(
    DEFAULT_NON_AUTH_DATA
  );
  public get authData$(): Observable<AuthData> {
    return this._authDataSubject.asObservable();
  }
  public get authData(): AuthData {
    return this._authDataSubject.value;
  }

  constructor(
    @Inject(HONUWARE_AUTH_ACCESS) private authAccess: AuthAccess,
  ) {}

  public updateAuthData(userInfo: UserInfo): void {
    const isAdmin = (userInfo.roles || []).includes('admin');
    const updated: AuthData = {
      isAuth: true,
      personId: userInfo.person_id,
      firstName: userInfo.first_name,
      lastName: userInfo.last_name,
      email: userInfo.email,
      createdAt: userInfo.created_at,
      roles: userInfo.roles,
      permissions: userInfo.permissions,
      isAdmin: isAdmin,
      mustChangePassword: userInfo.must_change_password ?? false,
    };
    this._authDataSubject.next(updated);
  }

  public setUserInfo(firstName: string, lastName: string, email: string): Observable<void> {
    const body: SetUserInfo = {
      first_name: firstName,
      last_name: lastName,
      email: email
    };

    return this.authAccess.setUserInfo(body).pipe(
      mergeMap(() => this.authAccess.getUserInfo()),
      tap((ui: UserInfo) => this.updateAuthData(ui)),
      map(() => void 0)
    );
  }

  public doSetUserInfo(firstName: string, lastName: string, email: string): void {
    this.setUserInfo(firstName, lastName, email).subscribe();
  }

  public updateUserPassword(oldPassword: string, newPassword: string): Observable<void> {
    const body: UpdateUserPasswordInfo = {
      old_password: oldPassword,
      new_password: newPassword,
    };
    return this.authAccess.updateUserPassword(body);
  }

  public doUpdateUserPassword(oldPassword: string, newPassword: string): void {
    this.updateUserPassword(oldPassword, newPassword).subscribe();
  }

  public tryTokenLogin(): Observable<boolean> {
    // Path A: the session cookie is still good. Path B (a 401): the
    // remember-me cookie mints a new session, which /api/me then confirms.
    // Beta feedback 11.3: any OTHER failure of /api/me or /api/remember (a
    // 5xx, a dropped connection, a 429) is tried once more before giving up:
    // a blip at start-up is no reason to show someone as signed out.
    return retryOnceUnlessSignedOut(() => this.authAccess.me()).pipe(
      catchError((err) =>
        err?.status === 401
          ? retryOnceUnlessSignedOut(() => this.authAccess.remember()).pipe(
              mergeMap(() => this.authAccess.me())
            )
          : throwError(() => err)
      ),
      mergeMap(() => this.authAccess.getUserInfo()),
      tap((ui) => this.updateAuthData(ui)),
      map(() => true),
      catchError(() => of(false))
    );
  }

  /**
   * Beta feedback 11.3: forget who is signed in, without calling the server
   * (its session is already gone). ErrorInterceptor calls this when a request
   * comes back 401 and the remember-me cookie can't restore the sign-in.
   */
  public clearSignIn(): void {
    if (this.authData.isAuth) {
      this._authDataSubject.next(DEFAULT_NON_AUTH_DATA);
    }
  }

  public login(
    email: string,
    password: string,
    remember: boolean
  ): Observable<void> {
    const body: LoginInfo = { email, password, remember };
    return this.authAccess.login(body).pipe(
      mergeMap(() =>
        this.authAccess.getUserInfo().pipe(
          tap((ui) => this.updateAuthData(ui)),
          map(() => void 0)
        )
      )
    );
  }

  public logout(): Observable<void> {
    return this.authAccess.logout().pipe(
      tap(() => this._authDataSubject.next(DEFAULT_NON_AUTH_DATA))
    );
  }

  public register(
    firstName: string,
    lastName: string,
    email: string,
    password: string
  ): Observable<void> {
    return this.authAccess.register(firstName, lastName, email, password);
  }

  // Phase 3.3 of the security review: the SPA's /verify route lands
  // here. The verification email's link points at the SPA, which calls
  // this and then immediately scrubs the URL via history.replaceState.
  public verify(email: string, secret: string): Observable<void> {
    return this.authAccess.verify(email, secret);
  }

  // Forgot password: the first asks for a reset link, the second uses it.
  public forgotPassword(email: string): Observable<void> {
    return this.authAccess.forgotPassword(email);
  }

  public resetPassword(email: string, secret: string, newPassword: string): Observable<void> {
    return this.authAccess.resetPassword(email, secret, newPassword);
  }

  /** What the server asks of a new password. */
  public passwordRules(): Observable<PasswordRules> {
    return this.authAccess.passwordRules();
  }
}
