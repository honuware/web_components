import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ManagedLiveSession } from '@honuware/ui/access';
import { MockLiveAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';

import { formatSessionStart } from '../session-time';
import { HwLiveListComponent } from './live-list.component';

const HOUR_IN_MICROSECONDS = 3_600_000_000;

describe('HwLiveListComponent', () => {
  let access: MockLiveAccess;
  let fixture: ComponentFixture<HwLiveListComponent>;
  let page: HTMLElement;

  function open(sessions: Partial<ManagedLiveSession>[], failure: { status: number } | null = null): void {
    TestBed.configureTestingModule({
      imports: [HwLiveListComponent],
      providers: [provideRouter([]), provideHonuwareAccessMock({ live: { sessions } }, (mocks) => (access = mocks.live))],
    });
    access.failNextWith = failure;
    fixture = TestBed.createComponent(HwLiveListComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();
  }
  // Its timer stops with it, which fakeAsync checks.
  const leave = () => fixture.destroy();
  const cards = () => Array.from(page.querySelectorAll<HTMLAnchorElement>('a'));

  it('lists live sessions first, then those coming up, each opening its page', fakeAsync(() => {
    const now = Date.now() * 1000;
    open([
      { id: 1, title: 'Later', scheduled_start_at: now + 48 * HOUR_IN_MICROSECONDS },
      { id: 2, title: 'Sooner', scheduled_start_at: now + HOUR_IN_MICROSECONDS, description: 'Bring questions.' },
      { id: 3, title: 'On now', status: 'live' },
      { id: 4, title: 'Over', status: 'ended' },
      { id: 5, title: 'Managers only', visibility: 'private' },
    ]);
    expect(cards().map((card) => card.querySelector('.live-list__title')!.textContent)).toEqual(['On now', 'Sooner', 'Later']);
    expect(cards().map((card) => card.getAttribute('href'))).toEqual(['/live/3', '/live/2', '/live/1']);
    expect(cards()[0].textContent).toContain('Live now');
    expect(cards()[1].textContent).toContain('Bring questions.');
    fixture.componentRef.setInput('watchPage', '/classes');
    fixture.detectChanges();
    expect(cards()[0].getAttribute('href')).toBe('/classes/3');
    leave();
  }));

  it("gives the start in the visitor's own time zone", fakeAsync(() => {
    const start = Date.now() * 1000 + HOUR_IN_MICROSECONDS;
    open([{ scheduled_start_at: start }]);
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    expect(page.textContent).toContain(formatSessionStart(start, { timeZone }));
    leave();
  }));

  it('says a session that should have started is starting soon', fakeAsync(() => {
    open([{ scheduled_start_at: Date.now() * 1000 - HOUR_IN_MICROSECONDS }]);
    expect(page.textContent).toContain('Starting soon.');
    leave();
  }));

  it('says when there is nothing', fakeAsync(() => {
    open([]);
    expect(page.textContent!.trim()).toBe('Nothing scheduled right now.');
    leave();
  }));

  it('follows what happens while it is open, and keeps what it has when a check fails', fakeAsync(() => {
    open([{ id: 1, scheduled_start_at: Date.now() * 1000 + HOUR_IN_MICROSECONDS }]);
    access.startLiveSession(1);
    tick(60_000);
    fixture.detectChanges();
    expect(page.textContent).toContain('Live now');
    access.failNextWith = { status: 500 };
    tick(60_000);
    fixture.detectChanges();
    expect(cards().length).toBe(1);
    expect(page.querySelector('[role=alert]')).toBeNull();
    leave();
  }));

  it('says when it could not be loaded, and tries again', fakeAsync(() => {
    open([{ title: 'Saturday Q&A' }], { status: 500 });
    expect(page.textContent).toContain("The live sessions couldn't be loaded.");
    page.querySelector('button')!.click();
    fixture.detectChanges();
    expect(page.textContent).toContain('Saturday Q&A');
    leave();
  }));

  it('fits a 320 px page with no sideways scrolling, whatever the title', fakeAsync(() => {
    open([{ title: 'x'.repeat(200), status: 'live' }]);
    page.style.width = '320px';
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
    leave();
  }));
});
