import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ManagedVideo, VideoPage } from '@honuware/ui/access';
import { MockVideoAccess, MockVideoAccessOptions, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Observable, Subject, throwError } from 'rxjs';
import { switchMap, take } from 'rxjs/operators';

import { VideoSaves } from '../video-saves';
import { HwVideoLibraryComponent } from './video-library.component';

const JENN = { person_id: 3, name: 'Jenn Bruyer' };
const PJ = { person_id: 4, name: 'PJ Perry' };
const ROPE = { id: 1, name: 'Rope' };
const FABRIC = { id: 2, name: 'Fabric' };
const HANDSTAND = { id: 7, name: 'Handstand' };
const BEGINNER = { id: 8, name: 'Beginner Handstand Progression' };
const on = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day, 12) * 1000;

const VIDEOS: Partial<ManagedVideo>[] = [
  { id: 1, title: 'Jenn Rope March', instructors: [JENN], category: ROPE, tags: [HANDSTAND, BEGINNER], added_at: on(2026, 3, 14), duration_ms: 65000 },
  { id: 2, title: 'Jenn Rope May', instructors: [JENN], category: ROPE, added_at: on(2026, 5, 2) },
  { id: 3, title: 'Jenn Rope Old', instructors: [JENN], category: ROPE, tags: [HANDSTAND], added_at: on(2025, 11, 2) },
  { id: 4, title: 'Jenn Fabric', instructors: [JENN], category: FABRIC, added_at: on(2026, 3, 20) },
  { id: 5, title: 'PJ Rope', instructors: [PJ], category: ROPE, tags: [HANDSTAND, BEGINNER], added_at: on(2026, 3, 10) },
  { id: 6, title: 'PJ Fabric', instructors: [PJ], category: FABRIC, added_at: on(2024, 1, 5) },
  { id: 7, title: 'Both Fabric', instructors: [JENN, PJ], category: FABRIC, added_at: on(2025, 6, 1) },
  { id: 8, title: 'Plain', added_at: on(2023, 2, 2) },
  { id: 9, title: 'Secret', visibility: 'private', instructors: [{ person_id: 9, name: 'Hidden Teacher' }], tags: [{ id: 9, name: 'Secret Tag' }] },
];

