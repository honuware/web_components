import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, booleanAttribute, inject, input, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { HONUWARE_VIDEO_ACCESS, VideoNamedId, VideoTag, VideoTagVideo, VideoTagVideos } from '@honuware/ui/access';
import { ConfirmDialogComponent, ConfirmDialogData } from '@honuware/ui/foundation';

import { refusalOf } from '../video-categories/video-categories.component';

/** A tag's videos while they are being put in order. */
interface TagOrder {
  tag: VideoNamedId;
  /** Whether the tag keeps an order already. */
  kept: boolean;
  inOrder: VideoTagVideo[];
  /** Not in the order: they come after the others, newest first. */
  rest: VideoTagVideo[];
}

/**
 * The tags videos have: rename, merge and delete, each with how many videos have
 * it, and **Put in order**, which lists a tag's videos to drag or to move with
 * buttons. An instructor may order a tag's videos but not change the tags, so
 * give them this with `canManage` false.
 */
@Component({
  selector: 'hw-video-tags',
  standalone: true,
  imports: [CdkDrag, CdkDragHandle, CdkDropList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-tags.component.html',
  styleUrls: ['./video-tags.component.scss'],
})
export class HwVideoTagsComponent {
  /** Rename, Merge and Delete are offered. The server wants the `manage_videos` permission for them. */
  readonly canManage = input(true, { transform: booleanAttribute });

  protected readonly tags = signal<VideoTag[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly renaming = signal<number | null>(null);
  protected readonly merging = signal<number | null>(null);
  /** The tag whose videos are being put in order, in place of the list of tags. */
  protected readonly ordering = signal<TagOrder | null>(null);
  /** Stands for the order that is on its way to the server from the page that is open. */
  protected readonly sending = signal<object | null>(null);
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
    this.access.listVideoTags().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (tags) => this.tags.set(tags),
      error: () => {
        this.tags.set(null);
        this.loadFailed.set(true);
      },
    });
  }

  protected others(tag: VideoTag): VideoTag[] {
    return (this.tags() ?? []).filter((other) => other.id !== tag.id);
  }

  protected countOf(tag: VideoTag): string {
    return tag.video_count === 1 ? '1 video' : `${tag.video_count} videos`;
  }

  protected start(what: 'rename' | 'merge', tag: VideoTag): void {
    this.clearMessages();
    this.renaming.set(what === 'rename' ? tag.id : null);
    this.merging.set(what === 'merge' ? tag.id : null);
    this.focusAfterRender(`[data-tag="${tag.id}"] ${what === 'rename' ? 'input' : 'select'}`);
  }

  protected stop(what: 'rename' | 'merge', tag: VideoTag): void {
    this.renaming.set(null);
    this.merging.set(null);
    this.focusAfterRender(`[data-tag="${tag.id}"] [data-action=${what}]`);
  }

  protected rename(event: Event, tag: VideoTag, name: string): void {
    event.preventDefault();
    this.clearMessages();
    if (!name.trim()) {
      this.problem.set('Give the tag a name.');
      return;
    }
    this.access.renameVideoTag(tag.id, name.trim()).subscribe({
      next: () => {
        this.status.set(`Renamed to ${name.trim()}.`);
        this.stop('rename', tag);
        this.load();
      },
      error: (error) => this.problem.set(refusalOf(error, `${tag.name} couldn't be renamed. Please try again.`)),
    });
  }

  /** Every video of `tag` gets the other tag instead, and `tag` goes. */
  protected merge(event: Event, tag: VideoTag, intoId: string): void {
    event.preventDefault();
    this.clearMessages();
    const into = this.others(tag).find((other) => other.id === Number(intoId));
    if (!into) {
      this.problem.set(`Choose the tag to merge ${tag.name} into.`);
      return;
    }
    this.access.mergeVideoTags(tag.id, into.id).subscribe({
      next: () => {
        this.status.set(`Merged ${tag.name} into ${into.name}.`);
        this.merging.set(null);
        this.load();
        // The row that had the focus is gone.
        this.focusAfterRender(`[data-tag="${into.id}"] [data-action=merge]`);
      },
      error: (error) => {
        this.problem.set(refusalOf(error, `${tag.name} couldn't be merged. Please try again.`));
        this.load();
      },
    });
  }

  protected askToDelete(tag: VideoTag): void {
    this.clearMessages();
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      data: {
        title: `Delete ${tag.name}?`,
        description: tag.video_count === 0 ? 'No video has this tag.'
          : `${tag.video_count === 1 ? '1 video loses' : `${tag.video_count} videos lose`} this tag. The videos themselves stay.`,
        buttonText: 'Delete',
      },
      maxWidth: 'min(560px, calc(100vw - 32px))',
    }).afterClosed().subscribe((confirmed) => {
      if (confirmed) {
        this.delete(tag);
      }
    });
  }

  private delete(tag: VideoTag): void {
    const done = () => {
      this.status.set(`Deleted ${tag.name}.`);
      this.load();
      this.focusAfterRender('.video-tags__heading');
    };
    this.access.deleteVideoTag(tag.id).subscribe({
      next: done,
      // Gone already comes to the same.
      error: (error) => (error?.status === 404 ? done() : this.problem.set(`${tag.name} couldn't be deleted. Please try again.`)),
    });
  }

  protected putInOrder(tag: VideoTag): void {
    this.clearMessages();
    this.access.listVideoTagVideos(tag.id).subscribe({
      next: (videos) => {
        this.showOrder(videos, tag.ordered);
        this.focusAfterRender('.video-tags__heading');
      },
      error: () => this.problem.set(`The videos of ${tag.name} couldn't be loaded. Please try again.`),
    });
  }

  private showOrder(videos: VideoTagVideos, kept: boolean): void {
    const placed = videos.items.filter((video) => video.position !== null);
    this.ordering.set({
      tag: videos.tag,
      kept,
      // A tag with no order yet starts with all of them, as visitors see them now.
      inOrder: kept ? placed : videos.items,
      rest: kept ? videos.items.filter((video) => video.position === null) : [],
    });
  }

  protected canMove(index: number, by: -1 | 1): boolean {
    return !this.sending() && index + by >= 0 && index + by < (this.ordering()?.inOrder.length ?? 0);
  }

  protected move(index: number, by: -1 | 1): void {
    if (this.canMove(index, by)) {
      this.place(index, index + by, `move${by}`);
    }
  }

  protected dropped(drop: CdkDragDrop<unknown>): void {
    this.place(drop.previousIndex, drop.currentIndex, null);
  }

  private place(from: number, to: number, focus: string | null): void {
    const order = this.ordering();
    if (!order || this.sending() || from === to) {
      return;
    }
    this.clearMessages();
    const inOrder = [...order.inOrder];
    const [moved] = inOrder.splice(from, 1);
    inOrder.splice(to, 0, moved);
    this.ordering.set({ ...order, inOrder });
    this.status.set(`${titleOf(moved)} is now number ${to + 1} of ${inOrder.length}. Not saved yet.`);
    if (focus) {
      this.focusAfterRender(`[data-video="${moved.id}"] [data-action="${focus}"]`);
    }
  }

  /** Puts one of **Not in the order** at the end of it. */
  protected addToOrder(video: VideoTagVideo): void {
    const order = this.ordering()!;
    if (this.sending()) {
      return;
    }
    this.clearMessages();
    this.ordering.set({ ...order, inOrder: [...order.inOrder, video], rest: order.rest.filter((other) => other !== video) });
    this.status.set(`${titleOf(video)} is now number ${order.inOrder.length + 1} of ${order.inOrder.length + 1}. Not saved yet.`);
    this.focusAfterRender(`[data-video="${video.id}"] [data-action="move-1"]`);
  }

  protected saveOrder(): void {
    const order = this.ordering()!;
    // The server wants every video of the tag, so the rest go after the ones placed.
    this.send(order, [...order.inOrder, ...order.rest].map(({ id }) => id), `Saved the order of ${order.tag.name}.`, (error, here) => {
      if (error?.status !== 409 || !Array.isArray(error.error?.items)) {
        this.problem.set(here ? "The order couldn't be saved. Please try again."
          : `The order of ${order.tag.name} couldn't be saved. Please try again.`);
      } else if (here) {
        // A video gained or lost the tag meanwhile: the server sends them as they are.
        this.showOrder({ tag: order.tag, items: error.error.items }, order.kept);
        this.problem.set("This tag's videos have changed. Here they are now: put them in order again.");
      } else {
        this.problem.set(`The order of ${order.tag.name} wasn't saved, as its videos have changed. Put them in order again.`);
      }
    });
  }

  /** Back to newest first for visitors. */
  protected stopOrdering(): void {
    const order = this.ordering()!;
    this.send(order, null, `${order.tag.name} no longer keeps an order.`, (_, here) => this.problem.set(
      here ? "The order couldn't be removed. Please try again." : `The order of ${order.tag.name} couldn't be removed. Please try again.`));
  }

  /**
   * Sends a tag's order, or that it keeps none. Until the answer comes the order
   * can't be changed or sent again, but the page can be left: the answer is then
   * said on whichever page is open, and changes nothing else there.
   */
  private send(order: TagOrder, videoIds: number[] | null, done: string, failed: (error: HttpErrorResponse, here: boolean) => void): void {
    if (this.sending()) {
      return;
    }
    this.clearMessages();
    const sending = {};
    this.sending.set(sending);
    /** Whether the page is still the one it was sent from. */
    const answered = () => {
      const here = this.sending() === sending;
      if (here) {
        this.sending.set(null);
      }
      this.clearMessages();
      return here;
    };
    this.access.saveVideoTagOrder(order.tag.id, videoIds).subscribe({
      next: () => {
        if (answered()) {
          this.closeOrder(done);
        } else {
          this.status.set(done);
          this.load();
        }
      },
      error: (error) => failed(error, answered()),
    });
  }

  protected closeOrder(said = ''): void {
    const tagId = this.ordering()!.tag.id;
    this.ordering.set(null);
    this.sending.set(null);
    this.clearMessages();
    this.status.set(said);
    this.load();
    this.focusAfterRender(`[data-tag="${tagId}"] [data-action=order]`);
  }

  protected titleOf = titleOf;

  /** What a manager should know about a video visitors don't see. */
  protected noteOf(video: VideoTagVideo): string {
    return video.hidden ? 'Hidden' : video.status === 'draft' ? 'Draft' : '';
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

function titleOf(video: VideoTagVideo): string {
  // One the viewer may not see comes with no title.
  return video.title ?? 'A video you can’t see';
}
