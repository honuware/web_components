import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FakeVideoElement, FakeYouTubeFrame } from '@honuware/ui/testing';

import { Html5PlayerAdapter } from '../player/html5-player-adapter';
import { VideoPlayerAdapter } from '../player/video-player-adapter';
import { YouTubePlayerAdapter } from '../player/youtube-player-adapter';
import { HwVideoPracticeControlsComponent } from './practice-controls.component';

const SPEED_KEY = 'hw.video.speed';

interface Player {
  adapter: VideoPlayerAdapter;
  load(): void;
  playTo(seconds: number): void;
  end(): void;
}

const PLAYERS: { name: string; make: () => Player }[] = [
  {
    name: 'YouTube',
    make: () => {
      const frame = new FakeYouTubeFrame('', '');
      return {
        adapter: new YouTubePlayerAdapter(frame),
        load: () => frame.load(), playTo: (seconds) => frame.playTo(seconds), end: () => frame.end(),
      };
    },
  },
  {
    name: 'HTML5',
    make: () => {
      const video = new FakeVideoElement();
      return {
        adapter: new Html5PlayerAdapter(video.element),
        load: () => video.load(), playTo: (seconds) => video.playTo(seconds), end: () => video.end(),
      };
    },
  },
];

describe('HwVideoPracticeControlsComponent', () => {
  let fixture: ComponentFixture<HwVideoPracticeControlsComponent>;
  let page: HTMLElement;
  let speedBefore: string | null;

  beforeEach(() => {
    speedBefore = localStorage.getItem(SPEED_KEY);
    localStorage.removeItem(SPEED_KEY);
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1));
    TestBed.configureTestingModule({ imports: [HwVideoPracticeControlsComponent] });
  });

  afterEach(() => {
    fixture.componentInstance.adapter().destroy();
    jasmine.clock().uninstall();
    localStorage.removeItem(SPEED_KEY);
    if (speedBefore !== null) {
      localStorage.setItem(SPEED_KEY, speedBefore);
    }
  });

  function show(adapter: VideoPlayerAdapter): void {
    fixture = TestBed.createComponent(HwVideoPracticeControlsComponent);
    fixture.componentRef.setInput('adapter', adapter);
    fixture.detectChanges();
    page = fixture.nativeElement;
  }

  const button = (name: string) =>
    Array.from(page.querySelectorAll('button')).find((candidate) => candidate.textContent!.trim() === name)!;
  const click = (name: string) => {
    button(name).click();
    fixture.detectChanges();
  };
  const list = () => page.querySelector('select')!;
  const speeds = () => Array.from(list().options).map((option) => option.textContent);
  const choose = (speed: string) => {
    list().value = speed;
    list().dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };
  // A real player takes a while to get anywhere, so each step is a second apart.
  const later = (step: () => void) => {
    jasmine.clock().tick(1000);
    step();
    fixture.detectChanges();
  };

  for (const { name, make } of PLAYERS) {
    describe(`on ${name}`, () => {
      let player: Player;

      function showReady(): void {
        player = make();
        show(player.adapter);
        player.load();
        fixture.detectChanges();
      }

      it('repeats a part it is given, going there first, until told to stop', () => {
        showReady();
        player.adapter.play();
        fixture.componentInstance.loopPart(40, 90);
        fixture.detectChanges();
        expect(button('Loop').getAttribute('aria-pressed')).toBe('true');
        expect(page.textContent).toContain('Loop: 0:40 to 1:30');
        expect(player.adapter.currentTime).toBeCloseTo(40, 0);
        later(() => player.playTo(90));
        expect(player.adapter.currentTime).toBeCloseTo(40, 0);
        fixture.componentInstance.stopLooping();
        later(() => player.playTo(90));
        expect(player.adapter.currentTime).toBeCloseTo(90, 0);
        expect(button('Loop').getAttribute('aria-pressed')).toBe('false');
      });

      it('waits for the player', () => {
        player = make();
        show(player.adapter);
        expect(list().disabled).toBeTrue();
        expect(Array.from(page.querySelectorAll('button')).every((one) => one.disabled)).toBeTrue();
        player.load();
        fixture.detectChanges();
        expect(list().disabled).toBeFalse();
        expect(Array.from(page.querySelectorAll('button')).some((one) => one.disabled)).toBeFalse();
      });

      it('offers speeds from 0.25× to 2×, and plays at the one chosen', () => {
        showReady();
        expect(speeds()).toEqual(['0.25×', '0.5×', '0.75×', '1×', '1.25×', '1.5×', '1.75×', '2×']);
        expect(list().value).toBe('1');
        choose('0.5');
        expect(player.adapter.rate).toBe(0.5);
        expect(list().value).toBe('0.5');
      });

      it('remembers the speed for the next video in this browser', () => {
        showReady();
        choose('0.75');
        player.adapter.destroy();
        fixture.destroy();

        showReady();
        expect(player.adapter.rate).toBe(0.75);
        expect(list().value).toBe('0.75');
      });

      it('repeats the part between Start and End', () => {
        showReady();
        player.adapter.play();
        later(() => player.playTo(10));
        player.adapter.pause();
        click('Start');
        player.adapter.play();
        later(() => player.playTo(20));
        player.adapter.pause();
        click('End');
        expect(page.textContent).toContain('0:10 to 0:20');

        player.adapter.play();
        later(() => player.playTo(25));
        expect(player.adapter.currentTime).withContext('not until Loop is on').toBeGreaterThanOrEqual(25);
        click('Loop');
        expect(button('Loop').getAttribute('aria-pressed')).toBe('true');
        expect(player.adapter.currentTime).toBeCloseTo(10, 1);
        later(() => player.playTo(15));
        expect(player.adapter.currentTime).toBeCloseTo(15, 1);
        later(() => player.playTo(20));
        expect(player.adapter.currentTime).toBeCloseTo(10, 1);

        click('Loop');
        later(() => player.playTo(20));
        expect(player.adapter.currentTime).toBeCloseTo(20, 1);
      });

      it('repeats the whole video when no part is set', () => {
        showReady();
        click('Loop');
        player.adapter.play();
        later(() => player.end());
        expect(player.adapter.state).toBe('playing');
        expect(player.adapter.currentTime).toBeCloseTo(0, 1);
      });

      it('goes back to Start from the end of the video when there is no End', () => {
        showReady();
        player.playTo(100);
        click('Start');
        expect(page.textContent).toContain('1:40 to the end');
        click('Loop');
        player.adapter.play();
        later(() => player.end());
        expect(player.adapter.state).toBe('playing');
        expect(player.adapter.currentTime).toBeCloseTo(100, 1);
      });

      it('goes on repeating a part that ends again before the last jump has settled', () => {
        showReady();
        player.playTo(119.2);
        click('Start');
        click('Loop');
        player.adapter.play();
        later(() => player.end());
        for (let round = 0; round < 3; round++) {
          expect(player.adapter.state).toBe('playing');
          expect(player.adapter.currentTime).toBeCloseTo(119.2, 1);
          // 0.8 s of video, at 2×.
          jasmine.clock().tick(400);
          player.end();
          jasmine.clock().tick(100);
        }
        expect(player.adapter.state).toBe('playing');
      });

      it('starts no closer to the end of the video than a loop can be short', () => {
        showReady();
        player.playTo(119.9);
        click('Start');
        click('Loop');
        player.adapter.play();
        later(() => player.end());
        expect(player.adapter.state).toBe('playing');
        expect(player.adapter.currentTime).toBeCloseTo(119.5, 1);
      });

      it('jumps once, not again while the player is still arriving', () => {
        showReady();
        player.playTo(10);
        click('Start');
        player.playTo(20);
        click('End');
        click('Loop');
        player.adapter.play();
        jasmine.clock().tick(1000);
        const seek = spyOn(player.adapter, 'seek').and.callThrough();
        player.playTo(20);
        player.playTo(20.1);
        jasmine.clock().tick(1000);
        player.playTo(9.6);
        expect(seek).toHaveBeenCalledOnceWith(10);
      });

      it('mirrors, for whoever shows the picture to do', () => {
        showReady();
        click('Mirror');
        expect(fixture.componentInstance.mirrored()).toBeTrue();
        expect(button('Mirror').getAttribute('aria-pressed')).toBe('true');
        click('Mirror');
        expect(fixture.componentInstance.mirrored()).toBeFalse();
      });
    });
  }

  function showYouTube(rates: number[], playbackRate = 1): FakeYouTubeFrame {
    const frame = new FakeYouTubeFrame('', '');
    show(new YouTubePlayerAdapter(frame));
    frame.load({ availablePlaybackRates: rates, playbackRate });
    fixture.detectChanges();
    return frame;
  }

  it("offers only YouTube's own speeds when it gives them, and none outside the range", () => {
    showYouTube([0.1, 1, 1.5, 3]);
    expect(speeds()).toEqual(['1×', '1.5×']);
  });

  it('leaves a video without the remembered speed at its own, and sets it if the speed turns up', () => {
    localStorage.setItem(SPEED_KEY, '0.5');
    const frame = showYouTube([1]);
    expect(frame.commands).not.toContain('setPlaybackRate');
    frame.report({ availablePlaybackRates: [0.5, 1] });
    fixture.detectChanges();
    expect(list().value).toBe('0.5');
    expect(localStorage.getItem(SPEED_KEY)).toBe('0.5');
  });

  it('ignores a remembered speed that is not one', () => {
    for (const stored of ['fast', '0', '16', '']) {
      localStorage.setItem(SPEED_KEY, stored);
      expect(showYouTube([1, 2]).commands).withContext(stored).not.toContain('setPlaybackRate');
      fixture.componentInstance.adapter().destroy();
    }
  });

  it('works where storage is switched off', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('denied');
    spyOn(Storage.prototype, 'setItem').and.throwError('denied');
    showYouTube([1, 2]);
    choose('2');
    expect(fixture.componentInstance.adapter().rate).toBe(2);
    // For the clean-up after each spec.
    (Storage.prototype.getItem as jasmine.Spy).and.callThrough();
    (Storage.prototype.setItem as jasmine.Spy).and.callThrough();
  });

  it('steps through the speeds, and stops at each end', () => {
    showYouTube([0.5, 1, 1.5]);
    const adapter = fixture.componentInstance.adapter();
    fixture.componentInstance.stepSpeed(1);
    fixture.componentInstance.stepSpeed(1);
    expect(adapter.rate).toBe(1.5);
    for (let step = 0; step < 4; step++) {
      fixture.componentInstance.stepSpeed(-1);
    }
    expect(adapter.rate).toBe(0.5);
    expect(localStorage.getItem(SPEED_KEY)).toBe('0.5');
  });

  it('drops a Start that would leave no loop before a new End, and an End before a new Start', () => {
    const frame = showYouTube([1]);
    frame.playTo(20);
    click('Start');
    frame.playTo(10);
    click('End');
    expect(page.textContent).toContain('0:00 to 0:10');
    frame.playTo(30);
    click('Start');
    expect(page.textContent).toContain('0:30 to the end');
    click('Clear');
    expect(page.textContent).toContain('The whole video');
    expect(button('Clear')).toBeUndefined();
  });

  it('starts another video with no loop', () => {
    const frame = showYouTube([1]);
    frame.playTo(20);
    click('Start');
    click('Loop');
    fixture.componentInstance.adapter().destroy();
    fixture.componentRef.setInput('adapter', new YouTubePlayerAdapter(new FakeYouTubeFrame('', '')));
    fixture.detectChanges();
    expect(button('Loop').getAttribute('aria-pressed')).toBe('false');
    expect(page.textContent).toContain('The whole video');
  });

  it('fits a 320 px page with no sideways scrolling', () => {
    const frame = showYouTube([1, 1.25]);
    frame.playTo(20);
    click('Start');
    page.style.width = '320px';
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });
});
