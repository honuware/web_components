import { InjectionToken } from '@angular/core';

export interface ThemingOptions {
  /**
   * The localStorage key the last look is remembered under, so the next visit
   * starts in it. Default `honuwareSiteInfo`.
   */
  storageKey: string;
  /**
   * Point the page's `apple-touch-icon` at the icon the server makes from the
   * logo (`/api/site_icon/192`). Default false: older servers don't have it.
   */
  homeScreenIcon: boolean;
}

export const DEFAULT_THEMING_OPTIONS: ThemingOptions = {
  storageKey: 'honuwareSiteInfo',
  homeScreenIcon: false,
};

export const HONUWARE_THEMING_OPTIONS = new InjectionToken<ThemingOptions>(
  'HONUWARE_THEMING_OPTIONS',
  { providedIn: 'root', factory: () => DEFAULT_THEMING_OPTIONS },
);
