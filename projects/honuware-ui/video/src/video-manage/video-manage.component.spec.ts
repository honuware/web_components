import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ManagedVideo } from '@honuware/ui/access';
import { ConfirmDialogComponent } from '@honuware/ui/foundation';
import { FakeVideoMedia, MockVideoAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { map, of, throwError } from 'rxjs';

import { HwVideoChapterEditorComponent } from '../chapter-editor/video-chapter-editor.component';
import { HONUWARE_VIDEO_MEDIA } from '../player/video-media';
import { HwVideoFilterStackComponent, VideoStackFilter } from '../video-filter-stack/video-filter-stack.component';
import { HwVideoFormComponent } from '../video-form/video-form.component';
import { HwVideoShareDialogComponent } from '../video-share-dialog/video-share-dialog.component';
import { HwVideoManageComponent } from './video-manage.component';

describe('HwVideoManageComponent', () => {
  let access: MockVideoAccess;
  let fixture: ComponentFixture<HwVideoManageComponent>;
  let page: HTMLElement;
  let openDialog: jasmine.Spy;

  function open(videos: Partial<ManagedVideo>[], failure: { status: number } | null = null, instructorPersonId: number | null = null): void {
    TestBed.configureTestingModule({
      imports: [HwVideoManageComponent, NoopAnimationsModule],
      providers: [
        provideHonuwareAccessMock({ video: { videos, isManager: true } }, (mocks) => (access = mocks.video)),
        { provide: HONUWARE_VIDEO_MEDIA, useValue: new FakeVideoMedia() },
      ],
    });
    openDialog = spyOn(TestBed.inject(MatDialog), 'open');
    answerDialog(undefined);
    access.failNextWith = failure;
    fixture = TestBed.createComponent(HwVideoManageComponent);
    fixture.componentRef.setInput('instructorPersonId', instructorPersonId);
    page = fixture.nativeElement;
    fixture.detectChanges();
  }

  function answerDialog(answer: boolean | undefined): void {
    openDialog.and.returnValue({ afterClosed: () => of(answer) } as MatDialogRef<unknown>);
  }

  const button = (name: string, within: Element = page) =>
    Array.from(within.querySelectorAll('button')).find((candidate) => candidate.textContent!.trim() === name)!;
  const click = (name: string, within: Element = page) => {
    button(name, within).click();
    fixture.detectChanges();
  };
  const rows = () => Array.from(page.querySelectorAll('.video-manage__videos li'));
  const titles = () => rows().map((row) => row.querySelector('.video-manage__title')!.textContent);
  const form = () => fixture.debugElement.query(By.directive(HwVideoFormComponent))?.componentInstance as HwVideoFormComponent;

  it('lists every video with who sees it, and four buttons that say which video they are for', () => {
    open([
      { title: 'Foot Locks', visibility: 'signed_in' },
      { title: 'Heel Hooks', status: 'draft', visibility: 'private' },
      { title: 'Old Kit', status: 'archived' },
    ]);
    expect(titles()).toEqual(['Old Kit', 'Heel Hooks', 'Foot Locks']);
    expect(rows()[0].textContent).toContain('Archived · Everyone');
    expect(rows()[1].textContent).toContain('Not on the site · Only managers');
    expect(rows()[2].textContent).toContain('On the site · Anyone signed in');
    const buttons = Array.from(rows()[2].querySelectorAll('button'));
    expect(buttons.map((one) => one.textContent!.trim())).toEqual(['Edit', 'Chapters', 'Share links', 'Delete']);
    expect(buttons.map((one) => one.getAttribute('aria-label')))
      .toEqual(['Edit Foot Locks', 'Chapters of Foot Locks', 'Share links for Foot Locks', 'Delete Foot Locks']);
  });

  it('says how to start when there are none', () => {
    open([]);
    expect(page.textContent).toContain('No videos yet. Add one from a YouTube link.');
    expect(button('Add video')).toBeDefined();
  });

  it('says when they could not be loaded, and tries again', () => {
    open([{ title: 'Foot Locks' }], { status: 500 });
    expect(page.textContent).toContain("The videos couldn't be loaded.");
    expect(page.textContent).not.toContain('No videos yet.');
    click('Try again');
    expect(titles()).toEqual(['Foot Locks']);
  });

  it('adds a video, and shows it in the list', () => {
    open([]);
    click('Add video');
    expect(page.querySelector('h2')!.textContent).toBe('Add video');
    expect(form().video()).toBeNull();
    access.createVideo({
      title: 'Foot Locks', description: '', source_url: 'https://youtu.be/dQw4w9WgXcQ',
      status: 'ready', visibility: 'public', permission_ids: [], duration_ms: null,
    }).subscribe((id) => form().saved.emit(id));
    fixture.detectChanges();
    expect(titles()).toEqual(['Foot Locks']);
    expect(page.textContent).toContain('Saved.');
  });

  it('edits the video of the row, and goes back on Cancel', () => {
    open([{ id: 7, title: 'Foot Locks' }, { id: 8, title: 'Heel Hooks' }]);
    click('Edit', rows()[1]);
    expect(page.querySelector('h2')!.textContent).toBe('Edit video');
    expect(form().video()!.id).toBe(7);
    click('Cancel');
    expect(titles()).toEqual(['Heel Hooks', 'Foot Locks']);
    expect(page.textContent).not.toContain('Saved.');
  });

  it('moves the focus to the form, and back to Add video when it closes', async () => {
    open([{ id: 7 }]);
    document.body.appendChild(page);
    click('Edit');
    await fixture.whenStable();
    expect(document.activeElement).toBe(page.querySelector('h2'));
    click('Cancel');
    await fixture.whenStable();
    expect(document.activeElement).toBe(button('Add video'));

    click('Add video');
    await fixture.whenStable();
    expect(document.activeElement).toBe(page.querySelector('h2'));
    form().saved.emit(7);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(button('Add video'));
  });

  it("opens a row's chapters, and comes back when they are saved or on Cancel", async () => {
    open([{ id: 7, title: 'Foot Locks', status: 'draft' }]);
    document.body.appendChild(page);
    const editor = () => fixture.debugElement.query(By.directive(HwVideoChapterEditorComponent))
      ?.componentInstance as HwVideoChapterEditorComponent;
    click('Chapters');
    await fixture.whenStable();
    expect(page.querySelector('h2')!.textContent).toBe('Chapters of Foot Locks');
    expect(document.activeElement).toBe(page.querySelector('h2'));
    expect(editor().video().id).toBe(7);
    click('Cancel');
    await fixture.whenStable();
    expect(titles()).toEqual(['Foot Locks']);
    expect(document.activeElement).toBe(button('Add video'));

    click('Chapters');
    editor().saved.emit();
    fixture.detectChanges();
    expect(editor()).toBeUndefined();
    expect(page.textContent).toContain('Saved.');
  });

  it("opens the share links with the site's own page for them", () => {
    open([{ id: 7 }]);
    fixture.componentRef.setInput('sharePage', '/shared');
    fixture.detectChanges();
    click('Share links');
    expect(openDialog.calls.mostRecent().args[0]).toBe(HwVideoShareDialogComponent);
    expect(openDialog.calls.mostRecent().args[1].data).toEqual({
      video: jasmine.objectContaining({ ...access.videos[0] }), sharePage: '/shared',
    });
  });

  describe('Delete', () => {
    it('asks first, and says the video stays on YouTube', () => {
      open([{ title: 'Foot Locks' }]);
      click('Delete');
      expect(openDialog.calls.mostRecent().args[0]).toBe(ConfirmDialogComponent);
      const { title, description, buttonText } = openDialog.calls.mostRecent().args[1].data;
      expect(title).toBe('Delete Foot Locks?');
      expect(description).toContain("It doesn't delete the video from YouTube.");
      expect(buttonText).toBe('Delete');
      expect(titles()).toEqual(['Foot Locks']);
    });

    it('asks with no sideways scrolling on a 320 px page, whatever the title', async () => {
      open([{ title: 'Fundamentals_of_the_closed_guard_2026-12-23_final' }, { title: 'x'.repeat(200) }]);
      openDialog.and.callThrough();
      for (const row of rows()) {
        click('Delete', row);
        await fixture.whenStable();
        // What a dialog is given there: the window less 16 px each side.
        document.querySelector<HTMLElement>('.cdk-overlay-pane')!.style.width = '288px';
        const surface = document.querySelector('.mat-mdc-dialog-surface')!;
        expect(surface.textContent).toContain(row.querySelector('.video-manage__title')!.textContent!);
        expect(surface.clientWidth).toBeGreaterThan(0);
        expect(surface.clientWidth).toBeLessThanOrEqual(288);
        expect(surface.scrollWidth).toBeLessThanOrEqual(surface.clientWidth);
        TestBed.inject(MatDialog).closeAll();
        fixture.detectChanges();
        await fixture.whenStable();
      }
    });

    it('says the same of a file, which was never on YouTube', () => {
      open([{ source_url: 'https://cdn.example.com/tour.mp4' }]);
      click('Delete');
      expect(openDialog.calls.mostRecent().args[1].data.description)
        .toContain("It doesn't delete the video file from where it is kept.");
    });

    it('deletes once confirmed', () => {
      open([{ title: 'Foot Locks' }]);
      answerDialog(true);
      click('Delete');
      expect(page.textContent).toContain('No videos yet. Add one from a YouTube link.');
      expect(page.textContent).toContain('Deleted.');
    });

    it('moves the focus to Add video, as the button it was on is gone', async () => {
      open([{ title: 'Foot Locks' }]);
      document.body.appendChild(page);
      answerDialog(true);
      button('Delete').focus();
      click('Delete');
      await fixture.whenStable();
      expect(document.activeElement).toBe(button('Add video'));
    });

    it('keeps the row and says so when it fails', () => {
      open([{ title: 'Foot Locks' }]);
      answerDialog(true);
      access.failNextWith = { status: 500 };
      click('Delete');
      expect(titles()).toEqual(['Foot Locks']);
      expect(page.querySelector('[role=alert]')!.textContent).toContain("Foot Locks couldn't be deleted.");
    });

    it('is content when somebody else deleted it first', () => {
      open([{ title: 'Foot Locks' }]);
      answerDialog(true);
      access.videos = [];
      click('Delete');
      expect(rows()).toEqual([]);
      expect(page.querySelector('[role=alert]')).toBeNull();
    });
  });

  it('fits a 320 px page with no sideways scrolling, whatever the title', () => {
    open([{ title: 'x'.repeat(200), visibility: 'link' }]);
    page.style.width = '320px';
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });

  it('fits a 320 px page with the chapters of a video open, whatever its title', () => {
    open([{ title: 'x'.repeat(200) }]);
    page.style.width = '320px';
    click('Chapters');
    expect(page.querySelector('h2')!.textContent).toBe(`Chapters of ${'x'.repeat(200)}`);
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });

  describe('the filter stack', () => {
    const JENN = { person_id: 3, name: 'Jenn Bruyer' };
    const PJ = { person_id: 4, name: 'PJ Perry' };
    const ROPE = { id: 1, name: 'Rope' };
    const FABRIC = { id: 2, name: 'Fabric' };
    const FILED: Partial<ManagedVideo>[] = [
      { title: 'Jenn Rope', instructors: [JENN], category: ROPE },
      { title: 'Jenn Fabric Draft', instructors: [JENN], category: FABRIC, status: 'draft' },
      { title: 'PJ Rope', instructors: [PJ], category: ROPE },
      { title: 'Unfiled' },
    ];
    const stack = () => fixture.debugElement.query(By.directive(HwVideoFilterStackComponent));
    function setFilters(filters: unknown[]): void {
      stack().triggerEventHandler('filtersChange', filters);
      fixture.detectChanges();
    }

    it('narrows the list by each filter, and says how many videos are left', () => {
      open(FILED);
      expect(titles().length).toBe(4);
      expect(page.querySelector('.video-manage__count')!.textContent!.trim()).toBe('');
      setFilters([{ kind: 'instructor', picked: [{ id: 3, name: 'Jenn Bruyer' }] }]);
      expect(titles()).toEqual(['Jenn Fabric Draft', 'Jenn Rope']);
      expect(page.querySelector('.video-manage__count')!.textContent!.trim()).toBe('2 videos');
      setFilters([{ kind: 'instructor', picked: [{ id: 3, name: 'Jenn Bruyer' }] }, { kind: 'category', picked: [ROPE] }]);
      expect(titles()).toEqual(['Jenn Rope']);
      expect(page.querySelector('.video-manage__count')!.textContent!.trim()).toBe('1 video');
      setFilters([]);
      expect(titles().length).toBe(4);
    });

    it('counts a video as new for the days the app says', () => {
      const daysAgo = (days: number) => (Date.now() - days * 24 * 60 * 60 * 1000) * 1000;
      open([{ title: 'Ten days old', added_at: daysAgo(10) }, { title: 'Twenty days old', added_at: daysAgo(20) }]);
      setFilters([{ kind: 'new', picked: [] }]);
      expect(titles()).toEqual([]);
      fixture.componentRef.setInput('newDays', 14);
      fixture.detectChanges();
      expect(titles()).toEqual(['Ten days old']);
    });

    it('narrows by date as the last filter: a year, then a month, then a day, only those with videos', () => {
      const on = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day, 12) * 1000;
      open([
        { title: 'Old', instructors: [JENN], added_at: on(2025, 6, 1) },
        { title: 'March 10', instructors: [PJ], added_at: on(2026, 3, 10) },
        { title: 'March 14', instructors: [JENN], added_at: on(2026, 3, 14) },
        { title: 'May', instructors: [JENN], added_at: on(2026, 5, 2) },
        { title: 'Never on the site', status: 'draft', added_at: null },
      ]);
      const list = (part: string) => page.querySelector<HTMLSelectElement>(`.video-manage__dates select[aria-label="${part}"]`);
      const options = (part: string) => Array.from(list(part)!.options).map((option) => option.textContent!.trim());
      const pick = (part: string, value: string) => {
        list(part)!.value = value;
        list(part)!.dispatchEvent(new Event('change'));
        fixture.detectChanges();
      };
      expect(options('Year')).toEqual(['Any year', '2026 (3)', '2025 (1)']);
      expect(list('Month')).toBeNull();
      pick('Year', '2026');
      expect(titles()).toEqual(['May', 'March 14', 'March 10']);
      expect(page.querySelector('.video-manage__count')!.textContent!.trim()).toBe('3 videos');
      expect(options('Month')).toEqual(['Any month', 'May (1)', 'March (2)']);
      pick('Month', '3');
      expect(options('Day')).toEqual(['Any day', '14 (1)', '10 (1)']);
      pick('Day', '10');
      expect(titles()).toEqual(['March 10']);
      // A day the other filters leave no videos in is left out, and its month stays.
      setFilters([{ kind: 'instructor', picked: [{ id: 3, name: 'Jenn Bruyer' }] }]);
      expect(list('Day')!.value).toBe('');
      expect(titles()).toEqual(['March 14']);
      pick('Year', '');
      expect(titles()).toEqual(['May', 'March 14', 'Old']);
    });

    it("counts a video's date in the studio's time zone, as the videos page does", () => {
      // March 1 in UTC, still Feb 28 in New York.
      open([{ title: 'Late Class', added_at: Date.UTC(2026, 2, 1, 2) * 1000 }]);
      const year = page.querySelector<HTMLSelectElement>('.video-manage__dates select[aria-label="Year"]')!;
      year.value = '2026';
      year.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      const months = () => Array.from(page.querySelector<HTMLSelectElement>('.video-manage__dates select[aria-label="Month"]')!.options)
        .map((option) => option.textContent!.trim());
      expect(months()).toEqual(['Any month', 'March (1)']);
      fixture.componentRef.setInput('timeZone', 'America/New_York');
      fixture.detectChanges();
      expect(months()).toEqual(['Any month', 'February (1)']);
    });

    it("offers Haven't Watched, which leaves out what the manager finished", async () => {
      open([{ id: 1, title: 'Watched' }, { id: 2, title: 'Not Yet' }]);
      access.markVideoWatched(1, true).subscribe();
      (fixture.componentInstance as unknown as { load(): void }).load();
      fixture.detectChanges();
      click('Add filter');
      await fixture.whenStable();
      fixture.detectChanges();
      click("Haven't Watched");
      expect(titles()).toEqual(['Not Yet']);
    });

    describe('with Saved', () => {
      const offered = async () => {
        click('Add filter');
        await fixture.whenStable();
        fixture.detectChanges();
        return Array.from(page.querySelectorAll('.video-stack__kinds button')).map((kind) => kind.textContent);
      };
      const none = () => page.querySelector('.video-manage__empty')?.textContent!.trim();
      const reload = () => {
        (fixture.componentInstance as unknown as { load(): void }).load();
        fixture.detectChanges();
      };

      it('offers it, and keeps what the manager saved, together with the other filters', async () => {
        open(FILED);
        access.savedIds = access.videos.filter(({ title }) => title !== 'Jenn Fabric Draft').map(({ id }) => id);
        reload();
        expect(await offered()).toContain('Saved');
        click('Saved');
        expect(titles()).not.toContain('Jenn Fabric Draft');
        setFilters([{ kind: 'saved', picked: [] }, { kind: 'instructor', picked: [{ id: 3, name: 'Jenn Bruyer' }] }]);
        expect(titles()).toEqual(['Jenn Rope']);
        expect(none()).toBeUndefined();
      });

      it("leaves it out when the videos don't say whether they're saved", async () => {
        const ask = MockVideoAccess.prototype.listManagedVideos;
        spyOn(MockVideoAccess.prototype, 'listManagedVideos').and.callFake(function (this: MockVideoAccess) {
          return ask.call(this).pipe(map((videos) => videos.map((video) => ({ ...video, saved: undefined }))));
        });
        open(FILED);
        const kinds = await offered();
        expect(kinds).toContain("Haven't Watched");
        expect(kinds).not.toContain('Saved');
      });

      it('says how to go on when it leaves none', () => {
        open(FILED);
        setFilters([{ kind: 'saved', picked: [] }]);
        expect(titles()).toEqual([]);
        expect(none()).toBe("You haven't saved any of these videos. To save one, open its page on the site and choose Save.");
        access.savedIds = access.videos.filter(({ title }) => title === 'Jenn Rope').map(({ id }) => id);
        reload();
        expect(titles()).toEqual(['Jenn Rope']);
        setFilters([{ kind: 'instructor', picked: [{ id: 4, name: 'PJ Perry' }] }, { kind: 'saved', picked: [] }]);
        expect(none()).toBe('None of your saved videos match. Remove a filter to see more.');
      });
    });

    it('takes out later choices that an earlier filter no longer leaves, and says which', () => {
      const YOGA = { id: 3, name: 'Yoga' };
      const jenn = { kind: 'instructor', picked: [{ id: 3, name: 'Jenn Bruyer' }] };
      open([...FILED, { title: 'PJ Yoga', instructors: [PJ], category: YOGA }]);
      const notice = () => page.querySelector('.video-manage__notice');
      setFilters([{ kind: 'instructor', picked: [{ id: 4, name: 'PJ Perry' }] }, { kind: 'category', picked: [ROPE, YOGA] }]);
      expect(titles()).toEqual(['PJ Yoga', 'PJ Rope']);
      expect(notice()).toBeNull();
      setFilters([jenn, { kind: 'category', picked: [ROPE, YOGA] }]);
      expect((stack().componentInstance as HwVideoFilterStackComponent).filters()).toEqual(
        [jenn, { kind: 'category', picked: [ROPE] }] as VideoStackFilter[]);
      expect(titles()).toEqual(['Jenn Rope']);
      expect(notice()!.textContent).toBe('Taken out, as no videos match now: Yoga.');
      expect(notice()!.getAttribute('role')).toBe('status');
      // With none of its picks left, the filter goes too.
      setFilters([jenn, { kind: 'category', picked: [YOGA] }]);
      expect((stack().componentInstance as HwVideoFilterStackComponent).filters()).toEqual([jenn] as VideoStackFilter[]);
      expect(titles()).toEqual(['Jenn Fabric Draft', 'Jenn Rope']);
      setFilters([]);
      expect(notice()).toBeNull();
    });

    it('offers the choices of the videos listed, drafts as well, and leaves Date to the list', () => {
      open(FILED);
      const instance = stack().componentInstance as HwVideoFilterStackComponent;
      expect(instance.showDate()).toBeFalse();
      let names: string[] = [];
      instance.suggest()([{ kind: 'instructor', ids: [3] }], 'category', '', 10)
        .subscribe(({ items }) => (names = items.map(({ name, count }) => `${name} ${count}`)));
      expect(names).toEqual(['Fabric 1', 'Rope 1']);
    });
  });

  describe('for an instructor who does not manage videos', () => {
    const JENN = { person_id: 3, name: 'Jenn Bruyer' };
    const MINE: Partial<ManagedVideo>[] = [
      { id: 1, title: 'Mine', instructors: [JENN] },
      { id: 2, title: 'Somebody else\'s', instructors: [{ person_id: 4, name: 'PJ Perry' }] },
    ];

    it('lists only their videos, each with Edit and Chapters and nothing else', () => {
      const managed = spyOn(MockVideoAccess.prototype, 'listManagedVideos').and.callThrough();
      open(MINE, null, 3);
      expect(managed).not.toHaveBeenCalled();
      expect(titles()).toEqual(['Mine']);
      expect(Array.from(rows()[0].querySelectorAll('button')).map((one) => one.textContent!.trim())).toEqual(['Edit', 'Chapters']);
      expect(button('Add video')).toBeUndefined();
    });

    it('lists all their videos, however many pages the server gives them in', () => {
      const many = Array.from({ length: 201 }, (_, index) => ({ id: index + 1, title: `Video ${index + 1}`, instructors: [JENN], added_at: index + 1 }));
      open(many, null, 3);
      expect(titles().length).toBe(201);
      expect(titles()[200]).toBe('Video 1');
      expect(new Set(titles()).size).toBe(201);
    });

    it('says so when a later page of their videos could not be loaded, rather than leave some out', () => {
      const many = Array.from({ length: 101 }, (_, index) => ({ id: index + 1, instructors: [JENN] }));
      const ask = MockVideoAccess.prototype.listVideoLibraryVideos;
      spyOn(MockVideoAccess.prototype, 'listVideoLibraryVideos').and.callFake(function (this: MockVideoAccess, query, page, pageSize) {
        return page === 2 ? throwError(() => ({ status: 500 })) : ask.call(this, query, page, pageSize);
      });
      open(many, null, 3);
      expect(page.textContent).toContain("The videos couldn't be loaded.");
    });

    it('opens the form for what an instructor may change', () => {
      open(MINE, null, 3);
      click('Edit');
      expect(form().instructorMode()).toBeTrue();
      expect(form().video()!.id).toBe(1);
    });

    it('gives the focus to their first video when the form closes, as there is no Add video', async () => {
      open(MINE, null, 3);
      document.body.appendChild(page);
      click('Edit');
      form().cancelled.emit();
      fixture.detectChanges();
      await new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));
      expect(document.activeElement).toBe(button('Edit'));
      page.remove();
    });

    it('says when their videos could not be loaded', () => {
      open(MINE, { status: 500 }, 3);
      expect(page.textContent).toContain("The videos couldn't be loaded.");
      click('Try again');
      expect(titles()).toEqual(['Mine']);
    });

    it('says so when no video has them', () => {
      open(MINE, null, 9);
      expect(page.textContent).toContain('None of the videos on the site has you as an instructor.');
    });
  });
});
