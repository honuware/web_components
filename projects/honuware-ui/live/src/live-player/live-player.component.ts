import {
  ChangeDetectionStrategy,
  Component,
  NgZone,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HONUWARE_LIVE_ACCESS, PlaybackDescriptor, WatchableLiveSession } from '@honuware/ui/access';
import { HwVideoPlayerComponent } from '@honuware/ui/video';

import { HwGuestStageComponent } from '../guest-stage/guest-stage.component';
import { HwRaiseHandComponent } from '../raise-hand/raise-hand.component';
import { RepeatedRequest } from '../repeated-request';
import { formatSessionStart, formatTimeLeft, millisecondsUntil } from '../session-time';

const CHECK_EVERY_MS = 15_000;
/** Nobody is looking, and coming back to the tab asks at once. */
const CHECK_EVERY_MS_HIDDEN = 60_000;

/**
 * One live session's page: a countdown before it starts, the broadcast while
 * it's on, and the recording afterwards. It asks the server how things stand
 * every 15 seconds, so nobody has to reload the page, and what it learns never
 * restarts a video that is playing.
 */
@Component({
  selector: 'hw-live-player',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwGuestStageComponent, HwRaiseHandComponent, HwVideoPlayerComponent, MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './live-player.component.html',
  styleUrls: ['./live-player.component.scss'],
  host: { '(document:visibilitychange)': 'onVisibilityChange()' },
})
export class HwLivePlayerComponent {
  /** A number, or the text of one as a route gives it. */
  readonly sessionId = input.required<number | string | null | undefined>();

  /**
   * Whether viewers may ask to come on camera. While they are on, hw-guest-stage
   * takes the player's place: the broadcast is some seconds behind what they hear.
   */
  readonly joining = input(false, { transform: booleanAttribute });

  protected readonly session = signal<WatchableLiveSession | null>(null);
  protected readonly problem = signal<'missing' | 'failed' | null>(null);
  /** What the player has, or null for no player. */
  protected readonly playback = signal<PlaybackDescriptor | null>(null);
  /** There is a recording, and the end of the broadcast is still playing. */
  protected readonly recordingWaits = signal(false);

  protected readonly onStage = signal(false);

  private readonly now = signal(Date.now());
  protected readonly timeLeft = computed(() => {
    const session = this.session();
    const left = session ? millisecondsUntil(session.scheduled_start_at, this.now()) : 0;
    return left > 0 ? formatTimeLeft(left) : '';
  });
  protected readonly startText = computed(() => {
    const session = this.session();
    return session ? formatSessionStart(session.scheduled_start_at) : '';
  });

  private readonly access = inject(HONUWARE_LIVE_ACCESS);
  private readonly zone = inject(NgZone);
  private readonly player = viewChild(HwVideoPlayerComponent);
  private check: RepeatedRequest<WatchableLiveSession> | undefined;

  constructor() {
    effect((onCleanup) => {
      const id = String(this.sessionId() ?? '');
      this.session.set(null);
      this.playback.set(null);
      this.recordingWaits.set(false);
      this.onStage.set(false);
      this.problem.set(null);
      if (!/^[1-9]\d{0,14}$/.test(id)) {
        // Not an ID at all, so there's nothing to ask the server.
        this.problem.set('missing');
        return;
      }
      const check = new RepeatedRequest(this.zone, {
        request: () => this.access.getLiveSession(Number(id)),
        next: (session) => this.take(session),
        error: (error) => this.onCheckFailed(error),
        delay: () => this.isSettled() ? null : document.hidden ? CHECK_EVERY_MS_HIDDEN : CHECK_EVERY_MS,
      });
      this.check = check;
      untracked(() => check.now());
      onCleanup(() => check.stop());
    });

    effect((onCleanup) => {
      if (this.session()?.status !== 'scheduled') {
        return;
      }
      this.now.set(Date.now());
      const clock = this.zone.runOutsideAngular(() => setInterval(() => this.now.set(Date.now()), 1000));
      onCleanup(() => clearInterval(clock));
    });
  }

  protected tryAgain(): void {
    this.problem.set(null);
    this.check?.now();
  }

  protected watchRecording(): void {
    const session = this.session();
    this.recordingWaits.set(false);
    this.playback.set(session ? playable(session) : null);
  }

  protected onVisibilityChange(): void {
    if (!document.hidden && this.session() && !this.isSettled()) {
      this.check?.now();
    }
  }

  private take(session: WatchableLiveSession): void {
    this.problem.set(null);
    this.session.set(session);
    const next = playable(session);
    const current = this.playback();
    if (samePlayback(current, next)) {
      this.recordingWaits.set(false);
      return;
    }
    // The broadcast reaches people some seconds late, so when the host ends it
    // they are still hearing the last words. Those play out first.
    if (session.status === 'ended' && current && this.isPlaying()) {
      this.recordingWaits.set(next !== null);
      return;
    }
    this.recordingWaits.set(false);
    this.playback.set(next);
  }

  private onCheckFailed(error: { status?: number } | null): void {
    if (error?.status === 404) {
      this.session.set(null);
      this.playback.set(null);
      this.problem.set('missing');
    } else if (!this.session()) {
      this.problem.set('failed');
    }
    // Otherwise what's on the page stays, and the next check may work.
  }

  private isPlaying(): boolean {
    const state = this.player()?.adapter()?.state;
    return state === 'playing' || state === 'buffering';
  }

  /** Nothing more can change that this page would show. */
  private isSettled(): boolean {
    const session = this.session();
    if (!session) {
      return this.problem() === 'missing';
    }
    return session.status === 'cancelled'
      || (session.status === 'ended' && this.playback() !== null && samePlayback(this.playback(), playable(session)));
  }
}

function playable(session: WatchableLiveSession): PlaybackDescriptor | null {
  return session.playback.kind === 'none' ? null : session.playback;
}

function samePlayback(a: PlaybackDescriptor | null, b: PlaybackDescriptor | null): boolean {
  return a?.kind === b?.kind && a?.youtube_id === b?.youtube_id && a?.url === b?.url;
}
