import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatSlideToggleHarness } from '@angular/material/slide-toggle/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FkPickerComponent } from '@honuware/ui/controls';
import { FkOptionsResponse, HONUWARE_CRUD_ACCESS, InstructorVideoInput, ManagedVideo, VideoInput, VideoVisibility } from '@honuware/ui/access';
import { MockVideoAccess, MockVideoAccessOptions, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { By } from '@angular/platform-browser';
import { Subject, of, throwError } from 'rxjs';

import { VIDEO_URL_HELP } from '../video-url';
import { HwVideoFormComponent } from './video-form.component';

const LINK = 'https://youtu.be/dQw4w9WgXcQ';

describe('HwVideoFormComponent', () => {
  let access: MockVideoAccess;
  let fixture: ComponentFixture<HwVideoFormComponent>;
  let page: HTMLElement;
  let loader: HarnessLoader;
  let saved: number[];

  function open(video: Partial<ManagedVideo> | null = null, extra: MockVideoAccessOptions = {}, instructorMode = false): void {
    TestBed.configureTestingModule({
      imports: [HwVideoFormComponent, NoopAnimationsModule],
      providers: [provideHonuwareAccessMock({
        video: { videos: video ? [video] : [], ...extra },
        crud: {
          schema: {
            root_tables: [], nested_tables: [], tables: [],
            display_templates: { permissions: '{name}' }, fk_picker_preload_threshold: 50,
          },
          seedRows: { permissions: [{ id: '4', name: 'gold' }, { id: '9', name: 'staff_access' }] },
        },
      }, (mocks) => (access = mocks.video))],
    });
    fixture = TestBed.createComponent(HwVideoFormComponent);
    page = fixture.nativeElement;
    loader = TestbedHarnessEnvironment.loader(fixture);
    saved = [];
    fixture.componentInstance.saved.subscribe((id) => saved.push(id));
    if (video) {
      fixture.componentRef.setInput('video', access.videos[0]);
    }
    fixture.componentRef.setInput('instructorMode', instructorMode);
    fixture.detectChanges();
  }

  const field = (name: string) => page.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[formControlName="${name}"]`)!;
  const errors = () => Array.from(page.querySelectorAll('mat-error, [role=alert]')).map((error) => error.textContent!.trim());
  const button = (name: string) =>
    Array.from(page.querySelectorAll('button')).find((candidate) => candidate.textContent!.trim() === name)!;

  function type(name: string, value: string): void {
    field(name).value = value;
    field(name).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function save(): void {
    button('Save').click();
    fixture.detectChanges();
  }

  // A browser takes the focus from a disabled button only when it next draws the page.
  const drawn = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));

  async function chooseWhoCanWatch(label: string): Promise<void> {
    await (await loader.getHarness(MatSelectHarness.with({ selector: '[formControlName=visibility]' }))).clickOptions({ text: label });
  }

  function choosePermission(id: string): void {
    fixture.debugElement.query(By.directive(FkPickerComponent)).componentInstance.valueChanged.emit(id);
    fixture.detectChanges();
  }

  it('has the labels the walkthroughs use', () => {
    open();
    const labels = Array.from(page.querySelectorAll('mat-label, mat-slide-toggle, button[type=submit]'))
      .map((label) => label.textContent!.trim());
    expect(labels).toEqual(['Title', 'Video link', 'Description', 'Category', 'Add a tag', 'Show on the site', 'Who can watch', 'Save']);
  });

  it('adds a video off the site and for managers, until told otherwise', () => {
    open();
    type('title', ' Foot Locks ');
    type('link', ` ${LINK} `);
    type('description', 'Two ways in.');
    const create = spyOn(access, 'createVideo').and.callThrough();
    save();
    expect(create.calls.mostRecent().args[0]).toEqual({
      title: 'Foot Locks',
      description: 'Two ways in.',
      source_url: LINK,
      status: 'draft',
      visibility: 'private',
      permission_ids: [],
      duration_ms: null,
      category_id: null,
      tag_names: [],
      instructor_person_ids: [],
    });
    expect(saved).toEqual([access.videos[0].id]);
  });

  it('puts it on the site with Show on the site', async () => {
    open();
    type('title', 'Foot Locks');
    type('link', LINK);
    await (await loader.getHarness(MatSlideToggleHarness)).check();
    save();
    expect(access.videos[0].status).toBe('ready');
  });

  const choices: [string, VideoVisibility][] = [
    ['Only managers', 'private'],
    ['Anyone with a share link', 'link'],
    ['Anyone signed in', 'signed_in'],
    ['People with a permission', 'permission'],
    ['Everyone', 'public'],
  ];

  it('offers just those choices for who can watch', async () => {
    open();
    const select = await loader.getHarness(MatSelectHarness.with({ selector: '[formControlName=visibility]' }));
    await select.open();
    const offered = await Promise.all((await select.getOptions()).map((option) => option.getText()));
    expect(offered).toEqual(choices.map(([label]) => label));
  });

  for (const [label, visibility] of choices) {
    it(`sends ${visibility} for "${label}"`, async () => {
      open();
      type('title', 'Foot Locks');
      type('link', LINK);
      await chooseWhoCanWatch(label);
      if (visibility === 'permission') {
        choosePermission('9');
      }
      save();
      expect(access.videos[0].visibility).toBe(visibility);
      expect(access.videos[0].permission_ids).toEqual(visibility === 'permission' ? [9] : []);
    });
  }

  it('checks the link as it is typed', () => {
    open();
    expect(errors()).toEqual([]);
    expect(page.querySelector('mat-hint')!.textContent).toBe(VIDEO_URL_HELP);
    type('link', 'https://example.com/video');
    expect(errors()).toEqual([VIDEO_URL_HELP]);
    type('link', LINK);
    expect(errors()).toEqual([]);
  });

  it('sends nothing until what is wrong is put right, and goes to the first problem', async () => {
    open();
    const create = spyOn(access, 'createVideo').and.callThrough();
    document.body.appendChild(page);
    save();
    await fixture.whenStable();
    expect(errors()).toEqual(['Give the video a title.', VIDEO_URL_HELP]);
    expect(document.activeElement).toBe(field('title'));
    type('title', 'x'.repeat(201));
    type('description', 'y'.repeat(5001));
    expect(errors()[0]).toContain('200 characters at most');
    expect(errors()[2]).toContain('5000 characters at most');
    // An emoji is one character to the server.
    type('title', '😀'.repeat(200));
    expect(errors()[0]).toBe(VIDEO_URL_HELP);
    expect(create).not.toHaveBeenCalled();
  });

  it('keeps everything typed when the server refuses it, with its words beside the field', async () => {
    open();
    type('title', 'Foot Locks');
    type('link', LINK);
    type('description', 'Two ways in.');
    await chooseWhoCanWatch('Everyone');
    for (const [name, detail] of [['title', 'The title has a character that can\'t be saved.'], ['source_url', 'Not that one.']]) {
      access.failNextWith = { status: 400, error: { status: 400, detail, field: name } };
      save();
      expect(errors()).toEqual([detail]);
      expect([field('title').value, field('link').value, field('description').value])
        .toEqual(['Foot Locks', LINK, 'Two ways in.']);
      const control = name === 'title' ? 'title' : 'link';
      type(control, field(control).value);
      expect(errors()).toEqual([]);
    }
    expect(saved).toEqual([]);
    save();
    expect(saved.length).toBe(1);
    expect(access.videos[0].visibility).toBe('public');
  });

  it('keeps everything typed when the save fails outright', () => {
    open();
    type('title', 'Foot Locks');
    type('link', LINK);
    access.failNextWith = { status: 500 };
    save();
    expect(errors()).toEqual(["The video couldn't be saved. Please try again."]);
    expect(field('title').value).toBe('Foot Locks');
    expect(button('Save').getAttribute('aria-disabled')).toBeNull();
    save();
    expect(errors()).toEqual([]);
    expect(saved.length).toBe(1);
  });

  it('leaves the focus on Save when a slow save fails', async () => {
    open();
    document.body.appendChild(page);
    type('title', 'Foot Locks');
    type('link', LINK);
    const answer = new Subject<number>();
    spyOn(access, 'createVideo').and.returnValue(answer);
    button('Save').focus();
    save();
    await drawn();
    expect(document.activeElement).withContext('while it waits').toBe(button('Save'));
    answer.error({ status: 500 });
    fixture.detectChanges();
    expect(errors()).toEqual(["The video couldn't be saved. Please try again."]);
    await drawn();
    expect(document.activeElement).toBe(button('Save'));
  });

  it('saves once, however often Save is pressed while it waits', () => {
    open();
    type('title', 'Foot Locks');
    type('link', LINK);
    const answer = new Subject<number>();
    const create = spyOn(access, 'createVideo').and.returnValue(answer);
    save();
    expect([button('Save').getAttribute('aria-disabled'), button('Cancel').disabled]).toEqual(['true', true]);
    save();
    // Enter in a field submits without the button.
    page.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(create).toHaveBeenCalledTimes(1);

    answer.next(7);
    answer.complete();
    fixture.detectChanges();
    expect(saved).toEqual([7]);
    expect([button('Save').getAttribute('aria-disabled'), button('Cancel').disabled]).toEqual([null, false]);
  });

  it('shows the video it is given, and sends back what it does not show', () => {
    open({
      id: 7, title: 'Foot Locks', source_url: LINK, description: 'Two ways in.',
      visibility: 'permission', permission_ids: [4], duration_ms: 65000,
    });
    expect([field('title').value, field('link').value, field('description').value])
      .toEqual(['Foot Locks', LINK, 'Two ways in.']);
    expect(page.querySelector('.video-form__chosen')!.textContent).toContain('gold');
    const update = spyOn(access, 'updateVideo').and.callThrough();
    save();
    const [id, sent] = update.calls.mostRecent().args as [number, VideoInput];
    expect(id).toBe(7);
    expect([sent.status, sent.visibility, sent.permission_ids, sent.duration_ms])
      .toEqual(['ready', 'permission', [4], 65000]);
    expect(saved).toEqual([7]);
  });

  it("forgets the old video's length when the link changes", () => {
    open({ source_url: LINK, duration_ms: 65000 });
    type('link', 'https://youtu.be/aqz-KE-bpKQ');
    save();
    expect(access.videos[0].duration_ms).toBeNull();
  });

  it('leaves an archived video archived unless it is put on the site', async () => {
    open({ status: 'archived' });
    save();
    expect(access.videos[0].status).toBe('archived');
    await (await loader.getHarness(MatSlideToggleHarness)).check();
    save();
    expect(access.videos[0].status).toBe('ready');
  });

  it('says when somebody else has deleted the video', () => {
    open({ id: 7 });
    access.videos = [];
    save();
    expect(errors()).toEqual(["This video has been deleted, so it can't be saved."]);
  });

  describe('People with a permission', () => {
    it('takes several with the picker, names them, and drops one', async () => {
      open();
      type('title', 'Foot Locks');
      type('link', LINK);
      expect(page.querySelector('hw-fk-picker')).toBeNull();
      await chooseWhoCanWatch('People with a permission');
      expect(page.querySelector('hw-fk-picker mat-label')!.textContent).toBe('Permissions');
      choosePermission('4');
      choosePermission('9');
      choosePermission('9');
      const chosen = () => Array.from(page.querySelectorAll('.video-form__chosen li > span')).map((name) => name.textContent);
      expect(chosen()).toEqual(['gold', 'staff_access']);
      page.querySelector<HTMLButtonElement>('button[aria-label="Remove gold"]')!.click();
      fixture.detectChanges();
      expect(chosen()).toEqual(['staff_access']);
      save();
      expect(access.videos[0].permission_ids).toEqual([9]);
    });

    it('lists what the server finds, though its answer takes a while', fakeAsync(() => {
      open({ visibility: 'permission', permission_ids: [4] });
      const answer = new Subject<FkOptionsResponse>();
      spyOn(TestBed.inject(HONUWARE_CRUD_ACCESS), 'getFkOptions').and.returnValue(answer);
      const offered = () => Array.from(document.querySelectorAll('.mat-mdc-autocomplete-panel mat-option'))
        .map((option) => option.textContent!.trim());
      const search = page.querySelector<HTMLInputElement>('hw-fk-picker input')!;
      search.dispatchEvent(new Event('focusin'));
      fixture.detectChanges();
      tick();
      expect(offered()).toEqual(['gold', 'staff_access']);

      search.value = 'staff';
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      tick(300);
      fixture.detectChanges();
      tick(80);
      answer.next({ total_count: 1, options: [{ value: '9', display: 'staff_access' }] });
      fixture.detectChanges();
      expect(offered()).toEqual(['staff_access']);
    }));

    it('keeps the focus beside the picker as permissions come and go', async () => {
      open({ visibility: 'permission', permission_ids: [4] });
      document.body.appendChild(page);
      choosePermission('9');
      await fixture.whenStable();
      expect(document.activeElement).toBe(page.querySelector('button[aria-label="Remove staff_access"]'));
      page.querySelector<HTMLButtonElement>('button[aria-label="Remove staff_access"]')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(page.querySelector('hw-fk-picker input'));
    });

    it('shows and saves their numbers when their names cannot be loaded', async () => {
      open();
      spyOn(TestBed.inject(HONUWARE_CRUD_ACCESS), 'resolveFkDisplay').and.returnValue(throwError(() => ({ status: 403 })));
      type('title', 'Foot Locks');
      type('link', LINK);
      await chooseWhoCanWatch('People with a permission');
      choosePermission('9');
      expect(page.querySelector('.video-form__chosen li > span')!.textContent).toBe('Permission 9');
      save();
      expect(access.videos[0].permission_ids).toEqual([9]);
    });

    it('needs at least one', async () => {
      open();
      type('title', 'Foot Locks');
      type('link', LINK);
      await chooseWhoCanWatch('People with a permission');
      save();
      expect(errors()).toEqual(['Choose at least one permission that can watch.']);
      choosePermission('4');
      expect(errors()).toEqual([]);
    });

    it('shows what the server says about them', () => {
      open({ visibility: 'permission', permission_ids: [77] });
      access.failNextWith = {
        status: 400, error: { status: 400, field: 'permission_ids', detail: "One of the permissions doesn't exist." },
      };
      save();
      expect(errors()).toEqual(["One of the permissions doesn't exist."]);
    });

    it('sends none with any other choice, though it remembers them', async () => {
      open({ visibility: 'permission', permission_ids: [4] });
      await chooseWhoCanWatch('Everyone');
      save();
      expect(access.videos[0].permission_ids).toEqual([]);
      await chooseWhoCanWatch('People with a permission');
      expect(page.querySelector('.video-form__chosen')!.textContent).toContain('gold');
    });
  });

  describe('how a video is filed', () => {
    const JENN = { person_id: 3, name: 'Jenn Bruyer' };
    const PJ = { person_id: 4, name: 'PJ Perry' };
    const ROPE = { id: 1, name: 'Rope' };
    const HANDSTAND = { id: 7, name: 'Handstand' };
    const OTHERS: Partial<ManagedVideo>[] = [
      { id: 1, instructors: [JENN, PJ], category: ROPE, tags: [HANDSTAND, { id: 8, name: 'Beginner Handstand Progression' }] },
      { id: 2, tags: [HANDSTAND] },
    ];
    const FILED: Partial<ManagedVideo> = { id: 9, title: 'Foot Locks', source_url: LINK, instructors: [PJ], category: ROPE, tags: [HANDSTAND] };
    const boxes = () => Array.from(page.querySelectorAll<HTMLInputElement>('.video-form__instructors input'));
    const tagBox = () => page.querySelector<HTMLInputElement>('.video-form__tag-text')!;
    const offered = () => Array.from(page.querySelectorAll('.video-form__tag-choices button')).map((choice) => choice.textContent!.trim());
    const tags = () => Array.from(page.querySelectorAll('ul[aria-label="Tags of this video"] li > span')).map((tag) => tag.textContent);
    function typeTag(text: string): void {
      tagBox().value = text;
      tagBox().dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }
    function chooseTag(name: string): void {
      Array.from(page.querySelectorAll<HTMLButtonElement>('.video-form__tag-choices button'))
        .find((choice) => choice.textContent!.trim() === name)!.click();
      fixture.detectChanges();
    }
    const category = () => loader.getHarness(MatSelectHarness.with({ selector: ':not([formControlName])' }));

    it('stops at 30 tags, and says so beside them', () => {
      open(FILED as ManagedVideo, { videos: OTHERS });
      for (let added = 1; added < 30; added++) {
        typeTag(`Tag ${added}`);
        chooseTag(`Add "Tag ${added}"`);
      }
      expect(tags().length).toBe(30);
      typeTag('One more');
      chooseTag('Add "One more"');
      expect(tags().length).toBe(30);
      expect(page.querySelector('.video-form__tags [role=alert]')!.textContent).toBe('A video has 30 tags at most.');
    });

    it('shows beside the tags what the server finds wrong with them', () => {
      open(FILED as ManagedVideo, { videos: OTHERS });
      access.failNextWith = { status: 400, error: { field: 'tag_names', detail: 'A tag needs a name.' } };
      save();
      fixture.detectChanges();
      expect(page.querySelector('.video-form__tags [role=alert]')!.textContent).toBe('A tag needs a name.');
    });

    it('adds a video with its instructors, one category or none, and tags', async () => {
      open(null, { videos: OTHERS, categories: ['Fabric'] });
      type('title', 'Foot Locks');
      type('link', LINK);
      expect(page.querySelector('.video-form__instructors legend')!.textContent).toBe('Instructors');
      expect(Array.from(page.querySelectorAll('.video-form__instructors label')).map((label) => label.textContent!.trim()))
        .toEqual(['Jenn Bruyer', 'PJ Perry']);
      boxes()[1].click();
      const select = await category();
      await select.open();
      expect(await Promise.all((await select.getOptions()).map((option) => option.getText()))).toEqual(['None', 'Fabric', 'Rope']);
      await select.clickOptions({ text: 'Rope' });
      typeTag('hand');
      chooseTag('Handstand');
      typeTag('Wrist Care');
      chooseTag('Add "Wrist Care"');
      expect(tags()).toEqual(['Handstand', 'Wrist Care']);
      const create = spyOn(access, 'createVideo').and.callThrough();
      save();
      expect(create.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
        instructor_person_ids: [4], category_id: 1, tag_names: ['Handstand', 'Wrist Care'],
      }));
      const made = access.videos[0];
      expect([made.instructors, made.category, made.tags.map((tag) => tag.name)]).toEqual([[PJ], ROPE, ['Handstand', 'Wrist Care']]);
    });

    it('suggests existing tags first, and offers Add only for a name no tag has', () => {
      open(null, { videos: OTHERS });
      expect(page.querySelector('.video-form__tag-choices')).toBeNull();
      typeTag('hand');
      expect(offered()).toEqual(['Handstand', 'Beginner Handstand Progression', 'Add "hand"']);
      // The same name, however it's capitalised, is the tag that is there.
      typeTag(' handstand ');
      expect(offered()).toEqual(['Handstand', 'Beginner Handstand Progression']);
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      tagBox().dispatchEvent(enter);
      fixture.detectChanges();
      expect(enter.defaultPrevented).toBeTrue();
      expect(tags()).toEqual(['Handstand']);
      expect(tagBox().value).toBe('');
      // One the video already has isn't offered again, or added twice.
      typeTag('HANDSTAND');
      expect(offered()).toEqual(['Beginner Handstand Progression']);
      tagBox().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      fixture.detectChanges();
      expect(tags()).toEqual(['Handstand']);
    });

    it('sends a tag that was typed and not yet added, and refuses one too long', () => {
      open(null, { videos: OTHERS });
      type('title', 'Foot Locks');
      type('link', LINK);
      typeTag('x'.repeat(51));
      const create = spyOn(access, 'createVideo').and.callThrough();
      save();
      expect(create).not.toHaveBeenCalled();
      expect(errors()).toEqual(['A tag is 50 characters at most.']);
      typeTag('handstand');
      save();
      expect((create.calls.mostRecent().args[0] as VideoInput).tag_names).toEqual(['Handstand']);
    });

    it('shows how the video is filed, and takes a tag, the category and an instructor off', async () => {
      open(FILED, { videos: [...OTHERS, FILED] });
      expect(boxes().map((box) => box.checked)).toEqual([false, true]);
      expect(await (await category()).getValueText()).toBe('Rope');
      expect(tags()).toEqual(['Handstand']);
      boxes()[1].click();
      await (await category()).clickOptions({ text: 'None' });
      button('Remove').click();
      fixture.detectChanges();
      save();
      const changed = access.videos[0];
      expect([changed.instructors, changed.category, changed.tags]).toEqual([[], null, []]);
    });

    it('shows an instructor of the video who can no longer be chosen, to be taken off', () => {
      const choices = spyOn(MockVideoAccess.prototype, 'listVideoInstructorChoices').and.returnValue(of([JENN]));
      open({ ...FILED, instructors: [JENN, PJ] });
      const names = () => Array.from(page.querySelectorAll('.video-form__instructors label')).map((label) => label.textContent!.trim());
      expect(names()).toEqual(['Jenn Bruyer', 'PJ Perry']);
      expect(boxes().map((box) => box.checked)).toEqual([true, true]);
      boxes()[1].click();
      fixture.detectChanges();
      // Still there, so that it can be undone.
      expect(names()).toEqual(['Jenn Bruyer', 'PJ Perry']);
      save();
      expect(access.videos[0].instructors).toEqual([JENN]);

      // The same when nobody at all can be chosen.
      choices.and.returnValue(of([]));
      fixture.destroy();
      TestBed.resetTestingModule();
      open(FILED);
      expect(names()).toEqual(['PJ Perry']);
    });

    it('leaves alone what it could not load the choices for', () => {
      TestBed.resetTestingModule();
      open(FILED, { videos: [...OTHERS, FILED] });
      fixture.destroy();
      const failing = () => throwError(() => ({ status: 500 }));
      spyOn(access, 'listVideoCategories').and.callFake(failing);
      spyOn(access, 'listVideoInstructorChoices').and.callFake(failing);
      fixture = TestBed.createComponent(HwVideoFormComponent);
      page = fixture.nativeElement;
      fixture.componentRef.setInput('video', access.videos[0]);
      fixture.detectChanges();
      expect(page.querySelector('.video-form__instructors')).toBeNull();
      expect(page.textContent).not.toContain('Category');
      const update = spyOn(access, 'updateVideo').and.callThrough();
      save();
      const sent = update.calls.mostRecent().args[1] as VideoInput;
      expect('category_id' in sent || 'instructor_person_ids' in sent).toBeFalse();
      expect([access.videos[0].instructors, access.videos[0].category]).toEqual([[PJ], ROPE]);
    });

    it('shows an instructor only what they may change, and sends only that', async () => {
      open(FILED, { videos: [...OTHERS, FILED] }, true);
      const labels = Array.from(page.querySelectorAll('mat-label, mat-slide-toggle, legend, button[type=submit]'))
        .map((label) => label.textContent!.trim());
      expect(labels).toEqual(['Title', 'Description', 'Category', 'Add a tag', 'Save']);
      type('title', 'Foot Locks, slowly');
      await (await category()).clickOptions({ text: 'None' });
      typeTag('Beginner');
      chooseTag('Beginner Handstand Progression');
      const update = spyOn(access, 'updateVideo').and.callThrough();
      save();
      expect(update.calls.mostRecent().args).toEqual([9, {
        title: 'Foot Locks, slowly', description: '', category_id: null, tag_names: ['Handstand', 'Beginner Handstand Progression'],
      } as InstructorVideoInput]);
      expect(saved).toEqual([9]);
      // What isn't theirs is as it was.
      expect([access.videos[0].source_url, access.videos[0].instructors]).toEqual([LINK, [PJ]]);
    });

    it('tells an instructor what they may change when the server refuses the save', () => {
      open(FILED, {}, true);
      spyOn(access, 'updateVideo').and.returnValue(throwError(() => ({ status: 403, error: { detail: 'Only someone who manages videos can change status.' } })));
      save();
      expect(errors()).toEqual(['You can change only the title, description, category and tags of this video.']);
    });
  });

  it('cancels', () => {
    open();
    let cancelled = false;
    fixture.componentInstance.cancelled.subscribe(() => (cancelled = true));
    button('Cancel').click();
    expect(cancelled).toBeTrue();
  });

  it('fits a 320 px page with no sideways scrolling', () => {
    open({ visibility: 'permission', permission_ids: [4], title: 'x'.repeat(200) });
    document.body.appendChild(page);
    page.style.width = '320px';
    type('link', 'https://example.com/video');
    // A theme places the select's arrow, and this page has none.
    page.querySelectorAll('.mat-mdc-select-arrow').forEach((arrow) => arrow.remove());
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });
});
