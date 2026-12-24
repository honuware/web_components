import { CdkDropList } from '@angular/cdk/drag-drop';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { ManagedVideo, VideoInput } from '@honuware/ui/access';
import { MockVideoAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Subject, of } from 'rxjs';

import { HwVideoTagsComponent } from './video-tags.component';

describe('HwVideoTagsComponent', () => {
  let access: MockVideoAccess;
  let fixture: ComponentFixture<HwVideoTagsComponent>;
  let page: HTMLElement;
  let openDialog: jasmine.Spy;
  const SERIES = { id: 1, name: 'Beginner Handstand Progression' };
  const CORE = { id: 2, name: 'Core' };
  const WRISTS = { id: 3, name: 'Wrists' };
  const VIDEOS: Partial<ManagedVideo>[] = [
    { id: 11, title: 'Wall walks', tags: [SERIES, CORE] },
    { id: 12, title: 'Kick ups', tags: [SERIES] },
    { id: 13, title: 'Hollow body', tags: [SERIES, CORE], status: 'draft' },
    { id: 14, title: 'Wrist warm-up', tags: [SERIES, WRISTS] },
  ];

  function open(tagOrders: Record<number, number[]> = { 1: [12, 11, 13] }, canManage = true): void {
    TestBed.configureTestingModule({
      imports: [HwVideoTagsComponent],
      providers: [provideHonuwareAccessMock({ video: { videos: VIDEOS, tagOrders } }, (mocks) => (access = mocks.video))],
    });
    openDialog = spyOn(TestBed.inject(MatDialog), 'open')
      .and.returnValue({ afterClosed: () => of(true) } as MatDialogRef<unknown>);
    fixture = TestBed.createComponent(HwVideoTagsComponent);
    fixture.componentRef.setInput('canManage', canManage);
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
  const submit = () => {
    page.querySelector<HTMLButtonElement>('form button[type=submit]')!.click();
    fixture.detectChanges();
  };
  const texts = (selector: string) => Array.from(page.querySelectorAll(selector)).map((found) => found.textContent!.trim());
  const rows = () => Array.from(page.querySelectorAll('.video-tags__rows > li')).map((row) =>
    `${row.querySelector('.video-tags__name')!.textContent}|${row.querySelector('.video-tags__count')?.textContent ?? ''}`);
  const inOrder = () => texts('ol.video-tags__rows .video-tags__name');
  const rest = () => texts('ul[aria-label="Not in the order"] .video-tags__name');
  const alert = () => page.querySelector('[role=alert]')?.textContent;
  const status = () => page.querySelector('.video-tags__status')!.textContent;
  const heading = () => page.querySelector('h2')!;
  const drawn = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));

  it('lists the tags by name, each with how many videos have it and whether it keeps an order', () => {
    open();
    expect(rows()).toEqual(['Beginner Handstand Progression|4 videos, in order', 'Core|2 videos', 'Wrists|1 video']);
  });

  it('renames one, and says when another tag has the name already', async () => {
    open();
    click('Rename Core');
    await drawn();
    const box = page.querySelector<HTMLInputElement>('input[aria-label="New name for Core"]')!;
    expect(document.activeElement).toBe(box);
    box.value = 'wrists';
    click('Save');
    expect(alert()).toBe('There is already a tag with that name. Merge the two instead.');
    box.value = ' ';
    click('Save');
    expect(alert()).toBe('Give the tag a name.');
    box.value = 'Core strength';
    click('Save');
    expect(rows()[1]).toBe('Core strength|2 videos');
    expect(status()).toBe('Renamed to Core strength.');
    await drawn();
    expect(document.activeElement).toBe(button('Rename Core strength'));
  });

  it('merges one into another, whose videos then have the one that stays', async () => {
    open();
    click('Merge Wrists into another');
    const choice = page.querySelector<HTMLSelectElement>('select[aria-label="Merge Wrists into"]')!;
    expect(Array.from(choice.options).map((option) => option.text.trim()))
      .toEqual(['Merge Wrists into…', 'Beginner Handstand Progression', 'Core']);
    submit();
    expect(alert()).toBe('Choose the tag to merge Wrists into.');
    choice.value = '2';
    submit();
    expect(rows()).toEqual(['Beginner Handstand Progression|4 videos, in order', 'Core|3 videos']);
    expect(status()).toBe('Merged Wrists into Core.');
    await drawn();
    expect(document.activeElement).toBe(button('Merge Core into another'));
  });

  it('deletes one once the manager agrees, saying how many videos lose it', () => {
    open();
    click('Delete Core');
    expect(openDialog.calls.mostRecent().args[1].data).toEqual(jasmine.objectContaining({
      title: 'Delete Core?', description: '2 videos lose this tag. The videos themselves stay.',
    }));
    expect(rows().map((row) => row.split('|')[0])).toEqual(['Beginner Handstand Progression', 'Wrists']);
    expect(status()).toBe('Deleted Core.');
    expect(access.videos.length).toBe(4);

    openDialog.and.returnValue({ afterClosed: () => of(false) } as MatDialogRef<unknown>);
    click('Delete Wrists');
    expect(rows().length).toBe(2);
  });

  it('lets an instructor put a tag in order but not change the tags', () => {
    open({}, false);
    expect(button('Put Core in order')).toBeDefined();
    expect(texts('button').filter((text) => text !== 'Put in order')).toEqual([]);
  });

  it("lists a tag's videos in their order, with the rest under Not in the order", async () => {
    open();
    click('Put Beginner Handstand Progression in order');
    await drawn();
    expect(heading().textContent).toBe('Put Beginner Handstand Progression in order');
    expect(document.activeElement).toBe(heading());
    expect(inOrder()).toEqual(['1. Kick ups', '2. Wall walks', '3. Hollow body']);
    expect(rest()).toEqual(['Wrist warm-up']);
    // Somebody ordering them should know which of them visitors don't see.
    expect(page.querySelector('[data-video="13"] .video-tags__count')!.textContent).toBe('Draft');
  });

  it('starts a tag that keeps no order with all of its videos, newest first', () => {
    open({});
    click('Put Core in order');
    expect(inOrder()).toEqual(['1. Hollow body', '2. Wall walks']);
    expect(page.querySelector('ul[aria-label="Not in the order"]')).toBeNull();
    expect(button('Stop keeping an order')).toBeUndefined();
  });

  it('puts them in order by keyboard alone: buttons that keep the focus, then Save order', async () => {
    open();
    const save = spyOn(access, 'saveVideoTagOrder').and.callThrough();
    button('Put Beginner Handstand Progression in order').focus();
    click('Put Beginner Handstand Progression in order');
    // Everything here is a button, which the keyboard reaches and presses.
    expect(Array.from(page.querySelectorAll('.video-tags__rows li')).every((row) => row.querySelector('button') !== null)).toBeTrue();
    expect(button('Move Kick ups up').getAttribute('aria-disabled')).toBe('true');
    expect(button('Move Hollow body down').getAttribute('aria-disabled')).toBe('true');
    click('Move Kick ups up');
    expect(inOrder()[0]).toBe('1. Kick ups');

    button('Move Hollow body up').focus();
    click('Move Hollow body up');
    await drawn();
    expect(document.activeElement).toBe(button('Move Hollow body up'));
    click('Move Hollow body up');
    await drawn();
    // At the top it is still a button that holds the focus.
    expect(document.activeElement).toBe(button('Move Hollow body up'));
    expect(inOrder()).toEqual(['1. Hollow body', '2. Kick ups', '3. Wall walks']);
    expect(status()).toBe('Hollow body is now number 1 of 3. Not saved yet.');

    click('Add Wrist warm-up to the order');
    await drawn();
    expect(inOrder()[3]).toBe('4. Wrist warm-up');
    expect(document.activeElement).toBe(button('Move Wrist warm-up up'));
    expect(page.querySelector('ul[aria-label="Not in the order"]')).toBeNull();
    expect(save).not.toHaveBeenCalled();

    click('Save order');
    expect(access.tagOrders.get(1)).toEqual([13, 12, 11, 14]);
    expect(heading().textContent).toBe('Tags');
    expect(status()).toBe('Saved the order of Beginner Handstand Progression.');
    await drawn();
    expect(document.activeElement).toBe(button('Put Beginner Handstand Progression in order'));
  });

  it('puts one where it is dragged to, and saves those not in the order after the rest', () => {
    open();
    click('Put Beginner Handstand Progression in order');
    const list = fixture.debugElement.query(By.directive(CdkDropList));
    list.triggerEventHandler('cdkDropListDropped', { previousIndex: 2, currentIndex: 0 });
    fixture.detectChanges();
    expect(inOrder()).toEqual(['1. Hollow body', '2. Kick ups', '3. Wall walks']);
    click('Save order');
    // The server takes a tag's videos whole or not at all.
    expect(access.tagOrders.get(1)).toEqual([13, 12, 11, 14]);
  });

  it('scrolls the page for a finger that swipes over a video, and drags only by the handle', () => {
    open();
    click('Put Beginner Handstand Progression in order');
    /** Whether a finger that moves up from `target` is kept from scrolling the page. */
    const swipe = (target: Element): boolean => {
      const { left, top } = target.getBoundingClientRect();
      const touch = (type: string, y: number) => {
        const finger = new Touch({ identifier: 1, target, clientX: left + 5, clientY: y, pageX: left + 5, pageY: y });
        const down = type === 'touchend' ? [] : [finger];
        const event = new TouchEvent(type, {
          bubbles: true, cancelable: true, touches: down, targetTouches: down, changedTouches: [finger],
        });
        target.dispatchEvent(event);
        return event.defaultPrevented;
      };
      touch('touchstart', top + 5);
      const kept = [touch('touchmove', top - 15), touch('touchmove', top - 40)].some((prevented) => prevented);
      touch('touchend', top - 40);
      return kept;
    };
    const row = page.querySelector('[data-video="13"]')!;
    expect(swipe(row.querySelector('.video-tags__name')!)).toBeFalse();
    expect(swipe(row)).toBeFalse();
    expect(swipe(row.querySelector('.video-tags__handle')!)).toBeTrue();
  });

  it('shows the videos as they now are when the tag gained one meanwhile', () => {
    open();
    click('Put Beginner Handstand Progression in order');
    let added = 0;
    access.createVideo({
      title: 'Balance drills', description: '', source_url: 'https://youtu.be/dQw4w9WgXcQ', status: 'ready',
      visibility: 'public', duration_ms: null, poster_photo_id: null, permission_ids: [], tag_names: [SERIES.name],
    } as VideoInput).subscribe((id) => (added = id));
    expect(added).toBeGreaterThan(0);
    click('Move Wall walks up');
    click('Save order');
    expect(alert()).toBe("This tag's videos have changed. Here they are now: put them in order again.");
    expect(inOrder()).toEqual(['1. Kick ups', '2. Wall walks', '3. Hollow body']);
    expect(rest()).toEqual(['Balance drills', 'Wrist warm-up']);
    click('Save order');
    expect(access.tagOrders.get(1)!.slice(0, 3)).toEqual([12, 11, 13]);
    expect(access.tagOrders.get(1)!.length).toBe(5);
  });

  it('keeps what was moved when the order cannot be saved, and stops keeping an order when asked', () => {
    open();
    click('Put Beginner Handstand Progression in order');
    click('Move Wall walks up');
    access.failNextWith = { status: 500 };
    click('Save order');
    expect(alert()).toBe("The order couldn't be saved. Please try again.");
    expect(inOrder()).toEqual(['1. Wall walks', '2. Kick ups', '3. Hollow body']);

    click('Stop keeping an order');
    expect(access.tagOrders.has(1)).toBeFalse();
    expect(rows()[0]).toBe('Beginner Handstand Progression|4 videos');

    click('Put Core in order');
    click('Back to tags');
    expect(heading().textContent).toBe('Tags');
    expect(access.tagOrders.has(2)).toBeFalse();
  });

  /** Opens the first tag's order, which the server is then slow to save. */
  function openSlow(): { answers: Subject<void>[]; save: jasmine.Spy } {
    open();
    const answers: Subject<void>[] = [];
    const save = spyOn(access, 'saveVideoTagOrder').and.callFake(() => {
      answers.push(new Subject<void>());
      return answers[answers.length - 1];
    });
    click('Put Beginner Handstand Progression in order');
    return { answers, save };
  }

  it('sends an order once, and lets nothing change it, until the server has answered', () => {
    const { answers, save } = openSlow();
    click('Save order');
    click('Save order');
    click('Stop keeping an order');
    click('Move Wall walks up');
    click('Add Wrist warm-up to the order');
    expect(save).toHaveBeenCalledTimes(1);
    expect(button('Save order').getAttribute('aria-disabled')).toBe('true');
    expect(inOrder()).toEqual(['1. Kick ups', '2. Wall walks', '3. Hollow body']);
    answers[0].error({ status: 500 });
    fixture.detectChanges();
    expect(alert()).toBe("The order couldn't be saved. Please try again.");
    click('Move Wall walks up');
    click('Save order');
    answers[1].next();
    fixture.detectChanges();
    expect(heading().textContent).toBe('Tags');
    expect(status()).toBe('Saved the order of Beginner Handstand Progression.');
  });

  it('says how it went on the page that is open when the manager has left the order before the answer', () => {
    const { answers } = openSlow();
    const leaveAnd = (action: string) => {
      click(action);
      click('Back to tags');
      return answers[answers.length - 1];
    };
    leaveAnd('Save order').next();
    fixture.detectChanges();
    expect(status()).toBe('Saved the order of Beginner Handstand Progression.');

    click('Put Beginner Handstand Progression in order');
    leaveAnd('Stop keeping an order').next();
    fixture.detectChanges();
    expect(status()).toBe('Beginner Handstand Progression no longer keeps an order.');

    click('Put Beginner Handstand Progression in order');
    leaveAnd('Save order').error({ status: 409, error: { items: [] } });
    fixture.detectChanges();
    expect(heading().textContent).toBe('Tags');
    expect(alert()).toBe("The order of Beginner Handstand Progression wasn't saved, as its videos have changed. Put them in order again.");

    // Another tag is being put in order by then: its order stays as it is, and can be saved.
    click('Put Beginner Handstand Progression in order');
    const late = leaveAnd('Save order');
    click('Put Core in order');
    click('Move Wall walks up');
    late.next();
    fixture.detectChanges();
    expect(heading().textContent).toBe('Put Core in order');
    expect(inOrder()).toEqual(['1. Wall walks', '2. Hollow body']);
    expect(status()).toBe('Saved the order of Beginner Handstand Progression.');
    expect(button('Save order').getAttribute('aria-disabled')).toBe('false');
  });

  it('says when the tags cannot be loaded, and tries again', () => {
    open();
    access.failNextWith = { status: 500 };
    click('Delete Wrists');
    expect(alert()).toContain("couldn't be deleted");
    access.failNextWith = { status: 500 };
    click('Rename Core');
    click('Cancel');
    (fixture.componentInstance as unknown as { load(): void }).load();
    fixture.detectChanges();
    expect(alert()).toBe("The tags couldn't be loaded.");
    click('Try again');
    expect(rows().length).toBe(3);
  });
});
