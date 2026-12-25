import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ManagedVideo, VideoProgress, VideoTranscript, WatchableVideo } from '@honuware/ui/access';
import { FakeVideoMedia, MockVideoAccess, MockVideoAccessOptions, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Subject, of, throwError } from 'rxjs';

import { HONUWARE_VIDEO_MEDIA } from '../player/video-media';
import { VideoSaves } from '../video-saves';
import { HwVideoWatchComponent } from './video-watch.component';

describe('HwVideoWatchComponent', () => {
  let access: MockVideoAccess;
  let media: FakeVideoMedia;
  let fixture: ComponentFixture<HwVideoWatchComponent>;
  let page: HTMLElement;

  function setUp(videos: Partial<ManagedVideo>[], options: MockVideoAccessOptions = {}): void {
    media = new FakeVideoMedia();
    TestBed.configureTestingModule({
      imports: [HwVideoWatchComponent],
      providers: [
        provideRouter([]),
        provideHonuwareAccessMock({ video: { videos, ...options } }, (mocks) => (access = mocks.video)),
        { provide: HONUWARE_VIDEO_MEDIA, useValue: media },
      ],
    });
    fixture = TestBed.createComponent(HwVideoWatchComponent);
    page = fixture.nativeElement;
  }

  function show(inputs: {
    videoId?: number | string | null; shareToken?: string; signedIn?: boolean; tagId?: number | string; startAt?: number | string | null;
  }): void {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  /** The page's only heading, in a box with `role` so that it's read out and is still a heading. */
  function expectMessage(message: string, role: string, context = message): void {
    const headings = page.querySelectorAll('h1');
    expect(headings.length).withContext(context).toBe(1);
    expect(headings[0]?.textContent!.trim()).withContext(context).toBe(message);
    expect(headings[0]?.hasAttribute('role')).withContext(context).toBeFalse();
    expect(headings[0]?.parentElement!.getAttribute('role')).withContext(context).toBe(role);
  }

  it('shows the title, the player and the description, from an ID as a route gives it', () => {
    setUp([{ id: 7, title: 'Foot Locks', description: 'Two ways in.\nOne way out.' }]);
    show({ videoId: '7' });
    expect(page.querySelector('h1')!.textContent).toBe('Foot Locks');
    expect(page.querySelector('.video-watch__description')!.textContent).toBe('Two ways in.\nOne way out.');
    expect(media.youTube.title).toBe('Foot Locks');
    expect(media.youTubeFrames.length).toBe(1);
  });

  it("shows the video's chapters, and does without from a server that has none", () => {
    setUp([{ id: 7 }, { id: 8 }]);
    access.saveVideoChapters(7, [{ start_ms: 0, title: 'Hello', kind_id: null }]);
    show({ videoId: 7 });
    expect(page.querySelector('section[aria-label=Chapters]')!.textContent).toContain('Hello');

    const { chapters, ...older } = access.videos[1] as unknown as WatchableVideo;
    expect(chapters).toBeUndefined();
    spyOn(access, 'getVideo').and.returnValue(of({ ...older, playback: access.playbackOf(8) } as WatchableVideo));
    show({ videoId: 8 });
    expect(page.querySelector('hw-video-player')).not.toBeNull();
    expect(page.querySelector('section[aria-label=Chapters]')).toBeNull();
  });

  it('starts with captions only when the site asks for them', () => {
    setUp([{ id: 7 }, { id: 8, source_url: 'https://youtu.be/aqz-KE-bpKQ' }]);
    show({ videoId: 7 });
    expect(media.youTube.address).not.toContain('cc_load_policy');
    fixture.componentRef.setInput('showCaptions', true);
    show({ videoId: 8 });
    expect(media.youTube.address).toContain('&cc_load_policy=1');
  });

  it('shows a file with its poster', () => {
    setUp([{ id: 7, source_url: 'https://cdn.example.com/tour.mp4', poster_photo_id: 31 }]);
    show({ videoId: 7 });
    expect(media.file.element.poster).toBe('/api/get_scaled_photo/videos/7/640/360?photo=31');
  });

  it('opens a share link by its token, not by the ID', () => {
    setUp([{ id: 7, title: 'Foot Locks', visibility: 'link' }]);
    let token = '';
    access.createVideoShareLink(7, 30).subscribe((link) => (token = link.token));
    const byId = spyOn(access, 'getVideo').and.callThrough();
    show({ videoId: 7, shareToken: token });
    expect(page.querySelector('h1')!.textContent).toBe('Foot Locks');
    expect(byId).not.toHaveBeenCalled();
  });

  it('says a video is not available, the same way whatever the reason', () => {
    setUp([{ id: 7, status: 'draft' }]);
    for (const inputs of [{ videoId: 7 }, { videoId: 99 }, { shareToken: 'unknown' }]) {
      show({ videoId: null, shareToken: '', ...inputs });
      expect(page.textContent!.trim()).withContext(JSON.stringify(inputs)).toBe("This video isn't available.");
      expectMessage("This video isn't available.", 'status', JSON.stringify(inputs));
    }
  });

  it('asks the server nothing for an ID that is not one', () => {
    setUp([{ id: 7 }]);
    const ask = spyOn(access, 'getVideo').and.callThrough();
    for (const videoId of ['', 'abc', '0', '-7', '7/../8', null]) {
      show({ videoId });
      expectMessage("This video isn't available.", 'status', `${videoId}`);
    }
    expect(ask).not.toHaveBeenCalled();
  });

  it('offers another try when it could not be loaded', () => {
    setUp([{ id: 7, title: 'Foot Locks' }]);
    access.failNextWith = { status: 500 };
    show({ videoId: 7 });
    expectMessage("The video couldn't be loaded.", 'alert');
    page.querySelector('button')!.click();
    fixture.detectChanges();
    // The title takes the message's place as the page's one heading.
    expect(page.querySelectorAll('h1').length).toBe(1);
    expect(page.querySelector('h1')!.textContent).toBe('Foot Locks');
  });

  it('says to wait after too many wrong share links', () => {
    setUp([]);
    access.failNextWith = { status: 429 };
    show({ shareToken: 'guess' });
    expectMessage('Too many tries. Wait a few minutes, then try again.', 'alert');
  });

  it('drops the answer for a video that is no longer the one asked for', () => {
    setUp([{ id: 8, title: 'Heel Hooks' }]);
    const slow = new Subject<WatchableVideo>();
    spyOn(access, 'getVideo').withArgs(7).and.returnValue(slow).withArgs(8).and.callThrough();
    show({ videoId: 7 });
    expect(page.querySelector('mat-spinner')).not.toBeNull();
    show({ videoId: 8 });
    expect(slow.observed).toBeFalse();
    expect(page.querySelector('h1')!.textContent).toBe('Heel Hooks');
  });

  it('fits a 320 px page with no sideways scrolling, whatever the text', () => {
    setUp([{ id: 7, title: 'x'.repeat(200), description: 'y'.repeat(500) }]);
    page.style.width = '320px';
    show({ videoId: 7 });
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });

  describe('the transcript', () => {
    const LINES = [{ start_ms: 5000, text: 'Today is all about the hollow body.' }, { start_ms: 65_000, text: 'Squeeze.' }];
    const panel = () => page.querySelector<HTMLElement>('hw-transcript-panel');
    const stage = () => page.querySelector<HTMLElement>('.video-watch__stage')!;

    afterEach(() => page.remove());

    it('is shown with the player, and a click on a line plays from there', () => {
      setUp([{ id: 7 }], { transcripts: { 7: LINES } });
      show({ videoId: 7 });
      media.youTube.load({ duration: 120 });
      fixture.detectChanges();
      expect(panel()!.querySelector('ol')!.getAttribute('lang')).toBe('en');
      panel()!.querySelectorAll<HTMLButtonElement>('.transcript__line')[1].click();
      fixture.detectChanges();
      expect(media.youTube.info).toEqual(jasmine.objectContaining({ currentTime: 65, playerState: 1 }));
      expect(panel()!.querySelector('[aria-current]')!.textContent).toContain('Squeeze.');
    });

    it('leaves the page as it was for a video without one, or when it cannot be loaded', () => {
      setUp([{ id: 7, description: 'Two ways in.' }, { id: 8 }], { transcripts: { 8: LINES } });
      document.body.appendChild(page);
      page.style.width = '1200px';
      const asPlain = () => {
        expect(panel()).toBeNull();
        // The box around the player isn't there, as far as the layout goes.
        expect(getComputedStyle(stage()).display).toBe('contents');
        expect(stage().children.length).toBe(1);
        const [player, article] = [page.querySelector('hw-video-player')!, page.querySelector('article')!].map((one) => one.getBoundingClientRect());
        expect([player.left, player.width]).toEqual([article.left, article.width]);
        // The 16 px that the page has between its parts.
        expect(player.top - page.querySelector('h1')!.getBoundingClientRect().bottom).toBeCloseTo(16, 0);
        expect(page.querySelector('.video-watch__description')?.getBoundingClientRect().top ?? player.bottom + 16)
          .toBeCloseTo(player.bottom + 16, 0);
      };
      show({ videoId: 7 });
      asPlain();
      spyOn(access, 'getVideoTranscript').and.returnValue(throwError(() => ({ status: 404 })));
      show({ videoId: 8 });
      asPlain();
      expect(page.querySelector('[role=alert]')).toBeNull();
    });

    it("isn't asked for from a share link, for which the server has none", () => {
      setUp([{ id: 7, visibility: 'link' }], { transcripts: { 7: LINES } });
      let token = '';
      access.createVideoShareLink(7, 30).subscribe((link) => (token = link.token));
      const ask = spyOn(access, 'getVideoTranscript').and.callThrough();
      show({ shareToken: token });
      expect(page.querySelector('hw-video-player')).not.toBeNull();
      expect(ask).not.toHaveBeenCalled();
      expect(panel()).toBeNull();
    });

    it("doesn't load the video again when it comes later, and drops one for a video that was left", () => {
      setUp([{ id: 7 }, { id: 8 }]);
      const slow = new Subject<VideoTranscript>();
      spyOn(access, 'getVideoTranscript').withArgs(7).and.returnValue(slow).withArgs(8).and.callThrough();
      show({ videoId: 7 });
      const player = page.querySelector('hw-video-player')!;
      slow.next({ video_id: 7, language: 'en', lines: [{ start_ms: 0, end_ms: 1000, text: 'Hello.' }] });
      fixture.detectChanges();
      expect(panel()).not.toBeNull();
      expect(page.querySelector('hw-video-player')).toBe(player as HTMLElement);
      expect(media.youTubeFrames.length).toBe(1);
      show({ videoId: 8 });
      expect(panel()).toBeNull();
      expect(slow.observed).toBeFalse();
    });

    for (const [width, beside] of [[320, false], [375, false], [768, false], [856, true], [1024, true], [1440, true], [2560, true]] as const) {
      it(`is ${beside ? 'beside' : 'under'} the player at ${width} px, and nothing is in front of the picture`, () => {
        setUp([{ id: 7, title: 'Foot Locks' }], {
          transcripts: { 7: Array.from({ length: 60 }, (_, index) => ({ start_ms: index * 2000, text: `Line ${index}. ${'x'.repeat(80)}` })) },
          chapters: { 7: [{ start_ms: 0, title: 'Hello' }, { start_ms: 30_000, title: 'Demo' }] },
        });
        document.body.appendChild(page);
        page.style.width = `${width}px`;
        show({ videoId: 7 });
        media.youTube.load({ duration: 120 });
        media.youTube.report({ playerState: 1, currentTime: 60 });
        fixture.detectChanges();
        // Scrolled away, so that the button to go back shows too.
        const scroller = panel()!.querySelector('.transcript__scroller')!;
        scroller.scrollTop = 0;
        scroller.dispatchEvent(new Event('scroll'));
        fixture.detectChanges();
        expect(panel()!.querySelector('.transcript__back')).not.toBeNull();

        const player = page.querySelector('hw-video-player')!.getBoundingClientRect();
        const box = panel()!.getBoundingClientRect();
        expect(page.scrollWidth).toBeLessThanOrEqual(width);
        if (beside) {
          expect(box.left).toBeGreaterThanOrEqual(player.right);
          expect(box.top).toBe(player.top);
          expect(player.width).toBeGreaterThan(box.width);
        } else {
          expect(box.top).toBeGreaterThanOrEqual(player.bottom);
          expect(box.width).toBe(player.width);
        }

        // All but the picture and what it's in. A line scrolled out of the list is cut off there, and isn't on the page.
        const frame = page.querySelector('.hw-video-player__frame')!;
        const picture = frame.getBoundingClientRect();
        expect(picture.width).toBeGreaterThan(280);
        const inFront = Array.from(page.querySelectorAll('*')).filter((one) => {
          const at = one.getBoundingClientRect();
          return !one.contains(frame) && !frame.contains(one) && !one.closest('.transcript__lines') && at.width > 0 && at.height > 0
            && at.left < picture.right - 0.5 && at.right > picture.left + 0.5 && at.top < picture.bottom - 0.5 && at.bottom > picture.top + 0.5;
        });
        expect(inFront).toEqual([]);
        expect(getComputedStyle(scroller).overflowY).toBe('auto');
      });
    }
  });

  describe('opening at a given time', () => {
    const load = () => {
      media.youTube.load({ duration: 120 });
      fixture.detectChanges();
    };
    const time = () => page.querySelector('.hw-video-player__time')!.textContent;

    it('waits at the second the address gives, for anybody', () => {
      setUp([{ id: 7 }]);
      show({ videoId: 7, startAt: '65' });
      load();
      expect(time()).toBe('1:05 / 2:00');
      expect(media.youTube.commands).not.toContain('playVideo');
      expect(media.youTube.commands).not.toContain('seekTo');
      page.querySelector<HTMLButtonElement>('button[aria-label=Play]')!.click();
      expect(media.youTube.info.currentTime).toBe(65);
    });

    it('works from a share link', () => {
      setUp([{ id: 7, visibility: 'link' }]);
      let token = '';
      access.createVideoShareLink(7, 30).subscribe((link) => (token = link.token));
      show({ shareToken: token, startAt: 65 });
      load();
      expect(time()).toBe('1:05 / 2:00');
    });

    it('opens at the start for anything that is not a time in the video', () => {
      setUp([{ id: 7 }]);
      for (const startAt of ['', 'abc', '-5', '1e3', '1:05', '500', null]) {
        show({ videoId: null });
        show({ videoId: 7, startAt });
        load();
        expect(time()).withContext(`${startAt}`).toBe('0:00 / 2:00');
      }
    });

    it('comes before where they left off, even at the very start', () => {
      setUp([{ id: 7 }], { watched: { 7: { position_ms: 30_000 } } });
      show({ videoId: 7, signedIn: true, startAt: '65' });
      load();
      expect(time()).toBe('1:05 / 2:00');
      expect(page.textContent).not.toContain('Picking up at');
      show({ videoId: null });
      show({ videoId: 7, startAt: '0' });
      load();
      expect(time()).toBe('0:00 / 2:00');
      show({ videoId: null });
      show({ videoId: 7, startAt: null });
      load();
      expect(time()).toBe('0:30 / 2:00');
      expect(page.textContent).toContain('Picking up at 0:30.');
    });

    it('opens where they left off when the second is past the end, and keeps that place', () => {
      setUp([{ id: 7 }], { watched: { 7: { position_ms: 30_000 } } });
      for (const startAt of ['500', '120']) {
        show({ videoId: null });
        show({ videoId: 7, signedIn: true, startAt });
        load();
        expect(time()).withContext(startAt).toBe('0:30 / 2:00');
        expect(page.textContent).withContext(startAt).toContain('Picking up at 0:30.');
        expect(media.youTube.commands).not.toContain('playVideo');
      }
      page.querySelector<HTMLButtonElement>('button[aria-label=Play]')!.click();
      expect(media.youTube.info.currentTime).toBe(30);
    });

    it('says nothing of a place that is itself past the end', () => {
      setUp([{ id: 7 }], { watched: { 7: { position_ms: 300_000 } } });
      for (const startAt of [null, '500']) {
        show({ videoId: null });
        show({ videoId: 7, signedIn: true, startAt });
        load();
        expect(time()).withContext(`${startAt}`).toBe('0:00 / 2:00');
        expect(page.textContent).withContext(`${startAt}`).not.toContain('Picking up at');
      }
    });

    it('leaves the video that is showing where it is for a second past the end', () => {
      setUp([{ id: 7 }], { watched: { 7: { position_ms: 30_000 } } });
      show({ videoId: 7, signedIn: true });
      load();
      show({ startAt: '500' });
      fixture.detectChanges();
      expect(time()).toBe('0:30 / 2:00');
      expect(page.textContent).toContain('Picking up at 0:30.');
      expect(page.textContent).toContain('Start over');
    });

    it('opens where they left off when a second past the end comes before the video is ready', () => {
      setUp([{ id: 7 }], { watched: { 7: { position_ms: 30_000 } } });
      show({ videoId: 7, signedIn: true });
      show({ startAt: '500' });
      load();
      expect(time()).toBe('0:30 / 2:00');
      expect(page.textContent).toContain('Picking up at 0:30.');
    });

    it('moves the video that is showing when the address gives another second', () => {
      setUp([{ id: 7 }, { id: 8, source_url: 'https://youtu.be/aqz-KE-bpKQ' }], { watched: { 7: { position_ms: 30_000 } } });
      show({ videoId: 7, signedIn: true });
      load();
      show({ startAt: '65' });
      fixture.detectChanges();
      expect(time()).toBe('1:05 / 2:00');
      expect(media.youTube.info.playerState).toBe(-1);
      expect(media.youTubeFrames.length).toBe(1);
      expect(page.textContent).not.toContain('Picking up at');
      // Another video opens at its own time, and the one that was left isn't moved.
      const left = media.youTube;
      show({ videoId: 8, startAt: '20' });
      load();
      expect(time()).toBe('0:20 / 2:00');
      expect(left.commands).not.toContain('seekTo');
    });
  });

  describe('what is kept for the viewer', () => {
    const SERIES = { id: 5, name: 'Beginner Handstand Progression' };
    const CORE = { id: 6, name: 'Core' };
    const FILE = 'https://cdn.example.com/tour.mp4';
    const button = (name: string) => Array.from(page.querySelectorAll('button')).find((one) => one.textContent!.trim() === name)!;
    const click = (name: string) => {
      button(name).click();
      fixture.detectChanges();
    };
    const status = () => page.querySelector('.video-watch__status')!.textContent;
    const nextLinks = () => Array.from(page.querySelectorAll<HTMLAnchorElement>('.video-watch__next a'))
      .map((link) => `${link.textContent!.replace(/\s+/g, ' ').trim()} -> ${link.getAttribute('href')}`);
    /** Loads the player made last, plays it to `seconds`, and pauses, which is when the position is told. */
    function playTo(seconds: number, kind: 'YouTube' | 'HTML5'): void {
      const player = kind === 'YouTube' ? media.youTube : media.file;
      if (kind === 'YouTube') {
        media.youTube.load({ duration: 120 });
      } else {
        media.file.load(120);
      }
      fixture.detectChanges();
      page.querySelector<HTMLButtonElement>('button[aria-label=Play]')!.click();
      fixture.detectChanges();
      player.playTo(seconds);
      page.querySelector<HTMLButtonElement>('button[aria-label=Pause]')!.click();
      fixture.detectChanges();
    }

    for (const kind of ['YouTube', 'HTML5'] as const) {
      const source = kind === 'HTML5' ? { source_url: FILE } : {};

      describe(`on ${kind}`, () => {
        it('saves how far somebody signed in has got', () => {
          setUp([{ id: 7, ...source }]);
          show({ videoId: 7, signedIn: true });
          playTo(42, kind);
          expect(access.watches.get(7)).toEqual(jasmine.objectContaining({ position_ms: 42_000, finished: false }));
        });

        it('sends nothing for a signed-out visitor, and shows none of it', () => {
          setUp([{ id: 7, tags: [SERIES], ...source }, { id: 8, tags: [SERIES] }], { tagOrders: { 5: [7, 8] }, watched: { 7: { position_ms: 30_000 } } });
          const calls = (['saveVideoProgress', 'listNextVideos', 'markVideoWatched', 'saveVideo'] as const)
            .map((name) => spyOn(access, name).and.callThrough());
          show({ videoId: 7 });
          playTo(42, kind);
          fixture.destroy();
          for (const call of calls) {
            expect(call).not.toHaveBeenCalled();
          }
          expect(access.watches.get(7)!.position_ms).toBe(30_000);
          expect(page.querySelector('.video-watch__actions, .video-watch__resume, .video-watch__next')).toBeNull();
        });

        it('sends nothing for somebody who came by a share link', () => {
          setUp([{ id: 7, ...source }]);
          let token = '';
          access.createVideoShareLink(7, 7).subscribe((link) => (token = link.token));
          const save = spyOn(access, 'saveVideoProgress').and.callThrough();
          show({ shareToken: token, signedIn: true });
          playTo(42, kind);
          expect(save).not.toHaveBeenCalled();
          expect(page.querySelector('.video-watch__actions')).toBeNull();
        });

        it('leaves the video playing when the position cannot be saved', () => {
          setUp([{ id: 7, ...source }]);
          show({ videoId: 7, signedIn: true });
          const adapter = () => fixture.debugElement.children[0].query((el) => el.name === 'hw-video-player').componentInstance.adapter();
          if (kind === 'YouTube') {
            media.youTube.load({ duration: 120 });
          } else {
            media.file.load(120);
          }
          fixture.detectChanges();
          page.querySelector<HTMLButtonElement>('button[aria-label=Play]')!.click();
          access.failNextWith = { status: 500 };
          const save = spyOn(access, 'saveVideoProgress').and.callThrough();
          // The tab going is one of the times the position is sent.
          (kind === 'YouTube' ? media.youTube : media.file).playTo(20);
          window.dispatchEvent(new Event('pagehide'));
          fixture.detectChanges();
          expect(save).toHaveBeenCalledTimes(1);
          expect(access.watches.has(7)).toBeFalse();
          expect(adapter().state).toBe('playing');
          expect(page.querySelector('[role=alert]')).toBeNull();
          expect(page.querySelector('h1')!.textContent).not.toContain("couldn't");
        });

        it('opens where they left off, with Start over', () => {
          setUp([{ id: 7, ...source }], { watched: { 7: { position_ms: 65_400 } } });
          show({ videoId: 7, signedIn: true });
          expect(page.querySelector('.video-watch__resume')!.textContent).toContain('Picking up at 1:05.');
          const player = fixture.debugElement.children[0].query((el) => el.name === 'hw-video-player').componentInstance;
          if (kind === 'YouTube') {
            media.youTube.load({ duration: 120 });
          } else {
            media.file.load(120);
          }
          fixture.detectChanges();
          expect(player.adapter().currentTime).toBe(65);
          click('Start over');
          expect(player.adapter().currentTime).toBe(0);
          expect(page.querySelector('.video-watch__resume')).toBeNull();
          expect(status()).toBe('Back at the start.');
        });
      });
    }

    it('opens a video they finished at the start', () => {
      setUp([{ id: 7 }], { watched: { 7: { position_ms: 110_000, finished: true } } });
      show({ videoId: 7, signedIn: true });
      expect(page.querySelector('.video-watch__resume')).toBeNull();
      expect(button('Mark as not watched')).toBeDefined();
    });

    it('shows the video as watched once its saved position is near the end', () => {
      setUp([{ id: 7 }]);
      show({ videoId: 7, signedIn: true });
      expect(button('Mark as watched')).toBeDefined();
      playTo(115, 'YouTube');
      expect(button('Mark as not watched')).toBeDefined();
    });

    it('says when a video could not be taken out of Saved or marked as watched, and changes nothing', () => {
      setUp([{ id: 7 }], { saved: [7] });
      show({ videoId: 7, signedIn: true });
      access.failNextWith = { status: 500 };
      click('Remove from Saved');
      expect(page.querySelector('[role=alert]')!.textContent).toBe("The video couldn't be removed. Please try again.");
      expect(button('Remove from Saved')).toBeDefined();
      access.failNextWith = { status: 500 };
      click('Mark as watched');
      expect(page.querySelector('[role=alert]')!.textContent).toBe("That couldn't be kept. Please try again.");
      expect(button('Mark as watched')).toBeDefined();
    });

    it('does without Next when it cannot be loaded', () => {
      setUp([{ id: 7, title: 'One', tags: [SERIES] }, { id: 8, tags: [SERIES] }], { tagOrders: { 5: [7, 8] } });
      spyOn(access, 'listNextVideos').and.returnValue(throwError(() => ({ status: 500 })));
      show({ videoId: 7, signedIn: true });
      expect(page.querySelector('h1')!.textContent).toBe('One');
      expect(page.querySelector('.video-watch__next')).toBeNull();
      expect(page.querySelector('[role=alert]')).toBeNull();
    });

    it('saves the video and takes it out of Saved again', () => {
      setUp([{ id: 7 }]);
      show({ videoId: 7, signedIn: true });
      click('Save');
      expect(access.savedIds).toEqual([7]);
      expect(status()).toBe('Saved.');
      click('Remove from Saved');
      expect(access.savedIds).toEqual([]);
      access.failNextWith = { status: 500 };
      click('Save');
      expect(page.querySelector('[role=alert]')!.textContent).toBe("The video couldn't be saved. Please try again.");
      expect(button('Save')).toBeDefined();
    });

    it('says that what is saved has changed once the server has done it, even after they have left the page', () => {
      setUp([{ id: 7 }], { saved: [7] });
      let changes = 0;
      TestBed.inject(VideoSaves).changed.subscribe(() => changes++);
      show({ videoId: 7, signedIn: true });
      access.failNextWith = { status: 500 };
      click('Remove from Saved');
      expect(changes).toBe(0);
      const removing = new Subject<void>();
      spyOn(access, 'unsaveVideo').and.returnValue(removing);
      click('Remove from Saved');
      fixture.destroy();
      expect(changes).toBe(0);
      removing.next();
      expect(changes).toBe(1);
    });

    it('says so for a video that is saved, too, and not for one that could not be', () => {
      setUp([{ id: 7 }]);
      let changes = 0;
      TestBed.inject(VideoSaves).changed.subscribe(() => changes++);
      show({ videoId: 7, signedIn: true });
      access.failNextWith = { status: 500 };
      click('Save');
      expect(changes).toBe(0);
      click('Save');
      expect(access.savedIds).toEqual([7]);
      expect(changes).toBe(1);
    });

    it('keeps a slow answer to Save or Mark as watched off the next video', () => {
      setUp([{ id: 7, title: 'One' }, { id: 8, title: 'Two' }]);
      const saving = new Subject<void>();
      const marking = new Subject<VideoProgress>();
      spyOn(access, 'saveVideo').and.returnValue(saving);
      spyOn(access, 'markVideoWatched').and.returnValue(marking);
      show({ videoId: 7, signedIn: true });
      click('Save');
      click('Mark as watched');
      show({ videoId: 8 });
      saving.next();
      marking.next({ id: 7, finished: true, position_ms: 0 });
      fixture.detectChanges();
      expect(page.querySelector('h1')!.textContent).toBe('Two');
      expect(status()).toBe('');
      expect(button('Save')).toBeDefined();
      expect(button('Mark as watched')).toBeDefined();

      // Nor a failure of the one they left.
      const failing = new Subject<void>();
      (access.saveVideo as jasmine.Spy).and.returnValue(failing);
      click('Save');
      show({ videoId: 7 });
      failing.error({ status: 500 });
      fixture.detectChanges();
      expect(page.querySelector('[role=alert]')).toBeNull();
    });

    it('marks it as watched, and as not watched again', () => {
      setUp([{ id: 7 }]);
      show({ videoId: 7, signedIn: true });
      click('Mark as watched');
      expect(access.watches.get(7)!.finished).toBeTrue();
      expect(status()).toBe('Marked as watched.');
      click('Mark as not watched');
      expect(access.watches.get(7)!.finished).toBeFalse();
    });

    it("offers the next video of each ordered tag, or only of the tag whose group they came from", () => {
      const videos = [
        { id: 7, title: 'One', tags: [SERIES, CORE] }, { id: 8, title: 'Two', tags: [SERIES] }, { id: 9, title: 'Planks', tags: [CORE] },
      ];
      setUp(videos, { tagOrders: { 5: [7, 8], 6: [7, 9] } });
      show({ videoId: 7, signedIn: true });
      expect(nextLinks().sort()).toEqual([
        'Next in Beginner Handstand Progression Two -> /videos/8?tag=5',
        'Next in Core Planks -> /videos/9?tag=6',
      ]);
      show({ videoId: 7, signedIn: true, tagId: '6' });
      expect(nextLinks()).toEqual(['Next in Core Planks -> /videos/9?tag=6']);
      // The last of an order has nothing after it.
      show({ videoId: 9, signedIn: true, tagId: '6' });
      expect(page.querySelector('.video-watch__next')).toBeNull();
    });
  });
});
