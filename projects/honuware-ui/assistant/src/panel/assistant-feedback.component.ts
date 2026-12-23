import {
  ChangeDetectionStrategy, Component, computed, input, output, signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { ASSISTANT_LONGEST_NOTE, AssistantReplyEntry } from '../assistant.service';
import { AssistantFeedback } from '../assistant.types';

/** Thumbs up or down on a reply, and what went wrong with it. */
@Component({
  selector: 'hw-assistant-feedback',
  standalone: true,
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './assistant-feedback.component.html',
  styleUrls: ['./assistant-feedback.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantFeedbackComponent {
  readonly entry = input.required<AssistantReplyEntry>();
  /** The studio lets its admins read conversations people flag. */
  readonly shareFlagged = input(false);

  readonly rated = output<{ feedback: AssistantFeedback | null; note: string }>();

  protected readonly longestNote = ASSISTANT_LONGEST_NOTE;
  protected readonly noteId = computed(() => `hw-assistant-note-${this.entry().messageId}`);
  /** Only after they press it here: an old thumbs down doesn't ask again. */
  protected readonly asking = signal(false);

  /** Pressing the one that's on takes it back. */
  protected press(thumb: AssistantFeedback): void {
    if (this.entry().savingFeedback) return;
    const feedback = this.entry().feedback === thumb ? null : thumb;
    this.asking.set(feedback === 'down');
    this.rated.emit({ feedback, note: '' });
  }

  protected sendNote(event: Event, note: string): void {
    event.preventDefault();
    if (this.entry().savingFeedback || note.trim() === '') return;
    this.rated.emit({ feedback: 'down', note });
  }
}
