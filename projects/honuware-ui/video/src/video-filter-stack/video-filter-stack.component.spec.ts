import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VideoSummary } from '@honuware/ui/access';
import { NEVER, of, throwError } from 'rxjs';

import { VideoStackLevel, filterVideosByStack, suggestFromVideos } from '../video-stack';
import { HwVideoFilterStackComponent, VideoStackFilter, VideoStackSuggest } from './video-filter-stack.component';

const JENN = { person_id: 3, name: 'Jenn Bruyer' };
const ROPE = { id: 1, name: 'Rope' };
const HANDSTAND = { id: 7, name: 'Handstand' };
const BEGINNER = { id: 8, name: 'Beginner Handstand Progression' };

function video(id: number, filed: Partial<VideoSummary>): VideoSummary {
  return {
    id, title: `Video ${id}`, description: '', duration_ms: null, poster_photo_id: null, visibility: 'public',
    added_at: Date.now() * 1000, ...filed,
  };
}

const VIDEOS = [
  video(1, { instructors: [JENN], category: ROPE, tags: [HANDSTAND, BEGINNER], saved: true }),
  video(2, { instructors: [JENN], tags: [HANDSTAND] }),
];

function suggestFrom(videos: VideoSummary[]): VideoStackSuggest {
  return (left, kind, text, limit) => of(suggestFromVideos(filterVideosByStack(videos, left), left, kind, text, limit));
}

