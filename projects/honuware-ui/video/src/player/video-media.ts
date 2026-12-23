import { InjectionToken } from '@angular/core';
import { Observable, filter, fromEvent, map } from 'rxjs';

/** Where every YouTube frame comes from: the host that sets no cookie until play. */
export const YOUTUBE_FRAME_ORIGIN = 'https://www.youtube-nocookie.com';

/** An embedded YouTube player and the messages that go between it and the page. */
export interface YouTubeFrame {
  readonly element: HTMLElement;
  /** What this frame says, and nothing any other window does. */
  readonly messages: Observable<unknown>;
  post(message: object): void;
}

/**
 * Makes the elements a video plays in. It is the one place the player reaches
 * outside the page, so a spec provides FakeVideoMedia (@honuware/ui/testing)
 * for HONUWARE_VIDEO_MEDIA and loads nothing.
 */
export interface VideoMedia {
  /** `address` is an embed address on YOUTUBE_FRAME_ORIGIN; anything else throws. */
  createYouTubeFrame(address: string, title: string): YouTubeFrame;
  createVideoElement(): HTMLVideoElement;
}

export class BrowserVideoMedia implements VideoMedia {
  createYouTubeFrame(address: string, title: string): YouTubeFrame {
    if (!address.startsWith(`${YOUTUBE_FRAME_ORIGIN}/embed/`)) {
      throw new Error('A video frame may only be a youtube-nocookie.com embed.');
    }
    const element = document.createElement('iframe');
    element.title = title;
    element.loading = 'lazy';
    // YouTube refuses to play for a page that doesn't say where it is.
    element.referrerPolicy = 'strict-origin-when-cross-origin';
    // Without `autoplay` the page's own Play button couldn't start the frame.
    element.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    element.allowFullscreen = true;
    element.src = address;
    return {
      element,
      messages: fromEvent<MessageEvent>(window, 'message').pipe(
        filter((event) => event.origin === YOUTUBE_FRAME_ORIGIN
          && event.source !== null && event.source === element.contentWindow),
        map((event) => parseMessage(event.data)),
      ),
      post: (message) => element.contentWindow?.postMessage(JSON.stringify(message), YOUTUBE_FRAME_ORIGIN),
    };
  }

  createVideoElement(): HTMLVideoElement {
    return document.createElement('video');
  }
}

function parseMessage(data: unknown): unknown {
  if (typeof data !== 'string') {
    return data;
  }
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

export const HONUWARE_VIDEO_MEDIA = new InjectionToken<VideoMedia>(
  'HONUWARE_VIDEO_MEDIA',
  { providedIn: 'root', factory: () => new BrowserVideoMedia() },
);
