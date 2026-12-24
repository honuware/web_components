import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VideoLibrarySuggestions, VideoNamedId } from '@honuware/ui/access';
import { Observable, Subject, of, throwError } from 'rxjs';

import { suggestFromVideos } from '../video-stack';
import { HwVideoFilterComponent, VideoFilterSuggest } from './video-filter.component';

/** Tags named Tag 1 to Tag `count`, each used once more than the one before it. */
function tagsSuggest(count: number): VideoFilterSuggest {
  const videos = Array.from({ length: count }, (_, index) => index + 1).flatMap((tag) =>
    Array.from({ length: tag }, () => ({
      id: 1, title: '', description: '', duration_ms: null, poster_photo_id: null, visibility: 'public' as const,
      tags: [{ id: tag, name: `Tag ${tag}` }],
    })));
  return (text, limit) => of(suggestFromVideos(videos, [], 'tag', text, limit));
}

describe('HwVideoFilterComponent', () => {
  let fixture: ComponentFixture<HwVideoFilterComponent>;
  let page: HTMLElement;
  let picked: VideoNamedId[][];

  function show(suggest: VideoFilterSuggest, chosen: VideoNamedId[] = [], inputs: Record<string, unknown> = {}): void {
    TestBed.configureTestingModule({ imports: [HwVideoFilterComponent] });
    fixture = TestBed.createComponent(HwVideoFilterComponent);
    fixture.componentRef.setInput('label', 'Tag');
    fixture.componentRef.setInput('suggest', suggest);
    fixture.componentRef.setInput('picked', chosen);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    picked = [];
    fixture.componentInstance.pickedChange.subscribe((choices) => picked.push(choices));
    fixture.detectChanges();
    page = fixture.nativeElement;
  }
  const toggle = () => page.querySelector<HTMLButtonElement>('.video-filter__toggle')!;
  const open = () => {
    toggle().click();
    fixture.detectChanges();
  };
  const names = () => Array.from(page.querySelectorAll('.video-filter__name')).map((name) => name.textContent);
  const boxes = () => Array.from(page.querySelectorAll<HTMLInputElement>('input[type=checkbox]'));
  const finder = () => page.querySelector<HTMLInputElement>('input[type=search]');
  function type(text: string): void {
    finder()!.value = text;
    finder()!.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('shows all nine choices as soon as it opens, with their counts and nothing to type in', () => {
    show(tagsSuggest(9));
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(page.querySelector('.video-filter__panel')).toBeNull();
    open();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(toggle().getAttribute('aria-controls')).toBe(page.querySelector('.video-filter__panel')!.id);
    expect(names()).toEqual(['Tag 9', 'Tag 8', 'Tag 7', 'Tag 6', 'Tag 5', 'Tag 4', 'Tag 3', 'Tag 2', 'Tag 1']);
    expect(page.querySelector('.video-filter__count')!.textContent).toBe('9 videos');
    expect(finder()).toBeNull();
    expect(page.textContent).not.toContain('most used');
  });

  it('shows the ten most used of ten or more, says how many there are, and narrows them as somebody types', () => {
    show(tagsSuggest(10));
    open();
    expect(names().length).toBe(10);
    expect(names()[0]).toBe('Tag 10');
    expect(finder()).not.toBeNull();
    expect(page.textContent).toContain('The 10 most used of 10. Type to find the others.');

    fixture.componentRef.setInput('suggest', tagsSuggest(37));
    fixture.detectChanges();
    expect(names()).toEqual(['Tag 37', 'Tag 36', 'Tag 35', 'Tag 34', 'Tag 33', 'Tag 32', 'Tag 31', 'Tag 30', 'Tag 29', 'Tag 28']);
    expect(page.textContent).toContain('The 10 most used of 37.');
    type('tag 1');
    expect(names()).toEqual(['Tag 19', 'Tag 18', 'Tag 17', 'Tag 16', 'Tag 15', 'Tag 14', 'Tag 13', 'Tag 12', 'Tag 11', 'Tag 10']);
    type('Tag 12');
    expect(names()).toEqual(['Tag 12']);
    expect(page.textContent).toContain('1 of 37 match.');
    // The box stays while nothing matches, to type something else.
    type('zebra');
    expect(names()).toEqual([]);
    expect(page.textContent).toContain('Nothing matches.');
    expect(finder()).not.toBeNull();
  });

  it('says how many choices match what is typed when more do than are shown', () => {
    show(tagsSuggest(37));
    open();
    type('tag');
    expect(names().length).toBe(10);
    expect(page.textContent).toContain('Showing 10 of the 37 that match.');
    type('tag 1');
    expect(names().length).toBe(10);
    expect(page.textContent).toContain('Showing 10 of the 11 that match.');
    // The server gives 50 at most, so past that it isn't known.
    fixture.componentRef.setInput('suggest', tagsSuggest(60));
    type('tag');
    expect(page.textContent).toContain('Showing 10 of the 50 or more that match.');
  });

  it('shows every choice, whatever was typed, once so few are left that there is no text box', () => {
    show(tagsSuggest(12));
    open();
    type('tag 12');
    expect(names()).toEqual(['Tag 12']);
    fixture.componentRef.setInput('suggest', tagsSuggest(5));
    fixture.detectChanges();
    expect(finder()).toBeNull();
    expect(names()).toEqual(['Tag 5', 'Tag 4', 'Tag 3', 'Tag 2', 'Tag 1']);
    // With more again, the box comes back empty.
    fixture.componentRef.setInput('suggest', tagsSuggest(12));
    fixture.detectChanges();
    expect(finder()!.value).toBe('');
    expect(names().length).toBe(10);
  });

  it('picks and unpicks with checkboxes, and shows what is picked as chips that can be removed', () => {
    show(tagsSuggest(3), [{ id: 2, name: 'Tag 2' }]);
    expect(page.textContent).not.toContain('Any');
    expect(page.querySelector('.video-filter__chips')!.getAttribute('aria-label')).toBe('Chosen for Tag');
    open();
    expect(boxes().map((box) => box.checked)).toEqual([false, true, false]);
    boxes()[0].click();
    expect(picked.pop()).toEqual([{ id: 2, name: 'Tag 2' }, { id: 3, name: 'Tag 3' }]);
    boxes()[1].click();
    expect(picked.pop()).toEqual([]);
    page.querySelector<HTMLButtonElement>('button[aria-label="Remove Tag 2"]')!.click();
    expect(picked.pop()).toEqual([]);
  });

  it('says Any with nothing picked, and takes twenty choices at most', () => {
    show(tagsSuggest(3));
    expect(toggle().textContent).toContain('Any');
    fixture.componentRef.setInput('picked', Array.from({ length: 20 }, (_, index) => ({ id: index + 100, name: `Other ${index}` })));
    open();
    expect(boxes().every((box) => box.disabled)).toBeTrue();
    expect(page.textContent).toContain('A filter takes 20 choices at most.');
  });

  it('opens by itself when it was just added, and closes on Escape with the focus back on its button', () => {
    show(tagsSuggest(3), [], { startOpen: true });
    fixture.detectChanges();
    expect(names().length).toBe(3);
    document.body.appendChild(page);
    boxes()[0].focus();
    boxes()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(page.querySelector('.video-filter__panel')).toBeNull();
    expect(document.activeElement).toBe(toggle());
    page.remove();
  });

  it('asks again when what is to its left changes, and only while it is open', () => {
    const suggest = jasmine.createSpy('suggest').and.callFake(tagsSuggest(3));
    show(suggest);
    expect(suggest).not.toHaveBeenCalled();
    open();
    expect(suggest).toHaveBeenCalledOnceWith('', 10);
    const narrower = jasmine.createSpy('narrower').and.callFake(tagsSuggest(2));
    fixture.componentRef.setInput('suggest', narrower);
    fixture.detectChanges();
    expect(narrower).toHaveBeenCalledTimes(1);
    expect(names()).toEqual(['Tag 2', 'Tag 1']);
  });

  it('never lets a slow answer to what was typed before replace a newer one', () => {
    const answers: Subject<VideoLibrarySuggestions>[] = [];
    const slow = (): Observable<VideoLibrarySuggestions> => {
      answers.push(new Subject());
      return answers[answers.length - 1];
    };
    show(slow);
    open();
    expect(page.textContent).toContain('Loading');
    answers[0].next({ items: Array.from({ length: 10 }, (_, index) => ({ id: index + 1, name: `Tag ${index + 1}`, count: 1 })), total: 12 });
    fixture.detectChanges();
    type('a');
    type('ab');
    expect(answers[1].observed).toBeFalse();
    answers[2].next({ items: [{ id: 50, name: 'Abacus', count: 1 }], total: 12 });
    answers[1].next({ items: [{ id: 51, name: 'Aardvark', count: 1 }], total: 12 });
    fixture.detectChanges();
    expect(names()).toEqual(['Abacus']);
  });

  it('says when the choices could not be loaded, and tries again', () => {
    let fail = true;
    show((text, limit) => (fail ? throwError(() => ({ status: 500 })) : tagsSuggest(2)(text, limit)));
    open();
    expect(page.querySelector('[role=alert]')!.textContent).toContain("The choices couldn't be loaded.");
    fail = false;
    page.querySelector<HTMLButtonElement>('.video-filter__retry')!.click();
    fixture.detectChanges();
    expect(names()).toEqual(['Tag 2', 'Tag 1']);
  });

  it('fits a 320 px page, whatever the names', () => {
    show(() => of({ items: [{ id: 1, name: 'x'.repeat(120), count: 3 }], total: 1 }), [{ id: 1, name: 'x'.repeat(120) }]);
    page.style.width = '320px';
    open();
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });
});
