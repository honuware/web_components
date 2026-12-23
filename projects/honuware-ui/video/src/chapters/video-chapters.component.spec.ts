import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PlaybackDescriptor, VideoChapter } from '@honuware/ui/access';
import { FakeVideoElement, FakeVideoMedia, FakeYouTubeFrame } from '@honuware/ui/testing';

import { HONUWARE_VIDEO_MEDIA } from '../player/video-media';
import { HwVideoPlayerComponent } from '../player/video-player.component';

const PLAYERS: { name: string; playback: PlaybackDescriptor; made: (media: FakeVideoMedia) => FakeYouTubeFrame | FakeVideoElement }[] = [
  {
    name: 'YouTube',
    playback: { kind: 'youtube', youtube_id: 'dQw4w9WgXcQ', url: null, mime_type: null },
    made: (media) => media.youTube,
  },
  {
    name: 'HTML5',
    playback: { kind: 'file', youtube_id: null, url: 'https://cdn.example.com/tour.mp4', mime_type: 'video/mp4' },
    made: (media) => media.file,
  },
];

const chapter = (start_ms: number, title: string, kind: string | null = null): VideoChapter =>
  ({ start_ms, title, kind, kind_id: kind ? 1 : null, icon: null });
const CHAPTERS = [chapter(10_000, 'Grip', 'Explanation'), chapter(40_000, 'Entry', 'Demo'), chapter(90_000, 'Drill')];

