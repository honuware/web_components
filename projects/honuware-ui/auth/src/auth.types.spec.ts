import {
  AuthData,
  externalSignInProvidersFor,
  hasManageData,
  hasPermission,
  hasManageProducts,
  hasStaffAccess,
  MANAGE_DATA_PERMISSION,
} from './auth.types';

describe('auth.types helpers', () => {
  const unauthData: AuthData = { isAuth: false };

  function makeAuthData(overrides: Partial<{
    isAdmin: boolean;
    permissions: string[];
    roles: string[];
  }> = {}): AuthData {
    return {
      isAuth: true,
      personId: 1,
      firstName: 'Test',
      lastName: 'User',
      email: 'test@test.com',
      createdAt: '2026-01-01',
      isAdmin: overrides.isAdmin ?? false,
      roles: overrides.roles ?? [],
      permissions: overrides.permissions ?? [],
      mustChangePassword: false,
    };
  }

  describe('hasPermission', () => {
    it('should return false for unauthenticated user', () => {
      expect(hasPermission(unauthData, 'manage_products')).toBeFalse();
    });

    it('should return false when user does not have the permission', () => {
      const authData = makeAuthData({ permissions: ['other_permission'] });
      expect(hasPermission(authData, 'manage_products')).toBeFalse();
    });

    it('should return true when user has the permission', () => {
      const authData = makeAuthData({ permissions: ['manage_products'] });
      expect(hasPermission(authData, 'manage_products')).toBeTrue();
    });

    it('should return true when user has the permission among others', () => {
      const authData = makeAuthData({ permissions: ['admin_portal', 'manage_products', 'other'] });
      expect(hasPermission(authData, 'manage_products')).toBeTrue();
    });
  });

  describe('hasManageProducts', () => {
    it('should return false for unauthenticated user', () => {
      expect(hasManageProducts(unauthData)).toBeFalse();
    });

    it('should return false for authenticated user with no permissions and not admin', () => {
      const authData = makeAuthData();
      expect(hasManageProducts(authData)).toBeFalse();
    });

    it('should return true for admin user even without manage_products permission', () => {
      const authData = makeAuthData({ isAdmin: true, roles: ['admin'] });
      expect(hasManageProducts(authData)).toBeTrue();
    });

    it('should return true for non-admin user with manage_products permission', () => {
      const authData = makeAuthData({ permissions: ['manage_products'] });
      expect(hasManageProducts(authData)).toBeTrue();
    });

    it('should return true for admin user who also has manage_products permission', () => {
      const authData = makeAuthData({ isAdmin: true, roles: ['admin'], permissions: ['manage_products'] });
      expect(hasManageProducts(authData)).toBeTrue();
    });
  });

  describe('hasManageData', () => {
    it('is false signed out', () => {
      expect(hasManageData(unauthData)).toBeFalse();
    });

    it('is false for an admin without the permission', () => {
      const authData = makeAuthData({ isAdmin: true, roles: ['admin'], permissions: ['admin_portal'] });
      expect(hasManageData(authData)).toBeFalse();
    });

    it('is true with manage_data, admin or not', () => {
      expect(hasManageData(makeAuthData({ permissions: [MANAGE_DATA_PERMISSION] }))).toBeTrue();
      expect(MANAGE_DATA_PERMISSION).toBe('manage_data');
    });
  });

  describe('hasStaffAccess', () => {
    it('should return false for unauthenticated user', () => {
      expect(hasStaffAccess(unauthData)).toBeFalse();
    });

    it('should return false for authenticated user with no relevant permissions', () => {
      const authData = makeAuthData({ permissions: ['gold_member'] });
      expect(hasStaffAccess(authData)).toBeFalse();
    });

    it('should return true for admin user', () => {
      const authData = makeAuthData({ isAdmin: true });
      expect(hasStaffAccess(authData)).toBeTrue();
    });

    it('should return true for user with instructor permission', () => {
      const authData = makeAuthData({ permissions: ['instructor'] });
      expect(hasStaffAccess(authData)).toBeTrue();
    });

    it('should return true for user with admin_portal permission', () => {
      const authData = makeAuthData({ permissions: ['admin_portal'] });
      expect(hasStaffAccess(authData)).toBeTrue();
    });

    it('should return true for user with provider permission', () => {
      const authData = makeAuthData({ permissions: ['provider'] });
      expect(hasStaffAccess(authData)).toBeTrue();
    });

    it('should return false for user with only manage_products permission', () => {
      const authData = makeAuthData({ permissions: ['manage_products'] });
      expect(hasStaffAccess(authData)).toBeFalse();
    });
  });
});

describe('externalSignInProvidersFor', () => {
  it('shows no button when the setting is off', () => {
    expect(externalSignInProvidersFor('off')).toEqual([]);
  });

  it('shows one button for google or microsoft', () => {
    expect(externalSignInProvidersFor('google')).toEqual(['google']);
    expect(externalSignInProvidersFor('microsoft')).toEqual(['microsoft']);
  });

  it('shows both, google first', () => {
    expect(externalSignInProvidersFor('both')).toEqual(['google', 'microsoft']);
  });

  it('treats a missing or unknown setting as off', () => {
    expect(externalSignInProvidersFor(undefined)).toEqual([]);
    expect(externalSignInProvidersFor(null)).toEqual([]);
    expect(externalSignInProvidersFor('')).toEqual([]);
    expect(externalSignInProvidersFor('github')).toEqual([]);
    expect(externalSignInProvidersFor('Both')).toEqual([]);
  });
});
