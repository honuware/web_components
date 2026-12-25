import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PlaybackDescriptor } from '@honuware/ui/access';
import { FakeVideoElement, FakeVideoMedia, FakeYouTubeFrame } from '@honuware/ui/testing';

import { HwVideoPracticeControlsComponent } from '../practice-controls/practice-controls.component';
import { HONUWARE_VIDEO_MEDIA } from './video-media';
import { HwVideoPlayerComponent } from './video-player.component';

const YOUTUBE: PlaybackDescriptor = { kind: 'youtube', youtube_id: 'dQw4w9WgXcQ', url: null, mime_type: null };
const FILE: PlaybackDescriptor = {
  kind: 'file', youtube_id: null, url: 'https://cdn.example.com/tour.mp4', mime_type: 'video/mp4',
};
const PLAYERS: { name: string; playback: PlaybackDescriptor; made: (media: FakeVideoMedia) => FakeYouTubeFrame | FakeVideoElement }[] = [
  { name: 'YouTube', playback: YOUTUBE, made: (media) => media.youTube },
  { name: 'HTML5', playback: FILE, made: (media) => media.file },
];

describe('HwVideoPlayerComponent', () => {
  let media: FakeVideoMedia;
  let fixture: ComponentFixture<HwVideoPlayerComponent>;
  let page: HTMLElement;

  function show(playback: PlaybackDescriptor | null, inputs: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(HwVideoPlayerComponent);
    fixture.componentRef.setInput('playback', playback);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    page = fixture.nativeElement;
  }

  beforeEach(() => {
    media = new FakeVideoMedia();
    TestBed.configureTestingModule({
      imports: [HwVideoPlayerComponent],
      providers: [{ provide: HONUWARE_VIDEO_MEDIA, useValue: media }],
    });
  });

  const button = (name: string) => page.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
  const slider = () => page.querySelector<HTMLInputElement>('input[type=range]')!;
  const press = (key: string, target: HTMLElement = button('Mute')) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    fixture.detectChanges();
  };
  const click = (name: string) => {
    button(name).click();
    fixture.detectChanges();
  };

  for (const { name, playback, made } of PLAYERS) {
    describe(`on ${name}`, () => {
      // A playing YouTube video's position moves on with the clock, so the clock only moves when a test says so.
      beforeEach(() => {
        jasmine.clock().install();
        jasmine.clock().mockDate(new Date(2026, 0, 1));
      });
      afterEach(() => {
        fixture.destroy();
        jasmine.clock().uninstall();
      });

      function showReady(duration = 120): FakeYouTubeFrame | FakeVideoElement {
        show(playback, { title: 'Foot Locks' });
        const player = made(media);
        if (player instanceof FakeYouTubeFrame) {
          player.load({ duration });
        } else {
          player.load(duration);
        }
        fixture.detectChanges();
        return player;
      }

      describe('how far the viewer has got', () => {
        let said: { positionMs: number; durationMs: number | null }[];
        let refused: number;
        function watch(inputs: Record<string, unknown> = {}): FakeYouTubeFrame | FakeVideoElement {
          said = [];
          show(playback, { title: 'Foot Locks', ...inputs });
          fixture.componentInstance.position.subscribe((position) => said.push(position));
          refused = 0;
          fixture.componentInstance.startRefused.subscribe(() => refused++);
          const player = made(media);
          if (player instanceof FakeYouTubeFrame) {
            player.load({ duration: 120 });
          } else {
            player.load(120);
          }
          fixture.detectChanges();
          return player;
        }

        it('is told about every 15 seconds while the video plays', () => {
          const player = watch();
          expect(said).toEqual([]);
          click('Play');
          jasmine.clock().tick(14_000);
          player.playTo(14);
          expect(said).toEqual([]);
          jasmine.clock().tick(1_000);
          player.playTo(15);
          expect(said).toEqual([{ positionMs: 15_000, durationMs: 120_000 }]);
          jasmine.clock().tick(5_000);
          player.playTo(20);
          expect(said.length).toBe(1);
          jasmine.clock().tick(10_000);
          player.playTo(30);
          expect(said[1]).toEqual({ positionMs: 30_000, durationMs: 120_000 });
        });

        it('is told on pause and at the end, once each', () => {
          const player = watch();
          click('Play');
          player.playTo(7);
          click('Pause');
          expect(said).toEqual([{ positionMs: 7_000, durationMs: 120_000 }]);
          // Nothing moved, so there is nothing new to say.
          window.dispatchEvent(new Event('pagehide'));
          expect(said.length).toBe(1);
          click('Play');
          player.end();
          expect(said[said.length - 1]).toEqual({ positionMs: 120_000, durationMs: 120_000 });
        });

        it('is told on leaving: when the tab goes, and when the page does', () => {
          const player = watch();
          click('Play');
          player.playTo(4);
          window.dispatchEvent(new Event('pagehide'));
          expect(said).toEqual([{ positionMs: 4_000, durationMs: 120_000 }]);
          player.playTo(9);
          fixture.destroy();
          expect(said[1]).toEqual({ positionMs: 9_000, durationMs: 120_000 });
          expect(said.length).toBe(2);
        });

        it('says nothing of a video nobody played', () => {
          watch();
          window.dispatchEvent(new Event('pagehide'));
          fixture.destroy();
          expect(said).toEqual([]);
        });

        it('opens where the viewer left off, and goes back to the start when asked', () => {
          const player = watch({ startAt: 65 });
          expect(fixture.componentInstance.adapter()!.currentTime).toBe(65);
          fixture.componentInstance.seekTo(0);
          expect(fixture.componentInstance.adapter()!.currentTime).toBe(0);
          // Only the once: what the video says next doesn't send it back.
          player.playTo(3);
          expect(fixture.componentInstance.adapter()!.currentTime).toBe(3);
          expect(said).toEqual([]);
        });

        it('goes to another place when told, and plays only when told to play', () => {
          watch({ startAt: 65 });
          const player = fixture.componentInstance;
          expect(player.openAt(80)).toBeTrue();
          expect(player.adapter()!.currentTime).toBe(80);
          expect(player.adapter()!.state).toBe('unstarted');
          expect(player.openAt(500)).toBeFalse();
          expect(player.adapter()!.currentTime).toBe(80);
          player.playFrom(20);
          expect(player.adapter()!.currentTime).toBe(20);
          expect(player.adapter()!.state).toBe('playing');
        });

        it('says when the place to open at is past the end, and only then', () => {
          watch({ startAt: 65 });
          expect(refused).toBe(0);
          watch({ startAt: 500 });
          expect(refused).toBe(1);
          expect(fixture.componentInstance.adapter()!.currentTime).toBe(0);
        });

        it('lets go of a part that repeats only to go outside it', () => {
          watch();
          const player = fixture.componentInstance;
          const loop = fixture.debugElement.query(By.directive(HwVideoPracticeControlsComponent)).componentInstance as HwVideoPracticeControlsComponent;
          player.playFrom(30);
          loop.loopPart(30, 60);
          player.playFrom(45);
          expect(loop.looping()).toBeTrue();
          player.playFrom(60);
          expect(loop.looping()).toBeFalse();
          expect(player.adapter()!.currentTime).toBe(60);
          loop.loopPart(30, null);
          player.openAt(10);
          expect(loop.looping()).toBeFalse();
          expect(player.adapter()!.currentTime).toBe(10);
        });

        it('waits at that place, playing nothing, until somebody presses Play', () => {
          const player = watch({ startAt: 65 });
          expect(button('Play')).not.toBeNull();
          expect(fixture.componentInstance.adapter()!.state).not.toBe('playing');
          expect(page.textContent).toContain('1:05 / 2:00');
          click('Play');
          expect(button('Pause')).not.toBeNull();
          expect(fixture.componentInstance.adapter()!.currentTime).toBe(65);
          if (player instanceof FakeYouTubeFrame) {
            expect(player.info.currentTime).toBe(65);
          }
        });

        it('says nothing of a broadcast, which has no place to come back to', () => {
          const player = watch({ live: true });
          fixture.componentInstance.adapter()!.play();
          player.playTo(5);
          fixture.componentInstance.adapter()!.pause();
          window.dispatchEvent(new Event('pagehide'));
          expect(said).toEqual([]);
        });

        it('is told where one video was left when another takes its place, and starts again for that one', () => {
          const player = watch();
          click('Play');
          player.playTo(5);
          const other = PLAYERS.find((candidate) => candidate.name !== name)!;
          fixture.componentRef.setInput('playback', other.playback);
          fixture.detectChanges();
          expect(said).toEqual([{ positionMs: 5_000, durationMs: 120_000 }]);
          const next = other.made(media);
          if (next instanceof FakeYouTubeFrame) {
            next.load({ duration: 60 });
          } else {
            next.load(60);
          }
          fixture.detectChanges();
          // Not yet played, so there is nothing to say of it.
          window.dispatchEvent(new Event('pagehide'));
          expect(said.length).toBe(1);
          click('Play');
          next.playTo(5);
          click('Pause');
          expect(said[1]).toEqual({ positionMs: 5_000, durationMs: 60_000 });
        });

        it('opens at the start when the place to open at is past the end', () => {
          watch({ startAt: 500 });
          expect(fixture.componentInstance.adapter()!.currentTime).toBe(0);
        });
      });

      it('waits for the player before its controls work', () => {
        show(playback);
        expect(button('Play').disabled).toBeTrue();
        expect(slider().disabled).toBeTrue();
      });

      it('plays and pauses, and the button says which', () => {
        showReady();
        click('Play');
        expect(button('Play')).toBeNull();
        click('Pause');
        expect(button('Play').disabled).toBeFalse();
      });

      it('shows the position, and seeks when the slider is let go', () => {
        const player = showReady(200);
        player.playTo(65);
        fixture.detectChanges();
        expect(page.textContent).toContain('1:05 / 3:20');
        expect(slider().getAttribute('aria-valuetext')).toBe('1:05 of 3:20');

        slider().value = '90';
        slider().dispatchEvent(new Event('input'));
        // The video goes on reporting while the slider is held; it stays put.
        player.playTo(66);
        fixture.detectChanges();
        expect(page.textContent).toContain('1:30 / 3:20');
        slider().dispatchEvent(new Event('change'));
        fixture.detectChanges();
        expect(fixture.componentInstance.adapter()!.currentTime).toBe(90);
      });

      it('mutes', () => {
        showReady();
        click('Mute');
        expect(button('Mute').getAttribute('aria-pressed')).toBe('true');
        click('Mute');
        expect(button('Mute').getAttribute('aria-pressed')).toBe('false');
      });

      it('works from the keyboard', () => {
        const player = showReady();
        press('k');
        expect(button('Pause')).not.toBeNull();
        press('k');
        expect(button('Play')).not.toBeNull();
        press('m');
        expect(button('Mute').getAttribute('aria-pressed')).toBe('true');
        player.playTo(10);
        press('ArrowRight');
        expect(fixture.componentInstance.adapter()!.currentTime).toBe(15);
        press('ArrowLeft');
        press('ArrowLeft');
        press('ArrowLeft');
        press('ArrowLeft');
        expect(fixture.componentInstance.adapter()!.currentTime).toBe(0);
      });

      it("leaves the slider's keys and the browser's shortcuts alone", () => {
        showReady();
        press('k', slider());
        press('ArrowRight', slider());
        button('Mute').dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
        fixture.detectChanges();
        expect(button('Play')).not.toBeNull();
        expect(fixture.componentInstance.adapter()!.currentTime).toBe(0);
      });

      it('steps the speed from the keyboard', () => {
        showReady();
        const adapter = fixture.componentInstance.adapter()!;
        press('>');
        expect(adapter.rate).toBe(1.25);
        press('<');
        press('<');
        expect(adapter.rate).toBe(0.75);
        localStorage.removeItem('hw.video.speed');
      });

      it('mirrors the picture and nothing else', () => {
        showReady();
        const mirror = Array.from(page.querySelectorAll('button')).find((one) => one.textContent!.trim() === 'Mirror')!;
        const video = page.querySelector('.hw-video-player__picture')!.firstElementChild!;
        mirror.click();
        fixture.detectChanges();

        const flipped = Array.from(page.querySelectorAll('*'))
          .filter((element) => getComputedStyle(element).transform.startsWith('matrix(-1,'));
        expect(flipped.map((element) => element.className))
          .toEqual(['hw-video-player__picture hw-video-player__picture--mirrored']);
        // The video is inside it, not made again; no control is, nor any of YouTube's.
        expect(flipped[0].firstElementChild).toBe(video);
        expect(flipped[0].querySelector('button, input, select, [aria-label="Practice"]')).toBeNull();
        if (name === 'YouTube') {
          expect(media.youTube.address).toContain('&controls=0');
        } else {
          expect(media.file.element.controls).toBeFalse();
        }

        mirror.click();
        fixture.detectChanges();
        expect(getComputedStyle(flipped[0]).transform).toBe('none');
      });

      it('says so when the video cannot be played', () => {
        showReady().fail();
        fixture.detectChanges();
        expect(page.textContent).toContain("This video can't be played here.");
        expect(button('Play')).toBeNull();
      });

      it('does not restart for a new title or an equal descriptor, and does for another video', () => {
        showReady();
        const made = () => media.youTubeFrames.length + media.videoElements.length;
        fixture.componentRef.setInput('playback', { ...playback });
        fixture.componentRef.setInput('title', 'Heel Hooks');
        fixture.detectChanges();
        expect(made()).toBe(1);
        fixture.componentRef.setInput('playback', { ...YOUTUBE, youtube_id: 'aqz-KE-bpKQ' });
        fixture.detectChanges();
        expect(made()).toBe(2);
        expect(page.querySelector('.hw-video-player__picture')!.childElementCount).toBe(1);
        expect(button('Play').disabled).toBeTrue();
      });

      it('plays another video after one that failed', () => {
        showReady().fail();
        fixture.detectChanges();
        fixture.componentRef.setInput('playback', { ...YOUTUBE, youtube_id: 'aqz-KE-bpKQ' });
        fixture.detectChanges();
        expect(page.textContent).not.toContain("can't be played");
        expect(media.youTube.address).toContain('/embed/aqz-KE-bpKQ?');
      });

      it('offers Go to live for a broadcast, and the practice controls once it is over, in the same player', () => {
        const player = showReady(200);
        const goToLive = () =>
          Array.from(page.querySelectorAll('button')).find((one) => one.textContent!.trim() === 'Go to live');
        expect(goToLive()).toBeUndefined();

        fixture.componentRef.setInput('live', true);
        fixture.detectChanges();
        expect(page.querySelector('hw-video-practice-controls')).toBeNull();
        player.playTo(30);
        goToLive()!.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.adapter()!.currentTime).toBe(200);
        expect(button('Pause')).not.toBeNull();

        fixture.componentRef.setInput('live', false);
        fixture.detectChanges();
        expect(goToLive()).toBeUndefined();
        expect(page.querySelector('hw-video-practice-controls')).not.toBeNull();
        expect(media.youTubeFrames.length + media.videoElements.length).toBe(1);
      });

      it('keeps the speed a broadcast played at once it is over, and gives the next video the remembered one', () => {
        localStorage.setItem('hw.video.speed', '0.5');
        show(playback, { live: true });
        const load = () => {
          const player = made(media);
          if (player instanceof FakeYouTubeFrame) {
            player.load();
          } else {
            player.load();
          }
          fixture.detectChanges();
        };
        load();
        click('Play');
        fixture.componentRef.setInput('live', false);
        fixture.detectChanges();
        made(media).playTo(31);
        fixture.detectChanges();
        expect(page.querySelector('hw-video-practice-controls')).not.toBeNull();
        expect(fixture.componentInstance.adapter()!.rate).toBe(1);

        fixture.componentRef.setInput('playback', playback.kind === 'youtube'
          ? { ...playback, youtube_id: 'aqz-KE-bpKQ' } : { ...playback, url: 'https://cdn.example.com/recording.mp4' });
        fixture.detectChanges();
        load();
        expect(fixture.componentInstance.adapter()!.rate).toBe(0.5);
        localStorage.removeItem('hw.video.speed');
      });

      it('lets go of the player when it leaves the page', () => {
        showReady();
        const adapter = fixture.componentInstance.adapter()!;
        const destroy = spyOn(adapter, 'destroy').and.callThrough();
        fixture.destroy();
        expect(destroy).toHaveBeenCalled();
      });

      it('fits a 320 px page with no sideways scrolling', () => {
        show(playback);
        page.style.width = '320px';
        expect(page.scrollWidth).toBeLessThanOrEqual(320);
        for (const part of Array.from(page.querySelectorAll('button, input, span'))) {
          expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(page.getBoundingClientRect().left + 320.5);
        }
      });
    });
  }

  it('loads YouTube only from youtube-nocookie, with only the ID from the server', () => {
    show(YOUTUBE);
    expect(media.youTube.address).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
    expect(media.youTube.title).toBe('Video');
  });

  it('refuses a descriptor that does not check out, and makes no player for it', () => {
    const bad: (PlaybackDescriptor | null)[] = [
      null,
      { kind: 'none', youtube_id: null, url: null, mime_type: null },
      { kind: 'hls', youtube_id: null, url: 'https://cdn.example.com/live.m3u8', mime_type: null },
      { ...YOUTUBE, youtube_id: '../../evil' },
      { ...YOUTUBE, youtube_id: null },
      { ...FILE, url: 'javascript:alert(1)//.mp4' },
      { ...FILE, url: 'http://cdn.example.com/tour.mp4' },
      { ...FILE, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      { ...FILE, url: null },
    ];
    for (const playback of bad) {
      show(playback);
      expect(page.textContent).withContext(JSON.stringify(playback)).toContain("This video can't be played here.");
    }
    expect(media.youTubeFrames.length + media.videoElements.length).toBe(0);
  });

  it('plays a file muted when it plays by itself, with its poster', () => {
    show(FILE, { autoplay: true, posterUrl: '/api/poster' });
    const video = media.file.element;
    expect([video.autoplay, video.muted, video.poster]).toEqual([true, true, '/api/poster']);
    expect(video.src).toBe('https://cdn.example.com/tour.mp4');
    expect(video.controls).toBeFalse();
  });

  it("plays and pauses when a file's picture is clicked", () => {
    show(FILE);
    media.file.load();
    media.file.element.click();
    fixture.detectChanges();
    expect(button('Pause')).not.toBeNull();
  });

  it("uses the player's own controls when it is told to show none", () => {
    show(YOUTUBE, { controls: false, autoplay: true, showCaptions: true });
    expect(media.youTube.address).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
      + '?rel=0&iv_load_policy=3&playsinline=1&autoplay=1&mute=1&cc_load_policy=1');
    expect(page.querySelector('button')).toBeNull();

    show(FILE, { controls: false });
    expect(media.file.element.controls).toBeTrue();
    expect(page.querySelector('button')).toBeNull();
  });

  describe('full screen', () => {
    const player = () => page.querySelector<HTMLElement>('.hw-video-player')!;

    beforeEach(() => {
      show(YOUTUBE);
      media.youTube.load();
      fixture.detectChanges();
    });

    it('asks for the whole player, so its controls come too', () => {
      const request = jasmine.createSpy('requestFullscreen').and.returnValue(Promise.resolve());
      player().requestFullscreen = request;
      click('Full screen');
      expect(request).toHaveBeenCalled();
    });

    // The browser's side of it: what is full screen now, and the news that it changed.
    function browserShows(element: Element | null): void {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => element });
      document.dispatchEvent(new Event('fullscreenchange'));
      fixture.detectChanges();
    }
    const pressed = () => button('Full screen').getAttribute('aria-pressed');
    const fillsWindow = () => player().classList.contains('hw-video-player--full');

    // Uncovers the browser's own property again.
    afterEach(() => delete (document as { fullscreenElement?: Element | null }).fullscreenElement);

    it('follows the browser in and out, however it was asked', () => {
      browserShows(player());
      expect([pressed(), fillsWindow()]).toEqual(['true', true]);
      browserShows(null);
      expect([pressed(), fillsWindow()]).toEqual(['false', false]);
      browserShows(document.body);
      expect([pressed(), fillsWindow()]).withContext('something else is full screen').toEqual(['false', false]);
    });

    it("leaves the browser's full screen when pressed again", () => {
      const exit = spyOn(document, 'exitFullscreen').and.resolveTo();
      browserShows(player());
      click('Full screen');
      expect(exit).toHaveBeenCalledTimes(1);
      expect(pressed()).withContext('until the browser says it has left').toBe('true');
      browserShows(null);
      expect(pressed()).toBe('false');
    });

    it('fills the window when the browser refuses', async () => {
      player().requestFullscreen = () => Promise.reject(new TypeError('not allowed'));
      click('Full screen');
      expect(fillsWindow()).toBeFalse();
      await fixture.whenStable();
      fixture.detectChanges();
      expect([pressed(), fillsWindow()]).toEqual(['true', true]);
    });

    it('fills the window where the browser has no full screen, until pressed again or Escape', () => {
      Object.defineProperty(player(), 'requestFullscreen', { value: undefined });
      const full = () => player().classList.contains('hw-video-player--full');
      click('Full screen');
      expect(full()).toBeTrue();
      click('Full screen');
      expect(full()).toBeFalse();
      press('f');
      expect(full()).toBeTrue();
      press('Escape');
      expect(full()).toBeFalse();
    });
  });

  it('is told the position on a pause that comes while the video was waiting for more', () => {
    const said: number[] = [];
    show(PLAYERS[0].playback);
    fixture.componentInstance.position.subscribe(({ positionMs }) => said.push(positionMs));
    const frame = media.youTube;
    frame.load({ duration: 120 });
    fixture.detectChanges();
    click('Play');
    frame.playTo(8);
    // 3 is YouTube's buffering.
    frame.report({ playerState: 3 });
    expect(said).toEqual([]);
    fixture.componentInstance.adapter()!.pause();
    expect(said).toEqual([8_000]);
  });
});
