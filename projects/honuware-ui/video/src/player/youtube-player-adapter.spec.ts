import { FakeYouTubeFrame } from '@honuware/ui/testing';
import { VideoPlayerEvent } from './video-player-adapter';
import { YouTubePlayerAdapter, controllableYouTubeUrl } from './youtube-player-adapter';

describe('controllableYouTubeUrl', () => {
  it("adds this page's controls to the plain embed address", () => {
    const url = new URL(controllableYouTubeUrl(
      'dQw4w9WgXcQ', { autoplay: false, showCaptions: true }, 'https://studio.example'));
    expect(url.origin).toBe('https://www.youtube-nocookie.com');
    expect(url.pathname).toBe('/embed/dQw4w9WgXcQ');
    expect(url.searchParams.get('controls')).toBe('0');
    expect(url.searchParams.get('enablejsapi')).toBe('1');
    expect(url.searchParams.get('origin')).toBe('https://studio.example');
    expect(url.searchParams.get('cc_load_policy')).toBe('1');
    expect(url.searchParams.get('rel')).toBe('0');
  });
});

describe('YouTubePlayerAdapter', () => {
  let frame: FakeYouTubeFrame;
  let adapter: YouTubePlayerAdapter;
  let events: VideoPlayerEvent[];

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1));
    frame = new FakeYouTubeFrame('', '');
    adapter = new YouTubePlayerAdapter(frame);
    events = [];
    adapter.events.subscribe((event) => events.push(event));
  });

  afterEach(() => {
    adapter.destroy();
    jasmine.clock().uninstall();
  });

  const greetings = () => frame.posted.filter((message) => message['event'] === 'listening').length;

  it('greets the frame until it answers, then is ready once', () => {
    jasmine.clock().tick(1000);
    expect(greetings()).toBe(4);
    expect(adapter.ready).toBeFalse();

    frame.load({ duration: 65 });
    expect(adapter.ready).toBeTrue();
    expect(adapter.duration).toBe(65);
    frame.load();
    jasmine.clock().tick(1000);
    expect(greetings()).toBe(4);
    expect(events.filter((event) => event === 'ready').length).toBe(1);
  });

  it('sends each command in the form the IFrame API uses', () => {
    frame.load();
    frame.posted.length = 0;
    adapter.play();
    adapter.pause();
    adapter.seek(12.5);
    adapter.setRate(0.5);
    adapter.setMuted(true);
    adapter.setMuted(false);
    expect(frame.posted).toEqual([
      { func: 'playVideo', args: [] },
      { func: 'pauseVideo', args: [] },
      { func: 'seekTo', args: [12.5, true] },
      { func: 'setPlaybackRate', args: [0.5] },
      { func: 'mute', args: [] },
      { func: 'unMute', args: [] },
    ].map((command) => ({ event: 'command', ...command, id: 1, channel: 'widget' })));
  });

  it('keeps the place to open at until the video plays, as YouTube would start it, and goes there then', () => {
    frame.load();
    adapter.openAt(65);
    expect(frame.commands).not.toContain('seekTo');
    expect(adapter.state).toBe('unstarted');
    expect(adapter.currentTime).toBe(65);
    // YouTube still says it is at the start.
    frame.report({ currentTime: 0, playerState: 5 });
    expect(adapter.currentTime).toBe(65);
    // Started in its own picture, which the page isn't told of beforehand.
    frame.report({ currentTime: 0, playerState: 1 });
    expect(frame.info.currentTime).toBe(65);
    expect(adapter.currentTime).toBe(65);
    // Only the once.
    frame.report({ currentTime: 70 });
    adapter.pause();
    adapter.play();
    expect(frame.commands.filter((command) => command === 'seekTo').length).toBe(1);
    expect(adapter.currentTime).toBe(70);
  });

  it('goes back to the start of a video that waits to open further on without playing it, and anywhere else at once', () => {
    frame.load();
    adapter.openAt(65);
    adapter.seek(0);
    expect(frame.commands).not.toContain('seekTo');
    expect(adapter.currentTime).toBe(0);
    adapter.play();
    expect(frame.commands).not.toContain('seekTo');

    frame.load({ playerState: -1, currentTime: 0 });
    adapter.openAt(65);
    adapter.seek(30);
    expect(frame.info.currentTime).toBe(30);
    expect(adapter.currentTime).toBe(30);
    expect(frame.commands.filter((command) => command === 'seekTo').length).toBe(1);
  });

  it('says what the frame reports', () => {
    frame.load();
    const states: [number, string][] = [
      [1, 'playing'], [3, 'buffering'], [2, 'paused'], [0, 'ended'], [5, 'unstarted'], [-1, 'unstarted'],
    ];
    for (const [number, state] of states) {
      frame.report({ playerState: number });
      expect(adapter.state).withContext(`${number}`).toBe(state as typeof adapter.state);
    }
    frame.report({ playbackRate: 1.5, muted: true, currentTime: 9 });
    expect([adapter.rate, adapter.muted, adapter.currentTime]).toEqual([1.5, true, 9]);
    expect(events).toContain('rate');
    expect(events).toContain('time');
  });

  it("offers YouTube's own speeds once it gives them", () => {
    expect(adapter.rates).toContain(1.75);
    frame.load({ availablePlaybackRates: [1, 1.5] });
    expect(adapter.rates).toEqual([1, 1.5]);
    frame.report({ availablePlaybackRates: [] });
    expect(adapter.rates).toEqual([1, 1.5]);
  });

  it('moves the position on between reports while playing, for a second at most', () => {
    frame.load();
    frame.report({ currentTime: 10, playerState: 1, playbackRate: 2 });
    jasmine.clock().tick(200);
    expect(adapter.currentTime).toBeCloseTo(10.4, 5);
    jasmine.clock().tick(10000);
    expect(adapter.currentTime).toBe(11);
    frame.report({ currentTime: 12, playerState: 2 });
    jasmine.clock().tick(200);
    expect(adapter.currentTime).toBe(12);
  });

  it('asks for errors, and passes them on', () => {
    frame.load();
    expect(frame.posted).toContain(
      { event: 'command', func: 'addEventListener', args: ['onError'], id: 1, channel: 'widget' });
    frame.fail(101);
    expect(events).toContain('error');
  });

  it('ignores messages it does not know', () => {
    frame.load();
    const before = events.length;
    for (const message of [null, 'text', 7, {}, { event: 'somethingNew' }, { event: 'infoDelivery', info: null },
      { event: 'infoDelivery', info: { duration: 'long', currentTime: NaN, playerState: 42 } }]) {
      frame.messages.next(message);
    }
    expect(events.length).toBe(before);
    expect(adapter.duration).toBe(120);
  });

  it('stops greeting and listening once destroyed', () => {
    adapter.destroy();
    jasmine.clock().tick(1000);
    expect(greetings()).toBe(0);
    expect(frame.messages.observed).toBeFalse();
  });
});
