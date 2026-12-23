import { DOCUMENT } from '@angular/common';
import { Inject, Injectable, Optional } from '@angular/core';
import { BehaviorSubject, Observable, defer, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import {
  HONUWARE_SITE_THEME_ACCESS,
  SiteContent,
  SiteFonts,
  SiteThemeAccess,
} from '@honuware/ui/access';

import { DocumentIcons } from './document-icons';
import { NO_BRANDING, SiteBranding, brandingFrom, readSiteInfo, safeContent } from './site-branding';
import { SiteFontLoader } from './site-font-loader';
import { isSafeThemeValue, isThemeProperty } from './theme-safety';
import { HONUWARE_THEMING_OPTIONS, ThemingOptions } from './theming-options';

/**
 * Puts a site's look on the page: its design values as custom properties on
 * `<html>`, its fonts, icon, tab title and the phone's `theme-color`. Its name,
 * words and images are in {@link config$} for the app to show.
 *
 * `provideHonuwareTheming()` supplies what it needs and calls {@link load} at
 * startup. Without that, it does nothing and `config` is empty.
 */
@Injectable({ providedIn: 'root' })
export class SiteBrandingService {
  private readonly branding = new BehaviorSubject<SiteBranding>(NO_BRANDING);
  private readonly fonts: SiteFontLoader;
  private readonly icons: DocumentIcons;

  /** The properties written on `<html>`, so one that's gone can be taken back. */
  private applied = new Set<string>();
  /** The title the page came with, and the last one written here. */
  private bundledTitle: string | null = null;
  private writtenTitle: string | null = null;
  /** Numbers the requests: only the last one asked may change the page. */
  private asked = 0;

  constructor(
    @Optional() @Inject(HONUWARE_SITE_THEME_ACCESS) private access: SiteThemeAccess | null,
    @Inject(HONUWARE_THEMING_OPTIONS) private options: ThemingOptions,
    @Inject(DOCUMENT) private document: Document,
  ) {
    this.fonts = new SiteFontLoader(document);
    this.icons = new DocumentIcons(document);
  }

  /** The current name, words and images. Replaced whole, so read it each time. */
  get config(): SiteBranding {
    return this.branding.value;
  }

  readonly config$: Observable<SiteBranding> = this.branding.asObservable();

  /**
   * Shows the look this browser saw last time, then asks the server and shows
   * its answer when it comes. It completes at once and never fails: if the
   * server can't be reached, the look already showing stays.
   */
  load(): Observable<void> {
    const remembered = this.remembered();
    if (remembered) this.apply(remembered);
    this.fetch(false, remembered).subscribe();
    return of(void 0);
  }

  /**
   * Asks the server again, past the browser's copy, and shows and remembers the
   * answer. Subscribe to it: that's what sends it. It never fails.
   */
  refresh(): Observable<void> {
    return this.fetch(true, null);
  }

  /**
   * Sets only the custom properties named. An empty value takes one off, so the
   * stylesheet's default shows again.
   */
  applyTheme(theme: Record<string, string>): void {
    this.applyProperties(theme);
    this.applyThemeColor();
  }

  /** Changes only the content slots named. */
  applyContent(content: Partial<SiteContent>): void {
    const current = this.branding.value;
    this.show({ ...current, content: safeContent({ ...current.content, ...content }) });
  }

  /**
   * Loads fonts beside the site's own, for a page that previews them. Each call
   * replaces the fonts of the one before; an empty list removes them.
   */
  applyFonts(fonts: SiteFonts): void {
    this.fonts.show('preview', fonts);
  }

  private fetch(fresh: boolean, showing: string | null): Observable<void> {
    return defer(() => {
      if (!this.access) return of(void 0);
      const request = ++this.asked;
      return this.access.getSiteInfo(fresh ? { fresh: true } : undefined).pipe(
        tap((info) => {
          if (request !== this.asked) return;
          const text = JSON.stringify(info);
          if (text === showing) return;
          if (this.apply(text)) this.remember(text);
        }),
        map(() => void 0),
      );
    }).pipe(
      catchError((error) => {
        console.warn("[theming] The site's look couldn't be loaded; keeping the one showing.", error);
        return of(void 0);
      }),
    );
  }

  /** Shows a whole answer: what it doesn't have goes back to the default. */
  private apply(text: string): boolean {
    const info = readSiteInfo(JSON.parse(text));
    if (!info) return false;
    // Fonts first, so the families the design values name are on their way.
    this.fonts.show('site', info.fonts);
    const gone = new Set(this.applied);
    for (const property of this.applyProperties(info.theme)) gone.delete(property);
    this.applyProperties(Object.fromEntries([...gone].map((property) => [property, ''])));
    this.applyThemeColor();
    this.show(brandingFrom(info));
    return true;
  }

  // setProperty can't end a declaration or start another, whatever the value.
  private applyProperties(theme: Record<string, string>): string[] {
    const style = this.document.documentElement.style;
    const set: string[] = [];
    for (const [property, raw] of Object.entries(theme)) {
      if (!isThemeProperty(property)) continue;
      const value = raw.trim();
      if (!value) {
        style.removeProperty(property);
        this.applied.delete(property);
      } else if (isSafeThemeValue(value)) {
        style.setProperty(property, value);
        this.applied.add(property);
        set.push(property);
      }
    }
    return set;
  }

  // The color a phone paints its own bar with: the header band's, else the
  // brand color. With neither, the page's own tag is left alone.
  private applyThemeColor(): void {
    const style = this.document.defaultView?.getComputedStyle(this.document.documentElement);
    const color = style?.getPropertyValue('--theme-inverse-surface').trim()
      || style?.getPropertyValue('--theme-primary').trim();
    this.icons.setThemeColor(color ?? '');
  }

  private show(branding: SiteBranding): void {
    this.applyTitle(branding.content.site_browser_title || branding.displayName);
    this.icons.setFavicon(branding.content.site_favicon_url ?? '');
    if (this.options.homeScreenIcon) this.icons.setHomeScreenIcon(branding.logoUrl);
    this.branding.next(branding);
  }

  // A page that has set a title of its own keeps it.
  private applyTitle(title: string): void {
    const current = this.document.title;
    this.bundledTitle ??= current;
    if (current !== this.bundledTitle && current !== this.writtenTitle) return;
    this.document.title = title || this.bundledTitle;
    // Read back: the browser tidies the spaces.
    this.writtenTitle = this.document.title;
  }

  // Storage can be missing, full or forbidden, and what's in it can be damaged.
  private remembered(): string | null {
    try {
      const text = this.document.defaultView?.localStorage.getItem(this.options.storageKey);
      return text && readSiteInfo(JSON.parse(text)) ? text : null;
    } catch {
      return null;
    }
  }

  private remember(text: string): void {
    try {
      this.document.defaultView?.localStorage.setItem(this.options.storageKey, text);
    } catch {
      // Not remembered: the next visit starts from the bundled look.
    }
  }
}
