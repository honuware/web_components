import { LocationStrategy, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { AssistantService } from '../assistant.service';
import { parseAssistantMarkdown } from './assistant-markdown';

/**
 * A reply's words, with the few marks a reply may use. A link is one only when
 * it goes to a page of the catalog this person was given; any other is its
 * label, as plain text.
 */
@Component({
  selector: 'hw-assistant-text',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './assistant-text.component.html',
  styleUrls: ['./assistant-text.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantTextComponent {
  readonly text = input.required<string>();

  private readonly assistant = inject(AssistantService);
  private readonly location = inject(LocationStrategy);

  protected readonly blocks = computed(() => parseAssistantMarkdown(this.text()));

  protected hrefFor(path: string): string | null {
    return this.assistant.routeFor(path) ? this.location.prepareExternalUrl(path) : null;
  }

  /**
   * Goes through the app's navigation adapter, as the assistant's own page
   * opening does, so a link that changes only the open page's query works too.
   * A click that asks for a new tab is the browser's.
   */
  protected open(event: MouseEvent, path: string): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.assistant.openLink(path);
  }
}
