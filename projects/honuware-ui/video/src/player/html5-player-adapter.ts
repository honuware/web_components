import { Observable, Subject } from 'rxjs';

import {
  STANDARD_PLAYBACK_RATES,
  VideoPlayerAdapter,
  VideoPlayerEvent,
  VideoPlayerState,
} from './video-player-adapter';

const EVENTS: Readonly<Record<string, VideoPlayerEvent>> = {
  play: 'state',
  playing: 'state',
  pause: 'state',
  waiting: 'state',
  ended: 'state',
  volumechange: 'state',
  timeupdate: 'time',
  seeking: 'time',
  seeked: 'time',
  durationchange: 'time',
  ratechange: 'rate',
  error: 'error',
};

/** Controls a `<video>` element, for a direct link to a file. */
export class Html5PlayerAdapter implements VideoPlayerAdapter {
  ready = false;
  // A browser plays a file at any of these, and keeps the sound's pitch.
  readonly rates = STANDARD_PLAYBACK_RATES;

  private readonly eventSubject = new Subject<VideoPlayerEvent>();
  readonly events: Observable<VideoPlayerEvent> = this.eventSubject.asObservable();

  private waiting = false;
  private started = false;
  private readonly listening = new AbortController();

  constructor(private readonly video: HTMLVideoElement) {
    const { signal } = this.listening;
    for (const [name, event] of Object.entries(EVENTS)) {
      video.addEventListener(name, () => {
        this.waiting = name === 'waiting' || (this.waiting && name !== 'playing' && name !== 'pause' && name !== 'seeked');
        this.started ||= name === 'play' || name === 'playing';
        this.eventSubject.next(event);
      }, { signal });
    }
    video.addEventListener('loadedmetadata', () => {
      if (!this.ready) {
        this.ready = true;
        this.eventSubject.next('ready');
      }
    }, { signal });
  }

  get state(): VideoPlayerState {
    if (this.video.ended) {
      return 'ended';
    }
    if (this.video.paused) {
      return this.started ? 'paused' : 'unstarted';
    }
    return this.waiting ? 'buffering' : 'playing';
  }

  get currentTime(): number {
    return this.video.currentTime;
  }

  get duration(): number {
    return Number.isFinite(this.video.duration) ? this.video.duration : 0;
  }

  get rate(): number {
    return this.video.playbackRate;
  }

  get muted(): boolean {
    return this.video.muted;
  }

  play(): void {
    // Refused when the browser wants a click first, or when paused again before
    // it starts. Either way the video stays paused, which `state` already says.
    this.video.play()?.catch(() => undefined);
  }

  pause(): void {
    this.video.pause();
  }

  seek(seconds: number): void {
    this.video.currentTime = seconds;
  }

  openAt(seconds: number): void {
    this.seek(seconds);
  }

  setRate(rate: number): void {
    this.video.playbackRate = rate;
  }

  setMuted(muted: boolean): void {
    this.video.muted = muted;
  }

  destroy(): void {
    this.listening.abort();
    this.eventSubject.complete();
    // A removed video goes on playing its sound until it is told to stop.
    this.video.pause();
  }
}
