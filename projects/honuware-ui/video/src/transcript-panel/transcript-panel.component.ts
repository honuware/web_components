import {
  ChangeDetectionStrategy, Component, ElementRef, NgZone, Signal, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { VideoTranscriptLine } from '@honuware/ui/access';

import { VideoPlayerAdapter } from '../player/video-player-adapter';
import { hasSpokenWords, markSpokenWords } from '../spoken-words';
import { formatVideoTime } from '../video-time';

// A player lands a little before where it was sent. Until it's past the start,
// the line that was chosen is still the one it's at.
const LANDING_SECONDS = 1;
// For this long after a jump, a player may still say where it was before.
const SETTLING_MS = 500;
// The browser may round where a list is scrolled to.
const ROUNDING_PIXELS = 2;

/** The player a transcript follows and moves: a `hw-video-player`, or one of your own. */
export interface TranscriptPlayer {
  /** Null while there is nothing to control. */
  readonly adapter: Signal<VideoPlayerAdapter | null>;
  playFrom(seconds: number): void;
}

let panels = 0;

/**
 * What is said in a video, line by line. The line being said is marked and kept
 * in view, a click on a line plays from there, and a search leaves the lines
 * that have its words. Scrolling the lines stops the following, until **Follow the
 * video** goes back to it.
 *
 * It only ever scrolls its own list, never the page, and is placed by whoever
 * shows it: beside the player or under it, and never over it.
 */
@Component({
  selector: 'hw-transcript-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transcript-panel.component.html',
  styleUrls: ['./transcript-panel.component.scss'],
})
export class HwTranscriptPanelComponent {
  /** In order, as the server gives them. */
  readonly lines = input.required<readonly VideoTranscriptLine[]>();
  readonly player = input.required<TranscriptPlayer>();
  /** The language of the lines, such as `en`, for a screen reader to read them in. */
  readonly language = input<string | null>(null);

  protected readonly hintId = `hw-transcript-hint-${++panels}`;
  protected readonly ready = signal(false);
  protected readonly search = signal('');
  protected readonly searching = computed(() => /[\p{L}\p{N}]/u.test(this.search()));
  /** The list moves along with the video. */
  protected readonly following = signal(true);
  /** The line said last, or -1 before the first. */
  protected readonly current = signal(-1);

  private readonly all = computed(() => this.lines().map(({ start_ms, text }, index) => (
    { index, text, start: start_ms / 1000, time: formatVideoTime(start_ms / 1000) })));
  /** The lines in the list, each with its text in pieces, those the search found marked. */
  protected readonly shown = computed(() => {
    const search = this.searching() ? this.search() : '';
    return this.all().filter(({ text }) => !search || hasSpokenWords(text, search))
      .map((line) => ({ ...line, parts: search ? markSpokenWords(line.text, search) : [{ text: line.text, found: false }] }));
  });
  /** Read out as it changes. */
  protected readonly countText = computed(() => {
    const count = this.shown().length;
    return !this.searching() ? '' : count === 0 ? 'No lines found.' : count === 1 ? '1 line found.' : `${count} lines found.`;
  });

  /** The line the arrow keys went to. */
  protected readonly picked = signal<number | null>(null);
  /** The one line that Tab stops at, as there may be a thousand: the arrow keys go on from it. */
  protected readonly tabStop = computed(() => {
    const [shown, picked, current] = [this.shown(), this.picked(), this.current()];
    return (shown.find(({ index }) => index === picked) ?? shown.find(({ index }) => index === current) ?? shown[0])?.index;
  });

  private jumpedTo: number | null = null;
  private jumpedAt = 0;
  /** The line the video waited at before it was said, from a whole second. */
  private openedAt: number | null = null;
  /** Where the list was last scrolled to from here. Anywhere else, the viewer scrolled it. */
  private placedAt = 0;

  private readonly zone = inject(NgZone);
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');

  constructor() {
    effect((onCleanup) => {
      const adapter = this.player().adapter();
      this.all();
      this.jumpedTo = this.openedAt = null;
      untracked(() => this.read(adapter));
      const subscription = adapter?.events.subscribe(() => this.read(adapter));
      onCleanup(() => subscription?.unsubscribe());
    });

    // Other lines, as another search leaves, are read from the top.
    afterRenderEffect(() => {
      this.shown();
      if (this.searching()) {
        this.scrollTo(0);
      }
    });
    afterRenderEffect(() => {
      this.shown();
      this.current();
      if (this.following() && !this.searching()) {
        this.showCurrent();
      }
    });

    afterRenderEffect((onCleanup) => {
      const scroller = this.scroller().nativeElement;
      const onScroll = () => {
        if (Math.abs(scroller.scrollTop - this.placedAt) > ROUNDING_PIXELS) {
          this.following.set(false);
        }
      };
      // A list that changes size, as when a phone is turned, scrolls by itself.
      const resized = new ResizeObserver(() => {
        if (this.following() && !this.searching()) {
          this.showCurrent();
        }
      });
      // Out of the zone, or each step of a scroll would check the whole page.
      this.zone.runOutsideAngular(() => {
        scroller.addEventListener('scroll', onScroll, { passive: true });
        resized.observe(scroller);
      });
      onCleanup(() => {
        scroller.removeEventListener('scroll', onScroll);
        resized.disconnect();
      });
    });
  }

  protected onSearch(box: EventTarget | null): void {
    this.search.set((box as HTMLInputElement).value);
    this.picked.set(null);
    // For when the search is cleared.
    this.following.set(true);
  }

  protected jumpTo(index: number): void {
    if (!this.ready()) {
      return;
    }
    this.jumpedTo = index;
    this.jumpedAt = Date.now();
    this.openedAt = null;
    this.current.set(index);
    this.picked.set(null);
    this.following.set(true);
    this.player().playFrom(this.all()[index].start);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
      return;
    }
    const buttons = this.buttons();
    const from = buttons.indexOf(event.target as HTMLElement);
    const to = { ArrowDown: from + 1, ArrowUp: from - 1, Home: 0, End: buttons.length - 1 }[event.key];
    if (from < 0 || to === undefined) {
      return;
    }
    event.preventDefault();
    if (buttons[to]) {
      // The list mustn't move away from under somebody reading through it.
      this.following.set(false);
      this.picked.set(this.shown()[to].index);
      buttons[to].focus();
    }
  }

  protected backToVideo(): void {
    this.picked.set(null);
    this.following.set(true);
    // The button that was pressed goes away, and the focus would go with it.
    this.buttons()[Math.max(0, this.current())]?.focus({ preventScroll: true });
  }

  private buttons(): HTMLElement[] {
    return Array.from(this.list().nativeElement.querySelectorAll<HTMLElement>('button'));
  }

  private read(adapter: VideoPlayerAdapter | null): void {
    this.ready.set(adapter?.ready ?? false);
    const time = adapter?.currentTime ?? 0;
    const lines = this.all();
    if (adapter && this.jumpedTo !== null) {
      const start = lines[this.jumpedTo].start;
      const landing = time < start && time >= start - LANDING_SECONDS;
      if (landing || adapter.state === 'buffering' || Date.now() < this.jumpedAt + SETTLING_MS) {
        this.current.set(this.jumpedTo);
        return;
      }
      this.jumpedTo = null;
    }
    let current = -1;
    while (adapter && current + 1 < lines.length && lines[current + 1].start <= time) {
      current++;
    }
    // An address has only the whole second that a line starts in. A video that
    // waits there is at that line, and still is when it plays up to its start.
    const next = current + 1;
    const inItsSecond = !!adapter && next < lines.length && Math.floor(lines[next].start) <= time;
    const waiting = adapter?.state !== 'playing' && adapter?.state !== 'buffering' && Number.isInteger(time);
    this.openedAt = inItsSecond && (waiting || this.openedAt === next) ? next : null;
    this.current.set(this.openedAt ?? current);
  }

  /** Scrolls the list, and only the list, so that the line being said is in its upper part. */
  private showCurrent(): void {
    const line = this.list().nativeElement.children[this.current()] as HTMLElement | undefined;
    this.scrollTo(line ? line.offsetTop - (this.scroller().nativeElement.clientHeight - line.offsetHeight) / 3 : 0);
  }

  private scrollTo(top: number): void {
    const scroller = this.scroller().nativeElement;
    scroller.scrollTop = top;
    this.placedAt = scroller.scrollTop;
  }
}
