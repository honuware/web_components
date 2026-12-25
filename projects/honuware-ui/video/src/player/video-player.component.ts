import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  numberAttribute,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PlaybackDescriptor, VideoChapter } from '@honuware/ui/access';

import { HwVideoChaptersComponent } from '../chapters/video-chapters.component';
import { HwVideoPracticeControlsComponent } from '../practice-controls/practice-controls.component';
import { TranscriptPlayer } from '../transcript-panel/transcript-panel.component';
import { formatVideoTime } from '../video-time';
import { isYouTubeVideoId, parseVideoUrl, youtubeEmbedUrl } from '../video-url';
import { Html5PlayerAdapter } from './html5-player-adapter';
import { HONUWARE_VIDEO_MEDIA } from './video-media';
import { VideoPlayerAdapter, VideoPlayerState } from './video-player-adapter';
import { YouTubePlayerAdapter, controllableYouTubeUrl } from './youtube-player-adapter';

type PlayableSource =
  | { kind: 'youtube'; videoId: string }
  | { kind: 'file'; url: string };

const ARROW_KEY_SECONDS = 5;

/**
 * Plays a video from the server's playback descriptor, YouTube or a file, with
 * the same controls for both: play, seek and sound, and the practice controls
 * for speed, loop and mirror. The descriptor is checked again here, so nothing
 * but a YouTube ID or an https video file can reach the page.
 *
 * The controls are this component's own, below the picture. With
 * `[controls]="false"` the player's built-in ones are used instead, for a video
 * that is only decoration on a page.
 */
@Component({
  selector: 'hw-video-player',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwVideoChaptersComponent, HwVideoPracticeControlsComponent],
  // Not encapsulated: the frame and the video are made in code, and wouldn't
  // carry the attribute the styles need. Every rule is under .hw-video-player.
  encapsulation: ViewEncapsulation.None,
  templateUrl: './video-player.component.html',
  styleUrls: ['./video-player.component.scss'],
  host: { '(document:fullscreenchange)': 'readFullScreen()' },
})
export class HwVideoPlayerComponent implements OnDestroy, TranscriptPlayer {
  readonly playback = input.required<PlaybackDescriptor | null>();
  /** What the video is called, for people using a screen reader. */
  readonly title = input('Video');
  /** A picture to show before a file plays. YouTube shows its own. */
  readonly posterUrl = input('');
  /** Always muted: browsers don't start a video with sound by itself. */
  readonly autoplay = input(false, { transform: booleanAttribute });
  /** YouTube only: starts with captions on, for the next video to be shown. Off leaves it to the viewer's own YouTube setting. */
  readonly showCaptions = input(false, { transform: booleanAttribute });
  readonly controls = input(true, { transform: booleanAttribute });
  /** The video's named parts, in order: a list under the controls, and marks on the position. */
  readonly chapters = input([], {
    // A server from before chapters sends none.
    transform: (chapters: readonly VideoChapter[] | null | undefined): readonly VideoChapter[] => chapters ?? [],
  });
  /**
   * This is a broadcast going on now: **Go to live** is offered in place of the
   * practice controls, as there is nothing yet to repeat or speed through. It may
   * change while the video plays, without restarting it.
   */
  readonly live = input(false, { transform: booleanAttribute });
  /** The second to open at, for somebody who had started the video before. Read when the video is ready. */
  readonly startAt = input(0, { transform: numberAttribute });
  /** `startAt` is past the video's end, so the video is at its start. The page may have another place for it, and call `openAt()`. */
  readonly startRefused = output<void>();
  /**
   * How far the viewer has got: about every 15 seconds while it plays, when it
   * pauses or ends, and on leaving. Only with the player's own controls. Whoever
   * listens decides whether to keep it; nothing here waits for them.
   */
  readonly position = output<VideoPosition>();

