import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ManagedVideo } from '@honuware/ui/access';
import { ConfirmDialogComponent } from '@honuware/ui/foundation';
import { FakeVideoMedia, MockVideoAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { of } from 'rxjs';

import { HwVideoChapterEditorComponent } from '../chapter-editor/video-chapter-editor.component';
import { HONUWARE_VIDEO_MEDIA } from '../player/video-media';
import { HwVideoFormComponent } from '../video-form/video-form.component';
import { HwVideoShareDialogComponent } from '../video-share-dialog/video-share-dialog.component';
import { HwVideoManageComponent } from './video-manage.component';

describe('HwVideoManageComponent', () => {
  let access: MockVideoAccess;
  let fixture: ComponentFixture<HwVideoManageComponent>;
  let page: HTMLElement;
  let openDialog: jasmine.Spy;

  function open(videos: Partial<ManagedVideo>[], failure: { status: number } | null = null): void {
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
    expect(openDialog.calls.mostRecent().args[1].data).toEqual({ video: access.videos[0], sharePage: '/shared' });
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
});
