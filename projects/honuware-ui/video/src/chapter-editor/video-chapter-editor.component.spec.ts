import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ManagedVideo, VideoChapter } from '@honuware/ui/access';
import { FakeVideoMedia, MockVideoAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Subject } from 'rxjs';

import { HONUWARE_VIDEO_MEDIA } from '../player/video-media';
import { HwVideoChapterEditorComponent } from './video-chapter-editor.component';

describe('HwVideoChapterEditorComponent', () => {
  let access: MockVideoAccess;
  let media: FakeVideoMedia;
  let fixture: ComponentFixture<HwVideoChapterEditorComponent>;
  let page: HTMLElement;
  let saved: number;

  function open(chapters: Partial<VideoChapter>[] = [], video: Partial<ManagedVideo> = {}, failure: { status: number } | null = null): void {
    media = new FakeVideoMedia();
    TestBed.configureTestingModule({
      imports: [HwVideoChapterEditorComponent],
      providers: [
        provideHonuwareAccessMock({
          video: { videos: [{ id: 7, status: 'draft', duration_ms: 120_000, ...video }], chapters: { 7: chapters }, isManager: true },
        }, (mocks) => (access = mocks.video)),
        { provide: HONUWARE_VIDEO_MEDIA, useValue: media },
      ],
    });
    access.failNextWith = failure;
    fixture = TestBed.createComponent(HwVideoChapterEditorComponent);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('video', access.videos[0]);
    saved = 0;
    fixture.componentInstance.saved.subscribe(() => saved++);
    fixture.detectChanges();
    media.youTube?.load({ duration: 120 });
    fixture.detectChanges();
  }

  const rows = () => Array.from(page.querySelectorAll('.chapter-editor__rows li'));
  const button = (text: string, within: Element = page) =>
    Array.from(within.querySelectorAll('button')).find((one) => one.textContent!.trim() === text)!;
  const click = (text: string, within: Element = page) => {
    button(text, within).click();
    fixture.detectChanges();
  };
  const title = (row: number) => rows()[row].querySelector('input')!;
  const kind = (row: number) => rows()[row].querySelector('select')!;
  const type = (row: number, text: string) => {
    title(row).value = text;
    title(row).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const times = () => rows().map((row) => row.querySelectorAll('button')[1].textContent!.trim());
  const problem = () => page.querySelector('[role=alert]')?.textContent ?? '';
  const playTo = (seconds: number) => {
    media.youTube.playTo(seconds);
    fixture.detectChanges();
  };
  function savedChapters(): VideoChapter[] {
    let chapters: VideoChapter[] = [];
    access.getVideo(7).subscribe((video) => (chapters = video.chapters));
    return chapters;
  }

  it("opens with the video and its chapters, a draft's too", () => {
    open([{ start_ms: 0, title: 'Hello' }, { start_ms: 65_000, title: 'Entry', kind_id: 3 }]);
    expect(page.querySelector('hw-video-player')).not.toBeNull();
    expect(times()).toEqual(['0:00', '1:05']);
    expect(title(1).value).toBe('Entry');
    expect(kind(1).selectedOptions[0].textContent).toBe('Demo');
    expect(kind(0).selectedOptions[0].textContent).toBe('None');
    expect(Array.from(kind(0).options).map((option) => option.textContent))
      .toEqual(['None', 'Explanation', 'Breakdown', 'Demo', 'Practice', 'Q&A']);
  });

  it('adds a chapter where the video is, in its place, ready for its title', async () => {
    open([{ start_ms: 0, title: 'Hello' }, { start_ms: 65_000, title: 'Entry' }]);
    document.body.appendChild(page);
    playTo(30.25);
    click('Add chapter here');
    await fixture.whenStable();
    expect(times()).toEqual(['0:00', '0:30', '1:05']);
    expect(document.activeElement).toBe(title(1));
    type(1, ' Grip ');
    kind(1).value = '2';
    kind(1).dispatchEvent(new Event('change'));
    click('Save');
    expect(saved).toBe(1);
    expect(savedChapters().map(({ start_ms, title: name, kind: of }) => [start_ms, name, of]))
      .toEqual([[0, 'Hello', null], [30_250, 'Grip', 'Breakdown'], [65_000, 'Entry', null]]);
  });

  it('refuses a second chapter at one moment, and one where the video ends', () => {
    open([{ start_ms: 5000, title: 'Hello' }]);
    playTo(5);
    click('Add chapter here');
    expect(problem()).toBe('There is a chapter here already.');
    playTo(120);
    click('Add chapter here');
    expect(problem()).toBe("A chapter can't start where the video ends.");
    expect(rows().length).toBe(1);
  });

  it('nudges a start by a second, and the video goes with it', () => {
    open([{ start_ms: 10_000, title: 'Hello' }]);
    click('+1 s');
    click('+1 s');
    expect(times()).toEqual(['0:12']);
    expect(media.youTube.info.currentTime).toBe(12);
    click('−1 s');
    expect(times()).toEqual(['0:11']);
    click('Save');
    expect(savedChapters()[0].start_ms).toBe(11_000);
  });

  it('nudges no further than the video or the chapters beside it', () => {
    open([{ start_ms: 500, title: 'Hello' }, { start_ms: 2000, title: 'Grip' }, { start_ms: 119_500, title: 'Entry' }]);
    click('−1 s', rows()[0]);
    expect(times()[0]).toBe('0:00');
    click('−1 s', rows()[0]);
    expect(problem()).toBe('That is as early as it can start.');
    click('−1 s', rows()[1]);
    click('−1 s', rows()[1]);
    expect(problem()).toBe('It would run into the chapter beside it.');
    click('+1 s', rows()[2]);
    expect(problem()).toBe('That is as late as it can start.');
    expect(times()).toEqual(['0:00', '0:01', '1:59']);
  });

  it('goes to a chapter when its time is pressed', () => {
    open([{ start_ms: 65_000, title: 'Entry' }]);
    click('1:05');
    expect(media.youTube.info.currentTime).toBe(65);
  });

  it('removes a chapter, and saves none at all', async () => {
    open([{ start_ms: 0, title: 'Hello' }]);
    document.body.appendChild(page);
    click('Remove');
    await fixture.whenStable();
    expect(page.textContent).toContain('No chapters yet.');
    expect(document.activeElement).toBe(button('Add chapter here'));
    click('Save');
    expect(savedChapters()).toEqual([]);
  });

  it('asks for a missing title before it saves', async () => {
    open([{ start_ms: 0, title: 'Hello' }]);
    document.body.appendChild(page);
    type(0, '  ');
    click('Save');
    await fixture.whenStable();
    expect(problem()).toBe('Give every chapter a title.');
    expect(title(0).getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(title(0));
    expect(saved).toBe(0);
    type(0, 'Hello');
    expect(problem()).toBe('');
  });

  it('keeps everything typed when the server refuses, and marks the chapter it means', () => {
    // The page was opened before somebody gave the video a shorter length.
    open([{ start_ms: 0, title: 'Hello' }, { start_ms: 65_000, title: 'Entry' }]);
    type(1, 'A better name');
    access.videos[0] = { ...access.videos[0], duration_ms: 60_000 };
    click('Save');
    expect(problem()).toBe("A chapter can't start after the video ends.");
    expect(title(1).getAttribute('aria-invalid')).toBe('true');
    expect(title(1).value).toBe('A better name');

    access.failNextWith = { status: 500 };
    click('Save');
    expect(problem()).toBe("The chapters couldn't be saved. Please try again.");
    access.videos = [];
    click('Save');
    expect(problem()).toBe("This video has been deleted, so its chapters can't be saved.");
    expect(title(1).value).toBe('A better name');
    expect(saved).toBe(0);
  });

  it('sends one save at a time', () => {
    open([{ start_ms: 0, title: 'Hello' }]);
    const answer = new Subject<void>();
    const save = spyOn(access, 'saveVideoChapters').and.returnValue(answer);
    click('Save');
    click('Save');
    expect(save).toHaveBeenCalledTimes(1);
    answer.next();
    expect(saved).toBe(1);
  });

  it('keeps the kinds the chapters have when the list of kinds fails', () => {
    open([{ start_ms: 0, title: 'Hello', kind_id: 3 }]);
    spyOn(access, 'listVideoChapterKinds').and.callFake(() => {
      access.failNextWith = { status: 500 };
      return MockVideoAccess.prototype.listVideoChapterKinds.call(access);
    });
    const again = TestBed.createComponent(HwVideoChapterEditorComponent);
    again.componentRef.setInput('video', access.videos[0]);
    again.detectChanges();
    const list = (again.nativeElement as HTMLElement).querySelector<HTMLSelectElement>('.chapter-editor__rows select')!;
    expect(Array.from(list.options).map((option) => option.textContent)).toEqual(['None', 'Demo']);
    expect(list.selectedOptions[0].textContent).toBe('Demo');
  });

  it('says when it could not be loaded, and tries again', () => {
    open([{ start_ms: 0, title: 'Hello' }], {}, { status: 500 });
    expect(problem()).toBe("The chapters couldn't be loaded.");
    click('Try again');
    expect(rows().length).toBe(1);
  });

  it('saves nothing on Cancel, also when it could not be loaded', () => {
    for (const failure of [null, { status: 500 }]) {
      TestBed.resetTestingModule();
      open([{ start_ms: 0, title: 'Hello' }], {}, failure);
      let cancelled = 0;
      fixture.componentInstance.cancelled.subscribe(() => cancelled++);
      click('Cancel');
      expect(cancelled).toBe(1);
      expect(saved).toBe(0);
    }
  });

  it('fits a 320 px page with no sideways scrolling, whatever the title', () => {
    open([{ start_ms: 0, title: 'x'.repeat(200) }]);
    page.style.width = '320px';
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });
});
