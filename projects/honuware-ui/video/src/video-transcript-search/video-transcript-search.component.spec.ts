import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ManagedVideo, VideoTranscriptMatches } from '@honuware/ui/access';
import { MockVideoAccess, MockVideoAccessOptions, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Subject } from 'rxjs';

import { HwVideoTranscriptSearchComponent } from './video-transcript-search.component';

const VIDEOS: Partial<ManagedVideo>[] = [
  { id: 7, title: 'Handstand basics', added_at: 2 }, { id: 8, title: 'Rope', added_at: 1 }, { id: 9, title: 'Secret', visibility: 'private' },
];
const TRANSCRIPTS: MockVideoAccessOptions['transcripts'] = {
  7: [{ start_ms: 5200, text: 'Today is all about the hollow body.' }, { start_ms: 65_900, text: 'Squeeze, and keep that body hollow.' }],
  8: [{ start_ms: 0, text: 'Hollow your bodies.' }, { start_ms: 3_723_000, text: 'Point your toes.' }],
  9: [{ start_ms: 0, text: 'A hollow secret.' }],
};

describe('VideoTranscriptSearchComponent', () => {
  let access: MockVideoAccess;
  let fixture: ComponentFixture<HwVideoTranscriptSearchComponent>;
  let page: HTMLElement;

  function show(search: string, inputs: Record<string, unknown> = {}): void {
    TestBed.configureTestingModule({
      imports: [HwVideoTranscriptSearchComponent],
      providers: [
        provideRouter([]),
        provideHonuwareAccessMock({ video: { videos: VIDEOS, transcripts: TRANSCRIPTS } }, (mocks) => (access = mocks.video)),
      ],
    });
    fixture = TestBed.createComponent(HwVideoTranscriptSearchComponent);
    page = fixture.nativeElement;
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    change(search);
  }
  function change(search: string): void {
    fixture.componentRef.setInput('search', search);
    fixture.detectChanges();
  }
  const links = () => Array.from(page.querySelectorAll<HTMLAnchorElement>('a'));
  const words = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();
  const count = () => page.querySelector('.spoken__count')!.textContent;
  const button = () => page.querySelector<HTMLButtonElement>('button');
  const many = (length: number) => access.transcripts.set(7, Array.from({ length }, (_, index) => (
    { start_ms: index * 1000, end_ms: index * 1000 + 900, text: `Toe ${index}.` })));

  it('lists the video, the time and the line with its words marked, each a link to the moment', () => {
    show('hollow body');
    expect(links().map(words)).toEqual([
      'Handstand basics at 0:05 Today is all about the hollow body.', 'Rope at 0:00 Hollow your bodies.',
      'Handstand basics at 1:05 Squeeze, and keep that body hollow.',
    ]);
    expect(links().map((link) => link.getAttribute('href'))).toEqual(['/videos/7?t=5', '/videos/8?t=0', '/videos/7?t=65']);
    expect(Array.from(links()[1].querySelectorAll('mark'), (mark) => mark.textContent)).toEqual(['Hollow', 'bodies']);
    expect(links()[0].querySelector('.spoken__text')!.getAttribute('lang')).toBe('en');
    expect(count()).toBe('3 lines match.');
    expect(page.querySelector('.spoken__count')!.getAttribute('aria-live')).toBe('polite');
    expect(page.querySelector('h2')!.textContent).toBe('Said in the videos');
    expect(page.textContent).not.toContain('ecret');
  });

  it("links to the site's own page for a video", () => {
    show('toes', { watchPage: '/watch' });
    expect(links().map((link) => link.getAttribute('href'))).toEqual(['/watch/8?t=3723']);
    expect(count()).toBe('1 line matches.');
  });

  it('marks a word that only the server knew the ending of', () => {
    show('');
    const answer = new Subject<VideoTranscriptMatches>();
    spyOn(access, 'searchVideoTranscripts').and.returnValue(answer);
    change('flexibility');
    expect(count()).toBe('Searching what is said…');
    answer.next({
      items: [{ video: { ...access.videos[0] }, language: 'en', start_ms: 0, end_ms: 1, text: 'A flexible back.' }], total: 1,
    });
    fixture.detectChanges();
    expect(page.querySelector('mark')!.textContent).toBe('flexible');
  });

  it('asks the server once for a search, and nothing for one without a word', () => {
    show('');
    const ask = spyOn(access, 'searchVideoTranscripts').and.callThrough();
    for (const none of ['', '  ', '?!']) {
      change(none);
      expect(page.textContent!.trim()).withContext(none).toBe('');
    }
    expect(ask).not.toHaveBeenCalled();
    change(' toes ');
    change('toes');
    expect(ask.calls.allArgs()).toEqual([['toes']]);
  });

  it('says so when nobody says it', () => {
    show('elbow');
    expect(count()).toBe('No spoken words match.');
    expect(page.querySelector('ul')).toBeNull();
    expect(button()).toBeNull();
  });

  it('shows the first five, and the rest when asked', () => {
    show('');
    many(8);
    change('toe');
    // One of them is in another video, whose first line comes second.
    expect(links().length).toBe(5);
    expect(words(button()!)).toBe('Show all 9 lines');
    expect(button()!.getAttribute('aria-expanded')).toBe('false');
    button()!.click();
    fixture.detectChanges();
    expect(links().length).toBe(9);
    expect(words(button()!)).toBe('Show fewer lines');
    // Another search starts with the first few again.
    change('toes');
    change('toe');
    expect(links().length).toBe(5);
  });

  it('says when there are more lines than the server sends', () => {
    show('');
    many(30);
    change('toe');
    expect(count()).toBe('31 lines match. These are the first 20: add a word to find fewer.');
    expect(words(button()!)).toBe('Show all 20 lines');
  });

  it("says that the page's filters don't narrow the lines, when there are both", () => {
    show('toes');
    expect(page.querySelector('.spoken__note')).toBeNull();
    fixture.componentRef.setInput('filtered', true);
    fixture.detectChanges();
    expect(page.querySelector('.spoken__note')!.textContent).toBe("The filters don't narrow these.");
    change('elbow');
    expect(page.querySelector('.spoken__note')).toBeNull();
  });

  it('offers another try when the search failed, and says what is wrong with one that was refused', () => {
    show('');
    access.failNextWith = { status: 500 };
    change('toes');
    expect(page.querySelector('[role=alert]')!.textContent).toBe("What is said in the videos couldn't be searched.");
    expect(count()).toBe('');
    button()!.click();
    fixture.detectChanges();
    expect(page.querySelector('[role=alert]')).toBeNull();
    expect(links().length).toBe(1);
    change('x'.repeat(101));
    expect(page.querySelector('[role=alert]')!.textContent).toBe('Search for 100 characters at most.');
  });

  it('drops the answer to a search that has been changed', () => {
    show('');
    const slow = new Subject<VideoTranscriptMatches>();
    spyOn(access, 'searchVideoTranscripts').withArgs('hollow').and.returnValue(slow).withArgs('toes').and.callThrough();
    change('hollow');
    change('toes');
    expect(slow.observed).toBeFalse();
    expect(links().length).toBe(1);
  });

  for (const width of [320, 768, 2560]) {
    it(`fits a ${width} px page, whatever is said`, () => {
      show('');
      access.videos[0].title = 'y'.repeat(200);
      access.transcripts.set(access.videos[0].id, [{ start_ms: 0, end_ms: 1, text: `toe ${'x'.repeat(300)}` }]);
      access.videos[0].visibility = 'public';
      document.body.appendChild(page);
      page.style.width = `${width}px`;
      change('toe');
      expect(links().length).toBe(2);
      expect(page.scrollWidth).toBeLessThanOrEqual(width);
      expect(Math.min(...links().map((link) => link.offsetHeight))).toBeGreaterThanOrEqual(44);
      page.remove();
    });
  }
});
