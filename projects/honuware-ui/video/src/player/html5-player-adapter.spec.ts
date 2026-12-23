import { FakeVideoElement } from '@honuware/ui/testing';
import { Html5PlayerAdapter } from './html5-player-adapter';
import { VideoPlayerEvent } from './video-player-adapter';

describe('Html5PlayerAdapter', () => {
  let video: FakeVideoElement;
  let adapter: Html5PlayerAdapter;
  let events: VideoPlayerEvent[];

  beforeEach(() => {
    video = new FakeVideoElement();
    adapter = new Html5PlayerAdapter(video.element);
    events = [];
    adapter.events.subscribe((event) => events.push(event));
  });

  it('is ready once the length is known', () => {
    expect([adapter.ready, adapter.duration, adapter.state]).toEqual([false, 0, 'unstarted']);
    video.load(65);
    video.load(65);
    expect([adapter.ready, adapter.duration]).toEqual([true, 65]);
    expect(events.filter((event) => event === 'ready').length).toBe(1);
  });

  it('plays, pauses, seeks and ends', () => {
    video.load();
    adapter.play();
    expect(adapter.state).toBe('playing');
    video.element.dispatchEvent(new Event('waiting'));
    expect(adapter.state).toBe('buffering');
    video.element.dispatchEvent(new Event('playing'));
    expect(adapter.state).toBe('playing');
    adapter.pause();
    expect(adapter.state).toBe('paused');
    adapter.seek(30);
    expect(adapter.currentTime).toBe(30);
    video.end();
    expect(adapter.state).toBe('ended');
    expect(events).toContain('time');
  });

  it('sets the speed and the sound, and says so', () => {
    video.load();
    adapter.setRate(0.5);
    adapter.setMuted(true);
    expect([video.element.playbackRate, adapter.rate]).toEqual([0.5, 0.5]);
    expect([video.element.muted, adapter.muted]).toEqual([true, true]);
    expect(events.slice(-2)).toEqual(['rate', 'state']);
    expect(adapter.rates).toEqual([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
  });

  it('stays paused, with nothing thrown, when the browser refuses to play', async () => {
    Object.defineProperty(video.element, 'play', { value: () => Promise.reject(new Error('NotAllowedError')) });
    adapter.play();
    await Promise.resolve();
    expect(adapter.state).toBe('unstarted');
  });

  it('passes an error on', () => {
    video.fail();
    expect(events).toEqual(['error']);
  });

  it('stops the sound and stops listening once destroyed', () => {
    video.load();
    adapter.play();
    events.length = 0;
    adapter.destroy();
    video.playTo(5);
    expect(video.element.paused).toBeTrue();
    expect(events).toEqual([]);
  });
});
