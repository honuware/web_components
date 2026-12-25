import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  numberAttribute,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HONUWARE_VIDEO_ACCESS, ManagedVideo, VideoStatus, VideoSummary } from '@honuware/ui/access';
import { ConfirmDialogComponent, ConfirmDialogData } from '@honuware/ui/foundation';
import { Observable, catchError, map, of, switchMap, throwError } from 'rxjs';

import { HwVideoChapterEditorComponent } from '../chapter-editor/video-chapter-editor.component';
import { HwVideoFilterStackComponent, VideoStackFilter, VideoStackSuggest } from '../video-filter-stack/video-filter-stack.component';
import { HwVideoFormComponent } from '../video-form/video-form.component';
import { HwVideoShareDialogComponent, HwVideoShareDialogData } from '../video-share-dialog/video-share-dialog.component';
import { VideoDateChoice, VideoStackLevel, dropUnmatchedChoices, filterVideosByStack, narrowByDate, suggestFromVideos } from '../video-stack';
import { parseVideoUrl } from '../video-url';
import { whoCanWatchLabel } from '../who-can-watch';

const STATUS_LABELS: Readonly<Record<VideoStatus, string>> = {
  ready: 'On the site',
  draft: 'Not on the site',
  archived: 'Archived',
};

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
];

/** The most the server gives in one page. */
const INSTRUCTOR_PAGE = 100;

/** A video as the library gives it, for the form and the chapter editor, which take a manager's. */
function asManaged(video: VideoSummary): ManagedVideo {
  return { status: 'ready', source_url: '', permission_ids: [], created_at: video.added_at ?? 0, updated_at: 0, ...video };
}

/**
 * Every video, with what a manager does to them: **Add video**, **Edit**,
 * **Chapters**, **Share links** and **Delete**. The server's routes need the `manage_videos`
 * permission; this doesn't hide itself, so put it on a page only managers reach.
 * The filter stack above the list narrows it by instructor, category and tag, by
 * what is new, not watched yet or saved, and by when a video was added.
 *
 * With `instructorPersonId` it is for an instructor who doesn't manage videos:
 * the videos they are an instructor of that visitors can see, each with
 * **Edit** (title, description, category and tags) and **Chapters** only.
 */
@Component({
  selector: 'hw-video-manage',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HwVideoChapterEditorComponent, HwVideoFilterStackComponent, HwVideoFormComponent, MatButtonModule, MatProgressSpinnerModule,
  ],
  templateUrl: './video-manage.component.html',
  styleUrls: ['./video-manage.component.scss'],
})
export class HwVideoManageComponent {
  /** The site's page that opens a share link. The address of a link is this, a slash and its token. */
  readonly sharePage = input('/videos/shared');
  /** The signed-in instructor's person, for one who doesn't manage videos. */
  readonly instructorPersonId = input(null, {
    transform: (value: unknown) => (value === null || value === undefined || value === '' ? null : numberAttribute(value)),
  });
  /** How many days a video counts as new: the app's setting, for the New Videos filter. */
  readonly newDays = input(5, { transform: numberAttribute });
  /** The studio's time zone, for **Date**: the app's setting, as on `hw-video-library`. */
  readonly timeZone = input('UTC');

  protected readonly videos = signal<ManagedVideo[] | null>(null);
  protected readonly loadFailed = signal(false);
  /** The form's video, null in it for a new one; no form when this is null. */
  protected readonly editing = signal<{ video: ManagedVideo | null } | null>(null);
  /** The video whose chapters are being changed. */
  protected readonly editingChapters = signal<ManagedVideo | null>(null);
  protected readonly status = signal('');
  protected readonly problem = signal('');
  protected readonly filters = signal<VideoStackFilter[]>([]);
  /** Choices taken out because an earlier filter changed. */
  protected readonly notice = signal('');
  protected readonly monthNames = MONTHS;
  private readonly pickedDate = signal<VideoDateChoice>({ year: null, month: null, day: null });
  /** Date, the last filter: what it offers, and the videos it and the others leave. */
  protected readonly byDate = computed(() => narrowByDate(
    this.narrow(this.filters().map(({ kind, picked }) => ({ kind, ids: picked.map(({ id }) => id) }))), this.pickedDate(), this.timeZone()));
  /** Saved is offered only when the videos say whether they're saved: without that it would leave none. */
  protected readonly saysSaved = computed(() => (this.videos() ?? []).some(({ saved }) => typeof saved === 'boolean'));
  /** What to say when a Saved filter leaves no videos, or empty. */
  protected readonly noneSaved = computed(() => {
    if (this.byDate().videos.length > 0 || !this.filters().some(({ kind }) => kind === 'saved')) {
      return '';
    }
    return (this.videos() ?? []).some(({ saved }) => saved) ? 'None of your saved videos match. Remove a filter to see more.'
      : "You haven't saved any of these videos. To save one, open its page on the site and choose Save.";
  });
  /** The filters' choices come from the videos listed, drafts and all, not from what visitors see. */
  protected readonly suggest: VideoStackSuggest = (left, kind, text, limit) =>
    of(suggestFromVideos(this.narrow(left), left, kind, text, limit));

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  constructor() {
    // Once the input is known, and again should it change.
    toObservable(this.instructorPersonId).pipe(takeUntilDestroyed()).subscribe(() => this.load());
  }

