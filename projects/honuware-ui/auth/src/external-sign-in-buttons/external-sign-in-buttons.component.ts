import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ExternalSignInProvider } from '../auth.types';

/** What each provider's button says. */
export const EXTERNAL_SIGN_IN_LABELS: Readonly<Record<ExternalSignInProvider, string>> = {
  google: 'Continue with Google',
  microsoft: 'Continue with Microsoft',
};

/**
 * **Continue with Google** and **Continue with Microsoft**, each in its
 * provider's own button style (Google's light button with the four-colour G,
 * Microsoft's light button with the four squares).
 *
 * They are plain links, not provider scripts: the person goes to the studio's
 * shared sign-in address, which sends them on to Google or Microsoft. Nothing
 * from either provider loads on our page, so the security headers stay as they
 * are. Where each link goes is the app's to say through `startUrl`, as the
 * address is the app's own.
 *
 * Shows nothing for an empty `providers` list, so a page can place it without
 * checking the studio's `external_sign_in` setting first.
 */
@Component({
  selector: 'hw-external-sign-in-buttons',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './external-sign-in-buttons.component.html',
  styleUrls: ['./external-sign-in-buttons.component.scss'],
})
export class ExternalSignInButtonsComponent {
  /** The buttons to show, in order. See `externalSignInProvidersFor`. */
  readonly providers = input<readonly ExternalSignInProvider[]>([]);

  /** Where a provider's button leads: the shared address's start URL. */
  readonly startUrl = input.required<(provider: ExternalSignInProvider) => string>();

  protected readonly labels = EXTERNAL_SIGN_IN_LABELS;
}
