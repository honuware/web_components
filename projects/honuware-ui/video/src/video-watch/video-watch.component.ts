import { ChangeDetectionStrategy, Component, booleanAttribute, computed, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HONUWARE_VIDEO_ACCESS, PhotoUrlBuilder, WatchableVideo } from '@honuware/ui/access';

import { HwVideoPlayerComponent } from '../player/video-player.component';
import { posterUrlOf } from '../video-list/video-list.component';

/**
 * One video's page: the player, the title and the description. Give it a
 * `videoId`, or the `shareToken` from a share link.
 */
@Component({
  selector: 'hw-video-watch',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwVideoPlayerComponent, MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './video-watch.component.html',
  styleUrls: ['./video-watch.component.scss'],
})
export class HwVideoWatchComponent {
  /** A number, or the text of one as a route gives it. */
  readonly videoId = input<number | string | null | undefined>(null);
  /** Used in place of `videoId` when there is one. */
  readonly shareToken = input<string | null | undefined>(null);
  readonly showCaptions = input(false, { transform: booleanAttribute });

  protected readonly video = signal<WatchableVideo | null>(null);
  protected readonly problem = signal<'missing' | 'too-many-tries' | 'failed' | null>(null);
  protected readonly posterUrl = computed(() => {
    const video = this.video();
    return video ? posterUrlOf(video, this.photoUrls) : '';
  });

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly photoUrls = inject(PhotoUrlBuilder);
  private readonly attempt = signal(0);

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const token = this.shareToken();
      const id = String(this.videoId() ?? '');
      this.video.set(null);
      this.problem.set(null);
      if (!token && !/^[1-9]\d{0,14}$/.test(id)) {
        // Not an ID at all, so there's nothing to ask the server.
        this.problem.set('missing');
        return;
      }
      const request = token ? this.access.getVideoByShare(token) : this.access.getVideo(Number(id));
      const subscription = request.subscribe({
        next: (video) => this.video.set(video),
        error: (error) => this.problem.set(
          error?.status === 404 ? 'missing' : error?.status === 429 ? 'too-many-tries' : 'failed'),
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }

  protected tryAgain(): void {
    this.attempt.update((attempt) => attempt + 1);
  }
}