  protected load(): void {
    this.loadFailed.set(false);
    const instructor = this.instructorPersonId();
    const videos: Observable<ManagedVideo[]> = instructor === null ? this.access.listManagedVideos()
      // Only managers may list every video, so an instructor's come from the library's question.
      : this.videosOf(instructor, 1)
        .pipe(
          map((videos) => videos.map(asManaged)),
          // The server knows no instructor it has no video for: that is none, not a failure.
          catchError((error) => (error?.status === 400 ? of([]) : throwError(() => error))),
        );
    videos.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (videos) => this.videos.set(videos),
      error: () => {
        this.videos.set(null);
        this.loadFailed.set(true);
      },
    });
  }

  /** The instructor's videos from `page` on: the filters work on the whole list. */
  private videosOf(instructor: number, page: number): Observable<VideoSummary[]> {
    return this.access.listVideoLibraryVideos({ stack: `instructor:${instructor}` }, page, INSTRUCTOR_PAGE).pipe(
      switchMap(({ items, total }) => (items.length === 0 || page * INSTRUCTOR_PAGE >= total ? of(items)
        // A video added meanwhile moves the others on, so one can come twice.
        : this.videosOf(instructor, page + 1).pipe(
          map((rest) => [...items, ...rest.filter(({ id }) => !items.some((video) => video.id === id))])))));
  }

  protected onFiltersChange(changed: VideoStackFilter[]): void {
    const { filters, dropped } = dropUnmatchedChoices(this.videos() ?? [], changed, this.newDays());
    this.filters.set(filters);
    this.notice.set(dropped.length > 0 ? `Taken out, as no videos match now: ${dropped.join(', ')}.` : '');
  }

  /** Picks a year, a month or a day, and clears what is under it. */
  protected pickDate(part: keyof VideoDateChoice, value: string): void {
    const picked = Number(value) || null;
    const { year, month } = this.byDate().date;
    this.pickedDate.set(part === 'year' ? { year: picked, month: null, day: null }
      : part === 'month' ? { year, month: picked, day: null } : { year, month, day: picked });
  }

  private narrow(levels: VideoStackLevel[]): ManagedVideo[] {
    return filterVideosByStack(this.videos() ?? [], levels, this.newDays());
  }

  protected stateOf(video: ManagedVideo): string {
    return `${STATUS_LABELS[video.status] ?? video.status} · ${whoCanWatchLabel(video.visibility)}`;
  }

  protected open(video: ManagedVideo | null): void {
    this.clearMessages();
    this.editing.set({ video });
    this.focusAfterRender('.video-manage__form-title');
  }

  protected openChapters(video: ManagedVideo): void {
    this.clearMessages();
    this.editingChapters.set(video);
    this.focusAfterRender('.video-manage__form-title');
  }

  protected closeForm(): void {
    this.editing.set(null);
    this.editingChapters.set(null);
    this.focusAfterRender(this.instructorPersonId() === null ? '.video-manage__add' : '.video-manage__videos button');
  }

  protected onSaved(): void {
    this.status.set('Saved.');
    this.closeForm();
    this.load();
  }

  protected share(video: ManagedVideo): void {
    this.clearMessages();
    this.dialog.open<HwVideoShareDialogComponent, HwVideoShareDialogData>(HwVideoShareDialogComponent, {
      data: { video, sharePage: this.sharePage() },
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
    });
  }

  protected askToDelete(video: ManagedVideo): void {
    this.clearMessages();
    const original = parseVideoUrl(video.source_url).kind === 'file'
      ? "It doesn't delete the video file from where it is kept."
      : "It doesn't delete the video from YouTube.";
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      data: {
        title: `Delete ${video.title}?`,
        description: `This takes the video off this site, and its share links stop working. ${original}`,
        buttonText: 'Delete',
      },
      maxWidth: 'min(560px, calc(100vw - 32px))',
    }).afterClosed().subscribe((confirmed) => {
      if (confirmed) {
        this.delete(video);
      }
    });
  }

  private delete(video: ManagedVideo): void {
    this.access.deleteVideo(video.id).subscribe({
      next: () => this.onDeleted(),
      error: (error) => {
        // Somebody else deleted it first, which comes to the same.
        if (error?.status === 404) {
          this.onDeleted();
        } else {
          this.problem.set(`${video.title} couldn't be deleted. Please try again.`);
        }
      },
    });
  }

  private onDeleted(): void {
    this.status.set('Deleted.');
    this.load();
    // The button that had the focus is gone with its row.
    this.focusAfterRender('.video-manage__add');
  }

  private clearMessages(): void {
    this.status.set('');
    this.problem.set('');
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }
}