  // Compared by what it plays, so a page that asks the server again and gets an
  // equal descriptor doesn't restart the video.
  private readonly source = computed(() => playableSource(this.playback()), { equal: sameSource });
  private readonly failedSource = signal<PlayableSource | null>(null);
  protected readonly playable = computed(() => {
    const source = this.source();
    return source === this.failedSource() ? null : source;
  });

  /** What controls the video now showing, or null when it uses its own controls. */
  readonly adapter = signal<VideoPlayerAdapter | null>(null);

  /** The latest that has shown a broadcast. It keeps its speed when that ends, as people are still watching. */
  protected readonly broadcast = signal<VideoPlayerAdapter | null>(null);

  protected readonly ready = signal(false);
  protected readonly state = signal<VideoPlayerState>('unstarted');
  protected readonly duration = signal(0);
  protected readonly muted = signal(false);
  private readonly currentTime = signal(0);
  // Where the slider is being dragged to, until it's let go.
  private readonly dragTime = signal<number | null>(null);
  protected readonly shownTime = computed(() => this.dragTime() ?? this.currentTime());

  protected readonly playing = computed(() => this.state() === 'playing' || this.state() === 'buffering');
  protected readonly timeText = computed(() => formatVideoTime(this.shownTime()));
  protected readonly durationText = computed(() => formatVideoTime(this.duration()));

  /** Where each chapter starts, as a part of the whole length. The first needs no mark at the very start. */
  protected readonly chapterMarks = computed(() => {
    const milliseconds = this.duration() * 1000;
    return this.live() ? [] : this.chapters()
      .filter(({ start_ms }) => start_ms > 0 && start_ms < milliseconds)
      .map(({ start_ms }) => start_ms / milliseconds);
  });

  /** The picture is shown as in a mirror. */
  readonly mirrored = signal(false);
  protected readonly fullScreen = signal(false);

  private readonly media = inject(HONUWARE_VIDEO_MEDIA);
  private readonly zone = inject(NgZone);
  private readonly root = viewChild<ElementRef<HTMLElement>>('root');
  private readonly practice = viewChild(HwVideoPracticeControlsComponent);
  private readonly picture = viewChild<ElementRef<HTMLElement>>('picture');

  constructor() {
    effect(() => {
      const adapter = this.adapter();
      if (this.live() && adapter) {
        this.broadcast.set(adapter);
      }
    });

    effect((onCleanup) => {
      const host = this.picture()?.nativeElement;
      const source = this.playable();
      this.controls();
      if (!host || !source) {
        return;
      }
      // Its timers and its several events a second stay out of the zone, or each
      // would check the whole page. The signals update this component.
      // Untracked: a new title mustn't restart the video.
      const stop = untracked(() => this.zone.runOutsideAngular(() => this.show(source, host)));
      onCleanup(stop);
    });
  }

  protected togglePlay(): void {
    if (this.playing()) {
      this.adapter()?.pause();
    } else {
      this.adapter()?.play();
    }
  }

  // A file's picture plays and pauses when clicked, as YouTube's does. A click
  // inside a YouTube frame never reaches the page.
  protected onPictureClick(): void {
    if (this.ready()) {
      this.togglePlay();
    }
  }

  // A broadcast's length is how far it has got.
  protected goToLive(): void {
    this.seek(this.duration());
    this.adapter()?.play();
  }

  protected toggleMuted(): void {
    this.adapter()?.setMuted(!this.muted());
  }

  protected onDrag(slider: EventTarget | null): void {
    this.dragTime.set(Number((slider as HTMLInputElement).value));
  }

  protected onSeek(slider: EventTarget | null): void {
    this.dragTime.set(null);
    this.seek(Number((slider as HTMLInputElement).value));
  }

