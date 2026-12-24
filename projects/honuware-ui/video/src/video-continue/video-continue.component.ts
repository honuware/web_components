import { ChangeDetectionStrategy, Component, booleanAttribute, effect, inject, input, numberAttribute, signal } from '@angular/core';
import { HONUWARE_VIDEO_ACCESS, VideoSummary } from '@honuware/ui/access';

import { HwVideoCardComponent } from '../video-card/video-card.component';

/**
 * A row of the videos somebody signed in has started and not finished, the
 * latest first. It shows nothing at all when there are none, when they
 * couldn't be loaded, or for a visitor, for whom nothing is asked.
 */
@Component({
  selector: 'hw-video-continue',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwVideoCardComponent],
  templateUrl: './video-continue.component.html',
  styleUrls: ['./video-continue.component.scss'],
})
export class HwVideoContinueComponent {
  readonly signedIn = input(false, { transform: booleanAttribute });
  /** The site's page for one video; a card links to it with the video's ID after it. */
  readonly watchPage = input('/videos');
  readonly newDays = input(5, { transform: numberAttribute });
  /** The studio's time zone, for the day a card was added: the app's setting, which the server's Date uses too. */
  readonly timeZone = input('UTC');

  protected readonly videos = signal<VideoSummary[]>([]);

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);

  constructor() {
    effect((onCleanup) => {
      this.videos.set([]);
      if (!this.signedIn()) {
        return;
      }
      const asked = this.access.listContinueWatching().subscribe({
        next: (videos) => this.videos.set(videos),
        // A page does without this row.
        error: () => this.videos.set([]),
      });
      onCleanup(() => asked.unsubscribe());
    });
  }
}
