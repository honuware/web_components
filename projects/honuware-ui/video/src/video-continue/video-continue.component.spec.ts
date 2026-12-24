import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ManagedVideo } from '@honuware/ui/access';
import { MockVideoAccess, MockVideoAccessOptions, provideHonuwareAccessMock } from '@honuware/ui/testing';

import { HwVideoContinueComponent } from './video-continue.component';

describe('HwVideoContinueComponent', () => {
  let access: MockVideoAccess;
  let fixture: ComponentFixture<HwVideoContinueComponent>;
  let page: HTMLElement;
  const VIDEOS: Partial<ManagedVideo>[] = [{ id: 1, title: 'One', added_at: Date.UTC(2026, 2, 1, 2) * 1000 }, { id: 2, title: 'Two' }, { id: 3, title: 'Three' }];

  function show(signedIn: boolean, options: MockVideoAccessOptions = {}, failure: { status: number } | null = null): jasmine.Spy {
    TestBed.configureTestingModule({
      imports: [HwVideoContinueComponent],
      providers: [
        provideRouter([]),
        provideHonuwareAccessMock({ video: { videos: VIDEOS, ...options } }, (mocks) => (access = mocks.video)),
      ],
    });
    access.failNextWith = failure;
    const asked = spyOn(access, 'listContinueWatching').and.callThrough();
    fixture = TestBed.createComponent(HwVideoContinueComponent);
    fixture.componentRef.setInput('signedIn', signedIn);
    fixture.componentRef.setInput('watchPage', '/watch');
    page = fixture.nativeElement;
    fixture.detectChanges();
    return asked;
  }
  const links = () => Array.from(page.querySelectorAll('a')).map((link) => link.getAttribute('href'));

  it('shows the videos somebody started and has not finished, the latest first', () => {
    show(true, { watched: { 1: { position_ms: 5000 }, 3: { position_ms: 9000 }, 2: { position_ms: 100, finished: true } } });
    expect(page.querySelector('h2')!.textContent).toBe('Continue watching');
    expect(page.querySelector('section')!.getAttribute('aria-labelledby')).toBe(page.querySelector('h2')!.id);
    expect(links()).toEqual(['/watch/3', '/watch/1']);
  });

  it("gives a card's date where the studio is", () => {
    show(true, { watched: { 1: { position_ms: 5000 } } });
    // Feb 28 in New York, March 1 in UTC.
    const format = { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' } as const;
    const added = () => page.querySelector('.video-card__added')!.textContent;
    expect(added()).toContain(new Date(Date.UTC(2026, 2, 1)).toLocaleDateString(undefined, format));
    fixture.componentRef.setInput('timeZone', 'America/New_York');
    fixture.detectChanges();
    expect(added()).toContain(new Date(Date.UTC(2026, 1, 28)).toLocaleDateString(undefined, format));
  });

  it('shows nothing at all when nothing is started, or when it cannot be loaded', () => {
    show(true);
    expect(page.textContent!.trim()).toBe('');
    expect(page.querySelector('section')).toBeNull();
    TestBed.resetTestingModule();
    show(true, { watched: { 1: { position_ms: 5000 } } }, { status: 500 });
    expect(page.querySelector('section')).toBeNull();
  });

  it('asks nothing for a visitor, and asks once they sign in', () => {
    const asked = show(false, { watched: { 1: { position_ms: 5000 } } });
    expect(asked).not.toHaveBeenCalled();
    expect(page.querySelector('section')).toBeNull();
    fixture.componentRef.setInput('signedIn', true);
    fixture.detectChanges();
    expect(links()).toEqual(['/watch/1']);
  });
});
