import { TestBed } from '@angular/core/testing';
import { BrowserVideoMedia, HONUWARE_VIDEO_MEDIA, YouTubeFrame } from './video-media';

// The frames here are never put on the page, so nothing is loaded.
describe('BrowserVideoMedia', () => {
  const ADDRESS = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0';

  function frameWithWindow(): { frame: YouTubeFrame; contentWindow: Window; postMessage: jasmine.Spy } {
    const frame = new BrowserVideoMedia().createYouTubeFrame(ADDRESS, 'Foot Locks');
    // A message can only come from a real window, so a blank one stands in.
    const blank = document.createElement('iframe');
    document.body.appendChild(blank);
    const contentWindow = blank.contentWindow!;
    const postMessage = spyOn(contentWindow, 'postMessage');
    Object.defineProperty(frame.element, 'contentWindow', { value: contentWindow });
    return { frame, contentWindow, postMessage };
  }

  afterEach(() => document.querySelectorAll('body > iframe').forEach((frame) => frame.remove()));

  function say(data: unknown, origin: string, source: Window): void {
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  }

  it('is what the token gives by default', () => {
    expect(TestBed.inject(HONUWARE_VIDEO_MEDIA)).toBeInstanceOf(BrowserVideoMedia);
  });

  it('makes a titled frame that may play when the page says so, and tells YouTube only the site', () => {
    const frame = new BrowserVideoMedia().createYouTubeFrame(ADDRESS, 'Foot Locks').element as HTMLIFrameElement;
    expect(frame.src).toBe(ADDRESS);
    expect(frame.title).toBe('Foot Locks');
    expect(frame.allow).toContain('autoplay');
    expect(frame.referrerPolicy).toBe('strict-origin-when-cross-origin');
  });

  it('refuses any address but a no-cookie embed', () => {
    for (const address of [
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com.evil.test/embed/dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com/redirect?q=x',
      'javascript:alert(1)',
    ]) {
      expect(() => new BrowserVideoMedia().createYouTubeFrame(address, '')).withContext(address).toThrowError();
    }
  });

  it('posts to the no-cookie host only', () => {
    const { frame, postMessage } = frameWithWindow();
    frame.post({ event: 'listening' });
    expect(postMessage.calls.mostRecent().args as unknown[])
      .toEqual(['{"event":"listening"}', 'https://www.youtube-nocookie.com']);
  });

  it('hears its own frame, and no other window or site', () => {
    const { frame, contentWindow } = frameWithWindow();
    const heard: unknown[] = [];
    const subscription = frame.messages.subscribe((message) => heard.push(message));
    say('{"event":"onReady"}', 'https://www.youtube-nocookie.com', contentWindow);
    say('{"event":"evil"}', 'https://evil.test', contentWindow);
    say('{"event":"other frame"}', 'https://www.youtube-nocookie.com', window);
    say('not json', 'https://www.youtube-nocookie.com', contentWindow);
    subscription.unsubscribe();
    say('{"event":"late"}', 'https://www.youtube-nocookie.com', contentWindow);
    expect(heard).toEqual([{ event: 'onReady' }, null]);
  });

  it('makes a video element', () => {
    expect(new BrowserVideoMedia().createVideoElement().tagName).toBe('VIDEO');
  });
});
