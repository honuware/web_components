import { Observable } from 'rxjs';

// The framework auth/account surface of the server (honuware_platform's
// session + account endpoints). AuthService and the auth pages inject
// HONUWARE_AUTH_ACCESS (see access-tokens.ts) instead of the full
// ServerAccess. Signatures are verbatim from ServerAccess, which extends this
// interface — the compiler enforces that the app implementation stays a
// superset.

export interface UserInfo {
  person_id: number;
  first_name: string;
  last_name: string;
  email: string;
  created_at: string;
  roles: string[];
  permissions: string[];
  must_change_password?: boolean;
}

export interface SetUserInfo {
  first_name: string;
  last_name: string;
  email: string;
}

export interface LoginInfo {
  email: string;
  password: string;
  remember: boolean;
}

export interface UpdateUserPasswordInfo {
  old_password: string;
  new_password: string;
}

/** What the server asks of a password somebody chooses. */
export interface PasswordRules {
  /** In characters, as Unicode counts them (code points). */
  min_length: number;
  max_length: number;
  /** Whether it needs an upper-case letter, a number and a symbol. */
  require_mix: boolean;
  /** Whether the server looks the password up among those leaked elsewhere. */
  check_leaked: boolean;
}

export interface AuthAccess {
  register(firstName: string, lastName: string, email: string, password: string): Observable<void>;
  // POST /api/verify with `{ email, secret }`. Phase 3.3 of the security
  // review: the verification email points at the SPA, which calls this.
  verify(email: string, secret: string): Observable<void>;
  login(loginInfo: LoginInfo): Observable<void>;
  logout(): Observable<void>;
  me(): Observable<void>;
  remember(): Observable<void>;
  getUserInfo(): Observable<UserInfo>;
  setUserInfo(userInfo: SetUserInfo): Observable<void>;
  updateUserPassword(passwordInfo: UpdateUserPasswordInfo): Observable<void>;
  // POST /api/forgot_password with `{ email }`. Succeeds whether or not the
  // address has an account — the server never says which.
  forgotPassword(email: string): Observable<void>;
  // POST /api/reset_password with `{ email, secret, new_password }`, from the
  // link the forgot-password mail carries.
  resetPassword(email: string, secret: string, newPassword: string): Observable<void>;
  // GET /api/password_rules, open to anyone: the server's rules for a new
  // password, so a page can show them before anything is sent.
  passwordRules(): Observable<PasswordRules>;
}
