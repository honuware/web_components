import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ManagedVideo } from '@honuware/ui/access';
import { MockVideoAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Subject, config, map } from 'rxjs';

import { VideoSaves } from '../video-saves';
import { HwVideoSavedComponent } from './video-saved.component';

describe('HwVideoSavedComponent', () => {
  let access: MockVideoAccess;
  let fixture: ComponentFixture<HwVideoSavedComponent>;
  let page: HTMLElement;
  const VIDEOS: Partial<ManagedVideo>[] = [{ id: 1, title: 'One', added_at: Date.UTC(2026, 2, 1, 2) * 1000 }, { id: 2, title: 'Two' }, { id: 3, title: 'Three' }];

  function show(signedIn = true, saved: number[] = [1, 3], failure: { status: number } | null = null): void {
    TestBed.configureTestingModule({
      imports: [HwVideoSavedComponent],
      providers: [
        provideRouter([]),
        provideHonuwareAccessMock({ video: { videos: VIDEOS, saved } }, (mocks) => (access = mocks.video)),
      ],
    });
    access.saveVideoView({ name: 'Rope with Jenn', stack: 'instructor:3;category:1', search: '' }).subscribe();
    access.saveVideoView({ name: 'Fabric search', stack: '', search: 'fabric' }).subscribe();
    access.failNextWith = failure;
    fixture = TestBed.createComponent(HwVideoSavedComponent);
    fixture.componentRef.setInput('signedIn', signedIn);
    fixture.componentRef.setInput('watchPage', '/watch');
    fixture.componentRef.setInput('libraryPage', '/library');
    page = fixture.nativeElement;
    document.body.appendChild(page);
    fixture.detectChanges();
  }
  afterEach(() => page?.remove());

  const button = (name: string) => Array.from(page.querySelectorAll('button'))
    .find((candidate) => candidate.getAttribute('aria-label') === name || candidate.textContent!.trim() === name)!;
  const click = (name: string) => {
    button(name).click();
    fixture.detectChanges();
  };
  const hrefs = (selector: string) => Array.from(page.querySelectorAll(`${selector} a`))
    .map((link) => decodeURIComponent(link.getAttribute('href')!));
  const views = () => Array.from(page.querySelectorAll('.video-saved__view')).map((link) => link.textContent);
  const alert = () => page.querySelector('[role=alert]')?.textContent;
  const status = () => page.querySelector('.video-saved__status')!.textContent;
  const drawn = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));

  it('shows the saved videos and the saved views, each view a link to its stack and search', () => {
    show();
    expect(Array.from(page.querySelectorAll('h2')).map((heading) => heading.textContent)).toEqual(['Saved videos', 'Saved views']);
    expect(hrefs('.video-saved__videos').sort()).toEqual(['/watch/1', '/watch/3']);
    expect(hrefs('.video-saved__views').sort()).toEqual(['/library?q=fabric', '/library?stack=instructor:3;category:1']);
  });

  it("gives a card's date where the studio is", () => {
    show(true, [1]);
    // Feb 28 in New York, March 1 in UTC.
    const format = { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' } as const;
    const added = () => page.querySelector('.video-card__added')!.textContent;
    expect(added()).toContain(new Date(Date.UTC(2026, 2, 1)).toLocaleDateString(undefined, format));
    fixture.componentRef.setInput('timeZone', 'America/New_York');
    fixture.detectChanges();
    expect(added()).toContain(new Date(Date.UTC(2026, 1, 28)).toLocaleDateString(undefined, format));
  });

  it('says how to save when nothing is saved', () => {
    show(true, []);
    access.views.splice(0);
    click('Delete Rope with Jenn');
    expect(page.textContent).toContain('No saved videos yet. Open a video and choose Save.');
    expect(page.textContent).toContain('No saved views yet.');
  });

  it('removes a video from Saved', () => {
    show();
    let changes = 0;
    TestBed.inject(VideoSaves).changed.subscribe(() => changes++);
    click('Remove One from Saved');
    expect(access.savedIds).toEqual([3]);
    // The videos page's Saved filter then asks again.
    expect(changes).toBe(1);
    expect(hrefs('.video-saved__videos')).toEqual(['/watch/3']);
    expect(status()).toBe('Removed One.');
    access.failNextWith = { status: 500 };
    click('Remove Three from Saved');
    expect(alert()).toBe("Three couldn't be removed. Please try again.");
  });

  it('renames a view and deletes one, by buttons that say which view they are for', async () => {
    show();
    click('Rename Rope with Jenn');
    await drawn();
    const box = page.querySelector<HTMLInputElement>('input[aria-label="New name for Rope with Jenn"]')!;
    expect(document.activeElement).toBe(box);
    box.value = '  ';
    click('Save');
    expect(alert()).toBe('Give the view a name.');
    box.value = 'Jenn on rope';
    click('Save');
    expect(views()).toContain('Jenn on rope');
    expect(access.views.find(({ name }) => name === 'Jenn on rope')!.stack).toBe('instructor:3;category:1');
    expect(status()).toBe('Renamed to Jenn on rope.');
    click('Delete Fabric search');
    expect(views()).toEqual(['Jenn on rope']);
    expect(status()).toBe('Deleted Fabric search.');
  });

  describe('left before the server answers', () => {
    let uncaught: jasmine.Spy;
    let answer: Subject<void>;
    beforeEach(() => {
      // What an answer's handler throws comes here, a moment later.
      uncaught = jasmine.createSpy('uncaught');
      config.onUnhandledError = uncaught;
      answer = new Subject<void>();
    });
    afterEach(() => (config.onUnhandledError = null));

    async function leaveThenAnswer(): Promise<void> {
      const videos = spyOn(access, 'listSavedVideos').and.callThrough();
      const savedViews = spyOn(access, 'listSavedVideoViews').and.callThrough();
      fixture.destroy();
      answer.next();
      await drawn();
      expect(uncaught).not.toHaveBeenCalled();
      expect(videos).not.toHaveBeenCalled();
      expect(savedViews).not.toHaveBeenCalled();
    }

    it('says that what is saved has changed, and does nothing more for the page that is gone', async () => {
      show();
      let changes = 0;
      TestBed.inject(VideoSaves).changed.subscribe(() => changes++);
      spyOn(access, 'unsaveVideo').and.returnValue(answer);
      click('Remove One from Saved');
      expect(changes).toBe(0);
      await leaveThenAnswer();
      expect(changes).toBe(1);
    });

    it('does nothing more once a view is renamed', async () => {
      show();
      click('Rename Rope with Jenn');
      page.querySelector<HTMLInputElement>('input[aria-label="New name for Rope with Jenn"]')!.value = 'Jenn on rope';
      spyOn(access, 'saveVideoView').and.returnValue(answer.pipe(map(() => 1)));
      click('Save');
      await leaveThenAnswer();
    });

    it('does nothing more once a view is deleted', async () => {
      show();
      spyOn(access, 'deleteVideoView').and.returnValue(answer);
      click('Delete Fabric search');
      await leaveThenAnswer();
    });
  });

  it('shows and asks nothing for a visitor', () => {
    const videos = spyOn(MockVideoAccess.prototype, 'listSavedVideos').and.callThrough();
    const savedViews = spyOn(MockVideoAccess.prototype, 'listSavedVideoViews').and.callThrough();
    show(false);
    expect(page.textContent!.trim()).toBe('');
    expect(videos).not.toHaveBeenCalled();
    expect(savedViews).not.toHaveBeenCalled();
  });

  it('says when it could not be loaded, and tries again', () => {
    show(true, [1], { status: 500 });
    expect(alert()).toBe("What you saved couldn't be loaded.");
    click('Try again');
    expect(hrefs('.video-saved__videos')).toEqual(['/watch/1']);
  });
});
