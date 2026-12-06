/*
 * @honuware/ui/auth — the auth layer: AuthService + AuthData/permission
 * helpers, the six route guards, the ErrorInterceptor, the login/register/
 * check-email/verify/forgot-password/reset-password pages (selectors `hw-`), the
 * AUTH_ROUTES config token, and the tryTokenLogin bootstrap initializer.
 * Depends on foundation + access.
 */
export { AuthService } from './auth.service';

export {
  DEFAULT_NON_AUTH_DATA,
  hasPermission,
  hasManageData,
  hasManageProducts,
  hasStaffAccess,
  MANAGE_DATA_PERMISSION,
} from './auth.types';
export type { AuthData } from './auth.types';

export { AUTH_ROUTES, DEFAULT_AUTH_ROUTES } from './auth-routes';
export type { AuthRoutes } from './auth-routes';

export {
  AdminGuard,
  AuthGuard,
  ManageDataGuard,
  ManageProductsGuard,
  StaffGuard,
  NoAuthGuard,
} from './auth-guards';

export { ErrorInterceptor } from './error.interceptor';
export type { ParsedHttpErrorResponse } from './error.interceptor';

export { LoginComponent } from './login/login.component';
export { RegisterComponent } from './register/register.component';
export { VerifyComponent } from './verify/verify.component';
export { CheckEmailComponent } from './check-email/check-email.component';
export { ForgotPasswordComponent } from './forgot-password/forgot-password.component';
export { ResetPasswordComponent } from './reset-password/reset-password.component';

export { tryTokenLoginInitializer } from './try-token-login';
