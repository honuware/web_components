import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, booleanAttribute, computed, effect, inject, input,
  output, signal, untracked,
} from '@angular/core';
import { VideoLibraryKind, VideoLibrarySuggestions, VideoNamedId } from '@honuware/ui/access';
import { Observable, Subscription, forkJoin, of } from 'rxjs';
import { catchError, map, take } from 'rxjs/operators';

import { HwVideoFilterComponent, VideoFilterSuggest } from '../video-filter/video-filter.component';
import { MAX_STACK_LEVELS, VIDEO_STACK_LABELS, VideoStackKind, VideoStackLevel, isGroupingKind } from '../video-stack';

/** One filter of a stack as it's shown: its kind, and what is picked, with names. */
export interface VideoStackFilter {
  kind: VideoStackKind;
  picked: VideoNamedId[];
}

/** The choices for a filter of `kind` that the filters to its `left` leave. It may answer again when those change. */
export type VideoStackSuggest = (
  left: VideoStackLevel[], kind: VideoLibraryKind, text: string, limit: number,
) => Observable<VideoLibrarySuggestions>;

const KINDS: readonly VideoStackKind[] = ['instructor', 'category', 'tag', 'new', 'unwatched', 'saved'];

interface ShownFilter {
  filter: VideoStackFilter;
  /** Stays with the filter as it moves, so the page keeps its element. */
  key: string;
  /** "Tag 2" for a second Tag filter. */
  name: string;
  suggest: VideoFilterSuggest | null;
}

/**
 * The stack of filters in a row, from left to right: each can be removed and
 * moved, **Add filter** offers the kinds that have something to choose, and
 * **Date** is always there and always last. It holds no videos: whoever uses it
 * gives it `suggest` and reads `filtersChange`.
 */
@Component({
  selector: 'hw-video-filter-stack',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwVideoFilterComponent],
  templateUrl: './video-filter-stack.component.html',
  styleUrls: ['./video-filter-stack.component.scss'],
})
export class HwVideoFilterStackComponent {
  readonly filters = input<readonly VideoStackFilter[]>([]);
  readonly suggest = input.required<VideoStackSuggest>();
  /** Haven't Watched and Saved are offered only to someone signed in. */
  readonly signedIn = input(false, { transform: booleanAttribute });
  /** Offers Saved to someone signed in. Off for a list whose videos don't say whether they're saved. */
  readonly offerSaved = input(true, { transform: booleanAttribute });
  /** Shows **Date** as the last filter. Off for a list that has no dates to pick. */
  readonly showDate = input(true, { transform: booleanAttribute });
  readonly filtersChange = output<VideoStackFilter[]>();

  protected readonly shown = computed<ShownFilter[]>(() => {
    const filters = this.filters();
    const suggest = this.suggest();
    const seen = new Map<VideoStackKind, number>();
    return filters.map((filter, index) => {
      const nth = (seen.get(filter.kind) ?? 0) + 1;
      seen.set(filter.kind, nth);
      const kind = filter.kind;
      const left = filters.slice(0, index).map(levelOf);
      return {
        filter,
        key: `${kind}-${nth}`,
        name: VIDEO_STACK_LABELS[kind] + (nth > 1 ? ` ${nth}` : ''),
        suggest: isGroupingKind(kind) ? (text, limit) => suggest(left, kind, text, limit) : null,
      };
    });
  });
  protected readonly full = computed(() => this.filters().length >= MAX_STACK_LEVELS);
  protected readonly most = MAX_STACK_LEVELS;
  /** The kinds **Add filter** offers, or null while its list is closed. */
  protected readonly offered = signal<{ kind: VideoStackKind; label: string }[] | null>(null);
  /** The filter added last, which opens its choices by itself. */
  protected readonly lastAdded = signal('');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private offering: Subscription | undefined;
  private focusNext = '';

