import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { ManagedVideo } from '@honuware/ui/access';
import { MockVideoAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { of } from 'rxjs';

import { HwVideoCategoriesComponent } from './video-categories.component';

describe('HwVideoCategoriesComponent', () => {
  let access: MockVideoAccess;
  let fixture: ComponentFixture<HwVideoCategoriesComponent>;
  let page: HTMLElement;
  let openDialog: jasmine.Spy;
  const ROPE = { id: 1, name: 'Rope' };
  const FABRIC = { id: 2, name: 'Fabric' };
  const VIDEOS: Partial<ManagedVideo>[] = [{ category: ROPE }, { category: ROPE, status: 'draft' }, { category: FABRIC }];

  function open(videos = VIDEOS, categories = ['Yoga'], failure: { status: number } | null = null): void {
    TestBed.configureTestingModule({
      imports: [HwVideoCategoriesComponent],
      providers: [provideHonuwareAccessMock({ video: { videos, categories } }, (mocks) => (access = mocks.video))],
    });
    openDialog = spyOn(TestBed.inject(MatDialog), 'open');
    answerDialog(true);
    access.failNextWith = failure;
    fixture = TestBed.createComponent(HwVideoCategoriesComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();
  }
  function answerDialog(answer: boolean | undefined): void {
    openDialog.and.returnValue({ afterClosed: () => of(answer) } as MatDialogRef<unknown>);
  }
  const button = (name: string) => Array.from(page.querySelectorAll('button'))
    .find((candidate) => candidate.getAttribute('aria-label') === name || candidate.textContent!.trim() === name)!;
  const click = (name: string) => {
    button(name).click();
    fixture.detectChanges();
  };
  const rows = () => Array.from(page.querySelectorAll('.video-categories__rows > li')).map((row) =>
    `${row.querySelector('.video-categories__name')!.textContent}|${row.querySelector('.video-categories__count')!.textContent}`);
  const names = () => rows().map((row) => row.split('|')[0]);
  const alert = () => page.querySelector('[role=alert]')?.textContent;
  const status = () => page.querySelector('.video-categories__status')!.textContent;
  const drawn = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));
  function type(label: string, value: string): void {
    page.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!.value = value;
  }

  it('lists the categories in their order, each with how many videos it has', () => {
    open();
    expect(rows()).toEqual(['Yoga|0 videos', 'Rope|2 videos', 'Fabric|1 video']);
    expect(page.querySelector('ol')!.getAttribute('aria-label')).toContain('Categories');
  });

  it('adds one, and says what the server finds wrong with a name', () => {
    open();
    click('Add category');
    expect(alert()).toBe('Give the category a name.');
    type('New category', ' Handstands ');
    click('Add category');
    expect(names()).toEqual(['Yoga', 'Rope', 'Fabric', 'Handstands']);
    expect(status()).toBe('Added Handstands.');
    expect(page.querySelector<HTMLInputElement>('input[aria-label="New category"]')!.value).toBe('');
    type('New category', 'rope');
    click('Add category');
    expect(alert()).toBe('There is already a category with that name.');
    expect(page.querySelector<HTMLInputElement>('input[aria-label="New category"]')!.value).toBe('rope');
  });

  it('renames one in its row, and gives the focus back to its button', async () => {
    open();
    document.body.appendChild(page);
    click('Rename Rope');
    await drawn();
    const box = page.querySelector<HTMLInputElement>('input[aria-label="New name for Rope"]')!;
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe('Rope');
    box.value = 'Fabric';
    click('Save');
    expect(alert()).toBe('There is already a category with that name.');
    box.value = 'Ropes';
    click('Save');
    expect(names()).toEqual(['Yoga', 'Ropes', 'Fabric']);
    expect(status()).toBe('Renamed to Ropes.');
    await drawn();
    expect(document.activeElement).toBe(button('Rename Ropes'));
    click('Rename Yoga');
    click('Cancel');
    expect(names()).toEqual(['Yoga', 'Ropes', 'Fabric']);
    page.remove();
  });

  it('moves one up and down by buttons that keep the focus, saving the order each time', async () => {
    open();
    document.body.appendChild(page);
    expect(button('Move Yoga up').getAttribute('aria-disabled')).toBe('true');
    expect(button('Move Fabric down').getAttribute('aria-disabled')).toBe('true');
    const reorder = spyOn(access, 'reorderVideoCategories').and.callThrough();
    click('Move Yoga up');
    expect(reorder).not.toHaveBeenCalled();

    button('Move Fabric up').focus();
    click('Move Fabric up');
    expect(names()).toEqual(['Yoga', 'Fabric', 'Rope']);
    expect(status()).toBe('Fabric is now number 2 of 3.');
    await drawn();
    expect(document.activeElement).toBe(button('Move Fabric up'));
    click('Move Fabric up');
    await drawn();
    // At the top it is still a button that holds the focus.
    expect(document.activeElement).toBe(button('Move Fabric up'));
    expect(access.categories.map((category) => category.name)).toEqual(['Fabric', 'Yoga', 'Rope']);
    click('Move Fabric down');
    expect(access.categories.map((category) => category.name)).toEqual(['Yoga', 'Fabric', 'Rope']);
    page.remove();
  });

  it('shows the categories as they are when an order could not be saved', () => {
    open();
    access.categories.push({ id: 50, name: 'Added Elsewhere' });
    click('Move Rope up');
    expect(alert()).toBe("The order couldn't be saved. Here are the categories as they are now.");
    expect(names()).toEqual(['Yoga', 'Rope', 'Fabric', 'Added Elsewhere']);
  });

  it('says how many videos have one in use, and deletes nothing', () => {
    open();
    const remove = spyOn(access, 'deleteVideoCategory').and.callThrough();
    click('Delete Rope');
    expect(alert()).toBe('2 videos are in Rope. Move them to another category first.');
    click('Delete Fabric');
    expect(alert()).toBe('1 video is in Fabric. Move it to another category first.');
    expect(openDialog).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(names().length).toBe(3);
  });

  it('deletes an empty one after asking, and not when the answer is no', () => {
    open();
    answerDialog(false);
    click('Delete Yoga');
    expect(openDialog.calls.mostRecent().args[1].data.title).toBe('Delete Yoga?');
    expect(names()).toContain('Yoga');
    answerDialog(true);
    click('Delete Yoga');
    expect(names()).toEqual(['Rope', 'Fabric']);
    expect(status()).toBe('Deleted Yoga.');
  });

  it("says the server's count when a video was put in it meanwhile, and treats one already gone as deleted", () => {
    open();
    const yoga = access.categories[0];
    access.videos[0].category = { ...yoga };
    click('Delete Yoga');
    expect(alert()).toBe('1 video is in this category. Move it to another first.');
    expect(rows()[0]).toBe('Yoga|1 video');

    access.videos[0].category = null;
    fixture.componentInstance['load']();
    fixture.detectChanges();
    access.categories = access.categories.filter((category) => category !== yoga);
    click('Delete Yoga');
    expect(status()).toBe('Deleted Yoga.');
    expect(names()).toEqual(['Rope', 'Fabric']);
  });

  it('says when there are none, and when they could not be loaded', () => {
    open([], []);
    expect(page.textContent).toContain('No categories yet.');
    TestBed.resetTestingModule();
    open(VIDEOS, [], { status: 500 });
    expect(alert()).toBe("The categories couldn't be loaded.");
    click('Try again');
    expect(names()).toEqual(['Rope', 'Fabric']);
  });

  it('fits a 320 px page with no sideways scrolling, whatever the names', () => {
    open([{ category: { id: 1, name: 'x'.repeat(50) } }], ['y'.repeat(50)]);
    page.style.width = '320px';
    click(`Rename ${'x'.repeat(50)}`);
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });
});
