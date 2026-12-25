import {
  ChangeDetectionStrategy, Component, booleanAttribute, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { HONUWARE_VIDEO_ACCESS, PhotoUrlBuilder, VideoNext, VideoSummary, WatchableVideo } from '@honuware/ui/access';

import { HwVideoPlayerComponent, VideoPosition } from '../player/video-player.component';
import { posterUrlOf } from '../video-list/video-list.component';
import { VideoSaves } from '../video-saves';
import { formatVideoTime } from '../video-time';

/**
 * One video's page: the player, the title and the description. Give it a
 * `videoId`, or the `shareToken` from a share link.
 *
 * For somebody `signedIn` it also keeps how far they got, opens where they left
 * off with **Start over**, and has **Save**, **Mark as watched** and **Next in**
 * a tag's order. Signed out, or from a share link, none of that shows and
 * nothing about the viewer is sent.
 */
@Component({
  selector: 'hw-video-watch',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwVideoPlayerComponent, MatButtonModule, MatProgressSpinnerModule, RouterLink],
  templateUrl: './video-watch.component.html',
  styleUrls: ['./video-watch.component.scss'],
})
export class HwVideoWatchComponent {
  /** A number, or the text of one as a route gives it. */
  readonly videoId = input<number | string | null | undefined>(null);
  /** Used in place of `videoId` when there is one. */
  readonly shareToken = input<string | null | undefined>(null);
  readonly showCaptions = input(false, { transform: booleanAttribute });
  /** Somebody is signed in, so the server can keep what they watched and saved. */
  readonly signedIn = input(false, { transform: booleanAttribute });
  /** The tag whose group the visitor came from, as the card's link gives it in `tag`. **Next in** then follows that one. */
  readonly tagId = input<number | string | null | undefined>(null);
  /** The site's page for one video, which **Next in** links to with the video's ID after it. */
  readonly watchPage = input('/videos');

  protected readonly video = signal<WatchableVideo | null>(null);
  protected readonly problem = signal<'missing' | 'too-many-tries' | 'failed' | null>(null);
  protected readonly posterUrl = computed(() => {
    const video = this.video();
    return video ? posterUrlOf(video, this.photoUrls) : '';
  });

  /** What is kept for the viewer: only for somebody signed in who didn't come by a share link. */
  protected readonly personal = computed(() => this.signedIn() && !this.shareToken());
  /** The second the video opened at, when that isn't the start. */
  protected readonly resumedAt = signal<number | null>(null);
  protected readonly resumedText = computed(() => formatVideoTime(this.resumedAt() ?? 0));
  protected readonly saved = signal(false);
  protected readonly watched = signal(false);
  /** The next video in each tag's order that has one. */
  protected readonly next = signal<{ tag: VideoNext['tag']; video: VideoSummary }[]>([]);
  protected readonly status = signal('');
  protected readonly actionProblem = signal('');

  private readonly player = viewChild(HwVideoPlayerComponent);
  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly photoUrls = inject(PhotoUrlBuilder);
  private readonly saves = inject(VideoSaves);
  private readonly attempt = signal(0);

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const token = this.shareToken();
      const id = String(this.videoId() ?? '');
      // Read here so that signing in or out asks again, for what the server then adds.
      this.signedIn();
      this.tagId();
      this.video.set(null);
      this.problem.set(null);
      this.resumedAt.set(null);
      this.next.set([]);
      this.status.set('');
      this.actionProblem.set('');
      if (!token && !/^[1-9]\d{0,14}$/.test(id)) {
        // Not an ID at all, so there's nothing to ask the server.
        this.problem.set('missing');
        return;
      }
      const request = token ? this.access.getVideoByShare(token) : this.access.getVideo(Number(id));
      const subscription = request.subscribe({
        next: (video) => {
          this.video.set(video);
          untracked(() => this.showPersonal(video, onCleanup));
        },
        error: (error) => this.problem.set(
          error?.status === 404 ? 'missing' : error?.status === 429 ? 'too-many-tries' : 'failed'),
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }

  private showPersonal(video: WatchableVideo, onCleanup: (cleanup: () => void) => void): void {
    if (!this.personal()) {
      return;
    }
    this.saved.set(!!video.saved);
    this.watched.set(!!video.finished);
    // One they finished opens at the start.
    this.resumedAt.set(!video.finished && (video.position_ms ?? 0) >= 1000 ? Math.floor(video.position_ms! / 1000) : null);
    const tagId = Number(untracked(this.tagId)) || null;
    const asked = this.access.listNextVideos(video.id, tagId).subscribe({
      next: (items) => this.next.set(items.flatMap(({ tag, video: after }) => (after ? [{ tag, video: after }] : []))),
      // The page does without them.
      error: () => this.next.set([]),
    });
    onCleanup(() => asked.unsubscribe());
  }

  /** Keeps how far they got. A failure is nobody's business while the video plays. */
  protected onPosition(video: WatchableVideo, { positionMs, durationMs }: VideoPosition): void {
    if (!this.personal()) {
      return;
    }
    this.access.saveVideoProgress(video.id, positionMs, durationMs).subscribe({
      next: ({ finished }) => this.whileShowing(video, () => this.watched.set(finished)),
      error: () => undefined,
    });
  }

  protected startOver(): void {
    this.player()?.seekTo(0);
    this.resumedAt.set(null);
    this.status.set('Back at the start.');
  }

  /** Runs what an answer changes on the page, unless the page has gone on to another video. */
  private whileShowing(video: WatchableVideo, change: () => void): void {
    if (this.video() === video) {
      change();
    }
  }

  protected toggleSaved(video: WatchableVideo): void {
    const save = !this.saved();
    this.status.set('');
    this.actionProblem.set('');
    (save ? this.access.saveVideo(video.id) : this.access.unsaveVideo(video.id)).subscribe({
      next: () => {
        this.whileShowing(video, () => {
          this.saved.set(save);
          this.status.set(save ? 'Saved.' : 'Removed from your saved videos.');
        });
        // Even once they've left for the videos page.
        this.saves.changed.next();
      },
      error: () => this.whileShowing(video, () => this.actionProblem.set(
        save ? "The video couldn't be saved. Please try again." : "The video couldn't be removed. Please try again.")),
    });
  }

  protected toggleWatched(video: WatchableVideo): void {
    const watched = !this.watched();
    this.status.set('');
    this.actionProblem.set('');
    this.access.markVideoWatched(video.id, watched).subscribe({
      next: () => this.whileShowing(video, () => {
        this.watched.set(watched);
        this.status.set(watched ? 'Marked as watched.' : 'Marked as not watched.');
      }),
      error: () => this.whileShowing(video, () => this.actionProblem.set("That couldn't be kept. Please try again.")),
    });
  }

  protected tryAgain(): void {
    this.attempt.update((attempt) => attempt + 1);
  }
}
