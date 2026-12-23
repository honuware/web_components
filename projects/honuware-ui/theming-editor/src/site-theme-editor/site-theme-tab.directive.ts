import { Directive, Input, TemplateRef } from '@angular/core';

/**
 * A tab of the app's own in `hw-site-theme-editor`, built when it's opened:
 *
 * ```html
 * <hw-site-theme-editor>
 *   <ng-template hwSiteThemeTab="Pictures"><app-pictures /></ng-template>
 * </hw-site-theme-editor>
 * ```
 */
@Directive({ selector: 'ng-template[hwSiteThemeTab]', standalone: true })
export class SiteThemeTabDirective {
  @Input({ required: true, alias: 'hwSiteThemeTab' }) label!: string;

  constructor(readonly template: TemplateRef<unknown>) {}
}