describe('HwVideoFilterStackComponent', () => {
  let fixture: ComponentFixture<HwVideoFilterStackComponent>;
  let page: HTMLElement;
  let changes: VideoStackFilter[][];

  function show(filters: VideoStackFilter[], inputs: Record<string, unknown> = {}, suggest = suggestFrom(VIDEOS)): void {
    TestBed.configureTestingModule({ imports: [HwVideoFilterStackComponent] });
    fixture = TestBed.createComponent(HwVideoFilterStackComponent);
    fixture.componentRef.setInput('filters', filters);
    fixture.componentRef.setInput('suggest', suggest);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    changes = [];
    // As whoever holds the stack does: what it says is what it's given back.
    fixture.componentInstance.filtersChange.subscribe((changed) => {
      changes.push(changed);
      fixture.componentRef.setInput('filters', changed);
    });
    fixture.detectChanges();
    page = fixture.nativeElement;
  }
  const button = (name: string) => Array.from(page.querySelectorAll('button'))
    .find((candidate) => candidate.textContent!.trim() === name || candidate.getAttribute('aria-label') === name)!;
  const click = (name: string) => {
    button(name).click();
    fixture.detectChanges();
  };
  const addKind = (name: string) => {
    Array.from(page.querySelectorAll<HTMLButtonElement>('.video-stack__kinds button')).find((kind) => kind.textContent === name)!.click();
    fixture.detectChanges();
  };
  const kinds = () => changes[changes.length - 1].map((filter) => filter.kind);
  const offered = () => Array.from(page.querySelectorAll('.video-stack__kinds button')).map((kind) => kind.textContent);
  const drawn = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));

  it('is a labelled list with Date always last, and offers the kinds that have something to choose', () => {
    show([]);
    const list = page.querySelector('ul.video-stack__filters')!;
    expect(list.getAttribute('aria-label')).toBe('Filters');
    expect(Array.from(list.children).map((item) => item.querySelector('.video-stack__plain')?.textContent)).toEqual(['Date']);
    expect(button('Clear all')).toBeUndefined();
    expect(button('Add filter').getAttribute('aria-expanded')).toBe('false');
    click('Add filter');
    expect(button('Add filter').getAttribute('aria-expanded')).toBe('true');
    expect(offered()).toEqual(['Instructor', 'Category', 'Tag', 'New Videos']);
  });

  it("offers Haven't Watched and Saved only to someone signed in, and no kind with nothing to choose", () => {
    show([], { signedIn: true }, suggestFrom([video(1, { tags: [HANDSTAND] })]));
    click('Add filter');
    expect(offered()).toEqual(['Tag', 'New Videos', "Haven't Watched", 'Saved']);
  });

  it('offers Saved once, and takes no choices for it', () => {
    show([], { signedIn: true });
    click('Add filter');
    addKind('Saved');
    expect(changes).toEqual([[{ kind: 'saved', picked: [] }]]);
    expect(page.querySelector('[data-filter="saved-1"] .video-stack__plain')!.textContent).toBe('Saved');
    expect(page.querySelector('[data-filter="saved-1"] hw-video-filter')).toBeNull();
    click('Add filter');
    expect(offered()).toEqual(['Instructor', 'Category', 'Tag', 'New Videos', "Haven't Watched"]);
  });

  it("leaves Saved out for a list whose videos don't say whether they're saved", () => {
    show([], { signedIn: true, offerSaved: false });
    click('Add filter');
    expect(offered()).toEqual(['Instructor', 'Category', 'Tag', 'New Videos', "Haven't Watched"]);
  });

  it('leaves out a kind whose choices could not be asked for', () => {
    show([], {}, (left, kind, text, limit) =>
      (kind === 'tag' ? throwError(() => ({ status: 500 })) : suggestFrom(VIDEOS)(left, kind, text, limit)));
    click('Add filter');
    expect(offered()).toEqual(['Instructor', 'Category', 'New Videos']);
  });

  it('adds a filter with its choices open, and only Tag a second time', () => {
    show([]);
    click('Add filter');
    addKind('Tag');
    expect(changes).toEqual([[{ kind: 'tag', picked: [] }]]);
    fixture.detectChanges();
    expect(page.querySelector('.video-stack__kinds')).toBeNull();
    expect(Array.from(page.querySelectorAll('.video-filter__name')).map((name) => name.textContent))
      .toEqual(['Handstand', 'Beginner Handstand Progression']);

    page.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    fixture.detectChanges();
    expect(changes.pop()).toEqual([{ kind: 'tag', picked: [HANDSTAND] }]);
    click('Add filter');
    addKind('New Videos');
    click('Add filter');
    // After Handstand, a second Tag is offered for what it leaves; New Videos isn't offered twice.
    expect(offered()).toEqual(['Instructor', 'Category', 'Tag']);
    addKind('Tag');
    fixture.detectChanges();
    expect(kinds()).toEqual(['tag', 'new', 'tag']);
    expect(page.querySelector('[data-filter="tag-2"] .video-filter__label')!.textContent).toBe('Tag 2');
    expect(Array.from(page.querySelectorAll('[data-filter="tag-2"] .video-filter__name')).map((name) => name.textContent))
      .toEqual(['Beginner Handstand Progression']);
  });

  it('gives each filter the choices the filters to its left leave', () => {
    const asked: [VideoStackLevel[], string][] = [];
    show([{ kind: 'instructor', picked: [{ id: 3, name: 'Jenn Bruyer' }] }, { kind: 'new', picked: [] }, { kind: 'category', picked: [] }],
      {}, (left, kind, text, limit) => {
        asked.push([left, kind]);
        return suggestFrom(VIDEOS)(left, kind, text, limit);
      });
    page.querySelector<HTMLButtonElement>('[data-filter="category-1"] .video-filter__toggle')!.click();
    fixture.detectChanges();
    expect(asked).toEqual([[[{ kind: 'instructor', ids: [3] }, { kind: 'new', ids: [] }], 'category']]);
  });

  it('moves a filter left and right and removes it, by buttons that keep the focus', async () => {
    show([{ kind: 'instructor', picked: [] }, { kind: 'category', picked: [] }, { kind: 'new', picked: [] }]);
    document.body.appendChild(page);
    expect(button('Move Instructor left').getAttribute('aria-disabled')).toBe('true');
    expect(button('Move New Videos right').getAttribute('aria-disabled')).toBe('true');
    click('Move Instructor left');
    expect(changes).toEqual([]);

    button('Move New Videos left').focus();
    click('Move New Videos left');
    expect(kinds()).toEqual(['instructor', 'new', 'category']);
    await drawn();
    expect(document.activeElement).toBe(button('Move New Videos left'));
    click('Move New Videos left');
    expect(kinds()).toEqual(['new', 'instructor', 'category']);
    await drawn();
    // At the end it stays a button that can hold the focus.
    expect(document.activeElement).toBe(button('Move New Videos left'));
    expect(button('Move New Videos left').getAttribute('aria-disabled')).toBe('true');
    click('Move Instructor right');
    expect(kinds()).toEqual(['new', 'category', 'instructor']);

    click('Remove Category');
    expect(kinds()).toEqual(['new', 'instructor']);
    await drawn();
    expect(document.activeElement).toBe(button('Add filter'));
    click('Clear all');
    expect(changes.pop()).toEqual([]);
    page.remove();
  });

  it('takes six filters at most', () => {
    show(Array.from({ length: 6 }, () => ({ kind: 'tag' as const, picked: [] })));
    expect(button('Add filter').getAttribute('aria-disabled')).toBe('true');
    expect(page.textContent).toContain('A stack takes 6 filters at most.');
    click('Add filter');
    expect(page.querySelector('.video-stack__kinds')).toBeNull();
  });

  it('closes the kinds on Escape, and does without Date when asked', () => {
    show([], { showDate: false });
    expect(page.querySelector('.video-stack__filter--date')).toBeNull();
    click('Add filter');
    button('Tag').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(page.querySelector('.video-stack__kinds')).toBeNull();
  });

  it('closes the list of filters to add when the filters change, as it was for those before', () => {
    show([{ kind: 'instructor', picked: [] }], {}, suggestFrom([
      ...VIDEOS, video(3, { instructors: [{ person_id: 4, name: 'PJ Perry' }] }),
    ]));
    document.body.appendChild(page);
    page.querySelector<HTMLButtonElement>('.video-filter__toggle')!.click();
    fixture.detectChanges();
    click('Add filter');
    expect(offered()).toContain('Category');
    // PJ, who has no video in a category.
    page.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[1].click();
    fixture.detectChanges();
    expect(page.querySelector('.video-stack__kinds')).toBeNull();
    click('Add filter');
    expect(offered()).toEqual(['New Videos']);

    // Back brings the instructor's filter back while the list offers one.
    click('Remove Instructor');
    click('Add filter');
    expect(offered()).toContain('Instructor');
    page.querySelector<HTMLButtonElement>('.video-stack__kinds button')!.focus();
    fixture.componentRef.setInput('filters', [{ kind: 'instructor', picked: [] }]);
    fixture.detectChanges();
    expect(page.querySelector('.video-stack__kinds')).toBeNull();
    expect(document.activeElement).toBe(button('Add filter'));
    click('Add filter');
    expect(offered()).not.toContain('Instructor');
    page.remove();
  });

  it('asks again what to offer when the filters change before the list has opened', () => {
    let slow = true;
    show([], {}, (left, kind, text, limit) => (slow ? NEVER : suggestFrom(VIDEOS)(left, kind, text, limit)));
    click('Add filter');
    expect(page.querySelector('.video-stack__kinds')).toBeNull();
    slow = false;
    fixture.componentRef.setInput('filters', [{ kind: 'instructor', picked: [] }]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(offered()).toEqual(['Category', 'Tag', 'New Videos']);
  });

  it('wraps on a 320 px page with nothing scrolling sideways', () => {
    show([
      { kind: 'instructor', picked: [{ id: 3, name: 'Jenn Bruyer' }, { id: 4, name: 'x'.repeat(80) }] },
      { kind: 'category', picked: [ROPE] }, { kind: 'tag', picked: [BEGINNER] }, { kind: 'new', picked: [] },
    ]);
    page.style.width = '320px';
    click('Add filter');
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });
});