  protected onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (!this.ready() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (event.key === 'Escape' && this.fullScreen() && !document.fullscreenElement) {
      this.fullScreen.set(false);
      event.preventDefault();
      return;
    }
    // The slider and the speed list use these keys themselves.
    if (target.matches('input, select, textarea')) {
      return;
    }
    switch (event.key) {
      case 'k':
        this.togglePlay();
        break;
      case 'm':
        this.toggleMuted();
        break;
      case 'f':
        this.toggleFullScreen();
        break;
      case '<':
        this.practice()?.stepSpeed(-1);
        break;
      case '>':
        this.practice()?.stepSpeed(1);
        break;
      case 'ArrowLeft':
        this.seek(this.currentTime() - ARROW_KEY_SECONDS);
        break;
      case 'ArrowRight':
        this.seek(this.currentTime() + ARROW_KEY_SECONDS);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  protected toggleFullScreen(): void {
    const root = this.root()?.nativeElement;
    if (!root) {
      return;
    }
    if (this.fullScreen()) {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else {
        this.fullScreen.set(false);
      }
      return;
    }
    // The whole player, so its controls come too. An iPhone allows this only for
    // a bare video, so there the player fills the window instead.
    const request = root.requestFullscreen?.();
    if (request) {
      request.catch(() => this.fullScreen.set(true));
    } else {
      this.fullScreen.set(true);
    }
  }

  protected readFullScreen(): void {
    this.fullScreen.set(!!document.fullscreenElement && document.fullscreenElement === this.root()?.nativeElement);
  }

  /** Moves the video to `seconds`, as **Start over** does with 0. */
  seekTo(seconds: number): void {
    this.seek(seconds);
  }

  /** Goes to `seconds` and plays, as a click on a line of the transcript does. */
  playFrom(seconds: number): void {
    this.leaveLoopFor(seconds);
    this.seek(seconds);
    this.adapter()?.play();
  }

  /**
   * Goes to `seconds`, where a video that hasn't played yet waits for somebody to
   * press Play. Does nothing, and answers false, before the video is ready, which
   * opens at `startAt`, or for a time past its end.
   */
  openAt(seconds: number): boolean {
    const adapter = this.adapter();
    if (!adapter?.ready || (adapter.duration > 0 && seconds >= adapter.duration)) {
      return false;
    }
    this.leaveLoopFor(seconds);
    adapter.openAt(seconds);
    return true;
  }

  /** A part that repeats would pull the video straight back from anywhere outside it. */
  private leaveLoopFor(seconds: number): void {
    const loop = this.practice();
    const end = loop?.loopEnd() ?? null;
    if (loop?.looping() && (seconds < (loop.loopStart() ?? 0) || (end !== null && seconds >= end))) {
      loop.stopLooping();
    }
  }

  ngOnDestroy(): void {
    // Leaving the page. The outputs are still alive here, which they aren't when the video is taken away after.
    this.report(this.adapter(), true);
    this.gone = true;
  }

  /** Tells the page where the video is, unless it has been told so already. */
  private report(adapter: VideoPlayerAdapter | null, now: boolean): void {
    if (!adapter || this.gone || this.live() || !this.watching) {
      return;
    }
    const positionMs = Math.round(adapter.currentTime * 1000);
    if (positionMs === this.reportedMs || (!now && Date.now() - this.reportedAt < REPORT_EVERY_MS)) {
      return;
    }
    this.reportedMs = positionMs;
    this.reportedAt = Date.now();
    const durationMs = adapter.duration > 0 ? Math.round(adapter.duration * 1000) : null;
    this.zone.run(() => this.position.emit({ positionMs, durationMs }));
  }

  /** What each of the video's events means for the position: where to open, and when to tell the page. */
  private follow(adapter: VideoPlayerAdapter): void {
    if (adapter.ready && !this.opened) {
      this.opened = true;
      const startAt = this.startAt();
      if (startAt > 0 && !this.openAt(startAt)) {
        this.zone.run(() => this.startRefused.emit());
      }
    }
    const playing = adapter.state === 'playing';
    if (playing && !this.watching) {
      // The 15 seconds start when it starts playing.
      this.watching = true;
      this.reportedAt = Date.now();
    }
    // Waiting for more of the video is neither: the pause or the end that follows is told.
    this.report(adapter, this.wasPlaying && (adapter.state === 'paused' || adapter.state === 'ended'));
    this.wasPlaying = playing || (this.wasPlaying && adapter.state === 'buffering');
  }

  private watching = false;
  private wasPlaying = false;
  private opened = false;
  private gone = false;
  private reportedMs = -1;
  private reportedAt = 0;

  private seek(seconds: number): void {
    const latest = this.duration() > 0 ? this.duration() : seconds;
    this.adapter()?.seek(Math.max(0, Math.min(seconds, latest)));
  }

  /** Puts the video in `host`, and answers how to take it away again. */
  private show(source: PlayableSource, host: HTMLElement): () => void {
    const { element, adapter } = source.kind === 'youtube' ? this.makeYouTube(source.videoId) : this.makeFile(source.url);
    const subscription = adapter?.events.subscribe((event) => {
      if (event === 'error') {
        this.failedSource.set(source);
      } else {
        this.read(adapter);
        this.follow(adapter);
      }
    });
    this.watching = this.wasPlaying = this.opened = false;
    this.reportedMs = -1;
    const onPageHide = () => this.report(adapter, true);
    window.addEventListener('pagehide', onPageHide);
    host.replaceChildren(element);
    this.adapter.set(adapter);
    this.read(adapter);
    return () => {
      // Another video takes its place: this one is left.
      this.report(adapter, true);
      window.removeEventListener('pagehide', onPageHide);
      subscription?.unsubscribe();
      adapter?.destroy();
      host.replaceChildren();
      this.adapter.set(null);
      this.dragTime.set(null);
    };
  }

  private makeYouTube(videoId: string): { element: HTMLElement; adapter: VideoPlayerAdapter | null } {
    const options = { autoplay: this.autoplay(), showCaptions: this.showCaptions() };
    if (!this.controls()) {
      return { element: this.media.createYouTubeFrame(youtubeEmbedUrl(videoId, options), this.title()).element, adapter: null };
    }
    const frame = this.media.createYouTubeFrame(
      controllableYouTubeUrl(videoId, options, window.location.origin), this.title());
    return { element: frame.element, adapter: new YouTubePlayerAdapter(frame) };
  }

  private makeFile(url: string): { element: HTMLElement; adapter: VideoPlayerAdapter | null } {
    const video = this.media.createVideoElement();
    const adapter = this.controls() ? new Html5PlayerAdapter(video) : null;
    video.setAttribute('aria-label', this.title());
    video.controls = !this.controls();
    // Enough for the length and a first picture, without the whole file.
    video.preload = 'metadata';
    video.setAttribute('playsinline', '');
    video.poster = this.posterUrl();
    video.autoplay = this.autoplay();
    video.muted = this.autoplay();
    video.src = url;
    return { element: video, adapter };
  }

  private read(adapter: VideoPlayerAdapter | null): void {
    this.ready.set(adapter?.ready ?? false);
    this.state.set(adapter?.state ?? 'unstarted');
    this.duration.set(adapter?.duration ?? 0);
    this.muted.set(adapter?.muted ?? false);
    this.currentTime.set(adapter?.currentTime ?? 0);
  }
}

/** Where a video is, and how long it is when that is known. */
export interface VideoPosition {
  positionMs: number;
  durationMs: number | null;
}

const REPORT_EVERY_MS = 15_000;

function playableSource(playback: PlaybackDescriptor | null): PlayableSource | null {
  if (playback?.kind === 'youtube' && isYouTubeVideoId(playback.youtube_id)) {
    return { kind: 'youtube', videoId: playback.youtube_id };
  }
  if (playback?.kind === 'file') {
    const address = parseVideoUrl(playback.url);
    return address.kind === 'file' ? { kind: 'file', url: address.url } : null;
  }
  return null;
}

function sameSource(a: PlayableSource | null, b: PlayableSource | null): boolean {
  return a === b || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b));
}
