import {
  ChangeDetectionStrategy, Component, ElementRef, booleanAttribute, computed, effect, inject, input, output, signal, untracked,
} from '@angular/core';
import { VideoLibraryGroup, VideoLibrarySuggestions, VideoNamedId } from '@honuware/ui/access';
import { Observable, Subscription } from 'rxjs';

import { MAX_STACK_CHOICES } from '../video-stack';

/** The choices for a filter: those matching `text`, the most used first, and how many there are in all. */
export type VideoFilterSuggest = (text: string, limit: number) => Observable<VideoLibrarySuggestions>;

/** Fewer than this many choices all show without typing; with more, this many show and typing narrows them. */
const SHOWN = 10;
/** The most the server gives at once: what is asked for to count the choices that match what is typed. */
const MOST_COUNTED = 50;

let nextPanelId = 0;

/**
 * One filter of the stack: a multiple choice, with the picked names as chips.
 * It doesn't know what it filters; its choices and their counts come from
 * `suggest`, which whoever holds the stack gives it.
 */
@Component({
  selector: 'hw-video-filter',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-filter.component.html',
  styleUrls: ['./video-filter.component.scss'],
})
export class HwVideoFilterComponent {
  /** What it's called: Instructor, Category or Tag. */
  readonly label = input.required<string>();
  readonly picked = input<readonly VideoNamedId[]>([]);
  readonly suggest = input.required<VideoFilterSuggest>();
  /** Opens its choices as soon as it's shown, for a filter just added. */
  readonly startOpen = input(false, { transform: booleanAttribute });
  readonly pickedChange = output<VideoNamedId[]>();

  protected readonly panelId = `hw-video-filter-${nextPanelId++}`;
  protected readonly open = signal(false);
  protected readonly text = signal('');
  protected readonly choices = signal<VideoLibraryGroup[] | null>(null);
  /** How many choices there are, whatever was typed. */
  protected readonly total = signal(0);
  /** How many match what was typed, up to the most that can be counted. Null when nothing was. */
  protected readonly matching = signal<number | null>(null);
  protected readonly uncounted = computed(() => this.matching() === MOST_COUNTED && this.total() > MOST_COUNTED);
  protected readonly failed = signal(false);
  protected readonly typing = computed(() => this.total() >= SHOWN);
  protected readonly full = computed(() => this.picked().length >= MAX_STACK_CHOICES);
  protected readonly most = MAX_STACK_CHOICES;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private request: Subscription | undefined;

  constructor() {
    effect(() => {
      if (this.startOpen()) {
        untracked(() => this.open.set(true));
      }
    });
    effect((onCleanup) => {
      const suggest = this.suggest();
      const text = this.text();
      if (this.open()) {
        untracked(() => this.load(suggest, text));
      }
      // A slower answer to what was typed before never replaces a newer one.
      onCleanup(() => this.request?.unsubscribe());
    });
  }

  protected toggle(): void {
    this.open.update((open) => !open);
    if (!this.open()) {
      this.text.set('');
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.open()) {
      event.stopPropagation();
      this.toggle();
      this.host.nativeElement.querySelector<HTMLElement>('.video-filter__toggle')?.focus();
    }
  }

  protected isPicked(id: number): boolean {
    return this.picked().some((choice) => choice.id === id);
  }

  protected setPicked(choice: VideoNamedId, picked: boolean): void {
    const others = this.picked().filter(({ id }) => id !== choice.id);
    if (picked && others.length >= MAX_STACK_CHOICES) {
      return;
    }
    this.pickedChange.emit(picked ? [...others, { id: choice.id, name: choice.name }] : others);
  }

  protected retry(): void {
    this.load(this.suggest(), this.text());
  }

  private load(suggest: VideoFilterSuggest, text: string): void {
    this.request?.unsubscribe();
    this.failed.set(false);
    const typed = text.trim();
    this.request = suggest(typed, typed ? MOST_COUNTED : SHOWN).subscribe({
      next: ({ items, total }) => {
        if (typed && total < SHOWN) {
          // Too few now for the text box, so what was typed in it goes with it. That asks for all of them.
          this.text.set('');
          return;
        }
        this.choices.set(items.slice(0, SHOWN));
        this.matching.set(typed ? items.length : null);
        this.total.set(total);
      },
      error: () => this.failed.set(true),
    });
  }
}
