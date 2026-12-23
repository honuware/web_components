import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NEVER } from 'rxjs';
import {
  HONUWARE_SITE_THEME_ACCESS,
  SiteThemeAccess,
  SiteThemeHttpAccess,
} from '@honuware/ui/access';

import { HonuwareThemingConfig, provideHonuwareTheming } from './provide-honuware-theming';
import { HONUWARE_THEMING_OPTIONS } from './theming-options';

describe('provideHonuwareTheming', () => {
  // A request that never answers, so nothing reaches the page.
  const access = () => ({
    getSiteInfo: jasmine.createSpy('getSiteInfo').and.returnValue(NEVER),
  }) as unknown as SiteThemeAccess & { getSiteInfo: jasmine.Spy };

  function start(config?: HonuwareThemingConfig) {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideHonuwareTheming(config)],
    });
    TestBed.inject(ApplicationInitStatus);
  }

  it('uses the server, and its defaults, when told nothing', () => {
    start({ loadAtStartup: false });
    expect(TestBed.inject(HONUWARE_SITE_THEME_ACCESS)).toBe(TestBed.inject(SiteThemeHttpAccess));
    expect(TestBed.inject(HONUWARE_THEMING_OPTIONS))
      .toEqual({ storageKey: 'honuwareSiteInfo', homeScreenIcon: false });
  });

  it('loads the look as the app starts, and the app starts without waiting for it', async () => {
    const own = access();
    start({ access: own, storageKey: 'provide-spec', homeScreenIcon: true });
    expect(own.getSiteInfo).toHaveBeenCalledTimes(1);
    // Settles, although the request never does.
    await TestBed.inject(ApplicationInitStatus).donePromise;
    expect(TestBed.inject(ApplicationInitStatus).done).toBeTrue();
    expect(TestBed.inject(HONUWARE_THEMING_OPTIONS))
      .toEqual({ storageKey: 'provide-spec', homeScreenIcon: true });
  });

  it('leaves the loading to the app when asked to', () => {
    const own = access();
    start({ access: own, loadAtStartup: false });
    expect(own.getSiteInfo).not.toHaveBeenCalled();
  });
});
