import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HONUWARE_VIDEO_ACCESS, ManagedVideo, VideoStatus } from '@honuware/ui/access';
import { ConfirmDialogComponent, ConfirmDialogData } from '@honuware/ui/foundation';

import { HwVideoChapterEditorComponent } from '../chapter-editor/video-chapter-editor.component';
import { HwVideoFormComponent } from '../video-form/video-form.component';
import { HwVideoShareDialogComponent, HwVideoShareDialogData } from '../video-share-dialog/video-share-dialog.component';
import { parseVideoUrl } from '../video-url';
import { whoCanWatchLabel } from '../who-can-watch';

const STATUS_LABELS: Readonly<Record<VideoStatus, string>> = {
  ready: 'On the site',
  draft: 'Not on the site',
  archived: 'Archived',
};

/**
 * Every video, with what a manager does to them: **Add video**, **Edit**,
 * **Chapters**, **Share links** and **Delete**. The server's routes need the `manage_videos`
 * permission; this doesn't hide itself, so put it on a page only managers reach.
 */
@Component({
  selector: 'hw-video-manage',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwVideoChapterEditorComponent, HwVideoFormComponent, MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './video-manage.component.html',
  styleUrls: ['./video-manage.component.scss'],
})
export class HwVideoManageComponent {
  /** The site's page that opens a share link. The address of a link is this, a slash and its token. */
  readonly sharePage = input('/videos/shared');

  protected readonly videos = signal<ManagedVideo[] | null>(null);
  protected readonly loadFailed = signal(false);
  /** The form's video, null in it for a new one; no form when this is null. */
  protected readonly editing = signal<{ video: ManagedVideo | null } | null>(null);
  /** The video whose chapters are being changed. */
  protected readonly editingChapters = signal<ManagedVideo | null>(null);
  protected readonly status = signal('');
  protected readonly problem = signal('');

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loadFailed.set(false);
    this.access.listManagedVideos().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (videos) => this.videos.set(videos),
      error: () => {
        this.videos.set(null);
        this.loadFailed.set(true);
      },
    });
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
    this.focusAfterRender('.video-manage__add');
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
