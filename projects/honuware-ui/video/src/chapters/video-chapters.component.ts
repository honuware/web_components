import { ChangeDetectionStrategy, Component, computed, effect, input, signal, untracked } from '@angular/core';
import { VideoChapter } from '@honuware/ui/access';

import { VideoPlayerAdapter } from '../player/video-player-adapter';
import { VideoPartLoop } from '../practice-controls/practice-controls.component';
import { formatVideoTime } from '../video-time';

// A player lands a little before where it was sent. Until it's past the start,
// the chapter that was chosen is still the one it's in.
const LANDING_SECONDS = 1;
// For this long after a jump, a player may still say where it was before.
const SETTLING_MS = 500;

/**
 * A video's chapters: the one playing now is marked, each can be jumped to, and
 * **Loop this section** repeats the one playing. It works on any
 * VideoPlayerAdapter, and leaves the repeating itself to `loop`, so there is
 * never more than one thing moving the video about.
 */
@Component({
  selector: 'hw-video-chapters',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-chapters.component.html',
  styleUrls: ['./video-chapters.component.scss'],
})
export class HwVideoChaptersComponent {
  readonly adapter = input.required<VideoPlayerAdapter>();
  /** In order, as the server gives them. */
  readonly chapters = input.required<readonly VideoChapter[]>();
  readonly loop = input.required<VideoPartLoop>();

  protected readonly ready = signal(false);
  private readonly time = signal(0);
  /** The chapter that was jumped to, until the video has come to it or gone elsewhere. */
  private readonly jumpedTo = signal<number | null>(null);
  private jumpedAt = 0;

  protected readonly parts = computed(() => this.chapters().map((chapter, index, all) => ({
    title: chapter.title,
    kind: chapter.kind,
    start: chapter.start_ms / 1000,
    end: index + 1 < all.length ? all[index + 1].start_ms / 1000 : null,
    startText: formatVideoTime(chapter.start_ms / 1000),
  })));

  /** The chapter playing now, or -1 before the first. */
  protected readonly current = computed(() => {
    const [parts, time] = [this.parts(), this.time()];
    // A section that repeats is jumped to each time it starts again.
    const landing = [this.jumpedTo(), this.looped()].find((index) => index !== null && this.isJustBefore(index, time));
    if (landing !== null && landing !== undefined) {
      return landing;
    }
    let current = -1;
    parts.forEach((part, index) => {
      if (part.start <= time) {
        current = index;
      }
    });
    return current;
  });

  /** The chapter being repeated, or -1 when none is, or some other part of the video is. */
  protected readonly looped = computed(() => {
    const loop = this.loop();
    return loop.looping()
      ? this.parts().findIndex((part) => part.start === loop.loopStart() && part.end === loop.loopEnd()) : -1;
  });

  constructor() {
    effect((onCleanup) => {
      const adapter = this.adapter();
      const read = () => {
        this.ready.set(adapter.ready);
        this.time.set(adapter.currentTime);
        this.forgetJump(adapter);
      };
      untracked(() => {
        this.jumpedTo.set(null);
        read();
      });
      const subscription = adapter.events.subscribe(read);
      onCleanup(() => subscription.unsubscribe());
    });
  }

  protected jumpTo(index: number): void {
    const part = this.parts()[index];
    const loop = this.loop();
    this.jumpedTo.set(index);
    this.jumpedAt = Date.now();
    if (this.looped() >= 0) {
      loop.loopPart(part.start, part.end);
    } else if (loop.looping()) {
      // A part the viewer set by hand would pull the video straight back.
      const [start, end] = [loop.loopStart() ?? 0, loop.loopEnd()];
      if (part.start < start || (end !== null && part.start >= end)) {
        loop.stopLooping();
      }
    }
    this.adapter().seek(part.start);
    this.adapter().play();
  }

  /** Or the end of the chapter before it would count as this one for as long as the video is open. */
  private forgetJump(adapter: VideoPlayerAdapter): void {
    const index = this.jumpedTo();
    if (index !== null && adapter.state !== 'buffering' && Date.now() >= this.jumpedAt + SETTLING_MS
      && !this.isJustBefore(index, adapter.currentTime)) {
      this.jumpedTo.set(null);
    }
  }

  private isJustBefore(index: number, time: number): boolean {
    const start = this.parts()[index]?.start;
    return start !== undefined && time < start && time >= start - LANDING_SECONDS;
  }

  protected toggleLoop(): void {
    if (this.looped() >= 0) {
      this.loop().stopLooping();
      return;
    }
    const part = this.parts()[this.current()];
    if (part) {
      this.loop().loopPart(part.start, part.end);
    }
  }
}
