export type AuthData =
  | {
      isAuth: false;
    }
  | {
      isAuth: true;
      personId: number;
      firstName: string;
      lastName: string;
      email: string;
      createdAt: string;
      isAdmin: boolean;
      roles: string[];
      permissions: string[];
      mustChangePassword: boolean;
    };

export const DEFAULT_NON_AUTH_DATA: AuthData = {
  isAuth: false,
};

export function hasPermission(authData: AuthData, permission: string): boolean {
  return authData.isAuth && authData.permissions.includes(permission);
}

export function hasManageProducts(authData: AuthData): boolean {
  return (authData.isAuth && authData.isAdmin) || hasPermission(authData, 'manage_products');
}

/**
 * Manage Data, the raw table editor, and the schema behind it. Granted by its
 * own permission (the framework's Developer role holds it), NOT implied by
 * isAdmin: the server answers 403 to an admin without it.
 */
export const MANAGE_DATA_PERMISSION = 'manage_data';

export function hasManageData(authData: AuthData): boolean {
  return hasPermission(authData, MANAGE_DATA_PERMISSION);
}

export function hasStaffAccess(authData: AuthData): boolean {
  return (authData.isAuth && authData.isAdmin)
    || hasPermission(authData, 'instructor')
    || hasPermission(authData, 'admin_portal')
    || hasPermission(authData, 'provider');
}

/** A provider a person can sign in with besides a password. */
export type ExternalSignInProvider = 'google' | 'microsoft';

/**
 * A studio's `external_sign_in` setting: which providers it has turned on.
 * Off by default.
 */
export type ExternalSignInSetting = 'off' | 'google' | 'microsoft' | 'both';

/**
 * The providers a studio's `external_sign_in` setting turns on, in the order
 * their buttons show. Anything that isn't one of the four values (a setting
 * from a newer server, an empty string) is off: a button that goes nowhere is
 * worse than none.
 */
export function externalSignInProvidersFor(
  setting: string | null | undefined,
): ExternalSignInProvider[] {
  switch (setting) {
    case 'google':
      return ['google'];
    case 'microsoft':
      return ['microsoft'];
    case 'both':
      return ['google', 'microsoft'];
    default:
      return [];
  }
}
