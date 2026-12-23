import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

import { AssistantCardEntry } from '../assistant.service';

/** A change the assistant wants to make, which happens only once Confirm is pressed. */
@Component({
  selector: 'hw-assistant-card',
  standalone: true,
  imports: [MatButtonModule],
  templateUrl: './assistant-card.component.html',
  styleUrls: ['./assistant-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantCardComponent {
  readonly entry = input.required<AssistantCardEntry>();
  /** False while a turn is on its way. */
  readonly canAnswer = input(true);

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  protected readonly titleId = computed(() => `hw-assistant-card-${this.entry().actionId}`);

  protected readonly statusText = computed(() => {
    const { state, message } = this.entry();
    switch (state) {
      case 'waiting': return '';
      case 'working': return 'Working on it…';
      case 'done': return message || 'Done';
      case 'failed': return message || "The site wouldn't do this.";
      case 'cancelled': return 'Cancelled';
      case 'expired': return 'This has expired. Ask again if you still want it.';
      case 'closed': return message;
    }
  });
}
