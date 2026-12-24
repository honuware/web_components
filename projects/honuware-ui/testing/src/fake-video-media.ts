import { Subject } from 'rxjs';
import type { VideoMedia, YouTubeFrame } from '@honuware/ui/video';

const YOUTUBE_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

/**
 * A YouTube frame that loads nothing. It plays its part of the IFrame API: it
 * records what the page posts, and does what the commands say, reporting back as
 * YouTube does. `load()` answers the page's greeting, which is when a real frame
 * becomes controllable.
 */
export class FakeYouTubeFrame implements YouTubeFrame {
  readonly element: HTMLElement;
  readonly messages = new Subject<unknown>();
  readonly posted: Record<string, unknown>[] = [];

  /** What the player holds. `report()` tells the page. */
  readonly info = {
    playerState: -1,
    currentTime: 0,
    duration: 120,
    playbackRate: 1,
    availablePlaybackRates: YOUTUBE_RATES,
    muted: false,
  };

  constructor(readonly address: string, readonly title: string) {
    this.element = document.createElement('div');
    this.element.setAttribute('data-fake-youtube', address);
    this.element.title = title;
  }

  /** The names of the commands the page has sent, in order. */
  get commands(): string[] {
    return this.posted.filter((message) => message['event'] === 'command').map((message) => String(message['func']));
  }

  post(message: object): void {
    const posted = message as Record<string, unknown>;
    this.posted.push(posted);
    if (posted['event'] === 'command') {
      this.obey(String(posted['func']), (posted['args'] as unknown[]) ?? []);
    }
  }

  load(info: Partial<FakeYouTubeFrame['info']> = {}): void {
    Object.assign(this.info, info);
    this.messages.next({ event: 'initialDelivery', info: { ...this.info } });
  }

  report(info: Partial<FakeYouTubeFrame['info']>): void {
    Object.assign(this.info, info);
    this.messages.next({ event: 'infoDelivery', info: { ...info } });
  }

  /** Moves a playing video to `seconds`. */
  playTo(seconds: number): void {
    this.report({ currentTime: seconds });
  }

  end(): void {
    this.report({ currentTime: this.info.duration, playerState: 0 });
  }

  /** 101 and 150 are a video whose owner doesn't let other sites play it. */
  fail(code = 150): void {
    this.messages.next({ event: 'onError', info: code });
  }

  private obey(command: string, args: unknown[]): void {
    switch (command) {
      case 'playVideo':
        this.report({ playerState: 1 });
        break;
      case 'pauseVideo':
        this.report({ playerState: 2 });
        break;
      case 'seekTo':
        // Only a paused video stays as it is: one that hasn't played yet starts.
        this.report({
          currentTime: Number(args[0]), ...(this.info.playerState === -1 || this.info.playerState === 5 ? { playerState: 1 } : {}),
        });
        break;
      case 'setPlaybackRate':
        // YouTube ignores a speed the video doesn't have.
        if (this.info.availablePlaybackRates.includes(Number(args[0]))) {
          this.report({ playbackRate: Number(args[0]) });
        }
        break;
      case 'mute':
      case 'unMute':
        this.report({ muted: command === 'mute' });
        break;
    }
  }
}

/** A `<video>` element that plays by being told to, and never fetches its address. */
export class FakeVideoElement {
  readonly element: HTMLVideoElement;
  private readonly held = {
    src: '', paused: true, ended: false, currentTime: 0, duration: NaN, playbackRate: 1, muted: false,
  };

  constructor() {
    this.element = document.createElement('video');
    const held = this.held;
    const announce = (name: string) => this.element.dispatchEvent(new Event(name));
    const properties: PropertyDescriptorMap = {
      src: { get: () => held.src, set: (address: string) => (held.src = address) },
      poster: { value: '', writable: true },
      paused: { get: () => held.paused },
      ended: { get: () => held.ended },
      duration: { get: () => held.duration },
      currentTime: {
        get: () => held.currentTime,
        set: (seconds: number) => {
          held.currentTime = seconds;
          held.ended = false;
          announce('seeking');
          announce('seeked');
        },
      },
      playbackRate: {
        get: () => held.playbackRate,
        set: (rate: number) => {
          held.playbackRate = rate;
          announce('ratechange');
        },
      },
      muted: {
        get: () => held.muted,
        set: (muted: boolean) => {
          held.muted = muted;
          announce('volumechange');
        },
      },
      play: {
        value: () => {
          if (held.ended) {
            held.currentTime = 0;
          }
          held.paused = false;
          held.ended = false;
          announce('play');
          announce('playing');
          return Promise.resolve();
        },
      },
      pause: {
        value: () => {
          if (!held.paused) {
            held.paused = true;
            announce('pause');
          }
        },
      },
    };
    for (const [name, property] of Object.entries(properties)) {
      // Configurable, so a spec can make one of them misbehave.
      Object.defineProperty(this.element, name, { ...property, configurable: true });
    }
  }

  load(duration = 120): void {
    this.held.duration = duration;
    this.element.dispatchEvent(new Event('durationchange'));
    this.element.dispatchEvent(new Event('loadedmetadata'));
  }

  /** Moves a playing video to `seconds`. */
  playTo(seconds: number): void {
    this.held.currentTime = seconds;
    this.element.dispatchEvent(new Event('timeupdate'));
  }

  end(): void {
    this.held.currentTime = this.held.duration;
    this.held.ended = true;
    this.held.paused = true;
    this.element.dispatchEvent(new Event('timeupdate'));
    this.element.dispatchEvent(new Event('pause'));
    this.element.dispatchEvent(new Event('ended'));
  }

  fail(): void {
    this.element.dispatchEvent(new Event('error'));
  }
}

/**
 * Makes players that load nothing, for `HONUWARE_VIDEO_MEDIA`. Every spec that
 * shows a video needs it, or the video is fetched for real.
 *
 * @example
 * const media = new FakeVideoMedia();
 * providers: [{ provide: HONUWARE_VIDEO_MEDIA, useValue: media }]
 * // ...show the video, then:
 * media.youTube.load();
 */
export class FakeVideoMedia implements VideoMedia {
  readonly youTubeFrames: FakeYouTubeFrame[] = [];
  readonly videoElements: FakeVideoElement[] = [];

  /** The frame made last. */
  get youTube(): FakeYouTubeFrame {
    return this.youTubeFrames[this.youTubeFrames.length - 1];
  }

  /** The `<video>` made last. */
  get file(): FakeVideoElement {
    return this.videoElements[this.videoElements.length - 1];
  }

  createYouTubeFrame(address: string, title: string): FakeYouTubeFrame {
    const frame = new FakeYouTubeFrame(address, title);
    this.youTubeFrames.push(frame);
    return frame;
  }

  createVideoElement(): HTMLVideoElement {
    const video = new FakeVideoElement();
    this.videoElements.push(video);
    return video.element;
  }
}
