import {
  ChangeDetectionStrategy, Component, booleanAttribute, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { HONUWARE_VIDEO_ACCESS, PhotoUrlBuilder, VideoNext, VideoSummary, VideoTranscript, WatchableVideo } from '@honuware/ui/access';

import { HwVideoPlayerComponent, VideoPosition } from '../player/video-player.component';
import { posterUrlOf } from '../video-list/video-list.component';
import { HwTranscriptPanelComponent } from '../transcript-panel/transcript-panel.component';
import { VideoSaves } from '../video-saves';
import { formatVideoTime } from '../video-time';

/**
 * One video's page: the player, the title and the description. Give it a
 * `videoId`, or the `shareToken` from a share link. A video with a transcript has
 * it beside the player, or under it where there isn't room, except from a share
 * link, for which the server doesn't give it.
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
  imports: [HwTranscriptPanelComponent, HwVideoPlayerComponent, MatButtonModule, MatProgressSpinnerModule, RouterLink],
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
  /**
   * The second to open at, a number or the text of one as an address gives it in
   * `t`. It comes before where they left off, and a new one moves the video that
   * is showing. Anything else, and a time past the video's end, is as none.
   */
  readonly startAt = input<number | string | null | undefined>(null);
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
  /** The second where they left off, also when `startAt` comes before it. */
  private leftAt: number | null = null;
  protected readonly resumedText = computed(() => formatVideoTime(this.resumedAt() ?? 0));
  /** The second that `startAt` asks for. */
  private readonly askedSecond = computed(() => {
    const text = String(this.startAt() ?? '');
    return /^\d{1,6}(\.\d+)?$/.test(text) ? Number(text) : null;
  });
  protected readonly opensAt = computed(() => this.askedSecond() ?? this.resumedAt() ?? 0);
  /** Null for a video that has none, or whose transcript couldn't be loaded: the page is then as it is without. */
  protected readonly transcript = signal<VideoTranscript | null>(null);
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
      this.leftAt = null;
      this.transcript.set(null);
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
          untracked(() => {
            this.showPersonal(video, onCleanup);
            this.showTranscript(video, onCleanup);
          });
        },
        error: (error) => this.problem.set(
          error?.status === 404 ? 'missing' : error?.status === 429 ? 'too-many-tries' : 'failed'),
      });
      onCleanup(() => subscription.unsubscribe());
    });

    // A link to another moment of the video that's showing. Another video opens at its own.
    let showing = '';
    effect(() => {
      const second = this.askedSecond();
      const asked = `${this.videoId()} ${this.shareToken()}`;
      const same = asked === showing;
      showing = asked;
      if (same && second !== null) {
        untracked(() => {
          const player = this.player();
          // One that isn't ready opens there once it is, or says that it can't.
          if (!player?.adapter()?.ready || player.openAt(second)) {
            this.resumedAt.set(null);
          }
        });
      }
    });
  }

  private showTranscript(video: WatchableVideo, onCleanup: (cleanup: () => void) => void): void {
    if (this.shareToken()) {
      return;
    }
    const asked = this.access.getVideoTranscript(video.id).subscribe({
      next: (transcript) => this.transcript.set(transcript.lines.length > 0 ? transcript : null),
      // The page does without it, as from a server that has none.
      error: () => this.transcript.set(null),
    });
    onCleanup(() => asked.unsubscribe());
  }

  private showPersonal(video: WatchableVideo, onCleanup: (cleanup: () => void) => void): void {
    if (!this.personal()) {
      return;
    }
    this.saved.set(!!video.saved);
    this.watched.set(!!video.finished);
    // One they finished opens at the start, and one opened at a moment opens there.
    this.leftAt = !video.finished && (video.position_ms ?? 0) >= 1000 ? Math.floor(video.position_ms! / 1000) : null;
    this.resumedAt.set(this.askedSecond() === null ? this.leftAt : null);
    const tagId = Number(untracked(this.tagId)) || null;
    const asked = this.access.listNextVideos(video.id, tagId).subscribe({
      next: (items) => this.next.set(items.flatMap(({ tag, video: after }) => (after ? [{ tag, video: after }] : []))),
      // The page does without them.
      error: () => this.next.set([]),
    });
    onCleanup(() => asked.unsubscribe());
  }

  /** The second it was to open at is past the end, as in a link from before the video was cut shorter. */
  protected onStartRefused(): void {
    const canResume = this.leftAt !== null && !!this.player()?.openAt(this.leftAt);
    this.resumedAt.set(canResume ? this.leftAt : null);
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
