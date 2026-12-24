import { ChangeDetectionStrategy, Component, computed, inject, input, numberAttribute, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PhotoUrlBuilder, VideoSummary } from '@honuware/ui/access';

import { posterUrlOf } from '../video-list/video-list.component';
import { isNewVideo } from '../video-stack';
import { formatVideoTime } from '../video-time';

/**
 * One video as a card that opens its page: the poster, the title and the
 * length, who teaches it, its category and when it was added, and a mark on one
 * that is new, started or watched.
 */
@Component({
  selector: 'hw-video-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  templateUrl: './video-card.component.html',
  styleUrls: ['./video-card.component.scss'],
})
export class HwVideoCardComponent {
  readonly video = input.required<VideoSummary>();
  /** The site's page for one video; the card links to it with the video's ID after it. */
  readonly watchPage = input('/videos');
  /** How many days a video counts as new: the app's setting, which the server's New Videos filter uses too. */
  readonly newDays = input(5, { transform: numberAttribute });
  /** The studio's time zone, for the day a card was added: the app's setting, which the server's Date uses too. */
  readonly timeZone = input('UTC');
  /** The tag whose group the card is in, which the watch page then uses for **Next in**. */
  readonly fromTagId = input<number | null>(null);

  protected readonly posterBroken = signal(false);
  protected readonly posterUrl = computed(() => posterUrlOf(this.video(), this.photoUrls));
  protected readonly length = computed(() => {
    const milliseconds = this.video().duration_ms;
    return milliseconds ? formatVideoTime(milliseconds / 1000) : '';
  });
  /** One mark at most: what the viewer did with it comes before its being new. */
  protected readonly mark = computed(() => {
    const video = this.video();
    return video.finished ? 'Watched' : (video.position_ms ?? 0) > 0 ? 'Started' : isNewVideo(video, this.newDays()) ? 'New' : '';
  });
  protected readonly instructors = computed(() => (this.video().instructors ?? []).map(({ name }) => name).join(', '));
  protected readonly added = computed(() => formatAddedDate(this.video().added_at, this.timeZone()));
  protected readonly link = computed(() => [this.watchPage(), this.video().id]);
  protected readonly linkParams = computed(() => (this.fromTagId() ? { tag: this.fromTagId() } : null));

  private readonly photoUrls = inject(PhotoUrlBuilder);
}

/**
 * "Mar 14, 2026" in the visitor's own language, or empty for a video that was
 * never on the site. It is the day it was in `timeZone`, the studio's, as the
 * server's years, months and days are.
 */
export function formatAddedDate(microseconds: number | null | undefined, timeZone = 'UTC'): string {
  return typeof microseconds === 'number'
    ? new Date(microseconds / 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: timeZone || 'UTC' })
    : '';
}
