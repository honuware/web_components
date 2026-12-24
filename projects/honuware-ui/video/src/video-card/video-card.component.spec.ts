import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { VideoSummary } from '@honuware/ui/access';
import { provideHonuwareAccessMock } from '@honuware/ui/testing';

import { HwVideoCardComponent, formatAddedDate } from './video-card.component';

describe('HwVideoCardComponent', () => {
  let fixture: ComponentFixture<HwVideoCardComponent>;
  let page: HTMLElement;
  const ADDED = Date.UTC(2026, 2, 14, 12) * 1000;

  function show(video: Partial<VideoSummary>, inputs: Record<string, unknown> = {}): void {
    TestBed.configureTestingModule({ imports: [HwVideoCardComponent], providers: [provideRouter([]), provideHonuwareAccessMock()] });
    fixture = TestBed.createComponent(HwVideoCardComponent);
    fixture.componentRef.setInput('video', {
      id: 7, title: 'Foot Locks', description: '', duration_ms: null, poster_photo_id: null, visibility: 'public', ...video,
    });
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    page = fixture.nativeElement;
  }
  const text = (part: string) => page.querySelector(`.video-card__${part}`)?.textContent!.trim();

  it('shows the poster, title and length, who teaches it, its category and when it was added', () => {
    show({
      duration_ms: 65000, poster_photo_id: 31, added_at: ADDED, category: { id: 1, name: 'Rope' },
      instructors: [{ person_id: 3, name: 'Jenn Bruyer' }, { person_id: 4, name: 'PJ Perry' }],
    }, { watchPage: '/library' });
    expect(page.querySelector('a')!.getAttribute('href')).toBe('/library/7');
    expect(page.querySelector('img')!.getAttribute('src')).toBe('/api/get_scaled_photo/videos/7/640/360?photo=31');
    expect(text('title')).toBe('Foot Locks');
    expect(text('length')).toBe('Length 1:05');
    expect(text('instructors')).toBe('With Jenn Bruyer, PJ Perry');
    expect(text('category')).toBe('Rope');
    expect(text('added')).toBe(`Added ${formatAddedDate(ADDED)}`);
    expect(formatAddedDate(ADDED)).toContain('2026');
    expect(text('mark')).toBeUndefined();
  });

  it("gives the day it was added where the studio is, not where the visitor is", () => {
    // March 1 in UTC and in London, still Feb 28 in New York.
    const late = Date.UTC(2026, 2, 1, 2) * 1000;
    const day = (month: number, date: number) => new Date(Date.UTC(2026, month - 1, date))
      .toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
    show({ added_at: late });
    expect(text('added')).toBe(`Added ${day(3, 1)}`);
    fixture.componentRef.setInput('timeZone', 'America/New_York');
    fixture.detectChanges();
    expect(text('added')).toBe(`Added ${day(2, 28)}`);
  });

  it('does without what an older server never sent', () => {
    show({});
    expect(page.querySelector('.video-card__about')).toBeNull();
    expect(page.querySelector('svg')).not.toBeNull();
    expect(formatAddedDate(null)).toBe('');
  });

  it('marks one that is new, started or watched, and only one of them', () => {
    const justNow = Date.now() * 1000;
    show({ added_at: justNow });
    expect(text('mark')).toBe('New');
    fixture.componentRef.setInput('newDays', 0);
    fixture.componentRef.setInput('video', { ...fixture.componentInstance.video(), added_at: justNow - 60_000_000 });
    fixture.detectChanges();
    expect(text('mark')).toBeUndefined();
    fixture.componentRef.setInput('video', { ...fixture.componentInstance.video(), added_at: justNow, position_ms: 4000 });
    fixture.componentRef.setInput('newDays', 5);
    fixture.detectChanges();
    expect(text('mark')).toBe('Started');
    fixture.componentRef.setInput('video', { ...fixture.componentInstance.video(), finished: true });
    fixture.detectChanges();
    expect(text('mark')).toBe('Watched');
  });

  it('tells the watch page which tag\'s group it was opened from', () => {
    show({}, { fromTagId: 8 });
    expect(page.querySelector('a')!.getAttribute('href')).toBe('/videos/7?tag=8');
  });

  it('shows a plain card for a poster that will not load, and fits a narrow page', () => {
    show({ poster_photo_id: 31, title: 'x'.repeat(200), category: { id: 1, name: 'y'.repeat(120) } });
    page.style.width = '200px';
    page.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(page.querySelector('img')).toBeNull();
    expect(page.scrollWidth).toBeLessThanOrEqual(200);
  });
});
