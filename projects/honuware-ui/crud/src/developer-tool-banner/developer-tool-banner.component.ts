import { Component, Input } from '@angular/core';

/**
 * The warning at the top of a raw table editor (an app's Manage Data page):
 * what it edits goes straight to the database, with no undo. An app projects
 * a sentence of its own after the message, such as where day-to-day work
 * belongs ("Day-to-day work belongs in Manage Products.").
 *
 * Colours come from the app's status tokens (`--theme-warn-soft`, `-line`,
 * `-strong`) when it defines them, with plain amber otherwise.
 */
@Component({
  selector: 'hw-developer-tool-banner',
  standalone: true,
  templateUrl: './developer-tool-banner.component.html',
  styleUrls: ['./developer-tool-banner.component.scss'],
})
export class DeveloperToolBannerComponent {
  /** The bold lead-in. */
  @Input() title = 'Developer tool:';
  /** What the tool does, after the lead-in. */
  @Input() message = 'this edits the raw data, with no undo.';
}
