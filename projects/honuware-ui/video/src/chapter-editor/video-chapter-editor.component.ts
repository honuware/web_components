import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HONUWARE_VIDEO_ACCESS, ManagedVideo, VideoChapterKind, WatchableVideo } from '@honuware/ui/access';
import { Subscription } from 'rxjs';

import { HwVideoPlayerComponent } from '../player/video-player.component';
import { formatVideoTime } from '../video-time';

const NUDGE_MS = 1000;
const NO_TITLE = 'Give every chapter a title.';

interface ChapterRow {
  /** Tells the rows apart as they are added and moved. */
  key: number;
  start_ms: number;
  title: string;
  kind_id: number | null;
}

/**
 * Changes a video's chapters beside the video itself: **Add chapter here** makes
 * one where it's playing, and each is named, given a kind and moved by a second.
 * Nothing is saved until **Save**, and what the server refuses stays as typed.
 */
@Component({
  selector: 'hw-video-chapter-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwVideoPlayerComponent, MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './video-chapter-editor.component.html',
  styleUrls: ['./video-chapter-editor.component.scss'],
})
export class HwVideoChapterEditorComponent {
  readonly video = input.required<ManagedVideo>();
  readonly saved = output<void>();
  readonly cancelled = output<void>();

  protected readonly watchable = signal<WatchableVideo | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly rows = signal<readonly ChapterRow[]>([]);
  protected readonly kinds = signal<readonly Pick<VideoChapterKind, 'id' | 'name'>[]>([]);
  protected readonly saving = signal(false);
  protected readonly problem = signal('');
  /** The row that `problem` is about, by its key. */
  protected readonly problemRow = signal<number | null>(null);
  protected readonly canAdd = computed(() => !!this.player()?.adapter());

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly player = viewChild(HwVideoPlayerComponent);
  private readonly attempt = signal(0);
  private nextKey = 1;

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const id = this.video().id;
      // Untracked: what the answer is put into is read there as well, and mustn't
      // ask for the video again.
      const subscription = untracked(() => this.load(id));
      onCleanup(() => subscription.unsubscribe());
    });
  }

  protected tryAgain(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  protected timeOf(row: ChapterRow): string {
    return formatVideoTime(row.start_ms / 1000);
  }

  protected add(): void {
    const adapter = this.player()?.adapter();
    if (!adapter) {
      return;
    }
    const start = Math.floor(adapter.currentTime * 1000);
    const same = this.rows().find((row) => row.start_ms === start);
    if (same) {
      this.showProblem('There is a chapter here already.', same.key);
      return;
    }
    if (this.isPastEnd(start)) {
      this.showProblem("A chapter can't start where the video ends.");
      return;
    }
    this.clearProblem();
    const row = { key: this.nextKey++, start_ms: start, title: '', kind_id: null };
    this.rows.update((rows) => [...rows, row].sort((a, b) => a.start_ms - b.start_ms));
    this.focusAfterRender(`[data-chapter="${row.key}"] input`);
  }

  protected nudge(index: number, seconds: 1 | -1): void {
    const rows = this.rows();
    const start = rows[index].start_ms + seconds * NUDGE_MS;
    const [before, after] = [rows[index - 1], rows[index + 1]];
    if ((before && start <= before.start_ms) || (after && start >= after.start_ms)) {
      this.showProblem('It would run into the chapter beside it.', rows[index].key);
      return;
    }
    if (start < 0 || this.isPastEnd(start)) {
      // From the first second, back is the very start.
      if (seconds > 0 || rows[index].start_ms === 0) {
        this.showProblem(`That is as ${seconds > 0 ? 'late' : 'early'} as it can start.`, rows[index].key);
        return;
      }
    }
    this.change(index, { start_ms: Math.max(0, start) });
    // So whoever is moving it sees where it is now.
    this.goTo(this.rows()[index]);
  }

  protected goTo(row: ChapterRow): void {
    this.player()?.adapter()?.seek(row.start_ms / 1000);
  }

  protected setTitle(index: number, field: EventTarget | null): void {
    this.change(index, { title: (field as HTMLInputElement).value });
  }

  protected setKind(index: number, list: EventTarget | null): void {
    const value = (list as HTMLSelectElement).value;
    this.change(index, { kind_id: value ? Number(value) : null });
  }

  protected remove(index: number): void {
    this.clearProblem();
    this.rows.update((rows) => rows.filter((_, at) => at !== index));
    // The button that had the focus is gone.
    this.focusAfterRender('.chapter-editor__add');
  }

  protected save(): void {
    if (this.saving()) {
      return;
    }
    this.clearProblem();
    const untitled = this.rows().find((row) => !row.title.trim());
    if (untitled) {
      this.showProblem(NO_TITLE, untitled.key);
      this.focusAfterRender(`[data-chapter="${untitled.key}"] input`);
      return;
    }
    this.saving.set(true);
    const chapters = this.rows().map(({ start_ms, title, kind_id }) => ({ start_ms, title: title.trim(), kind_id }));
    this.access.saveVideoChapters(this.video().id, chapters).subscribe({
      next: () => {
        this.saving.set(false);
        this.saved.emit();
      },
      error: (error) => {
        this.saving.set(false);
        this.showRefusal(error);
      },
    });
  }

  private load(id: number): Subscription {
    this.watchable.set(null);
    this.loadFailed.set(false);
    const subscription = this.access.getVideo(id).subscribe({
      next: (video) => this.take(video),
      error: () => this.loadFailed.set(true),
    });
    // Without them the chapters keep the kinds they have.
    subscription.add(this.access.listVideoChapterKinds().subscribe({
      next: (kinds) => this.kinds.set(kinds),
      error: () => undefined,
    }));
    return subscription;
  }

  private take(video: WatchableVideo): void {
    const chapters = video.chapters ?? [];
    this.rows.set(chapters.map(({ start_ms, title, kind_id }) => ({ key: this.nextKey++, start_ms, title, kind_id })));
    if (this.kinds().length === 0) {
      const used = new Map(chapters.filter(({ kind_id }) => kind_id !== null).map(({ kind_id, kind }) => [kind_id!, kind ?? '']));
      this.kinds.set([...used].map(([id, name]) => ({ id, name })));
    }
    this.watchable.set(video);
  }

  private change(index: number, change: Partial<ChapterRow>): void {
    this.clearProblem();
    this.rows.update((rows) => rows.map((row, at) => (at === index ? { ...row, ...change } : row)));
  }

  private isPastEnd(start: number): boolean {
    const length = this.video().duration_ms ?? (this.player()?.adapter()?.duration ?? 0) * 1000;
    return length > 0 && start >= length;
  }

  private showRefusal(error: { status?: number; error?: { field?: string; detail?: string } } | null): void {
    if (error?.status === 404) {
      this.showProblem("This video has been deleted, so its chapters can't be saved.");
      return;
    }
    const detail = error?.status === 400 ? error.error?.detail : '';
    const index = /^chapters\[(\d+)\]/.exec(error?.error?.field ?? '')?.[1];
    this.showProblem(
      detail || "The chapters couldn't be saved. Please try again.",
      index === undefined ? null : this.rows()[Number(index)]?.key ?? null,
    );
  }

  private showProblem(problem: string, row: number | null = null): void {
    this.problem.set(problem);
    this.problemRow.set(row);
  }

  private clearProblem(): void {
    this.showProblem('');
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }
}