describe('HwVideoLibraryComponent', () => {
  let access: MockVideoAccess;
  let router: Router;
  let fixture: ComponentFixture<HwVideoLibraryComponent>;
  let page: HTMLElement;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function create(inputs: Record<string, unknown> = {}): Promise<void> {
    fixture = TestBed.createComponent(HwVideoLibraryComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    page = fixture.nativeElement;
    return settle();
  }

  async function start(url = '/', inputs: Record<string, unknown> = {}, options: MockVideoAccessOptions = {}): Promise<void> {
    TestBed.configureTestingModule({
      imports: [HwVideoLibraryComponent],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        provideLocationMocks(),
        provideHonuwareAccessMock({ video: { videos: VIDEOS, ...options } }, (mocks) => (access = mocks.video)),
      ],
    });
    router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    // What makes the router listen for Back.
    router.initialNavigation();
    await create(inputs);
  }

  const address = () => decodeURIComponent(router.url);
  /** The browser's Back. The router follows it a moment later. */
  async function back(): Promise<void> {
    TestBed.inject(Location).back();
    await new Promise<void>((done) => setTimeout(done));
    await settle();
  }
  const button = (name: string, within: Element = page) => Array.from(within.querySelectorAll('button'))
    .find((candidate) => candidate.textContent!.trim() === name || candidate.getAttribute('aria-label') === name)!;
  async function click(name: string, within: Element = page): Promise<void> {
    button(name, within).click();
    await settle();
  }
  async function addFilter(kind: string, ...choices: string[]): Promise<void> {
    await click('Add filter');
    Array.from(page.querySelectorAll<HTMLButtonElement>('.video-stack__kinds button')).find((one) => one.textContent === kind)!.click();
    await settle();
    for (const choice of choices) {
      const filters = page.querySelectorAll('.video-stack__filter:not(.video-stack__filter--date)');
      const label = Array.from(filters[filters.length - 1].querySelectorAll('label'))
        .find((candidate) => candidate.querySelector('.video-filter__name')!.textContent === choice)!;
      label.querySelector('input')!.click();
      await settle();
    }
  }
  /** The group at `names`, from the top: its list item, with the button and what is under it. */
  function group(...names: string[]): HTMLElement {
    let scope: Element = page.querySelector('.video-library')!;
    let item!: HTMLElement;
    for (const name of names) {
      item = Array.from(scope.querySelectorAll<HTMLElement>(':scope > ul.video-library__groups > li'))
        .find((candidate) => candidate.querySelector(':scope > button .video-library__group-name')!.textContent === name)!;
      scope = item.querySelector(':scope > .video-library__under') ?? item;
    }
    return item;
  }
  async function toggle(...names: string[]): Promise<void> {
    group(...names).querySelector<HTMLButtonElement>(':scope > button')!.click();
    await settle();
  }
  const groups = (within: Element = page) => Array.from(within.querySelectorAll('.video-library__group')).map((one) =>
    `${one.querySelector('.video-library__group-name')!.textContent}|${one.querySelector('.video-library__group-count')!.textContent}|${one.getAttribute('aria-expanded')}`);
  const titles = (within: Element = page) => Array.from(within.querySelectorAll('.video-card__title')).map((title) => title.textContent);
  const dateOf = (part: string, within: Element = page) => within.querySelector<HTMLSelectElement>(`select[aria-label="${part}"]`);
  const options = (part: string, within: Element = page) => Array.from(dateOf(part, within)!.options).map((option) => option.textContent!.trim());
  async function pick(part: string, value: string, within: Element = page): Promise<void> {
    dateOf(part, within)!.value = value;
    dateOf(part, within)!.dispatchEvent(new Event('change'));
    await settle();
  }
  const chips = () => Array.from(page.querySelectorAll('.video-filter__chips li span')).map((chip) => chip.textContent);
  /** Everything the view is: the filters, the groups and which are open, the dates and the videos. */
  const view = () => JSON.stringify({
    chips: chips(),
    plain: Array.from(page.querySelectorAll('.video-stack__plain')).map((one) => one.textContent),
    groups: groups(),
    dates: Array.from(page.querySelectorAll('select')).map((select) => `${select.getAttribute('aria-label')}=${select.value}`),
    titles: titles(),
    search: page.querySelector<HTMLInputElement>('input[type=search]')!.value,
  });

  it("is today's list with no filter: newest first, a page at a time, with Date above it", async () => {
    await start('/', { pageSize: 5, watchPage: '/library' });
    expect(titles()).toEqual(['Jenn Rope May', 'Jenn Fabric', 'Jenn Rope March', 'PJ Rope', 'Jenn Rope Old']);
    expect(page.querySelector('.video-library__groups')).toBeNull();
    const dates = page.querySelector('.video-library__dates')!;
    expect(dates.compareDocumentPosition(page.querySelector('.video-library__cards')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(options('Year')).toEqual(['Any year', '2026 (4)', '2025 (2)', '2024 (1)', '2023 (1)']);
    expect(dateOf('Month')).toBeNull();
    expect(page.textContent).toContain('Page 1 of 2');
    await click('Next');
    expect(titles()).toEqual(['Both Fabric', 'PJ Fabric', 'Plain']);
    expect(button('Next').getAttribute('aria-disabled')).toBe('true');

    // A card has who teaches it, its category and when it was added, and opens the watch page.
    await click('Previous');
    const card = page.querySelectorAll('hw-video-card')[2];
    expect(card.textContent).toContain('Jenn Bruyer');
    expect(card.textContent).toContain('Rope');
    expect(card.textContent).toContain('Added');
    expect(card.querySelector('a')!.getAttribute('href')).toBe('/library/1');
  });

  it('covers the whole library by date with no filters: a year, then a month, then a day, each optional', async () => {
    await start();
    await pick('Year', '2026');
    expect(titles()).toEqual(['Jenn Rope May', 'Jenn Fabric', 'Jenn Rope March', 'PJ Rope']);
    expect(options('Month')).toEqual(['Any month', 'May (1)', 'March (3)']);
    expect(dateOf('Day')).toBeNull();
    await pick('Month', '3');
    expect(options('Day')).toEqual(['Any day', '20 (1)', '14 (1)', '10 (1)']);
    await pick('Day', '14');
    expect(titles()).toEqual(['Jenn Rope March']);
    expect(address()).toBe('/?open=@2026-3-14');
    // A new year clears what was under the old one.
    await pick('Year', '2025');
    expect(dateOf('Month')!.value).toBe('');
    expect(dateOf('Day')).toBeNull();
    expect(titles()).toEqual(['Jenn Rope Old', 'Both Fabric']);
    await pick('Year', '');
    expect(titles().length).toBe(8);
    expect(address()).toBe('/');
  });

  it("builds Mason's stack: both instructors open to both categories, and a year and month in one group change no other", async () => {
    await start();
    await addFilter('Instructor', 'Jenn Bruyer', 'PJ Perry');
    await addFilter('Category', 'Rope', 'Fabric');
    expect(chips()).toEqual(['Jenn Bruyer', 'PJ Perry', 'Rope', 'Fabric']);
    expect(address()).toBe('/?stack=instructor:3,4;category:1,2');
    expect(groups()).toEqual(['Jenn Bruyer|5 videos|false', 'PJ Perry|3 videos|false']);
    expect(titles()).toEqual([]);

    await toggle('Jenn Bruyer');
    await toggle('PJ Perry');
    expect(groups(group('Jenn Bruyer'))).toEqual(['Jenn Bruyer|5 videos|true', 'Rope|3 videos|false', 'Fabric|2 videos|false']);
    expect(groups(group('PJ Perry'))).toEqual(['PJ Perry|3 videos|true', 'Rope|1 video|false', 'Fabric|2 videos|false']);
    for (const path of [['Jenn Bruyer', 'Rope'], ['Jenn Bruyer', 'Fabric'], ['PJ Perry', 'Rope'], ['PJ Perry', 'Fabric']]) {
      await toggle(...path);
    }
    // Several open at once, and a video with both instructors under each of them.
    expect(titles(group('Jenn Bruyer', 'Rope'))).toEqual(['Jenn Rope May', 'Jenn Rope March', 'Jenn Rope Old']);
    expect(titles(group('Jenn Bruyer', 'Fabric'))).toEqual(['Jenn Fabric', 'Both Fabric']);
    expect(titles(group('PJ Perry', 'Rope'))).toEqual(['PJ Rope']);
    expect(titles(group('PJ Perry', 'Fabric'))).toEqual(['Both Fabric', 'PJ Fabric']);
    // Each innermost group has a date of its own, with only the years it has videos in.
    expect(options('Year', group('Jenn Bruyer', 'Rope'))).toEqual(['Any year', '2026 (2)', '2025 (1)']);
    expect(options('Year', group('PJ Perry', 'Fabric'))).toEqual(['Any year', '2025 (1)', '2024 (1)']);

    await pick('Year', '2026', group('Jenn Bruyer', 'Rope'));
    await pick('Month', '3', group('Jenn Bruyer', 'Rope'));
    expect(titles(group('Jenn Bruyer', 'Rope'))).toEqual(['Jenn Rope March']);
    expect(dateOf('Day', group('Jenn Bruyer', 'Rope'))).not.toBeNull();
    for (const [path, expected] of [
      [['Jenn Bruyer', 'Fabric'], ['Jenn Fabric', 'Both Fabric']],
      [['PJ Perry', 'Rope'], ['PJ Rope']],
      [['PJ Perry', 'Fabric'], ['Both Fabric', 'PJ Fabric']],
    ]) {
      expect(titles(group(...path))).withContext(path.join('/')).toEqual(expected);
      expect(dateOf('Year', group(...path))!.value).withContext(path.join('/')).toBe('');
      expect(dateOf('Month', group(...path))).withContext(path.join('/')).toBeNull();
    }
    expect(address()).toBe('/?stack=instructor:3,4;category:1,2&open=3_3.1@2026-3_3.2_4_4.1_4.2');
  });

  it('groups by every choice for a filter with nothing picked, and offers a second Tag what the first leaves', async () => {
    await start();
    await addFilter('Instructor');
    expect(address()).toBe('/?stack=instructor');
    expect(groups()).toEqual(['Jenn Bruyer|5 videos|false', 'PJ Perry|3 videos|false']);
    expect(page.textContent).not.toContain('Hidden Teacher');
    await click('Clear all');
    expect(address()).toBe('/');

    await addFilter('Tag', 'Handstand');
    await click('Add filter');
    Array.from(page.querySelectorAll<HTMLButtonElement>('.video-stack__kinds button')).find((one) => one.textContent === 'Tag')!.click();
    await settle();
    expect(Array.from(page.querySelectorAll('[data-filter="tag-2"] .video-filter__name')).map((name) => name.textContent))
      .toEqual(['Beginner Handstand Progression']);
    // The one tag group opens by itself; under it the second Tag's every choice is a group.
    // A group's count is of what every filter leaves.
    expect(groups()).toEqual(['Handstand|2 videos|true', 'Beginner Handstand Progression|2 videos|true']);
    expect(titles()).toEqual(['Jenn Rope March', 'PJ Rope']);
    // A card tells the watch page which tag's group it came from.
    expect(page.querySelector('hw-video-card a')!.getAttribute('href')).toBe('/videos/1?tag=8');
  });

  it('takes out later choices that an earlier filter no longer leaves, and says which', async () => {
    const yoga = { id: 10, title: 'PJ Yoga', instructors: [PJ], category: { id: 3, name: 'Yoga' }, added_at: on(2026, 1, 1) };
    await start('/', {}, { videos: [...VIDEOS, yoga] });
    await addFilter('Instructor', 'Jenn Bruyer', 'PJ Perry');
    await addFilter('Category', 'Rope', 'Yoga');
    expect(page.querySelector('.video-library__notice')).toBeNull();
    // Only PJ teaches yoga: without him, that choice has nothing left.
    await click('Remove PJ Perry');
    expect(chips()).toEqual(['Jenn Bruyer', 'Rope']);
    expect(page.querySelector('.video-library__notice')!.textContent).toBe('Taken out, as no videos match now: Yoga.');
    expect(page.querySelector('.video-library__notice')!.getAttribute('role')).toBe('status');
    expect(address()).toBe('/?stack=instructor:3;category:1');
    await click('Clear all');
    expect(page.querySelector('.video-library__notice')).toBeNull();
  });

  it("narrows with New Videos and Haven't Watched, which make no groups", async () => {
    await start('/', { signedIn: true }, { watched: { 1: { finished: true }, 2: { position_ms: 4000 } } });
    access.videos.find((video) => video.id === 8)!.added_at = Date.now() * 1000;
    await addFilter("Haven't Watched");
    expect(titles().length).toBe(7);
    expect(titles()).not.toContain('Jenn Rope March');
    expect(page.querySelector('.video-library__groups')).toBeNull();
    // A started one still counts as not watched, and is marked.
    expect(page.querySelectorAll('.video-card__mark')[1].textContent).toBe('Started');
    await addFilter('New Videos');
    expect(titles()).toEqual(['Plain']);
    expect(page.querySelector('.video-card__mark')!.textContent).toBe('New');
    expect(address()).toBe('/?stack=unwatched;new');
  });

  it("leaves Haven't Watched out for a visitor, in the list of filters and from an address", async () => {
    await start('/?stack=unwatched;category:1');
    expect(address()).toBe('/?stack=category:1');
    await click('Add filter');
    expect(page.querySelector('.video-stack__kinds')!.textContent).not.toContain("Haven't Watched");
    expect(button('Save this view')).toBeUndefined();
  });

  describe('with Saved', () => {
    const count = () => page.querySelector('.video-library__count')!.textContent;
    const plain = () => Array.from(page.querySelectorAll('.video-stack__plain')).map((one) => one.textContent);
    const message = () => page.querySelector('.video-library__message')?.textContent!.trim();

    it('narrows to what the viewer saved, together with the other filters in any order', async () => {
      await start('/', { signedIn: true }, { saved: [1, 4, 5], watched: { 1: { finished: true } } });
      await addFilter('Saved');
      expect(titles()).toEqual(['Jenn Fabric', 'Jenn Rope March', 'PJ Rope']);
      expect(count()).toBe('3 videos');
      expect(page.querySelector('.video-library__groups')).toBeNull();
      await addFilter('Instructor', 'Jenn Bruyer', 'PJ Perry');
      expect(groups()).toEqual(['Jenn Bruyer|2 videos|false', 'PJ Perry|1 video|false']);
      expect(address()).toBe('/?stack=saved;instructor:3,4');
      await click('Move Saved right');
      expect(address()).toBe('/?stack=instructor:3,4;saved');
      expect(groups()).toEqual(['Jenn Bruyer|2 videos|false', 'PJ Perry|1 video|false']);
      await addFilter("Haven't Watched");
      expect(groups()).toEqual(['Jenn Bruyer|1 video|false', 'PJ Perry|1 video|false']);
      await toggle('Jenn Bruyer');
      expect(titles()).toEqual(['Jenn Fabric']);
    });

    it('narrows with a category, a tag and a date too', async () => {
      await start('/?stack=saved;category:1;tag:7', { signedIn: true }, { saved: [1, 3, 4] });
      expect(groups()).toEqual(['Rope|2 videos|true', 'Handstand|2 videos|true']);
      expect(options('Year')).toEqual(['Any year', '2026 (1)', '2025 (1)']);
      await pick('Year', '2025');
      expect(titles()).toEqual(['Jenn Rope Old']);
    });

    it('brings the same view from a shared address, and with Back', async () => {
      await start('/?stack=saved;instructor:3,4&open=3', { signedIn: true }, { saved: [1, 4, 5] });
      expect(plain()).toEqual(['Saved', 'Date']);
      expect(titles()).toEqual(['Jenn Fabric', 'Jenn Rope March']);
      expect(address()).toBe('/?stack=saved;instructor:3,4&open=3');
      const before = view();
      await click('Remove Saved');
      expect(address()).toBe('/?stack=instructor:3,4');
      expect(groups()).toEqual(['Jenn Bruyer|5 videos|false', 'PJ Perry|3 videos|false']);
      await back();
      expect(address()).toBe('/?stack=saved;instructor:3,4&open=3');
      expect(view()).toBe(before);
    });

    it('is left out for a visitor, in the list of filters and from an address', async () => {
      await start('/?stack=saved;category:1', {}, { viewerPersonId: null });
      expect(address()).toBe('/?stack=category:1');
      expect(plain()).toEqual(['Date']);
      expect(count()).toBe('4 videos');
      await click('Add filter');
      expect(page.querySelector('.video-stack__kinds')!.textContent).not.toContain('Saved');
    });

    it('has the list and its counts right after a video is taken out of Saved and they come back', async () => {
      await start('/?stack=saved;instructor:3', { signedIn: true }, { saved: [1, 4, 5] });
      expect(count()).toBe('2 videos');
      fixture.destroy();
      access.unsaveVideo(4).subscribe();
      await create({ signedIn: true });
      expect(address()).toBe('/?stack=saved;instructor:3');
      expect(titles()).toEqual(['Jenn Rope March']);
      expect(groups()).toEqual(['Jenn Bruyer|1 video|true']);
      expect(count()).toBe('1 video');
    });

    it('asks again when the server takes a video out only after they came back, and keeps what is open', async () => {
      await start('/?stack=saved;instructor:3,4&open=3@2026', { signedIn: true }, { saved: [1, 4, 5] });
      expect(titles().length).toBe(2);
      access.unsaveVideo(4).subscribe();
      TestBed.inject(VideoSaves).changed.next();
      await settle();
      expect(titles()).toEqual(['Jenn Rope March']);
      expect(groups()).toEqual(['Jenn Bruyer|1 video|true', 'PJ Perry|1 video|false']);
      expect(dateOf('Year', group('Jenn Bruyer'))!.value).toBe('2026');
      expect(count()).toBe('2 videos');
      expect(address()).toBe('/?stack=saved;instructor:3,4&open=3@2026');

      // An instructor with none left goes, and the page says so.
      access.unsaveVideo(5).subscribe();
      TestBed.inject(VideoSaves).changed.next();
      await settle();
      expect(address()).toBe('/?stack=saved;instructor:3&open=3@2026');
      expect(page.querySelector('.video-library__notice')!.textContent).toBe('Taken out, as no videos match now: PJ Perry.');
    });

    it('asks again for a change of the filters that the server has not answered yet, which Back still undoes', async () => {
      await start('/?stack=saved;instructor:3,4', { signedIn: true }, { saved: [1, 4, 5] });
      const letThrough = hold('listVideoLibraryGroups');
      await click('Remove PJ Perry');
      expect(access.listVideoLibraryGroups).toHaveBeenCalledTimes(1);
      access.unsaveVideo(4).subscribe();
      TestBed.inject(VideoSaves).changed.next();
      expect(access.listVideoLibraryGroups).toHaveBeenCalledTimes(2);
      await settle();
      await letThrough();
      expect(chips()).toEqual(['Jenn Bruyer']);
      expect(groups()).toEqual(['Jenn Bruyer|1 video|true']);
      expect(address()).toBe('/?stack=saved;instructor:3');
      await back();
      expect(address()).toBe('/?stack=saved;instructor:3,4');
    });

    it('asks nothing again for a change to what is saved without the filter', async () => {
      await start('/?stack=instructor:3,4', { signedIn: true });
      const asked = spyOn(access, 'listVideoLibraryGroups').and.callThrough();
      TestBed.inject(VideoSaves).changed.next();
      await settle();
      expect(asked).not.toHaveBeenCalled();
    });

    it('tells somebody who has saved nothing how to save a video', async () => {
      await start('/', { signedIn: true });
      await addFilter('Saved');
      expect(count()).toBe('0 videos');
      expect(message()).toBe('No saved videos yet. Remove the Saved filter, then open a video and choose Save.');
      // With an instructor before it, whose groups are then none.
      await router.navigateByUrl('/?stack=instructor:3;saved');
      await settle();
      expect(message()).toBe('No saved videos yet. Remove the Saved filter, then open a video and choose Save.');
    });

    /** Answers the question that only counts, whose stack is `stack`, with `answer`; the rest as the mock does. */
    function answerCount(stack: string, answer: Observable<VideoPage>): void {
      const ask = access.listVideoLibraryVideos.bind(access);
      spyOn(access, 'listVideoLibraryVideos').and.callFake((query, page, pageSize) =>
        (query.stack === stack && pageSize === 1 ? answer : ask(query, page, pageSize)));
    }

    it('waits to say why there is nothing until the server has said whether any are saved', async () => {
      await start('/', { signedIn: true });
      const answer = new Subject<VideoPage>();
      answerCount('saved', answer);
      await router.navigateByUrl('/?stack=instructor:3;saved');
      await settle();
      expect(message()).toBe('Loading videos…');
      answer.next({ items: [], total: 0 });
      await settle();
      expect(message()).toBe('No saved videos yet. Remove the Saved filter, then open a video and choose Save.');
    });

    it("doesn't say that nothing is saved when it could not find out", async () => {
      await start('/', { signedIn: true });
      answerCount('saved', throwError(() => ({ status: 500 })));
      await router.navigateByUrl('/?stack=instructor:3;saved');
      await settle();
      expect(count()).toBe('0 videos');
      expect(message()).toBe('None of your saved videos match. Remove a filter to see more.');
    });

    it('still says how to go on when the videos could not be counted', async () => {
      await start('/', { signedIn: true });
      answerCount('instructor:3;saved', throwError(() => ({ status: 500 })));
      await router.navigateByUrl('/?stack=instructor:3;saved');
      await settle();
      expect(count()).toBe('');
      expect(message()).toBe('None of your saved videos match. Remove a filter to see more.');
    });

    it('counts again with Try again, and tells somebody who has saved nothing how to save a video', async () => {
      await start('/', { signedIn: true });
      const down = () => throwError(() => ({ status: 500 }));
      const askGroups = spyOn(access, 'listVideoLibraryGroups').and.callFake(down);
      const askVideos = spyOn(access, 'listVideoLibraryVideos').and.callFake(down);
      await router.navigateByUrl('/?stack=saved');
      await settle();
      expect(page.querySelector('[role=alert]')!.textContent).toBe("The videos couldn't be loaded.");
      expect(count()).toBe('');
      askGroups.and.callThrough();
      askVideos.and.callThrough();
      await click('Try again');
      expect(page.querySelector('[role=alert]')).toBeNull();
      expect(count()).toBe('0 videos');
      expect(message()).toBe('No saved videos yet. Remove the Saved filter, then open a video and choose Save.');
    });

    it('asks again with Try again whether any are saved, when only the count had been answered', async () => {
      await start('/', { signedIn: true });
      const ask = access.listVideoLibraryVideos.bind(access);
      const askVideos = spyOn(access, 'listVideoLibraryVideos').and.callFake((query, page, pageSize) =>
        (query.stack === 'saved;unwatched' && pageSize === 1 ? ask(query, page, pageSize) : throwError(() => ({ status: 500 }))));
      await router.navigateByUrl('/?stack=saved;unwatched');
      await settle();
      expect(page.querySelector('[role=alert]')).not.toBeNull();
      expect(count()).toBe('0 videos');
      askVideos.and.callThrough();
      await click('Try again');
      expect(message()).toBe('No saved videos yet. Remove the Saved filter, then open a video and choose Save.');
    });

    it('says how to go on when none of their saved videos match', async () => {
      await start('/?stack=instructor:4;saved', { signedIn: true }, { saved: [1] });
      expect(message()).toBe('None of your saved videos match. Remove a filter to see more.');
      await click('Remove Instructor');
      expect(titles()).toEqual(['Jenn Rope March']);
      page.querySelector<HTMLInputElement>('input[type=search]')!.value = 'nothing like it';
      await click('Search');
      expect(message()).toBe('None of your saved videos match. Change the search or remove a filter to see more.');
    });
  });

  it('searches together with the stack', async () => {
    await start('/?stack=category:1,2');
    const box = page.querySelector<HTMLInputElement>('input[type=search]')!;
    box.value = ' pj ';
    await click('Search');
    expect(address()).toBe('/?stack=category:1,2&q=pj');
    expect(groups()).toEqual(['Rope|1 video|false', 'Fabric|2 videos|false']);
    await toggle('Fabric');
    expect(titles()).toEqual(['Both Fabric', 'PJ Fabric']);
    // The choices are still those the filters leave, whatever is searched for.
    expect(chips()).toEqual(['Rope', 'Fabric']);
    box.value = 'nothing like it';
    await click('Search');
    expect(page.textContent).toContain('No videos match.');
    box.value = '';
    box.form!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(address()).toBe('/?stack=category:1,2&open=2');
  });

  it('brings the same view by going Back and by opening its address', async () => {
    await start('/?stack=instructor:3,4');
    await toggle('Jenn Bruyer');
    await pick('Year', '2026', group('Jenn Bruyer'));
    await pick('Month', '3', group('Jenn Bruyer'));
    const shared = router.url;
    const before = view();
    expect(address()).toBe('/?stack=instructor:3,4&open=3@2026-3');
    expect(titles()).toEqual(['Jenn Fabric', 'Jenn Rope March']);

    // Within one stack: a month taken off, a group closed, another opened.
    await pick('Month', '', group('Jenn Bruyer'));
    await toggle('PJ Perry');
    await toggle('Jenn Bruyer');
    expect(view()).not.toBe(before);
    for (let steps = 0; steps < 3; steps++) {
      await back();
    }
    expect(router.url).toBe(shared);
    expect(view()).toBe(before);

    // Across stacks and a search.
    await click('Clear all');
    const box = page.querySelector<HTMLInputElement>('input[type=search]')!;
    box.value = 'fabric';
    await click('Search');
    expect(titles()).toEqual(['Jenn Fabric', 'Both Fabric', 'PJ Fabric']);
    await back();
    expect(titles().length).toBe(8);
    await back();
    expect(router.url).toBe(shared);
    expect(view()).toBe(before);

    // Somebody else opening the address they were sent.
    fixture.destroy();
    await create();
    expect(view()).toBe(before);
  });

  it('leaves out of an address a choice that is gone or that the visitor may not see, a date with no videos and what is no filter', async () => {
    await start('/?stack=instructor:3,99;tag:9;colour:1;category:2&open=3.2@2031-5');
    expect(page.querySelector('[role=alert]')).toBeNull();
    expect(page.querySelector('.video-library__notice')).toBeNull();
    expect(chips()).toEqual(['Jenn Bruyer', 'Fabric']);
    expect(page.textContent).not.toContain('Secret');
    // One group at each level, so both open by themselves.
    expect(groups()).toEqual(['Jenn Bruyer|2 videos|true', 'Fabric|2 videos|true']);
    expect(titles()).toEqual(['Jenn Fabric', 'Both Fabric']);
    expect(dateOf('Year')!.value).toBe('');
    expect(address()).toBe('/?stack=instructor:3;category:2');
  });

  it('never tells a visitor of a video they may not watch', async () => {
    await start('/?stack=tag');
    expect(groups().map((one) => one.split('|')[0])).toEqual(['Handstand', 'Beginner Handstand Progression']);
    expect(page.querySelector('.video-library__count')!.textContent).toBe('3 videos');
    await click('Clear all');
    expect(page.querySelector('.video-library__count')!.textContent).toBe('8 videos');
    expect(titles()).not.toContain('Secret');
  });

  it('is read out: groups are buttons that say whether they are open, and a new count is announced once', async () => {
    await start('/?stack=instructor:3,4');
    const count = page.querySelector('.video-library__count')!;
    expect(count.getAttribute('aria-live')).toBe('polite');
    expect(page.querySelectorAll('[aria-live=polite].video-library__count').length).toBe(1);
    expect(count.textContent).toBe('7 videos');
    const jenn = group('Jenn Bruyer').querySelector('button')!;
    expect(jenn.getAttribute('aria-expanded')).toBe('false');
    // Opening a group or picking a date doesn't say the count again.
    const asked = spyOn(access, 'listVideoLibraryVideos').and.callThrough();
    const counted = () => asked.calls.allArgs().filter(([, , pageSize]) => pageSize === 1).length;
    await toggle('Jenn Bruyer');
    expect(jenn.getAttribute('aria-expanded')).toBe('true');
    expect(group('Jenn Bruyer').querySelector('[role=group]')!.getAttribute('aria-label')).toBe('Date added, Jenn Bruyer');
    await pick('Year', '2026', group('Jenn Bruyer'));
    expect(counted()).toBe(0);
    expect(count.getAttribute('aria-atomic')).toBe('true');
    expect(page.querySelector('ul[aria-label=Filters]')).not.toBeNull();
    await click('Remove PJ Perry');
    expect(count.textContent).toBe('5 videos');
    expect(counted()).toBe(1);
  });

  it('works by keyboard alone: every control is a button, a checkbox, a text box or a list to pick from', async () => {
    await start('/?stack=instructor:3,4;unwatched', { signedIn: true });
    await toggle('Jenn Bruyer');
    await click('Add filter');
    // Nothing is made to act like a control that the browser doesn't already give the keyboard.
    expect(page.querySelectorAll('.video-library [tabindex], .video-library [role=button], .video-library [role=checkbox]').length).toBe(0);
    const controls = Array.from(page.querySelectorAll<HTMLButtonElement>('.video-library button, .video-library input, .video-library select'));
    expect(controls.length).toBeGreaterThan(10);
    for (const control of controls) {
      // Even one that can do nothing now keeps its place in the Tab order.
      expect(control.disabled).withContext(control.outerHTML.slice(0, 80)).toBeFalse();
    }
    for (const name of ['Move Instructor right', 'Remove Instructor', 'Remove Jenn Bruyer', 'Clear all', 'Add filter', 'Search']) {
      expect(button(name).tagName).withContext(name).toBe('BUTTON');
    }
    expect(group('PJ Perry').querySelector(':scope > button')!.getAttribute('type')).toBe('button');
    // The focus goes with a filter that is moved, so it can be moved again.
    document.body.appendChild(page);
    button('Move Instructor right').focus();
    await click('Move Instructor right');
    await new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));
    expect(address()).toBe('/?stack=unwatched;instructor:3,4');
    expect(document.activeElement).toBe(button('Move Instructor right'));
    page.remove();
  });

  it('never lets a slow answer to an older question replace a newer one', async () => {
    await start('/?stack=instructor:3,4');
    await toggle('Jenn Bruyer');
    const answers: Subject<VideoPage>[] = [];
    spyOn(access, 'listVideoLibraryVideos').and.callFake(() => {
      answers.push(new Subject());
      return answers[answers.length - 1];
    });
    await pick('Year', '2026', group('Jenn Bruyer'));
    await pick('Year', '2025', group('Jenn Bruyer'));
    expect(answers.length).toBe(2);
    expect(answers[0].observed).toBeFalse();
    const video = (id: number, title: string) => ({ id, title, description: '', duration_ms: null, poster_photo_id: null, visibility: 'public' as const });
    answers[1].next({ items: [video(7, 'Newer answer')], total: 1 });
    answers[0].next({ items: [video(1, 'Older answer')], total: 1 });
    await settle();
    expect(titles()).toEqual(['Newer answer']);

    // And a whole stack that was replaced is no longer listened to.
    await click('Clear all');
    expect(answers[answers.length - 2].observed || answers[answers.length - 1].observed).toBeTrue();
    const stale = answers[answers.length - 1];
    await addFilter('Category');
    expect(stale.observed).toBeFalse();
    fixture.destroy();
    expect(answers.some((answer) => answer.observed)).toBeFalse();
  });

  it('pages each group by itself, and goes to the last page there is when one has emptied', async () => {
    await start('/?stack=category:1,2', { pageSize: 2 });
    await toggle('Rope');
    await toggle('Fabric');
    await click('Next', group('Rope'));
    expect(titles(group('Rope'))).toEqual(['PJ Rope', 'Jenn Rope Old']);
    expect(group('Rope').textContent).toContain('Page 2 of 2');
    expect(titles(group('Fabric'))).toEqual(['Jenn Fabric', 'Both Fabric']);
    expect(group('Fabric').querySelector('nav')!.getAttribute('aria-label')).toBe('Pages of Fabric');
    await click('Previous', group('Rope'));
    access.videos = access.videos.filter((video) => ![5, 3].includes(video.id));
    await click('Next', group('Rope'));
    expect(titles(group('Rope'))).toEqual(['Jenn Rope May', 'Jenn Rope March']);
    expect(group('Rope').querySelector('nav')).toBeNull();
  });

  it('saves the view under a name, for someone signed in', async () => {
    await start('/?stack=category:1&q=jenn', { signedIn: true });
    const saved: number[] = [];
    fixture.componentInstance.viewSaved.subscribe((id) => saved.push(id));
    await click('Save this view');
    await click('Save');
    expect(page.querySelector('[role=alert]')!.textContent).toBe('Give the view a name.');
    page.querySelector<HTMLInputElement>('input[aria-label="Name for this view"]')!.value = ' Jenn on rope ';
    await click('Save');
    expect(access.views).toEqual([{ id: saved[0], name: 'Jenn on rope', stack: 'category:1', search: 'jenn' }]);
    expect(page.querySelector('.video-library__status')!.textContent).toBe('Saved as Jenn on rope.');
    await click('Save this view');
    page.querySelector<HTMLInputElement>('input[aria-label="Name for this view"]')!.value = 'jenn on rope';
    await click('Save');
    expect(page.querySelector('[role=alert]')!.textContent).toBe('You already have a view with that name.');
    await click('Cancel');
    expect(button('Save this view')).toBeDefined();
  });

  it('says when the videos or a group could not be loaded, and tries again', async () => {
    await start('/?stack=category:1,2');
    access.failNextWith = { status: 500 };
    await toggle('Rope');
    expect(group('Rope').querySelector('[role=alert]')!.textContent).toBe("Rope couldn't be loaded.");
    await click('Try again', group('Rope'));
    expect(titles(group('Rope')).length).toBe(4);

    fixture.destroy();
    access.failNextWith = { status: 500 };
    await create();
    expect(page.querySelector('[role=alert]')!.textContent).toBe("The videos couldn't be loaded.");
    await click('Try again');
    expect(groups().length).toBe(2);
  });

  it('shows the videos of a group again when Back undoes the date that could not be loaded', async () => {
    await start('/?stack=category:1,2');
    await toggle('Rope');
    access.failNextWith = { status: 500 };
    await pick('Year', '2026', group('Rope'));
    expect(group('Rope').querySelector('[role=alert]')!.textContent).toBe("Rope couldn't be loaded.");
    await back();
    expect(address()).toBe('/?stack=category:1,2&open=1');
    expect(group('Rope').querySelector('[role=alert]')).toBeNull();
    expect(dateOf('Year', group('Rope'))!.value).toBe('');
    expect(titles(group('Rope')).length).toBe(4);
  });

  it('says so when there are no videos at all', async () => {
    await start('/', {}, { videos: [] });
    expect(page.textContent).toContain('No videos yet.');
    await click('Add filter');
    expect(page.querySelector('.video-stack__kinds')!.textContent!.trim()).toBe('New Videos');
  });

  /** Makes the server's answers wait. What it returns lets them through, and those that are then asked for. */
  function hold(...methods: ('listVideoLibraryGroups' | 'listVideoLibrarySuggestions')[]): () => Promise<void> {
    const waiting: Subject<void>[] = [];
    for (const method of methods) {
      const ask = access[method].bind(access) as (...args: unknown[]) => Observable<unknown>;
      (spyOn(access, method) as jasmine.Spy).and.callFake((...args: unknown[]) => {
        const gate = new Subject<void>();
        waiting.push(gate);
        return gate.pipe(take(1), switchMap(() => ask(...args)));
      });
    }
    return async () => {
      while (waiting.length > 0) {
        waiting.splice(0).forEach((gate) => gate.next());
        await settle();
      }
    };
  }

  it('stays on the view somebody went Forward to before the one they went Back to had answered', async () => {
    await start('/?stack=instructor:3,4');
    await router.navigateByUrl('/?stack=category:1,2');
    await settle();
    const before = view();
    const letThrough = hold('listVideoLibraryGroups');
    await back();
    expect(address()).toBe('/?stack=instructor:3,4');
    TestBed.inject(Location).forward();
    await new Promise<void>((done) => setTimeout(done));
    await settle();
    await letThrough();
    expect(address()).toBe('/?stack=category:1,2');
    expect(view()).toBe(before);
  });

  it('keeps a change of the filters when a group is opened before the server has answered it', async () => {
    await start('/?stack=instructor:3,4');
    const letThrough = hold('listVideoLibraryGroups');
    await click('Remove PJ Perry');
    await toggle('Jenn Bruyer');
    await letThrough();
    expect(chips()).toEqual(['Jenn Bruyer']);
    expect(address()).toBe('/?stack=instructor:3');
  });

  it('keeps the groups the address had open, with their dates, when Try again loads it', async () => {
    await start('/?stack=instructor:3,4&open=3@2026');
    const before = view();
    expect(titles().length).toBe(3);
    fixture.destroy();
    access.failNextWith = { status: 500 };
    await create();
    expect(page.querySelector('[role=alert]')).not.toBeNull();
    await click('Try again');
    expect(view()).toBe(before);
    expect(address()).toBe('/?stack=instructor:3,4&open=3@2026');
  });

  it('makes a change of the filters that failed as it would have been when it is tried again: groups closed, and Back undoes it', async () => {
    await start('/?stack=category:1,2;instructor:3,4&open=1');
    const before = view();
    access.failNextWith = { status: 500 };
    await click('Remove PJ Perry');
    expect(page.querySelector('[role=alert]')).not.toBeNull();
    await click('Try again');
    expect(address()).toBe('/?stack=category:1,2;instructor:3');
    expect(groups()).toEqual(['Rope|3 videos|false', 'Fabric|2 videos|false']);
    await back();
    expect(address()).toBe('/?stack=category:1,2;instructor:3,4&open=1');
    expect(view()).toBe(before);
  });

  it('has a group that was closed and opened again in the address as it shows, with its date', async () => {
    await start('/?stack=instructor:3,4');
    await toggle('Jenn Bruyer');
    await pick('Year', '2026', group('Jenn Bruyer'));
    await toggle('Jenn Bruyer');
    expect(address()).toBe('/?stack=instructor:3,4');
    await toggle('Jenn Bruyer');
    expect(dateOf('Year', group('Jenn Bruyer'))!.value).toBe('2026');
    expect(address()).toBe('/?stack=instructor:3,4&open=3@2026');
    const before = view();
    fixture.destroy();
    await create();
    expect(view()).toBe(before);
  });

  it('has the groups that are open under one closed and opened again in the address too', async () => {
    await start('/?stack=instructor:3,4;category:1,2');
    await toggle('Jenn Bruyer');
    await toggle('Jenn Bruyer', 'Rope');
    await pick('Year', '2025', group('Jenn Bruyer', 'Rope'));
    await toggle('Jenn Bruyer');
    await toggle('Jenn Bruyer');
    expect(titles()).toEqual(['Jenn Rope Old']);
    expect(address()).toBe('/?stack=instructor:3,4;category:1,2&open=3_3.1@2025');
    const before = view();
    fixture.destroy();
    await create();
    expect(view()).toBe(before);
  });

  it('asks again for the choices of a filter that is open once an earlier one has changed', async () => {
    const yoga = { id: 10, title: 'PJ Yoga', instructors: [PJ], category: { id: 3, name: 'Yoga' }, added_at: on(2026, 1, 1) };
    await start('/', {}, { videos: [...VIDEOS, yoga] });
    await addFilter('Instructor');
    await addFilter('Category');
    const offered = () => Array.from(page.querySelectorAll('[data-filter="category-1"] .video-filter__choices label'))
      .map((label) => `${label.querySelector('.video-filter__name')!.textContent} ${label.querySelector('.video-filter__count')!.textContent}`);
    expect(offered()).toEqual(['Rope 4 videos', 'Fabric 3 videos', 'Yoga 1 video']);
    const letThrough = hold('listVideoLibraryGroups', 'listVideoLibrarySuggestions');
    page.querySelector<HTMLInputElement>('[data-filter="instructor-1"] input[type=checkbox]')!.click();
    await settle();
    await letThrough();
    expect(chips()).toEqual(['Jenn Bruyer']);
    expect(offered()).toEqual(['Rope 3 videos', 'Fabric 2 videos']);
  });

  it('still offers filters to add when the videos could not be loaded', async () => {
    await start('/?stack=instructor:3,4;category');
    access.failNextWith = { status: 500 };
    await click('Remove PJ Perry');
    expect(page.querySelector('[role=alert]')).not.toBeNull();
    await click('Add filter');
    expect(page.querySelector('.video-stack__kinds')!.textContent).toContain('Tag');
  });

  it('says when a filter with nothing picked has more choices than it can group by', async () => {
    const tagged = (count: number) => Array.from({ length: count }, (_, index) => ({
      id: index + 1, title: `Video ${index + 1}`, tags: [{ id: index + 1, name: `Tag ${index + 1}` }],
    }));
    await start('/?stack=tag', {}, { videos: tagged(25) });
    const limited = () => page.querySelector('.video-library__limited');
    expect(groups().length).toBe(20);
    expect(limited()!.getAttribute('role')).toBe('status');
    expect(limited()!.textContent).toBe(
      'Tag has 25 choices. Only videos with one of its 20 most used are shown and counted. Pick choices in the filter to see the others.');
    // One that was missing, once it's picked.
    await router.navigateByUrl('/?stack=tag:25');
    await settle();
    expect(titles()).toEqual(['Video 25']);
    expect(limited()).toBeNull();
    // With twenty, every one is a group.
    access.videos = access.videos.filter(({ id }) => id <= 20);
    await router.navigateByUrl('/?stack=tag');
    await settle();
    expect(groups().length).toBe(20);
    expect(limited()).toBeNull();
  });

  it('brings the same view back for two Tag filters that share a choice', async () => {
    const shared = [
      { id: 1, title: 'Rope and Beginner', tags: [ROPE, BEGINNER], added_at: on(2026, 3, 1) },
      { id: 2, title: 'Beginner Only', tags: [BEGINNER], added_at: on(2026, 2, 1) },
      { id: 3, title: 'Rope and Handstand', tags: [ROPE, HANDSTAND], added_at: on(2026, 1, 1) },
    ];
    await start('/', {}, { videos: shared });
    await addFilter('Tag', 'Rope');
    await addFilter('Tag', BEGINNER.name);
    // Beginner in the first one too, which the second already has.
    const first = page.querySelector('[data-filter="tag-1"]')!;
    if (!first.querySelector('label')) {
      first.querySelector<HTMLButtonElement>('.video-filter__toggle')!.click();
      await settle();
    }
    Array.from(first.querySelectorAll('label'))
      .find((label) => label.querySelector('.video-filter__name')!.textContent === BEGINNER.name)!.querySelector('input')!.click();
    await settle();
    expect(chips()).toEqual(['Rope', BEGINNER.name, BEGINNER.name]);
    expect(address()).toBe('/?stack=tag:1,8;tag:8');
    const before = view();
    fixture.destroy();
    await create();
    expect(address()).toBe('/?stack=tag:1,8;tag:8');
    expect(page.querySelector('.video-library__notice')).toBeNull();
    expect(chips()).toEqual(['Rope', BEGINNER.name, BEGINNER.name]);
    expect(groups()).toEqual(JSON.parse(before).groups);
  });

  it('takes the count off the page when a change of the filters fails, and a search from there tries again', async () => {
    await start('/?stack=category:1,2');
    const count = () => page.querySelector('.video-library__count')!.textContent;
    const search = async (text: string) => {
      page.querySelector<HTMLInputElement>('input[type=search]')!.value = text;
      page.querySelector('form[role=search]')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await settle();
    };
    expect(count()).toBe('7 videos');
    access.failNextWith = { status: 500 };
    await click('Remove Fabric');
    expect(page.querySelector('[role=alert]')!.textContent).toBe("The videos couldn't be loaded.");
    expect(count()).toBe('');

    // Still failing: no count of the stack before with the new search.
    access.failNextWith = { status: 500 };
    await search('march');
    expect(page.querySelector('[role=alert]')).not.toBeNull();
    expect(count()).toBe('');

    await search('may');
    expect(page.querySelector('[role=alert]')).toBeNull();
    expect(count()).toBe('1 video');
    expect(address()).toBe('/?stack=category:1&q=may');
  });

  it('keeps more than sixty groups open, and brings them all back from the address', async () => {
    const teachers = Array.from({ length: 20 }, (_, index) => ({ person_id: index + 1, name: `Teacher ${index + 1}` }));
    const kinds = [ROPE, FABRIC, { id: 3, name: 'Yoga' }];
    const videos = teachers.flatMap((teacher) => kinds.map((category) => (
      { title: `${teacher.name} ${category.name}`, instructors: [teacher], category, added_at: on(2026, 3, 1) })));
    const ids = teachers.map(({ person_id }) => person_id);
    const open = [...ids.map(String), ...ids.flatMap((id) => kinds.map((kind) => `${id}.${kind.id}`))].sort();
    // All but one open, then the last by hand.
    const last = open.pop()!;
    await start(`/?stack=instructor:${ids.join(',')};category:1,2,3&open=${open.join('_')}`, {}, { videos });
    const opened = () => page.querySelectorAll('.video-library__group[aria-expanded=true]').length;
    expect(opened()).toBe(79);
    const [teacher, kind] = last.split('.').map(Number);
    await toggle(`Teacher ${teacher}`, kinds[kind - 1].name);
    expect(opened()).toBe(80);
    fixture.destroy();
    await create();
    expect(opened()).toBe(80);
  });

  it("gives a video's card the day its Date has it under, which is the studio's", async () => {
    // Feb 28 in New York, March 1 in UTC. The server here counts in UTC.
    const edge = [{ title: 'Late Class', added_at: Date.UTC(2026, 2, 1, 2) * 1000 }];
    await start('/', {}, { videos: edge });
    expect(options('Year')).toEqual(['Any year', '2026 (1)']);
    await pick('Year', '2026');
    expect(options('Month')).toEqual(['Any month', 'March (1)']);
    const added = () => page.querySelector('.video-card__added')!.textContent!;
    const day = (date: number) => new Date(Date.UTC(2026, date === 1 ? 2 : 1, date))
      .toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
    expect(added()).toContain(day(1));
    fixture.componentRef.setInput('timeZone', 'America/New_York');
    await settle();
    expect(added()).toContain(day(28));
  });

  it('lists where the search is said above the videos, on a site that asks for it', async () => {
    const transcripts = { 1: [{ start_ms: 65_000, text: 'Point your toes.' }] };
    await start('/?q=toes', { searchTranscripts: true, watchPage: '/watch' }, { transcripts });
    const spoken = page.querySelector('hw-video-transcript-search')!;
    expect(spoken.querySelector('a')!.getAttribute('href')).toBe('/watch/1?t=65');
    expect(spoken.compareDocumentPosition(page.querySelector('.video-library__count')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(spoken.textContent).not.toContain('filters');
    await addFilter('Instructor', 'Jenn Bruyer');
    expect(page.querySelector('hw-video-transcript-search')!.textContent).toContain("The filters don't narrow these.");
    await router.navigateByUrl('/');
    await settle();
    expect(page.querySelector('hw-video-transcript-search')).toBeNull();
  });

  it('asks nothing of what is said without being told to', async () => {
    await start('/?q=toes');
    expect(page.querySelector('hw-video-transcript-search')).toBeNull();
  });

  for (const width of [320, 768, 2560]) {
    it(`fits a ${width} px page with nothing scrolling sideways, groups open and filters wrapped`, async () => {
      await start('/?stack=instructor:3,4;category:1,2;tag&open=3_3.1_4', { signedIn: true });
      document.body.appendChild(page);
      page.style.width = `${width}px`;
      await click('Add filter');
      await settle();
      expect(page.scrollWidth).toBeLessThanOrEqual(width);
      if (width === 320) {
        // Three levels deep, a card is still most of the page wide.
        const under = page.querySelector<HTMLElement>('.video-library__under .video-library__under')!;
        expect(under.getBoundingClientRect().left - page.getBoundingClientRect().left).toBeLessThanOrEqual(40);
      }
      page.remove();
    });
  }
});
