import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ManagedVideo, VideoPage } from '@honuware/ui/access';
import { MockVideoAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Subject } from 'rxjs';

import { HwVideoListComponent } from './video-list.component';

describe('HwVideoListComponent', () => {
  let access: MockVideoAccess;
  let fixture: ComponentFixture<HwVideoListComponent>;
  let page: HTMLElement;

  function setUp(videos: Partial<ManagedVideo>[]): void {
    TestBed.configureTestingModule({
      imports: [HwVideoListComponent],
      providers: [provideRouter([]), provideHonuwareAccessMock({ video: { videos } }, (mocks) => (access = mocks.video))],
    });
    fixture = TestBed.createComponent(HwVideoListComponent);
    page = fixture.nativeElement;
  }

  const titles = () => Array.from(page.querySelectorAll('.video-list__title')).map((title) => title.textContent);
  const button = (name: string) =>
    Array.from(page.querySelectorAll('button')).find((candidate) => candidate.textContent!.trim() === name)!;
  const isOff = (name: string) => button(name).getAttribute('aria-disabled') === 'true';
  // A browser takes the focus from a disabled button only when it next draws the page.
  const drawn = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));
  const click = (name: string) => {
    button(name).click();
    fixture.detectChanges();
  };

  it('shows each video as a card with its poster, title and length, linking to its page', () => {
    setUp([{ id: 7, title: 'Foot Locks', duration_ms: 65000, poster_photo_id: 31 }, { id: 8, title: 'Heel Hooks' }]);
    fixture.componentRef.setInput('watchPage', '/library');
    fixture.detectChanges();
    expect(titles()).toEqual(['Heel Hooks', 'Foot Locks']);

    const [heelHooks, footLocks] = Array.from(page.querySelectorAll<HTMLAnchorElement>('a'));
    expect(footLocks.getAttribute('href')).toBe('/library/7');
    expect(footLocks.querySelector('img')!.getAttribute('src')).toBe('/api/get_scaled_photo/videos/7/640/360?photo=31');
    expect(footLocks.textContent).toContain('1:05');
    expect(heelHooks.querySelector('img')).toBeNull();
    expect(heelHooks.textContent).not.toContain('Length');
  });

  it("takes its colours from the site's theme, the length on a poster too", () => {
    setUp([{ duration_ms: 65000 }]);
    page.style.setProperty('--theme-text', 'rgb(1, 2, 3)');
    page.style.setProperty('--theme-inverse-surface', 'rgb(4, 5, 6)');
    page.style.setProperty('--theme-on-inverse-surface', 'rgb(7, 8, 9)');
    fixture.detectChanges();
    const length = getComputedStyle(page.querySelector('.video-list__length')!);
    expect(getComputedStyle(page.querySelector('.video-list__title')!).color).toBe('rgb(1, 2, 3)');
    expect([length.backgroundColor, length.color]).toEqual(['rgb(4, 5, 6)', 'rgb(7, 8, 9)']);
  });

  it('says when there are none', () => {
    setUp([{ status: 'draft' }]);
    fixture.detectChanges();
    expect(page.textContent!.trim()).toBe('No videos yet.');
  });

  it('shows a plain card for a poster that will not load', () => {
    setUp([{ id: 7, poster_photo_id: 31 }]);
    fixture.detectChanges();
    page.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(page.querySelector('img')).toBeNull();
    expect(page.querySelector('svg')).not.toBeNull();
  });

  it('goes through the pages, and shows no paging for one page', () => {
    setUp([{ title: 'One' }, { title: 'Two' }, { title: 'Three' }]);
    fixture.detectChanges();
    expect(page.querySelector('nav')).toBeNull();

    fixture.componentRef.setInput('pageSize', 2);
    fixture.detectChanges();
    expect(titles()).toEqual(['Three', 'Two']);
    expect(isOff('Previous')).toBeTrue();
    click('Previous');
    expect(page.textContent).toContain('Page 1 of 2');
    click('Next');
    expect(titles()).toEqual(['One']);
    expect(page.textContent).toContain('Page 2 of 2');
    expect(isOff('Next')).toBeTrue();
    click('Next');
    expect(page.textContent).toContain('Page 2 of 2');
    click('Previous');
    expect(titles()).toEqual(['Three', 'Two']);
  });

  it('keeps the focus on Next and Previous as slow pages turn', async () => {
    setUp([{ title: 'One' }, { title: 'Two' }]);
    fixture.componentRef.setInput('pageSize', 1);
    fixture.detectChanges();
    document.body.appendChild(page);
    const list = spyOn(access, 'listVideos');
    for (const [name, turned] of [['Next', 2], ['Previous', 1]] as const) {
      const answer = new Subject<VideoPage>();
      list.and.returnValue(answer);
      list.calls.reset();
      button(name).focus();
      click(name);
      await drawn();
      expect(document.activeElement).withContext(`${name}, while it waits`).toBe(button(name));
      expect(isOff(name)).toBeTrue();
      click(name);
      expect(list).toHaveBeenCalledTimes(1);
      answer.next({ items: [access.videos[turned - 1]], total: 2 });
      fixture.detectChanges();
      expect(page.textContent).toContain(`Page ${turned} of 2`);
      await drawn();
      expect(document.activeElement).withContext(name).toBe(button(name));
    }
  });

  it('goes to the last page there is when the one asked for has emptied', () => {
    setUp([{ title: 'One' }, { title: 'Two' }, { title: 'Three' }]);
    fixture.componentRef.setInput('pageSize', 1);
    fixture.detectChanges();
    click('Next');
    access.videos = access.videos.slice(0, 1);
    click('Next');
    expect(titles()).toEqual(['Three']);
    expect(page.querySelector('nav')).toBeNull();
  });

  it('says when they could not be loaded, and tries the same page again', () => {
    setUp([{ title: 'One' }, { title: 'Two' }]);
    fixture.componentRef.setInput('pageSize', 1);
    fixture.detectChanges();
    access.failNextWith = { status: 500 };
    click('Next');
    expect(page.textContent).toContain("The videos couldn't be loaded.");
    expect(page.textContent).not.toContain('No videos yet.');
    click('Try again');
    expect(titles()).toEqual(['One']);
  });

  it('ignores a slower answer to an earlier question', () => {
    setUp([]);
    const answers = [new Subject<VideoPage>(), new Subject<VideoPage>()];
    spyOn(access, 'listVideos').and.returnValues(...answers);
    fixture.detectChanges();
    expect(page.querySelector('mat-spinner')).not.toBeNull();
    fixture.componentInstance.load(1);
    expect(answers[0].observed).toBeFalse();
    fixture.destroy();
    expect(answers[1].observed).toBeFalse();
  });

  it('fits a 320 px page with no sideways scrolling, whatever the title', () => {
    setUp([{ title: 'x'.repeat(200), duration_ms: 65000 }, { title: 'Two' }]);
    fixture.componentRef.setInput('pageSize', 1);
    page.style.width = '320px';
    fixture.detectChanges();
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
    click('Next');
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });
});