// Inside the player, as that is where the list and the repeating meet.
describe('HwVideoChaptersComponent', () => {
  for (const { name, playback, made } of PLAYERS) {
    describe(`on ${name}`, () => {
      let media: FakeVideoMedia;
      let fixture: ComponentFixture<HwVideoPlayerComponent>;
      let page: HTMLElement;
      let player: FakeYouTubeFrame | FakeVideoElement;

      function open(chapters: VideoChapter[] = CHAPTERS, duration = 120): void {
        fixture = TestBed.createComponent(HwVideoPlayerComponent);
        fixture.componentRef.setInput('playback', playback);
        fixture.componentRef.setInput('chapters', chapters);
        fixture.detectChanges();
        page = fixture.nativeElement;
        player = made(media);
        if (player instanceof FakeYouTubeFrame) {
          player.load({ duration });
        } else {
          player.load(duration);
        }
        fixture.detectChanges();
      }

      beforeEach(() => {
        jasmine.clock().install();
        jasmine.clock().mockDate();
        media = new FakeVideoMedia();
        TestBed.configureTestingModule({
          imports: [HwVideoPlayerComponent],
          providers: [{ provide: HONUWARE_VIDEO_MEDIA, useValue: media }],
        });
      });
      afterEach(() => {
        fixture.destroy();
        jasmine.clock().uninstall();
      });

      const chapters = () => Array.from(page.querySelectorAll<HTMLButtonElement>('.chapters__chapter'));
      const marked = () => chapters().findIndex((one) => one.getAttribute('aria-current') === 'true');
      const loop = () => page.querySelector<HTMLButtonElement>('.chapters__loop')!;
      const looping = () => loop().getAttribute('aria-pressed') === 'true';
      const time = () => fixture.componentInstance.adapter()!.currentTime;
      const click = (button: HTMLButtonElement) => {
        button.click();
        fixture.detectChanges();
      };
      /** The video plays on to `seconds`, some time after whatever happened last. */
      const playTo = (seconds: number) => {
        jasmine.clock().tick(2000);
        player.playTo(seconds);
        fixture.detectChanges();
      };

      it('marks the chapter playing now, and none before the first', () => {
        open();
        expect(marked()).toBe(-1);
        expect(loop().disabled).toBeTrue();
        playTo(10);
        expect(marked()).toBe(0);
        playTo(39.9);
        expect(marked()).toBe(0);
        playTo(40);
        expect(marked()).toBe(1);
        playTo(119);
        expect(marked()).toBe(2);
        playTo(20);
        expect(marked()).toBe(0);
      });

      it('jumps to a chapter and plays it', () => {
        open();
        click(chapters()[1]);
        expect(time()).toBe(40);
        expect(fixture.componentInstance.adapter()!.state).toBe('playing');
        expect(marked()).toBe(1);
        // A player lands a little early.
        playTo(39.6);
        expect(marked()).toBe(1);
      });

      it('marks the chapter before one that was jumped to earlier, right to its end', () => {
        open();
        click(chapters()[1]);
        playTo(39.6);
        playTo(20);
        playTo(39.5);
        expect(marked()).withContext('gone back just after landing').toBe(0);

        click(chapters()[1]);
        playTo(45);
        playTo(39.5);
        expect(marked()).toBe(0);
        click(loop());
        expect(page.textContent).toContain('Loop: 0:10 to 0:40');
      });

      it('keeps the section that repeats marked as it starts again', () => {
        open();
        click(chapters()[1]);
        click(loop());
        playTo(60);
        playTo(90);
        expect(time()).toBe(40);
        playTo(39.8);
        expect(marked()).toBe(1);
      });

      it('loops the section playing now, and stops when pressed again', () => {
        open();
        click(chapters()[1]);
        click(loop());
        expect(looping()).toBeTrue();
        expect(page.textContent).toContain('Loop: 0:40 to 1:30');
        playTo(90);
        expect(time()).toBe(40);
        expect(looping()).toBeTrue();

        click(loop());
        expect(looping()).toBeFalse();
        playTo(90);
        expect(time()).toBeGreaterThanOrEqual(90);
      });

      it('loops the last section to the end of the video', () => {
        open();
        click(chapters()[2]);
        click(loop());
        jasmine.clock().tick(2000);
        player.end();
        fixture.detectChanges();
        expect(time()).toBe(90);
        expect(fixture.componentInstance.adapter()!.state).toBe('playing');
      });

      it('takes the loop along to a chapter that is jumped to', () => {
        open();
        click(chapters()[0]);
        click(loop());
        click(chapters()[1]);
        expect(looping()).toBeTrue();
        playTo(90);
        expect(time()).toBe(40);
      });

      it("isn't pulled back by a loop set by hand somewhere else", () => {
        open();
        const practice = (text: string) =>
          Array.from(page.querySelectorAll('button')).find((one) => one.textContent!.trim() === text)!;
        click(practice('Loop'));
        playTo(15);
        click(practice('Start'));
        playTo(20);
        click(practice('End'));
        expect(looping()).withContext('not a section').toBeFalse();
        click(chapters()[2]);
        playTo(95);
        expect(time()).toBeGreaterThanOrEqual(95);
        expect(practice('Loop').getAttribute('aria-pressed')).toBe('false');
      });

      it("marks where chapters start on the position, except at the video's own start or past its end", () => {
        open([chapter(0, 'Hello'), chapter(30_000, 'Grip'), chapter(60_000, 'Entry'), chapter(500_000, 'Wrong')]);
        page.style.width = '416px';
        const slider = page.querySelector('input[type=range]')!.getBoundingClientRect();
        const marks = Array.from(page.querySelectorAll('.hw-video-player__mark'));
        expect(marks.map((mark) => {
          const { left, width } = mark.getBoundingClientRect();
          return Math.round(left + width / 2 - slider.left);
        })).toEqual([108, 208]);
        expect(marks.every((mark) => mark.getAttribute('aria-hidden') === 'true')).toBeTrue();
      });

      it('is a named list of buttons, each with its time, title and kind', () => {
        open();
        const section = page.querySelector('section[aria-label=Chapters]')!;
        expect(section.querySelectorAll('ol > li > button').length).toBe(3);
        expect(chapters()[0].textContent!.replace(/\s+/g, ' ').trim()).toBe('0:10 Grip Explanation');
        expect(chapters()[2].textContent!.replace(/\s+/g, ' ').trim()).toBe('1:30 Drill');
        expect(chapters().every((one) => one.tabIndex === 0 && !one.disabled)).toBeTrue();
      });

      it('keeps the keyboard focus on a chapter while the video moves on', () => {
        open();
        document.body.appendChild(page);
        chapters()[1].focus();
        click(chapters()[1]);
        playTo(95);
        expect(document.activeElement).toBe(chapters()[1]);
        expect(marked()).toBe(2);
      });

      it('shows no list and no marks during a broadcast, and both once it is over', () => {
        open();
        const shown = () => ({
          lists: page.querySelectorAll('hw-video-chapters').length,
          marks: page.querySelectorAll('.hw-video-player__mark').length,
        });
        const setLive = (live: boolean) => {
          fixture.componentRef.setInput('live', live);
          fixture.detectChanges();
        };
        setLive(true);
        expect(shown()).toEqual({ lists: 0, marks: 0 });
        setLive(false);
        expect(shown()).toEqual({ lists: 1, marks: 3 });
      });

      it('shows nothing for a video without chapters', () => {
        open([]);
        expect(page.querySelector('hw-video-chapters, .hw-video-player__mark')).toBeNull();
      });

      it('fits a 320 px page with no sideways scrolling, whatever the title', () => {
        open([chapter(0, 'x'.repeat(200), 'y'.repeat(50))]);
        page.style.width = '320px';
        expect(page.scrollWidth).toBeLessThanOrEqual(320);
      });
    });
  }
});
