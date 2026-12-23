import { ChangeDetectionStrategy, Component, Signal, computed, effect, input, model, signal, untracked } from '@angular/core';

import { VideoPlayerAdapter } from '../player/video-player-adapter';
import { formatVideoTime } from '../video-time';

const SLOWEST = 0.25;
const FASTEST = 2;
// Shorter than this, a loop would only stutter.
const SHORTEST_LOOP_SECONDS = 0.5;
// A player lands a little before where it was sent, and YouTube goes on reporting
// the old position for a moment. Neither may start another jump.
const LANDING_SECONDS = 1;
const SETTLING_MS = 500;
const SPEED_KEY = 'hw.video.speed';

/** What repeats a part of a video. Times are in seconds, and null is the video's own start or end. */
export interface VideoPartLoop {
  readonly looping: Signal<boolean>;
  readonly loopStart: Signal<number | null>;
  readonly loopEnd: Signal<number | null>;
  /** Repeats from `start` to `end`, going to the start if the video is somewhere else. */
  loopPart(start: number | null, end: number | null): void;
  stopLooping(): void;
}

/**
 * What helps somebody learn from a video: its speed, a part of it that repeats,
 * and a mirrored picture. It works on any VideoPlayerAdapter. The picture isn't
 * its own, so `mirrored` tells whoever shows it to flip it.
 */
@Component({
  selector: 'hw-video-practice-controls',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './practice-controls.component.html',
  styleUrls: ['./practice-controls.component.scss'],
})
export class HwVideoPracticeControlsComponent implements VideoPartLoop {
  readonly adapter = input.required<VideoPlayerAdapter>();
  readonly mirrored = model(false);
  /** Whether a video starts at the speed the viewer chose last. Not for one that is already playing. */
  readonly restoreSpeed = input(true);

  protected readonly ready = signal(false);
  protected readonly rate = signal(1);
  private readonly rates = signal<readonly number[]>([]);
  /** The player's own speeds, within the range that is any use for practice. */
  protected readonly speeds = computed(() => {
    const offered = [...new Set([...this.rates(), this.rate()])];
    return offered.filter((rate) => rate >= SLOWEST && rate <= FASTEST).sort((a, b) => a - b);
  });

  readonly looping = signal(false);
  /** Null is the video's own start or end. */
  readonly loopStart = signal<number | null>(null);
  readonly loopEnd = signal<number | null>(null);
  protected readonly loopText = computed(() => {
    const [start, end] = [this.loopStart(), this.loopEnd()];
    if (start === null && end === null) {
      return 'The whole video';
    }
    return `${formatVideoTime(start ?? 0)} to ${end === null ? 'the end' : formatVideoTime(end)}`;
  });

  // The remembered speed, until the player has been given it once. A video that
  // hasn't got it plays at its normal speed.
  private speedToRestore: number | null = null;
  private jumpedAt = 0;
  private settled: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect((onCleanup) => {
      const adapter = this.adapter();
      untracked(() => {
        // Another video: its loop would be somewhere else, but how the viewer
        // likes to watch stays.
        this.looping.set(false);
        this.loopStart.set(null);
        this.loopEnd.set(null);
        this.speedToRestore = this.restoreSpeed() ? rememberedSpeed() : null;
        this.jumpedAt = 0;
        this.read(adapter);
      });
      const subscription = adapter.events.subscribe((event) => {
        this.read(adapter);
        if (event === 'time' || event === 'state') {
          this.keepInLoop(adapter);
        }
      });
      onCleanup(() => {
        subscription.unsubscribe();
        clearTimeout(this.settled);
      });
    });
  }

  protected speedLabel(rate: number): string {
    return `${rate}×`;
  }

  protected chooseSpeed(list: EventTarget | null): void {
    const rate = Number((list as HTMLSelectElement).value);
    this.speedToRestore = null;
    this.adapter().setRate(rate);
    rememberSpeed(rate);
  }

  /** The next speed up or down, for the player's `>` and `<` keys. */
  stepSpeed(direction: 1 | -1): void {
    const speeds = this.speeds();
    const next = speeds[speeds.indexOf(this.rate()) + direction];
    if (next !== undefined) {
      this.speedToRestore = null;
      this.adapter().setRate(next);
      rememberSpeed(next);
    }
  }

  loopPart(start: number | null, end: number | null): void {
    this.loopStart.set(start);
    this.loopEnd.set(end);
    this.looping.set(true);
    this.keepInLoop(this.adapter());
  }

  stopLooping(): void {
    this.looping.set(false);
  }

  protected toggleLoop(): void {
    this.looping.update((looping) => !looping);
    this.keepInLoop(this.adapter());
  }

  protected setStart(): void {
    const { currentTime, duration } = this.adapter();
    // Nor may the video's own end leave too little to repeat.
    const time = duration > 0 ? Math.max(0, Math.min(currentTime, duration - SHORTEST_LOOP_SECONDS)) : currentTime;
    this.loopStart.set(time);
    const end = this.loopEnd();
    if (end !== null && end - time < SHORTEST_LOOP_SECONDS) {
      this.loopEnd.set(null);
    }
  }

  protected setEnd(): void {
    const time = this.adapter().currentTime;
    if (time < SHORTEST_LOOP_SECONDS) {
      return;
    }
    this.loopEnd.set(time);
    const start = this.loopStart();
    if (start !== null && time - start < SHORTEST_LOOP_SECONDS) {
      this.loopStart.set(null);
    }
  }

  protected clearLoop(): void {
    this.loopStart.set(null);
    this.loopEnd.set(null);
  }

  private read(adapter: VideoPlayerAdapter): void {
    this.ready.set(adapter.ready);
    this.rate.set(adapter.rate);
    this.rates.set(adapter.rates);
    const wanted = this.speedToRestore;
    if (adapter.ready && wanted !== null && adapter.rates.includes(wanted)) {
      // Before the call: the player may answer at once.
      this.speedToRestore = null;
      if (adapter.rate !== wanted) {
        adapter.setRate(wanted);
      }
    }
  }

  private keepInLoop(adapter: VideoPlayerAdapter): void {
    if (!this.looping()) {
      return;
    }
    const settling = this.jumpedAt + SETTLING_MS - Date.now();
    if (settling > 0) {
      // This may be the end the jump was away from, or the part has already
      // played again. An ended player sends nothing more, so look again then.
      if (adapter.state === 'ended') {
        clearTimeout(this.settled);
        this.settled = setTimeout(() => this.keepInLoop(adapter), settling);
      }
      return;
    }
    const start = this.loopStart() ?? 0;
    const end = this.loopEnd();
    const time = adapter.currentTime;
    const ended = adapter.state === 'ended';
    const outside = time < start - LANDING_SECONDS || (end !== null && time >= end);
    if (ended || (adapter.state === 'playing' && outside)) {
      // Before the calls: the player may answer at once.
      this.jumpedAt = Date.now();
      adapter.seek(start);
      if (ended) {
        adapter.play();
      }
    }
  }
}

// Storage can be switched off in a browser. Then the speed just isn't remembered.
function rememberedSpeed(): number | null {
  try {
    const rate = Number(localStorage.getItem(SPEED_KEY));
    return rate >= SLOWEST && rate <= FASTEST ? rate : null;
  } catch {
    return null;
  }
}

function rememberSpeed(rate: number): void {
  try {
    localStorage.setItem(SPEED_KEY, String(rate));
  } catch {
    // As above.
  }
}