  constructor() {
    inject(DestroyRef).onDestroy(() => this.offering?.unsubscribe());
    effect(() => {
      // The filters changed: put the focus where the change left it.
      this.filters();
      const selector = this.focusNext;
      this.focusNext = '';
      if (selector) {
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
      }
      untracked(() => this.endOffer());
    });
  }

  protected setPicked(index: number, picked: VideoNamedId[]): void {
    this.lastAdded.set('');
    this.filtersChange.emit(this.filters().map((filter, at) => (at === index ? { ...filter, picked } : filter)));
  }

  protected canMove(index: number, by: -1 | 1): boolean {
    return index + by >= 0 && index + by < this.filters().length;
  }

  protected move(index: number, by: -1 | 1): void {
    if (!this.canMove(index, by)) {
      return;
    }
    const filters = [...this.filters()];
    [filters[index], filters[index + by]] = [filters[index + by], filters[index]];
    // The same button of the same filter, where it now is.
    const moved = filters[index + by];
    const nth = filters.slice(0, index + by + 1).filter(({ kind }) => kind === moved.kind).length;
    this.focusNext = `[data-move="${moved.kind}-${nth}:${by}"]`;
    this.lastAdded.set('');
    this.filtersChange.emit(filters);
  }

  protected remove(index: number): void {
    this.focusNext = '.video-stack__add-button';
    this.lastAdded.set('');
    this.filtersChange.emit(this.filters().filter((_, at) => at !== index));
  }

  protected clear(): void {
    this.focusNext = '.video-stack__add-button';
    this.lastAdded.set('');
    this.filtersChange.emit([]);
  }

  /** What was offered was for the filters as they were. A list that hasn't opened yet is asked for again. */
  private endOffer(): void {
    const asking = !!this.offering && !this.offering.closed;
    this.offering?.unsubscribe();
    if (this.offered()) {
      const list = this.host.nativeElement.querySelector('.video-stack__kinds');
      if (list?.contains(document.activeElement)) {
        this.host.nativeElement.querySelector<HTMLElement>('.video-stack__add-button')?.focus();
      }
      this.offered.set(null);
    } else if (asking) {
      this.toggleAdd();
    }
  }

  /** Opens the list of kinds to add: only those with something to choose, and only Tag a second time. */
  protected toggleAdd(): void {
    this.offering?.unsubscribe();
    if (this.offered() || this.full()) {
      this.offered.set(null);
      return;
    }
    const filters = this.filters();
    const levels = filters.map(levelOf);
    const candidates = KINDS.filter((kind) =>
      (kind === 'tag' || !filters.some((filter) => filter.kind === kind))
      && (kind !== 'unwatched' || this.signedIn()) && (kind !== 'saved' || (this.signedIn() && this.offerSaved())));
    this.offering = forkJoin(candidates.map((kind) => (isGroupingKind(kind)
      ? this.suggest()(levels, kind, '', 1).pipe(take(1), map(({ total }) => total > 0), catchError(() => of(false)))
      : of(true)))).subscribe((offers) => {
      this.offered.set(candidates.filter((_, index) => offers[index]).map((kind) => ({ kind, label: VIDEO_STACK_LABELS[kind] })));
    });
    if (candidates.length === 0) {
      this.offered.set([]);
    }
  }

  protected add(kind: VideoStackKind): void {
    const nth = this.filters().filter((filter) => filter.kind === kind).length + 1;
    this.offered.set(null);
    this.lastAdded.set(`${kind}-${nth}`);
    this.focusNext = isGroupingKind(kind) ? `[data-filter="${kind}-${nth}"] .video-filter__toggle` : '.video-stack__add-button';
    this.filtersChange.emit([...this.filters(), { kind, picked: [] }]);
  }

  protected onAddKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.offered()) {
      this.offered.set(null);
      this.host.nativeElement.querySelector<HTMLElement>('.video-stack__add-button')?.focus();
    }
  }
}

function levelOf(filter: VideoStackFilter): VideoStackLevel {
  return { kind: filter.kind, ids: filter.picked.map(({ id }) => id) };
}
