/*
 * @honuware/ui/theming — a site's look on the page: provideHonuwareTheming(),
 * and SiteBrandingService, which applies the colors, fonts, icon and title and
 * hands the app its site's name, words and images. Every visitor downloads
 * this, so it has no Angular Material in it; the pages that edit a look are
 * @honuware/ui/theming-editor.
 */
export { SiteBrandingService } from './site-branding.service';
export type { SiteBranding } from './site-branding';
export { provideHonuwareTheming } from './provide-honuware-theming';
export type { HonuwareThemingConfig } from './provide-honuware-theming';
export { HONUWARE_THEMING_OPTIONS } from './theming-options';
export type { ThemingOptions } from './theming-options';
export {
  isSafeFontFamily,
  isSafeFontUrl,
  isSafeImageUrl,
  isSafeThemeValue,
  isThemeProperty,
} from './theme-safety';
