import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ManagedVideo, WatchableVideo } from '@honuware/ui/access';
import { FakeVideoMedia, MockVideoAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Subject, of } from 'rxjs';

import { HONUWARE_VIDEO_MEDIA } from '../player/video-media';
import { HwVideoWatchComponent } from './video-watch.component';

describe('HwVideoWatchComponent', () => {
  let access: MockVideoAccess;
  let media: FakeVideoMedia;
  let fixture: ComponentFixture<HwVideoWatchComponent>;
  let page: HTMLElement;

  function setUp(videos: Partial<ManagedVideo>[]): void {
    media = new FakeVideoMedia();
    TestBed.configureTestingModule({
      imports: [HwVideoWatchComponent],
      providers: [
        provideHonuwareAccessMock({ video: { videos } }, (mocks) => (access = mocks.video)),
        { provide: HONUWARE_VIDEO_MEDIA, useValue: media },
      ],
    });
    fixture = TestBed.createComponent(HwVideoWatchComponent);
    page = fixture.nativeElement;
  }

  function show(inputs: { videoId?: number | string | null; shareToken?: string }): void {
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
});
