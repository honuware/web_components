import { Observable, Subject, Subscription } from 'rxjs';

import { VideoPlaybackOptions, youtubeEmbedUrl } from '../video-url';
import {
  STANDARD_PLAYBACK_RATES,
  VideoPlayerAdapter,
  VideoPlayerEvent,
  VideoPlayerState,
} from './video-player-adapter';
import { YouTubeFrame } from './video-media';

// YouTube's own numbers for what the player is doing.
const STATES: Readonly<Record<number, VideoPlayerState>> = {
  [-1]: 'unstarted',
  0: 'ended',
  1: 'playing',
  2: 'paused',
  3: 'buffering',
  5: 'unstarted',
};

const GREETING_INTERVAL_MS = 250;
// How far past the last report the position may be guessed. It is YouTube's own
// limit, so a frame that has stopped reporting doesn't run on.
const MAX_GUESS_SECONDS = 1;

/**
 * The embed address for a frame this page controls: youtubeEmbedUrl's, without
 * YouTube's own control bar (mirroring would turn its words back to front) and
 * with its messages on. Only a checked ID may be passed; see isYouTubeVideoId.
 */
export function controllableYouTubeUrl(
  videoId: string,
  options: VideoPlaybackOptions,
  pageOrigin: string,
): string {
  return `${youtubeEmbedUrl(videoId, options)}&controls=0&enablejsapi=1&origin=${encodeURIComponent(pageOrigin)}`;
}

/**
 * Controls a YouTube frame through the IFrame API's messages.
 *
 * It sends them itself rather than loading YouTube's iframe_api script. That
 * script is only on www.youtube.com, so loading it would contact the host the
 * no-cookie embed is there to avoid, and make every site allow YouTube's scripts
 * in its security policy. What it does on the page is these same messages: greet
 * the frame until it answers, send commands, and read its reports.
 */
export class YouTubePlayerAdapter implements VideoPlayerAdapter {
  ready = false;
  state: VideoPlayerState = 'unstarted';
  duration = 0;
  rate = 1;
  // YouTube's own list replaces this as soon as it gives one.
  rates: readonly number[] = STANDARD_PLAYBACK_RATES;
  muted = false;

  private readonly eventSubject = new Subject<VideoPlayerEvent>();
  readonly events: Observable<VideoPlayerEvent> = this.eventSubject.asObservable();

  private readonly messages: Subscription;
  private greeting: ReturnType<typeof setInterval> | undefined;
  private reportedTime = 0;
  private reportedAt = 0;
  /** Where to go once it plays, for a video that opens further on. */
  private placeToStart: number | null = null;

  constructor(private readonly frame: YouTubeFrame) {
    this.messages = frame.messages.subscribe((message) => this.receive(message));
    // The frame doesn't hear anything until it has loaded, and never says when.
    this.greeting = setInterval(() => this.greet(), GREETING_INTERVAL_MS);
  }

  /** The last report, moved on by the time since, as reports are a quarter second apart. */
  get currentTime(): number {
    if (this.state !== 'playing') {
      return this.reportedTime;
    }
    const sinceReport = ((Date.now() - this.reportedAt) / 1000) * this.rate;
    const guess = this.reportedTime + Math.min(Math.max(sinceReport, 0), MAX_GUESS_SECONDS);
    return this.duration > 0 ? Math.min(guess, this.duration) : guess;
  }

  play(): void {
    this.goToPlaceToStart();
    this.command('playVideo');
  }

  pause(): void {
    this.command('pauseVideo');
  }

  seek(seconds: number): void {
    // One still waiting to open further on hasn't left the start, so it needn't be told to go there, which would play it.
    const atStart = this.placeToStart !== null && seconds === 0;
    this.placeToStart = null;
    if (!atStart) {
      this.command('seekTo', seconds, true);
    }
    this.setTime(seconds);
    this.eventSubject.next('time');
  }

  /** YouTube starts a video that hasn't played yet when it is told to seek, so that waits until somebody plays it. */
  openAt(seconds: number): void {
    if (this.state !== 'unstarted') {
      this.seek(seconds);
      return;
    }
    this.placeToStart = seconds;
    this.setTime(seconds);
    this.eventSubject.next('time');
  }

  setRate(rate: number): void {
    this.command('setPlaybackRate', rate);
  }

  setMuted(muted: boolean): void {
    this.command(muted ? 'mute' : 'unMute');
  }

  destroy(): void {
    this.stopGreeting();
    this.messages.unsubscribe();
    this.eventSubject.complete();
  }

  private goToPlaceToStart(): void {
    const seconds = this.placeToStart;
    if (seconds !== null) {
      this.placeToStart = null;
      this.command('seekTo', seconds, true);
      this.setTime(seconds);
    }
  }

  private greet(): void {
    this.post({ event: 'listening' });
  }

  private stopGreeting(): void {
    clearInterval(this.greeting);
    this.greeting = undefined;
  }

  private command(func: string, ...args: unknown[]): void {
    this.post({ event: 'command', func, args });
  }

  private post(message: object): void {
    this.frame.post({ ...message, id: 1, channel: 'widget' });
  }

  private receive(message: unknown): void {
    if (!isRecord(message)) {
      return;
    }
    switch (message['event']) {
      case 'initialDelivery':
        this.stopGreeting();
        // Errors are sent only to a page that asks for them.
        this.command('addEventListener', 'onError');
        this.takeReport(message['info']);
        this.becomeReady();
        break;
      case 'infoDelivery':
        this.takeReport(message['info']);
        break;
      case 'onError':
        this.eventSubject.next('error');
        break;
    }
  }

  private becomeReady(): void {
    if (!this.ready) {
      this.ready = true;
      this.eventSubject.next('ready');
    }
  }

  // A report holds only what changed.
  private takeReport(info: unknown): void {
    if (!isRecord(info)) {
      return;
    }
    const changed = new Set<VideoPlayerEvent>();

    const rates = info['availablePlaybackRates'];
    if (Array.isArray(rates)) {
      const numbers = rates.filter(isUsableNumber);
      if (numbers.length > 0) {
        this.rates = numbers;
        changed.add('rate');
      }
    }
    const rate = info['playbackRate'];
    if (isUsableNumber(rate) && rate > 0) {
      this.rate = rate;
      changed.add('rate');
    }
    const duration = info['duration'];
    if (isUsableNumber(duration)) {
      this.duration = duration;
      changed.add('time');
    }
    const time = info['currentTime'];
    // Until it plays, YouTube goes on saying it is at the start.
    if (isUsableNumber(time) && this.placeToStart === null) {
      this.setTime(time);
      changed.add('time');
    }
    const muted = info['muted'];
    if (typeof muted === 'boolean') {
      this.muted = muted;
      changed.add('state');
    }
    const state = info['playerState'];
    if (typeof state === 'number' && STATES[state]) {
      this.state = STATES[state];
      changed.add('state');
    }
    if (this.state !== 'unstarted') {
      // Started in YouTube's own picture, or by itself.
      this.goToPlaceToStart();
    }
    changed.forEach((event) => this.eventSubject.next(event));
  }

  private setTime(seconds: number): void {
    this.reportedTime = seconds;
    this.reportedAt = Date.now();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isUsableNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
