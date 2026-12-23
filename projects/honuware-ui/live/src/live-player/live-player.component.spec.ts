import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { ManagedLiveSession } from '@honuware/ui/access';
import { FakeLiveMedia, FakePeerLinks, FakeVideoMedia, MockLiveAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { HONUWARE_VIDEO_MEDIA } from '@honuware/ui/video';

import { HONUWARE_PEER_LINKS } from '../connection/peer-link';
import { HONUWARE_LIVE_MEDIA } from '../media/live-media';
import { HwLivePlayerComponent } from './live-player.component';

const HOUR_IN_MICROSECONDS = 3_600_000_000;
const BROADCAST = 'dQw4w9WgXcQ';
const RECORDING = 'aqz-KE-bpKQ';

describe('HwLivePlayerComponent', () => {
  let access: MockLiveAccess;
  let media: FakeVideoMedia;
  let fixture: ComponentFixture<HwLivePlayerComponent>;
  let page: HTMLElement;

  function open(session: Partial<ManagedLiveSession>, options: { id?: number | string; failure?: { status: number } } = {}): void {
    media = new FakeVideoMedia();
    TestBed.configureTestingModule({
      imports: [HwLivePlayerComponent],
      providers: [
        provideHonuwareAccessMock({
          live: { sessions: [{ id: 1, title: 'Saturday Q&A', ...session }] },
          video: { videos: [{ id: 7, source_url: `https://youtu.be/${RECORDING}` }, { id: 8, source_url: `https://youtu.be/${BROADCAST}` }] },
        }, (mocks) => (access = mocks.live)),
        { provide: HONUWARE_VIDEO_MEDIA, useValue: media },
        { provide: HONUWARE_LIVE_MEDIA, useValue: new FakeLiveMedia() },
        { provide: HONUWARE_PEER_LINKS, useValue: new FakePeerLinks() },
      ],
    });
    access.failNextWith = options.failure ?? null;
    fixture = TestBed.createComponent(HwLivePlayerComponent);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('sessionId', options.id ?? 1);
    fixture.detectChanges();
  }

  /** Lets time pass, and shows what came of it. */
  function wait(milliseconds: number): void {
    tick(milliseconds);
    fixture.detectChanges();
  }

  function leave(): void {
    fixture.destroy();
    // A player's own greeting stops with it; nothing else may be left.
    discardPeriodicTasks();
  }

  const inAnHour = () => Date.now() * 1000 + HOUR_IN_MICROSECONDS;
  const checks = () => access.calls.filter((call) => call === 'getLiveSession').length;
  const button = (name: string) =>
    Array.from(page.querySelectorAll('button')).find((one) => one.textContent!.trim() === name);

  function setHidden(hidden: boolean): void {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
  }
  afterEach(() => delete (document as { hidden?: boolean }).hidden);

  it('goes from scheduled to live to ended to recorded, with the page left open', fakeAsync(() => {
    open({ scheduled_start_at: Date.now() * 1000 + HOUR_IN_MICROSECONDS });
    expect(page.querySelector('[role=timer]')!.textContent).toBe('Starts in 1 hour');
    expect(page.querySelector('hw-video-player')).toBeNull();

    access.startLiveSession(1);
    wait(15_000);
    expect(page.querySelector('[role=timer]')).toBeNull();
    expect(media.youTube.address).toContain(`/embed/${BROADCAST}?`);
    expect(button('Go to live')).toBeDefined();
    media.youTube.load();
    media.youTube.report({ playerState: 1 });

    access.endLiveSession(1);
    media.youTube.end();
    wait(15_000);
    expect(page.textContent).toContain('This session has ended.');
    expect(page.querySelector('hw-video-player')).toBeNull();

    access.attachLiveRecording(1, 7);
    wait(15_000);
    expect(media.youTube.address).toContain(`/embed/${RECORDING}?`);
    expect(page.textContent).not.toContain('This session has ended.');
    expect(button('Go to live')).toBeUndefined();
    expect(media.youTubeFrames.length).toBe(2);

    // There's nothing more to wait for.
    const asked = checks();
    wait(120_000);
    expect(checks()).toBe(asked);
    leave();
  }));

  it('counts down by the second, then says it is starting soon', fakeAsync(() => {
    open({ scheduled_start_at: Date.now() * 1000 + 62_000_000 });
    expect(page.textContent).toContain('Starts in 1 minute 2 seconds');
    wait(1000);
    expect(page.textContent).toContain('Starts in 1 minute 1 second');
    expect(page.textContent).not.toContain('Starting soon.');
    wait(61_000);
    expect(page.textContent).toContain('Starting soon.');
    expect(page.querySelector('[role=timer]')).toBeNull();
    leave();
  }));

  it('never makes the running video again, whatever the checks find', fakeAsync(() => {
    open({ status: 'live' });
    const video = media.youTube;
    const element = page.querySelector('[data-fake-youtube]')!;
    video.load();
    video.report({ playerState: 1, currentTime: 40 });
    const stillRunning = (when: string) => {
      expect(media.youTubeFrames.length).withContext(when).toBe(1);
      expect(page.querySelector('[data-fake-youtube]')).withContext(when).toBe(element as Element);
    };

    wait(60_000);
    stillRunning('nothing changed');
    access.sessions[0].title = 'A better name';
    wait(15_000);
    expect(page.textContent).toContain('A better name');
    stillRunning('the title changed');
    access.failNextWith = { status: 500 };
    wait(15_000);
    stillRunning('a check failed');

    access.endLiveSession(1);
    wait(15_000);
    expect(page.textContent).toContain('This session has ended.');
    stillRunning('ended while still playing');
    access.attachLiveRecording(1, 7);
    wait(15_000);
    stillRunning('a recording came while still playing');
    button('Watch the recording')!.click();
    fixture.detectChanges();
    expect(media.youTube.address).toContain(RECORDING);
    expect(button('Watch the recording')).toBeUndefined();
    leave();
  }));

  it('goes on to the recording by itself once the broadcast has stopped playing', fakeAsync(() => {
    open({ status: 'live' });
    media.youTube.load();
    media.youTube.report({ playerState: 1 });
    access.endLiveSession(1);
    access.attachLiveRecording(1, 7);
    wait(15_000);
    expect(media.youTubeFrames.length).toBe(1);
    media.youTube.end();
    wait(15_000);
    expect(media.youTube.address).toContain(RECORDING);
    leave();
  }));

  it('keeps the same player when the recording is the broadcast itself', fakeAsync(() => {
    open({ status: 'live' });
    media.youTube.load();
    access.endLiveSession(1);
    access.attachLiveRecording(1, 8);
    wait(15_000);
    expect(media.youTubeFrames.length).toBe(1);
    expect(button('Go to live')).toBeUndefined();
    expect(page.querySelector('hw-video-practice-controls')).not.toBeNull();
    leave();
  }));

  it('moves to another address the host gives while live', fakeAsync(() => {
    open({ status: 'live', source_url: '' });
    expect(page.textContent).toContain('This session has started. Its video will be here soon.');
    access.sessions[0].source_url = `https://www.youtube.com/live/${BROADCAST}`;
    wait(15_000);
    expect(media.youTube.address).toContain(BROADCAST);
    expect(page.textContent).not.toContain('will be here soon');
    leave();
  }));

  it('asks every 15 seconds, slower while the tab is hidden, and at once when it is back', fakeAsync(() => {
    open({ scheduled_start_at: Date.now() * 1000 + HOUR_IN_MICROSECONDS });
    expect(checks()).toBe(1);
    wait(14_999);
    expect(checks()).toBe(1);
    wait(1);
    expect(checks()).toBe(2);

    setHidden(true);
    wait(15_000);
    expect(checks()).withContext('the one already due').toBe(3);
    wait(59_000);
    expect(checks()).toBe(3);
    setHidden(false);
    expect(checks()).toBe(4);
    leave();
    tick(60_000);
    expect(checks()).withContext('after leaving').toBe(4);
  }));

  it('says a session was cancelled, and stops asking', fakeAsync(() => {
    open({ scheduled_start_at: inAnHour() });
    access.cancelLiveSession(1);
    wait(15_000);
    expect(page.textContent).toContain('This session was cancelled.');
    wait(60_000);
    expect(checks()).toBe(2);
    leave();
  }));

  it("says a session isn't available, before or while it is shown", fakeAsync(() => {
    open({ visibility: 'private' });
    expect(page.textContent).toContain("This session isn't available.");
    wait(60_000);
    expect(checks()).toBe(1);

    fixture.componentRef.setInput('sessionId', 'abc');
    fixture.detectChanges();
    expect(page.textContent).toContain("This session isn't available.");
    expect(checks()).toBe(1);
    leave();

    TestBed.resetTestingModule();
    open({ status: 'live' });
    access.sessions = [];
    wait(15_000);
    expect(page.textContent).toContain("This session isn't available.");
    expect(page.querySelector('hw-video-player')).toBeNull();
    leave();
  }));

  it('offers another try when the first load fails', fakeAsync(() => {
    open({ scheduled_start_at: inAnHour() }, { failure: { status: 500 } });
    expect(page.textContent).toContain("The session couldn't be loaded.");
    button('Try again')!.click();
    fixture.detectChanges();
    expect(page.textContent).toContain('Saturday Q&A');
    leave();
  }));

  it('shows another session when given one', fakeAsync(() => {
    open({ status: 'live' }, { id: '1' });
    access.sessions.push({ ...access.sessions[0], id: 2, title: 'Sunday Q&A', status: 'scheduled', scheduled_start_at: inAnHour() });
    fixture.componentRef.setInput('sessionId', 2);
    fixture.detectChanges();
    expect(page.querySelector('h1')!.textContent).toBe('Sunday Q&A');
    expect(page.querySelector('hw-video-player')).toBeNull();
    leave();
  }));

  it('offers joining only when the site does, and only until the session is over', fakeAsync(() => {
    open({ status: 'live' });
    expect(page.querySelector('hw-raise-hand')).toBeNull();
    fixture.componentRef.setInput('joining', true);
    fixture.detectChanges();
    expect(button('Ask to join')).toBeDefined();
    access.endLiveSession(1);
    wait(15_000);
    expect(page.querySelector('hw-raise-hand')).toBeNull();
    leave();
  }));

  it('gives an invited guest the stage in place of the player, and the player back when they leave', fakeAsync(() => {
    open({ status: 'live' });
    access.participants.push({
      id: 5, session_id: 1, person_id: 1, name: 'Ada', status: 'invited', requested_at: 1, invited_at: 1,
      on_stage_at: null, closed_at: null, agreed_to_recording: true, agreed_to_being_shown: true,
      confirmed_adult: true, consented_at: 1, consent_version: 'v1',
    });
    fixture.componentRef.setInput('joining', true);
    fixture.detectChanges();
    expect(page.querySelector('hw-guest-stage')).not.toBeNull();
    expect(page.querySelector('hw-video-player')).toBeNull();
    button('Leave')!.click();
    fixture.detectChanges();
    expect(page.querySelector('hw-guest-stage')).toBeNull();
    expect(page.querySelector('hw-video-player')).not.toBeNull();
    expect(button('Ask to join')).toBeDefined();
    leave();
  }));

  it('fits a 320 px page with no sideways scrolling, whatever the title', fakeAsync(() => {
    open({ title: 'x'.repeat(200), description: 'y'.repeat(200), status: 'live' });
    page.style.width = '320px';
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
    leave();
  }));
});
