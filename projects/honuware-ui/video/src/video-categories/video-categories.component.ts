import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { HONUWARE_VIDEO_ACCESS, VideoCategory } from '@honuware/ui/access';
import { ConfirmDialogComponent, ConfirmDialogData } from '@honuware/ui/foundation';

/**
 * The categories a video can be in: add, rename, put in order and delete. The
 * server's routes need the `manage_videos` permission; this doesn't hide itself,
 * so put it on a page only managers reach.
 */
@Component({
  selector: 'hw-video-categories',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-categories.component.html',
  styleUrls: ['./video-categories.component.scss'],
})
export class HwVideoCategoriesComponent {
  protected readonly categories = signal<VideoCategory[] | null>(null);
  protected readonly loadFailed = signal(false);
  /** The category being renamed. */
  protected readonly renaming = signal<number | null>(null);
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
    this.access.listVideoCategories().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (categories) => this.categories.set(categories),
      error: () => {
        this.categories.set(null);
        this.loadFailed.set(true);
      },
    });
  }

  protected add(event: Event, box: HTMLInputElement): void {
    event.preventDefault();
    this.clearMessages();
    if (!box.value.trim()) {
      this.problem.set('Give the category a name.');
      return;
    }
    this.access.saveVideoCategory(box.value.trim()).subscribe({
      next: () => {
        this.status.set(`Added ${box.value.trim()}.`);
        box.value = '';
        this.load();
      },
      error: (error) => this.problem.set(refusalOf(error, "The category couldn't be added. Please try again.")),
    });
  }

  protected startRenaming(category: VideoCategory): void {
    this.clearMessages();
    this.renaming.set(category.id);
    this.focusAfterRender(`[data-category="${category.id}"] input`);
  }

  protected stopRenaming(category: VideoCategory): void {
    this.renaming.set(null);
    this.focusAfterRender(`[data-category="${category.id}"] [data-action=rename]`);
  }

  protected rename(event: Event, category: VideoCategory, name: string): void {
    event.preventDefault();
    this.clearMessages();
    if (!name.trim()) {
      this.problem.set('Give the category a name.');
      return;
    }
    this.access.saveVideoCategory(name.trim(), category.id).subscribe({
      next: () => {
        this.status.set(`Renamed to ${name.trim()}.`);
        this.stopRenaming(category);
        this.load();
      },
      error: (error) => this.problem.set(refusalOf(error, `${category.name} couldn't be renamed. Please try again.`)),
    });
  }

  protected canMove(index: number, by: -1 | 1): boolean {
    return index + by >= 0 && index + by < (this.categories()?.length ?? 0);
  }

  /** Moves one up or down, and saves the whole order at once. */
  protected move(index: number, by: -1 | 1): void {
    const categories = [...(this.categories() ?? [])];
    if (!this.canMove(index, by)) {
      return;
    }
    this.clearMessages();
    const moved = categories[index];
    [categories[index], categories[index + by]] = [categories[index + by], categories[index]];
    this.categories.set(categories);
    this.focusAfterRender(`[data-category="${moved.id}"] [data-action="move${by}"]`);
    this.access.reorderVideoCategories(categories.map(({ id }) => id)).subscribe({
      next: () => this.status.set(`${moved.name} is now number ${index + by + 1} of ${categories.length}.`),
      error: () => {
        // As the server has them, which is what stays.
        this.problem.set("The order couldn't be saved. Here are the categories as they are now.");
        this.load();
      },
    });
  }

  protected askToDelete(category: VideoCategory): void {
    this.clearMessages();
    if (category.video_count > 0) {
      // The server refuses it too; this says why before anybody has to ask.
      this.problem.set(category.video_count === 1
        ? `1 video is in ${category.name}. Move it to another category first.`
        : `${category.video_count} videos are in ${category.name}. Move them to another category first.`);
      return;
    }
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      data: { title: `Delete ${category.name}?`, description: 'No video is in this category.', buttonText: 'Delete' },
      maxWidth: 'min(560px, calc(100vw - 32px))',
    }).afterClosed().subscribe((confirmed) => {
      if (confirmed) {
        this.delete(category);
      }
    });
  }

  private delete(category: VideoCategory): void {
    const done = () => {
      this.status.set(`Deleted ${category.name}.`);
      this.load();
      // The button that had the focus is gone with its row.
      this.focusAfterRender('.video-categories__add input');
    };
    this.access.deleteVideoCategory(category.id).subscribe({
      next: done,
      error: (error) => {
        if (error?.status === 404) {
          // Somebody else deleted it first, which comes to the same.
          done();
        } else {
          // A video was put in it meanwhile: the server says how many.
          this.problem.set(error?.status === 409 && typeof error.error?.detail === 'string'
            ? error.error.detail : `${category.name} couldn't be deleted. Please try again.`);
          this.load();
        }
      },
    });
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

/** What the server said was wrong with what was typed, or `otherwise`. */
export function refusalOf(error: { status?: number; error?: { detail?: unknown } } | null, otherwise: string): string {
  return error?.status === 400 && typeof error.error?.detail === 'string' ? error.error.detail : otherwise;
}
