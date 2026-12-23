import { ChangeDetectionStrategy, Component, computed, effect, inject, input, numberAttribute, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { HONUWARE_VIDEO_ACCESS, PhotoUrlBuilder, VideoSummary } from '@honuware/ui/access';
import { Subscription } from 'rxjs';

import { formatVideoTime } from '../video-time';

interface VideoCard {
  id: number;
  title: string;
  /** Empty when the length isn't known. */
  length: string;
  posterUrl: string;
}

/** The videos the visitor may watch, as cards that open each one's page. */
@Component({
  selector: 'hw-video-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatProgressSpinnerModule, RouterLink],
  templateUrl: './video-list.component.html',
  styleUrls: ['./video-list.component.scss'],
})
export class HwVideoListComponent {
  /** The site's page for one video; a card links to it with the video's ID after it. */
  readonly watchPage = input('/videos');
  /** Up to 100, the most the server gives at once. */
  readonly pageSize = input(20, { transform: numberAttribute });

  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly cards = signal<VideoCard[]>([]);
  protected readonly page = signal(1);
  private readonly total = signal(0);
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  /** The posters that wouldn't load, which show as a plain card. */
  protected readonly brokenPosters = signal<ReadonlySet<number>>(new Set());

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly photoUrls = inject(PhotoUrlBuilder);
  private request: Subscription | undefined;

  constructor() {
    effect((onCleanup) => {
      this.pageSize();
      untracked(() => this.load(1));
      onCleanup(() => this.request?.unsubscribe());
    });
  }

  load(page: number): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.loadFailed.set(false);
    this.request = this.access.listVideos(page, this.pageSize()).subscribe({
      next: ({ items, total }) => {
        this.total.set(total);
        if (items.length === 0 && page > 1) {
          // Videos went away while this was open: go to the last page there is.
          this.load(Math.min(page - 1, this.pageCount()));
          return;
        }
        this.page.set(page);
        this.brokenPosters.set(new Set());
        this.cards.set(items.map((video) => this.cardOf(video)));
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadFailed.set(true);
        // What "Try again" asks for.
        this.page.set(page);
      },
    });
  }

  protected canTurnTo(page: number): boolean {
    return !this.loading() && page >= 1 && page <= this.pageCount();
  }

  protected turnTo(page: number): void {
    if (this.canTurnTo(page)) {
      this.load(page);
    }
  }

  protected posterFailed(videoId: number): void {
    this.brokenPosters.update((broken) => new Set(broken).add(videoId));
  }

  private cardOf(video: VideoSummary): VideoCard {
    return {
      id: video.id,
      title: video.title,
      length: video.duration_ms ? formatVideoTime(video.duration_ms / 1000) : '',
      posterUrl: posterUrlOf(video, this.photoUrls),
    };
  }
}

/** The poster at a card's size, or empty. A new poster has a new address, so an old one is never shown. */
export function posterUrlOf(video: VideoSummary, photoUrls: PhotoUrlBuilder): string {
  return video.poster_photo_id === null
    ? ''
    : `${photoUrls.scaledPhotoUrl('videos', video.id, 640, 360)}?photo=${video.poster_photo_id}`;
}
