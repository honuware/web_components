import {
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';
import { HONUWARE_SITE_THEME_ACCESS, SiteThemeAccess, SiteThemeHttpAccess } from '@honuware/ui/access';

import { SiteBrandingService } from './site-branding.service';
import { DEFAULT_THEMING_OPTIONS, HONUWARE_THEMING_OPTIONS, ThemingOptions } from './theming-options';

export interface HonuwareThemingConfig extends Partial<ThemingOptions> {
  /**
   * Where the look comes from. Default: the honuware server's own endpoints.
   * `MockSiteThemeAccess` (`@honuware/ui/testing`) works with no server.
   */
  access?: SiteThemeAccess;
  /** Show the site's look as the app starts. Default true; false leaves `load()` to the app. */
  loadAtStartup?: boolean;
}

/**
 * Turns on theming: the app starts in its site's look, and the pages in
 * `@honuware/ui/theming-editor` can change it. It's separate from
 * `provideHonuwareAccess()`, so an app without it is unchanged.
 */
export function provideHonuwareTheming(config: HonuwareThemingConfig = {}): EnvironmentProviders {
  const options: ThemingOptions = {
    storageKey: config.storageKey ?? DEFAULT_THEMING_OPTIONS.storageKey,
    homeScreenIcon: config.homeScreenIcon ?? DEFAULT_THEMING_OPTIONS.homeScreenIcon,
  };
  return makeEnvironmentProviders([
    config.access
      ? { provide: HONUWARE_SITE_THEME_ACCESS, useValue: config.access }
      : { provide: HONUWARE_SITE_THEME_ACCESS, useExisting: SiteThemeHttpAccess },
    { provide: HONUWARE_THEMING_OPTIONS, useValue: options },
    config.loadAtStartup === false
      ? []
      : provideAppInitializer(() => inject(SiteBrandingService).load()),
  ]);
}
