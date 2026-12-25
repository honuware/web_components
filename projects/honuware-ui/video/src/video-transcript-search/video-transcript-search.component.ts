import { ChangeDetectionStrategy, Component, booleanAttribute, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HONUWARE_VIDEO_ACCESS, VideoTranscriptMatches } from '@honuware/ui/access';

import { markSpokenWords } from '../spoken-words';
import { formatVideoTime } from '../video-time';

// The videos themselves come after these, so only the first few show until asked.
const SHOWN_AT_FIRST = 5;

/**
 * Where a search's words are said in the videos: each line with its words
 * marked, the video it's in and its time, as a link that opens the video there.
 * The link is the watch page with the second in `t`, which the page gives
 * `hw-video-watch` as `startAt`. The server answers only with videos the visitor
 * may watch.
 *
 * Give it a search that somebody has finished typing: the server is asked for
 * each one, and counts those that find nothing.
 */
@Component({
  selector: 'hw-video-transcript-search',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  templateUrl: './video-transcript-search.component.html',
  styleUrls: ['./video-transcript-search.component.scss'],
})
export class HwVideoTranscriptSearchComponent {
  /** Nothing shows without one. */
  readonly search = input.required<string>();
  /** The site's page for one video, which a line links to with the video's ID after it. */
  readonly watchPage = input('/videos');
  /** The list beside this one is narrowed by filters, which the lines aren't: it then says so. */
  readonly filtered = input(false, { transform: booleanAttribute });

  /** The search, trimmed; empty when there is no word in it. */
  protected readonly asked = computed(() => (/[\p{L}\p{N}]/u.test(this.search()) ? this.search().trim() : ''));
  protected readonly problem = signal('');
  protected readonly showAll = signal(false);
  private readonly found = signal<VideoTranscriptMatches | null>(null);

  private readonly lines = computed(() => (this.found()?.items ?? []).map((item) => ({
    video: item.video,
    language: item.language,
    second: Math.floor(item.start_ms / 1000),
    time: formatVideoTime(item.start_ms / 1000),
    parts: markSpokenWords(item.text, this.asked(), true),
  })));
  protected readonly lineCount = computed(() => this.lines().length);
  protected readonly canShowMore = computed(() => this.lineCount() > SHOWN_AT_FIRST);
  protected readonly shown = computed(() => (this.showAll() ? this.lines() : this.lines().slice(0, SHOWN_AT_FIRST)));
  /** Read out as it changes. */
  protected readonly countText = computed(() => {
    const found = this.found();
    if (this.problem()) {
      return '';
    }
    if (!found) {
      return 'Searching what is said…';
    }
    if (found.items.length === 0) {
      return 'No spoken words match.';
    }
    return found.total > found.items.length
      ? `${found.total} lines match. These are the first ${found.items.length}: add a word to find fewer.`
      : found.total === 1 ? '1 line matches.' : `${found.total} lines match.`;
  });

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly attempt = signal(0);

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const asked = this.asked();
      this.found.set(null);
      this.problem.set('');
      this.showAll.set(false);
      if (!asked) {
        return;
      }
      const subscription = this.access.searchVideoTranscripts(asked).subscribe({
        next: (found) => this.found.set(found),
        // A refused search, such as one that's too long, says what is wrong with it.
        error: (error) => this.problem.set(
          (error?.status === 400 && error.error?.detail) || "What is said in the videos couldn't be searched."),
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }

  protected tryAgain(): void {
    this.attempt.update((attempt) => attempt + 1);
  }
}
